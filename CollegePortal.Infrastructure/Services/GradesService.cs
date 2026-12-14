using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CollegePortal.Infrastructure.Services;

public class GradesService : IGradesService
{
    private readonly IGradesProvider _gradesProvider;
    private readonly IScheduleProvider _scheduleProvider;
    private readonly CollegePortalDbContext _dbContext;
    private readonly ILogger<GradesService> _logger;

    public GradesService(
        IGradesProvider gradesProvider,
        IScheduleProvider scheduleProvider,
        CollegePortalDbContext dbContext,
        ILogger<GradesService> logger)
    {
        _gradesProvider = gradesProvider;
        _scheduleProvider = scheduleProvider;
        _dbContext = dbContext;
        _logger = logger;
    }

    public async Task<GradesResponseDto?> GetGradesAsync(Guid userId, CancellationToken ct = default)
    {
        var studentProfile = await _dbContext.StudentProfiles
            .AsNoTracking()
            .FirstOrDefaultAsync(sp => sp.UserId == userId, ct);

        if (studentProfile == null || studentProfile.ExternalStudentId == null)
        {
            _logger.LogWarning("Student profile or diary link not found for user {UserId}", userId);
            return null;
        }

        var subjects = await _gradesProvider.GetDashboardAsync(studentProfile.ExternalStudentId.Value, ct);
        if (subjects == null || subjects.Length == 0)
        {
            return new GradesResponseDto(Array.Empty<SubjectGradeResponseDto>());
        }

        return new GradesResponseDto(
            subjects.Select(s => new SubjectGradeResponseDto(s.Id, s.Name, s.Mark)).ToArray()
        );
    }

    public async Task<PerformanceDto?> GetPerformanceAsync(Guid userId, CancellationToken ct = default)
    {
        var studentProfile = await _dbContext.StudentProfiles
            .AsNoTracking()
            .FirstOrDefaultAsync(sp => sp.UserId == userId, ct);

        if (studentProfile == null || studentProfile.ExternalStudentId == null)
        {
            _logger.LogWarning("Student profile or diary link not found for user {UserId}", userId);
            return null;
        }

        return await _gradesProvider.GetPerformanceAsync(studentProfile.ExternalStudentId.Value, ct);
    }

    public async Task<AttestationDto?> GetAttestationAsync(Guid userId, CancellationToken ct = default)
    {
        var studentProfile = await _dbContext.StudentProfiles
            .AsNoTracking()
            .FirstOrDefaultAsync(sp => sp.UserId == userId, ct);

        if (studentProfile == null || studentProfile.ExternalStudentId == null)
        {
            _logger.LogWarning("Student profile or diary link not found for user {UserId}", userId);
            return null;
        }

        return await _gradesProvider.GetAttestationAsync(studentProfile.ExternalStudentId.Value, ct);
    }

    public async Task<StudyHoursDto?> GetStudyHoursAsync(Guid userId, CancellationToken ct = default)
    {
        var studentId = await _dbContext.StudentProfiles
            .Where(sp => sp.UserId == userId)
            .Select(sp => sp.ExternalStudentId)
            .FirstOrDefaultAsync(ct);
        if (studentId is not > 0) return null;

        var performance = await _gradesProvider.GetPerformanceAsync(studentId.Value, ct)
            ?? throw new HttpRequestException("Дневник не вернул текущие дисциплины.");
        var now = DateTime.UtcNow.AddHours(3);
        var (start, end) = StudyHoursCalculator.Semester(now);
        if (performance.Subjects.Length == 0) return new(DateOnly.FromDateTime(start), DateOnly.FromDateTime(end), []);

        var plan = await _gradesProvider.GetCurriculumAsync(studentId.Value, ct);
        var days = await _scheduleProvider.GetScheduleAsync(studentId.Value, start, end, ct);
        return StudyHoursCalculator.Calculate(performance.Subjects, plan, days, now);
    }

    public async Task<GradesRefreshResult?> RefreshGradesAsync(Guid userId, CancellationToken ct = default)
    {
        var studentProfile = await _dbContext.StudentProfiles
            .FirstOrDefaultAsync(sp => sp.UserId == userId, ct);

        if (studentProfile == null || studentProfile.ExternalStudentId == null)
        {
            _logger.LogWarning("Student profile or diary link not found for user {UserId}", userId);
            return null;
        }

        try
        {
            var subjects = await _gradesProvider.GetDashboardAsync(studentProfile.ExternalStudentId.Value, ct);
            if (subjects == null || subjects.Length == 0)
            {
                studentProfile.AverageMark = null;
                studentProfile.GradesCachedAt = DateTime.UtcNow;
                studentProfile.UpdatedAt = DateTime.UtcNow;
                await _dbContext.SaveChangesAsync(ct);
                return new GradesRefreshResult(true, null, null);
            }

            var average = Math.Round(subjects.Average(s => s.Mark), 2);
            studentProfile.AverageMark = (decimal)average;
            studentProfile.GradesCachedAt = DateTime.UtcNow;
            studentProfile.UpdatedAt = DateTime.UtcNow;
            await _dbContext.SaveChangesAsync(ct);

            return new GradesRefreshResult(true, null, (decimal)average);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to refresh grades cache for user {UserId}", userId);
            return new GradesRefreshResult(false, "Не удалось получить данные из дневника (возможно, сессия истекла)");
        }
    }
}
