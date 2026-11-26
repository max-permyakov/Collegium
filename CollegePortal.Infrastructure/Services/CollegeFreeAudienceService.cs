using System.Text.Json;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure.Data;
using CollegePortal.Infrastructure.ExternalApis.Schedule;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CollegePortal.Infrastructure.Services;

public class CollegeFreeAudienceService : ICollegeFreeAudienceService
{
    // kkepik allows 10 requests/second per IP and route; stay well below it.
    private static readonly TimeSpan RequestDelay = TimeSpan.FromMilliseconds(200);
    private static readonly TimeSpan RetryDelay = TimeSpan.FromMilliseconds(600);

    private readonly CollegePortalDbContext _dbContext;
    private readonly ScheduleApiClient _scheduleApi;
    private readonly ILogger<CollegeFreeAudienceService> _logger;

    public CollegeFreeAudienceService(
        CollegePortalDbContext dbContext,
        ScheduleApiClient scheduleApi,
        ILogger<CollegeFreeAudienceService> logger)
    {
        _dbContext = dbContext;
        _scheduleApi = scheduleApi;
        _logger = logger;
    }

    public async Task<CollegeFreeAudiencesDto> GetAsync(DateTime? date, CancellationToken ct = default)
    {
        if (date.HasValue)
        {
            var target = NormalizeDate(date.Value);
            var exact = await _dbContext.CollegeFreeAudienceSnapshots.AsNoTracking()
                .FirstOrDefaultAsync(s => s.Date == target, ct);
            return exact == null ? Empty() : ToDto(exact);
        }

        // Before 18:00 the current day is still relevant, after 18:00 the
        // background job has already prepared the next day.
        var moscowNow = DateTime.UtcNow.AddHours(3);
        var preferred = moscowNow.Hour >= 18
            ? moscowNow.Date.AddDays(1)
            : moscowNow.Date;
        var preferredUtc = NormalizeDate(preferred);

        var snapshot = await _dbContext.CollegeFreeAudienceSnapshots.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Date == preferredUtc, ct);

        if (snapshot == null)
        {
            snapshot = await _dbContext.CollegeFreeAudienceSnapshots.AsNoTracking()
                .Where(s => s.Date < preferredUtc)
                .OrderByDescending(s => s.Date)
                .FirstOrDefaultAsync(ct);
        }

        if (snapshot == null)
        {
            snapshot = await _dbContext.CollegeFreeAudienceSnapshots.AsNoTracking()
                .Where(s => s.Date > preferredUtc)
                .OrderBy(s => s.Date)
                .FirstOrDefaultAsync(ct);
        }

        return snapshot == null ? Empty() : ToDto(snapshot);
    }

    public async Task<CollegeFreeAudiencesDto> ComputeAndStoreAsync(DateTime date, CancellationToken ct = default)
    {
        var target = NormalizeDate(date);

        var allAudiences = await _scheduleApi.GetAudiencesAsync(ct);
        if (allAudiences.Length == 0)
        {
            _logger.LogWarning("Cannot compute free audiences for {Date}: audience list is empty", target);
            return Empty();
        }

        var groups = await _scheduleApi.GetGroupsAsync(ct);
        if (groups.Length == 0)
        {
            groups = await _dbContext.StudyGroups.AsNoTracking()
                .Where(g => !string.IsNullOrWhiteSpace(g.Name))
                .Select(g => g.Name)
                .Distinct()
                .ToArrayAsync(ct);
        }

        if (groups.Length == 0)
        {
            _logger.LogWarning("Cannot compute free audiences for {Date}: group list is empty", target);
            return Empty();
        }

        var occupied = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var groupsWithSchedule = 0;
        var groupsFailed = 0;
        var lessonsCount = 0;
        var dayOfWeek = target.DayOfWeek;

        foreach (var group in groups)
        {
            ct.ThrowIfCancellationRequested();

            var outcome = await FetchAsync(group, target, ct);
            if (outcome.Status == ScheduleFetchStatus.Failed)
            {
                await Task.Delay(RetryDelay, ct);
                outcome = await FetchAsync(group, target, ct);
            }

            if (outcome.Status == ScheduleFetchStatus.Failed)
            {
                groupsFailed++;
            }
            else if (outcome.Status == ScheduleFetchStatus.Success && outcome.Schedule != null)
            {
                groupsWithSchedule++;
                var extraction = KkepikAudienceCalculator.Extract(outcome.Schedule.ScheduleLines, dayOfWeek);
                lessonsCount += extraction.LessonsCount;
                occupied.UnionWith(extraction.OccupiedAudiences);
            }

            await Task.Delay(RequestDelay, ct);
        }

        // Never overwrite a good snapshot with an outage: if every request
        // failed, keep the previous data and report failure to the caller.
        if (groupsFailed == groups.Length)
        {
            _logger.LogWarning("Cannot compute free audiences for {Date}: all group requests failed", target);
            return Empty();
        }

        var audiencesByNormalized = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var audience in allAudiences)
        {
            var key = KkepikAudienceCalculator.Normalize(audience);
            if (key.Length > 0)
                audiencesByNormalized.TryAdd(key, audience);
        }

        var free = audiencesByNormalized
            .Where(pair => !occupied.Contains(pair.Key))
            .Select(pair => pair.Value)
            .ToArray();

        var occupiedList = occupied
            .OrderBy(a => a, StringComparer.OrdinalIgnoreCase)
            .ToArray();

        var now = DateTime.UtcNow;
        var snapshot = await _dbContext.CollegeFreeAudienceSnapshots
            .FirstOrDefaultAsync(s => s.Date == target, ct);

        if (snapshot == null)
        {
            snapshot = new CollegeFreeAudienceSnapshot
            {
                Id = Guid.NewGuid(),
                Date = target
            };
            _dbContext.CollegeFreeAudienceSnapshots.Add(snapshot);
        }

        snapshot.FreeAudiencesJson = JsonSerializer.Serialize(free);
        snapshot.OccupiedAudiencesJson = JsonSerializer.Serialize(occupiedList);
        snapshot.GroupsChecked = groups.Length;
        snapshot.GroupsWithSchedule = groupsWithSchedule;
        snapshot.GroupsFailed = groupsFailed;
        snapshot.LessonsCount = lessonsCount;
        snapshot.UpdatedAt = now;

        await _dbContext.SaveChangesAsync(ct);

        _logger.LogInformation(
            "Free audiences for {Date}: {Free} free, {Occupied} occupied, groups {Groups}, lessons {Lessons}",
            target, free.Length, occupiedList.Length, groups.Length, lessonsCount);

        return ToDto(snapshot);
    }

    private async Task<ScheduleFetchOutcome> FetchAsync(string group, DateTime date, CancellationToken ct)
    {
        try
        {
            return await _scheduleApi.GetGroupScheduleOutcomeAsync(group, date, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to fetch schedule for {Group}", group);
            return new ScheduleFetchOutcome(ScheduleFetchStatus.Failed, null);
        }
    }

    private static DateTime NormalizeDate(DateTime date) =>
        DateTime.SpecifyKind(date.Date, DateTimeKind.Utc);

    private static CollegeFreeAudiencesDto Empty() => new(
        null,
        Array.Empty<string>(),
        Array.Empty<string>(),
        0,
        0,
        0,
        0,
        null);

    private static CollegeFreeAudiencesDto ToDto(CollegeFreeAudienceSnapshot snapshot) => new(
        snapshot.Date,
        Deserialize(snapshot.FreeAudiencesJson),
        Deserialize(snapshot.OccupiedAudiencesJson),
        snapshot.GroupsChecked,
        snapshot.GroupsWithSchedule,
        snapshot.GroupsFailed,
        snapshot.LessonsCount,
        snapshot.UpdatedAt);

    private static string[] Deserialize(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<string[]>(json) ?? Array.Empty<string>();
        }
        catch
        {
            return Array.Empty<string>();
        }
    }
}
