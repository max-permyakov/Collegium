using System.Text.Json;
using CollegePortal.Application.DTOs;
using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure.Data;
using CollegePortal.Infrastructure.ExternalApis.Gosuslugi;
using CollegePortal.Infrastructure.ExternalApis.Schedule;
using CollegePortal.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CollegePortal.Tests;

public class TeacherReviewServiceTests : IAsyncLifetime
{
    private readonly CollegePortalDbContext _db = new(new DbContextOptionsBuilder<CollegePortalDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private readonly Guid _teacherId = Guid.NewGuid();
    private readonly Guid _authorId = Guid.NewGuid();
    private readonly Guid _otherAuthorId = Guid.NewGuid();
    private static readonly CancellationToken Ct = CancellationToken.None;

    public async Task InitializeAsync()
    {
        _db.CollegeTeachers.Add(new CollegeTeacher { Id = _teacherId, FullName = "Преподаватель" });
        _db.Users.AddRange(
            new ApplicationUser { Id = _authorId, DisplayName = "Anonymous Test Author" },
            new ApplicationUser { Id = _otherAuthorId, DisplayName = "Named Test Author" });
        await _db.SaveChangesAsync(Ct);
        _db.ChangeTracker.Clear();
    }

    public Task DisposeAsync() => _db.DisposeAsync().AsTask();

    [Fact]
    public async Task AnonymousReview_HidesAuthorInResponseAndCanBeManagedByOwnerOnly()
    {
        var service = new TeacherReviewService(_db);
        Assert.True(await service.SaveAsync(_teacherId, _authorId, 5, "Хорошо объясняет", true, Ct));
        await service.DeleteAsync(_teacherId, _otherAuthorId, Ct);

        var otherView = Assert.IsType<TeacherReviewsDto>(await service.GetAsync(_teacherId, _otherAuthorId, 1, Ct));
        Assert.Null(otherView.MyReview);
        var anonymous = Assert.Single(otherView.Items);
        Assert.True(anonymous.IsAnonymous);
        Assert.Null(anonymous.AuthorName);
        var payload = JsonSerializer.Serialize(otherView);
        Assert.DoesNotContain(_authorId.ToString(), payload);
        Assert.DoesNotContain("Anonymous Test Author", payload);

        var authorView = Assert.IsType<TeacherReviewsDto>(await service.GetAsync(_teacherId, _authorId, 1, Ct));
        Assert.Equal(anonymous.Id, authorView.MyReview?.Id);
        Assert.True(await service.SaveAsync(_teacherId, _authorId, 4, "Обновлённый отзыв", false, Ct));
        var publicView = Assert.IsType<TeacherReviewsDto>(await service.GetAsync(_teacherId, _otherAuthorId, 1, Ct));
        var named = Assert.Single(publicView.Items);
        Assert.False(named.IsAnonymous);
        Assert.Equal("Anonymous Test Author", named.AuthorName);
        Assert.Equal(4, named.Rating);
    }

    [Fact]
    public async Task TeacherCards_CountAnonymousRatingsAndUpdateAfterRemoval()
    {
        var service = new TeacherReviewService(_db);
        using var scheduleHttp = new HttpClient();
        using var staffHttp = new HttpClient();
        using var cache = new MemoryCache(new MemoryCacheOptions());
        var collegeInfo = new CollegeInfoService(_db,
            new ScheduleApiClient(scheduleHttp, Options.Create(new ScheduleApiOptions()), NullLogger<ScheduleApiClient>.Instance),
            new GosuslugiStaffClient(staffHttp, Options.Create(new GosuslugiOptions()), NullLogger<GosuslugiStaffClient>.Instance),
            cache, NullLogger<CollegeInfoService>.Instance);

        var teacher = Assert.Single(await collegeInfo.GetTeachersAsync(Ct));
        Assert.Null(teacher.Rating);
        Assert.Equal(0, teacher.ReviewCount);

        await Assert.ThrowsAsync<ArgumentException>(() => service.SaveAsync(_teacherId, _authorId, 6, "Отзыв", true, Ct));
        Assert.True(await service.SaveAsync(_teacherId, _authorId, 5, "Отличный урок", true, Ct));
        Assert.True(await service.SaveAsync(_teacherId, _otherAuthorId, 2, "Сложно понять", false, Ct));
        teacher = Assert.Single(await collegeInfo.GetTeachersAsync(Ct));
        Assert.Equal(3.5, teacher.Rating);
        Assert.Equal(2, teacher.ReviewCount);

        await service.DeleteAsync(_teacherId, _authorId, Ct);
        teacher = Assert.Single(await collegeInfo.GetTeachersAsync(Ct));
        Assert.Equal(2, teacher.Rating);
        Assert.Equal(1, teacher.ReviewCount);
    }
}
