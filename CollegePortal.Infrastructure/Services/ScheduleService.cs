using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Caching.Memory;

namespace CollegePortal.Infrastructure.Services;

public class ScheduleService : IScheduleService
{
    private readonly IMemoryCache _cache;
    private readonly IScheduleProvider _scheduleProvider;
    private readonly CollegePortalDbContext _dbContext;
    private readonly ILogger<ScheduleService> _logger;

    public ScheduleService(
        IScheduleProvider scheduleProvider,
        CollegePortalDbContext dbContext,
        ILogger<ScheduleService> logger,
        IMemoryCache cache)
    {
        _cache = cache;
        _scheduleProvider = scheduleProvider;
        _dbContext = dbContext;
        _logger = logger;
    }

    private async Task<StudentProfile?> GetStudentProfileAsync(Guid userId, CancellationToken ct)
    {
        var studentProfile = await _dbContext.StudentProfiles
            .AsNoTracking()
            .Include(sp => sp.StudyGroup)
            .FirstOrDefaultAsync(sp => sp.UserId == userId, ct);

        if (studentProfile == null)
        {
            _logger.LogWarning("Student profile not found for user {UserId}", userId);
            return null;
        }

        return studentProfile;
    }

    public async Task<ScheduleResponseDto?> GetScheduleForDayAsync(Guid userId, DateTime date, CancellationToken ct = default)
    {
        var monday = date.Date.AddDays(-((int)date.DayOfWeek + 6) % 7);
        var week = await GetScheduleForWeekAsync(userId, monday, ct);
        var day = week?.Days.FirstOrDefault(x => x.Date.Date == date.Date);
        if (day == null && week?.DiaryUnavailable == true)
            throw new HttpRequestException("Дневник временно недоступен.");
        return day;
    }

    public async Task<WeekScheduleResponseDto?> GetScheduleForWeekAsync(Guid userId, DateTime startDate, CancellationToken ct = default)
    {
        var studentProfile = await GetStudentProfileAsync(userId, ct);
        if (studentProfile == null)
            return null;

        return await BuildWeekAsync(studentProfile, startDate, ct);
    }

    private async Task<WeekScheduleResponseDto> BuildWeekAsync(StudentProfile profile, DateTime startDate, CancellationToken ct)
    {
        var endDate = startDate.AddDays(6);
        var snapshots = await LoadKkepikSnapshotsAsync(profile.StudyGroup?.Name, startDate, endDate, ct);
        var key = ("diary-week", profile.UserId, profile.StudyGroupId, profile.ExternalStudentId, startDate.Date);
        var unavailable = true;
        _cache.TryGetValue(key, out DiaryWeek? diary);
        if (profile.ExternalStudentId is > 0)
        {
            try
            {
                var days = await _scheduleProvider.GetScheduleAsync(profile.ExternalStudentId.Value, startDate, endDate, ct);
                diary = new DiaryWeek(days, DateTime.UtcNow);
                _cache.Set(key, diary, TimeSpan.FromHours(12));
                unavailable = false;
            }
            catch (Exception ex) when (ex is HttpRequestException || ex is OperationCanceledException && !ct.IsCancellationRequested)
            {
                // Diary is down: keep serving the cached week (if any) and flag
                // the outage so the client can show a warning instead of an
                // empty schedule.
                _logger.LogWarning(ex, "Diary week unavailable");
            }
        }

        var byDate = (diary?.Days ?? []).ToDictionary(day => day.Date.Date);
        foreach (var date in snapshots.Keys)
            byDate.TryAdd(date, new ScheduleDayDto(date, false, false, []));
        var result = await Task.WhenAll(byDate.Values.OrderBy(day => day.Date)
            .Select(day => BuildDayResponse(day, snapshots, ct)));
        return new(startDate, endDate, result, unavailable, diary?.UpdatedAt);
    }

    private sealed record DiaryWeek(ScheduleDayDto[] Days, DateTime UpdatedAt);

    public async Task<WeekScheduleResponseDto?> GetGroupScheduleForWeekAsync(string groupName, DateTime startDate, CancellationToken ct = default)
    {
        var studyGroup = await _dbContext.StudyGroups
            .AsNoTracking()
            .FirstOrDefaultAsync(g => g.Name == groupName, ct);

        if (studyGroup == null)
        {
            _logger.LogWarning("Study group not found: {GroupName}", groupName);
            return null;
        }

        var student = await _dbContext.StudentProfiles.AsNoTracking().Include(p => p.StudyGroup)
            .Where(p => p.StudyGroupId == studyGroup.Id && p.ExternalStudentId > 0)
            .OrderBy(p => p.Id).FirstOrDefaultAsync(ct);
        if (student != null)
        {
            var week = await BuildWeekAsync(student, startDate, ct);
            return week with { Days = week.Days.Select(day => day with {
                Lessons = day.Lessons.Select(lesson => lesson with { Gradebook = null }).ToArray()
            }).ToArray() };
        }
        var endDate = startDate.AddDays(6);
        var snapshots = await LoadKkepikSnapshotsAsync(groupName, startDate, endDate, ct);
        var days = await Task.WhenAll(snapshots.Keys.Order()
            .Select(date => BuildDayResponse(new ScheduleDayDto(date, false, false, []), snapshots, ct)));
        return new(startDate, endDate, days);
    }

    public async Task<KkepikScheduleResponseDto?> GetKkepikScheduleAsync(Guid userId, DateTime? date = null, CancellationToken ct = default)
    {
        var studentProfile = await _dbContext.StudentProfiles
            .AsNoTracking()
            .Include(sp => sp.StudyGroup)
            .FirstOrDefaultAsync(sp => sp.UserId == userId, ct);

        if (studentProfile == null || string.IsNullOrWhiteSpace(studentProfile.StudyGroup?.Name))
        {
            _logger.LogWarning("Student profile or group not found for user {UserId}", userId);
            return null;
        }

        var groupName = studentProfile.StudyGroup.Name;

        var query = _dbContext.KkepikSchedules
            .AsNoTracking()
            .Where(s => s.GroupName == groupName);

        if (date.HasValue)
        {
            query = query.Where(s => s.Date == DateTime.SpecifyKind(date.Value.Date, DateTimeKind.Utc));
        }
        else
        {
            // Moscow calendar date (fixed UTC+3, no DST) expressed as a UTC midnight,
            // so it can be compared with the stored, UTC-backed schedule dates.
            // Only schedules after today are relevant: older snapshots stay in the
            // table and would otherwise be served as "tomorrow's" schedule.
            var today = DateTime.UtcNow.AddHours(3).Date;
            query = query.Where(s => s.Date > today);
        }

        var snapshot = await query
            .OrderBy(s => s.Date)
            .FirstOrDefaultAsync(ct);

        if (snapshot == null)
            return null;

        return await ToKkepikResponseAsync(snapshot, ct);
    }

    public async Task<RequiredTasksResponseDto?> GetRequiredTasksAsync(Guid userId, DateTime from, DateTime to, CancellationToken ct = default)
    {
        var studentProfile = await GetStudentProfileAsync(userId, ct);
        if (studentProfile == null)
            return null;

        var start = from.Date;
        var end = to.Date;
        if (end < start) (start, end) = (end, start);
        // Keep the diary request bounded: a full year of lessons is a heavy
        // payload, and the calendar only needs the visible period.
        if ((end - start).TotalDays > 180) end = start.AddDays(180);

        var empty = new RequiredTasksResponseDto(start, end, []);
        if (studentProfile.ExternalStudentId is not > 0)
            return empty;

        ScheduleDayDto[] days;
        try
        {
            days = await _scheduleProvider.GetScheduleAsync(studentProfile.ExternalStudentId.Value, start, end, ct);
        }
        catch (Exception ex) when (ex is HttpRequestException || ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Diary required tasks unavailable");
            throw;
        }

        var result = days
            .Select(day => new RequiredTaskDayDto(
                day.Date,
                day.Lessons
                    .SelectMany(lesson => (lesson.Gradebook?.Tasks ?? [])
                        .Where(task => task.IsRequired)
                        .Select(task => new RequiredTaskDto(
                            task.Id,
                            lesson.Name,
                            lesson.Gradebook?.LessonType ?? "",
                            task.Type,
                            task.Topic,
                            task.Condition,
                            task.Mark)))
                    .ToArray()))
            .Where(day => day.Tasks.Length > 0)
            .ToArray();

        return new RequiredTasksResponseDto(start, end, result);
    }

    private async Task<KkepikScheduleResponseDto> ToKkepikResponseAsync(KkepikSchedule snapshot, CancellationToken ct)
    {
        var lines = await DeserializeLinesAsync(snapshot, ct);

        return new KkepikScheduleResponseDto(
            snapshot.Date,
            snapshot.GroupName,
            lines.Length > 0 ? KkepikScheduleParser.Parse(lines, snapshot.Date.DayOfWeek) : Array.Empty<LessonDto>(),
            snapshot.UpdatedAt
        );
    }

    private async Task<string[]> DeserializeLinesAsync(KkepikSchedule snapshot, CancellationToken ct)
    {
        try
        {
            return System.Text.Json.JsonSerializer.Deserialize<string[]>(snapshot.ScheduleLinesJson) ?? Array.Empty<string>();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to deserialize kkepik schedule lines for {Group} on {Date}", snapshot.GroupName, snapshot.Date.ToString("yyyy-MM-dd"));
            return Array.Empty<string>();
        }
    }

    // Кеш kkepik (дата -> строки расписания). Используется, чтобы на главной и
    // во вкладке "Расписание" показывалось расписание kkepik (в том числе
    // аудитории) там, где колледж его уже опубликовал, — вместо данных
    // электронного дневника.
    private async Task<Dictionary<DateTime, KkepikSchedule>> LoadKkepikSnapshotsAsync(string? groupName, DateTime startDate, DateTime endDate, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(groupName))
            return new Dictionary<DateTime, KkepikSchedule>();

        var start = DateTime.SpecifyKind(startDate.Date, DateTimeKind.Utc);
        var end = DateTime.SpecifyKind(endDate.Date, DateTimeKind.Utc);

        var snapshots = await _dbContext.KkepikSchedules
            .AsNoTracking()
            .Where(s => s.GroupName == groupName && s.Date >= start && s.Date <= end)
            .ToListAsync(ct);

        var result = new Dictionary<DateTime, KkepikSchedule>();
        foreach (var snapshot in snapshots)
        {
            if (!result.TryGetValue(snapshot.Date.Date, out var existing) || snapshot.UpdatedAt > existing.UpdatedAt)
                result[snapshot.Date.Date] = snapshot;
        }
        return result;
    }

    private async Task<ScheduleResponseDto> BuildDayResponse(ScheduleDayDto day, Dictionary<DateTime, KkepikSchedule> snapshots, CancellationToken ct)
    {
        if (snapshots.TryGetValue(day.Date.Date, out var snapshot))
        {
            var lines = await DeserializeLinesAsync(snapshot, ct);
            var lessons = lines.Length > 0 ? KkepikScheduleParser.Parse(lines, day.Date.DayOfWeek) : Array.Empty<LessonDto>();
            if (lessons.Length > 0)
            {
                // kkepik — актуальный источник: опубликованные им пары заменяют
                // данные дневника (включая аудитории). При этом задания из
                // дневника (isRequired) остаются: это домашние/практические
                // работы, которые студенту всё ещё нужно сдать.
                var diaryGradebooks = day.Lessons
                    .Where(lesson => lesson.Gradebook != null)
                    .GroupBy(lesson => NormalizeSubject(lesson.Name))
                    .ToDictionary(group => group.Key, group => group.First().Gradebook!);
                if (diaryGradebooks.Count > 0)
                {
                    lessons = lessons.Select(lesson =>
                        diaryGradebooks.TryGetValue(NormalizeSubject(lesson.Name), out var gradebook)
                            ? lesson with { Gradebook = gradebook }
                            : lesson).ToArray();
                }

                return new ScheduleResponseDto(day.Date, false, day.IsShort, lessons, "kkepik", snapshot.UpdatedAt);
            }
        }

        return MapToResponseDto(day);
    }

    private static string NormalizeSubject(string name) => name.Trim().ToLowerInvariant();

    private static ScheduleResponseDto MapToResponseDto(ScheduleDayDto day)
    {
        return new ScheduleResponseDto(day.Date, day.IsHoliday, day.IsShort, day.Lessons, "diary");
    }
}