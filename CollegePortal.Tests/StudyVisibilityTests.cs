using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using Microsoft.Extensions.Caching.Memory;
using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure.Data;
using CollegePortal.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace CollegePortal.Tests;

public class StudyVisibilityTests
{
    [Fact]
    public async Task AssignmentDetailChecksViewersGroupAndNewsDetailChecksPublication()
    {
        using var db = new CollegePortalDbContext(new DbContextOptionsBuilder<CollegePortalDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var author = new ApplicationUser { Id = Guid.NewGuid(), DisplayName = "Author" };
        var other = new ApplicationUser { Id = Guid.NewGuid(), DisplayName = "Other" };
        var group = new StudyGroup { Id = Guid.NewGuid(), Name = "IT" };
        var otherGroup = new StudyGroup { Id = Guid.NewGuid(), Name = "IT2" };
        var assignment = new Assignment { Id = Guid.NewGuid(), CreatedBy = author, StudyGroup = group };
        var post = new Announcement { Id = Guid.NewGuid(), Author = author, PublishedAt = DateTime.UtcNow.AddDays(-1) };
        db.AddRange(assignment, post,
            new StudentProfile { User = author, StudyGroup = group },
            new StudentProfile { User = other, StudyGroup = otherGroup });
        await db.SaveChangesAsync();
        var assignments = new AssignmentService(db, null!, NullLogger<AssignmentService>.Instance);
        Assert.NotNull(await assignments.GetByIdAsync(assignment.Id, author.Id));
        Assert.Null(await assignments.GetByIdAsync(assignment.Id, other.Id));
        var news = new AnnouncementService(db, null!, NullLogger<AnnouncementService>.Instance);
        Assert.Null(await news.GetByIdAsync(post.Id));
        post.IsPublished = true;
        await db.SaveChangesAsync();
        Assert.NotNull(await news.GetByIdAsync(post.Id));
        post.PublishedAt = DateTime.UtcNow.AddDays(1);
        await db.SaveChangesAsync();
        Assert.Null(await news.GetByIdAsync(post.Id));
    }
    [Fact]
    public async Task DiaryOutagePreservesAverageAndCombinesSavedWeekWithNewCollegeDay()
    {
        using var db = new CollegePortalDbContext(new DbContextOptionsBuilder<CollegePortalDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        using var cache = new MemoryCache(new MemoryCacheOptions());
        var monday = new DateTime(2026, 11, 30, 0, 0, 0, DateTimeKind.Utc);
        var group = new StudyGroup { Id = Guid.NewGuid(), Name = "IT" };
        var user = new ApplicationUser { Id = Guid.NewGuid(), DisplayName = "Student" };
        var profile = new StudentProfile { User = user, StudyGroup = group, ExternalStudentId = 1, AverageMark = 4.5m };
        db.Add(profile);
        await db.SaveChangesAsync();
        var provider = new DiaryStub();
        var schedule = new ScheduleService(provider, db, NullLogger<ScheduleService>.Instance, cache);
        var fresh = await schedule.GetScheduleForWeekAsync(user.Id, monday);
        Assert.False(fresh!.DiaryUnavailable);
        db.Add(new KkepikSchedule { Id = Guid.NewGuid(), GroupName = group.Name, Date = monday.AddDays(1),
            ScheduleLinesJson = """["1 пара Linux"]""" });
        await db.SaveChangesAsync();
        provider.Offline = true;
        var week = await schedule.GetScheduleForWeekAsync(user.Id, monday);
        Assert.True(week!.DiaryUnavailable);
        Assert.Equal(fresh.DiaryUpdatedAt, week.DiaryUpdatedAt);
        Assert.Equal(new[] { "diary", "kkepik" }, week.Days.Select(d => d.Source));
        var grades = new GradesService(provider, provider, db, NullLogger<GradesService>.Instance);
        await grades.RefreshGradesAsync(user.Id);
        Assert.Equal(4.5m, profile.AverageMark);
        Assert.Null(profile.GradesCachedAt);
    }

    private sealed class DiaryStub : IScheduleProvider, IGradesProvider
    {
        public bool Offline { get; set; }
        public Task<ScheduleDayDto[]> GetScheduleAsync(int studentId, DateTime startDate, DateTime endDate, CancellationToken ct = default)
            => Offline ? throw new HttpRequestException() : Task.FromResult<ScheduleDayDto[]>([new(startDate, true, false, [])]);
        public Task<ScheduleDayDto?> GetScheduleForDayAsync(int studentId, DateTime date, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<SubjectGradeDto[]> GetDashboardAsync(int studentId, CancellationToken ct = default) => throw new HttpRequestException();
        public Task<PerformanceDto?> GetPerformanceAsync(int studentId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<AttestationDto> GetAttestationAsync(int studentId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<CurriculumSubjectDto[]> GetCurriculumAsync(int studentId, CancellationToken ct = default) => throw new NotSupportedException();
    }
}
