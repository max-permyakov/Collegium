using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure.Data;
using CollegePortal.Infrastructure.Services;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace CollegePortal.Tests;

// The subject ranking fans out to the diary for every participant. Those calls
// touch the database (stored cookie, re-login), so they must not share the
// request-scoped DbContext: EF Core rejects concurrent operations on one context.
public class RatingServiceTests : IDisposable
{
    private const string SubjectName = "Элементы высшей математики";
    private const int ParticipantCount = 8;

    private readonly ServiceProvider _provider;
    private readonly IServiceScope _scope;
    private readonly CollegePortalDbContext _dbContext;
    private readonly Guid _currentUserId;
    private readonly Guid _studyGroupId;

    public RatingServiceTests()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddEntityFrameworkInMemoryDatabase();
        services.AddDbContext<CollegePortalDbContext>(options =>
            options.UseInMemoryDatabase(Guid.NewGuid().ToString()));
        services.AddScoped<FakeDiaryApiClient>();
        services.AddScoped<IDiaryApiClient>(sp => sp.GetRequiredService<FakeDiaryApiClient>());
        services.AddScoped<IGradesProvider>(sp => sp.GetRequiredService<FakeDiaryApiClient>());

        _provider = services.BuildServiceProvider();
        _scope = _provider.CreateScope();
        _dbContext = _scope.ServiceProvider.GetRequiredService<CollegePortalDbContext>();

        _studyGroupId = Guid.NewGuid();
        _currentUserId = Guid.NewGuid();
        SeedGroup();
    }

    public void Dispose()
    {
        _scope.Dispose();
        _provider.Dispose();
        _dbContext.Dispose();
    }

    [Fact]
    public async Task GetGroupRating_WithSubject_ReturnsEveryParticipant()
    {
        var gradesProvider = _scope.ServiceProvider.GetRequiredService<IGradesProvider>();
        var scopeFactory = _scope.ServiceProvider.GetRequiredService<IServiceScopeFactory>();
        var service = new RatingService(
            _dbContext,
            gradesProvider,
            scopeFactory,
            NullLogger<RatingService>.Instance);

        var rating = await service.GetGroupRatingAsync(_currentUserId, SubjectName);

        rating.Should().NotBeNull();
        rating!.Subject.Should().Be(SubjectName);
        rating.Entries.Should().HaveCount(ParticipantCount);
        rating.Entries.Should().OnlyContain(e => e.AverageMark > 0);
        rating.Entries.Single(e => e.IsCurrentUser).UserId.Should().Be(_currentUserId);
    }

    private void SeedGroup()
    {
        var group = new StudyGroup
        {
            Id = _studyGroupId,
            Name = "ИС-31",
            Course = 3,
            AcademicYear = "2026/2027"
        };
        _dbContext.StudyGroups.Add(group);

        for (var i = 0; i < ParticipantCount; i++)
        {
            var userId = i == 0 ? _currentUserId : Guid.NewGuid();
            _dbContext.Users.Add(new ApplicationUser
            {
                Id = userId,
                UserName = $"student{i}",
                Email = $"student{i}@example.com",
                DisplayName = $"Студент {i}",
                Role = "Student"
            });
            _dbContext.StudentProfiles.Add(new StudentProfile
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                StudyGroupId = _studyGroupId,
                ExternalStudentId = 1000 + i,
                RatingOptIn = true,
                AverageMark = 4.5m
            });
        }

        _dbContext.SaveChanges();
    }

    // Mimics the real client: every diary call uses the scoped DbContext, and the
    // delay makes the parallel fan-out overlap so a shared context would throw.
    private sealed class FakeDiaryApiClient : IDiaryApiClient
    {
        private readonly CollegePortalDbContext _db;

        public FakeDiaryApiClient(CollegePortalDbContext db)
        {
            _db = db;
        }

        public async Task<SubjectGradeDto[]> GetDashboardAsync(int studentId, CancellationToken ct = default)
        {
            await _db.StudentProfiles.CountAsync(ct);
            return new[] { new SubjectGradeDto(1, SubjectName, 4.5) };
        }

        public async Task<SubjectGradeDto[]> GetDashboardForUserAsync(Guid userId, int studentId, CancellationToken ct = default)
        {
            await Task.Delay(25, ct);
            await _db.StudentProfiles.CountAsync(ct);
            return new[] { new SubjectGradeDto(1, $"  {SubjectName}  ", 4.0 + studentId % 2) };
        }

        public Task<PerformanceDto?> GetPerformanceAsync(int studentId, CancellationToken ct = default) =>
            Task.FromResult<PerformanceDto?>(null);

        public Task<CurriculumSubjectDto[]> GetCurriculumAsync(int studentId, CancellationToken ct = default) => throw new NotSupportedException();

        public Task<AttestationDto> GetAttestationAsync(int studentId, CancellationToken ct = default) =>
            Task.FromResult(new AttestationDto(Array.Empty<AttestationAcademicYearDto>(), Array.Empty<AttestationSubjectDto>()));

        public Task<ScheduleDayDto[]> GetScheduleAsync(int studentId, DateTime startDate, DateTime endDate, CancellationToken ct = default) =>
            Task.FromResult(Array.Empty<ScheduleDayDto>());

        public Task<ScheduleDayDto?> GetScheduleForDayAsync(int studentId, DateTime date, CancellationToken ct = default) =>
            Task.FromResult<ScheduleDayDto?>(null);

        public Task<DiaryLoginResult?> LoginAsync(string login, string password, CancellationToken ct = default) =>
            Task.FromResult<DiaryLoginResult?>(null);

        public Task<DiaryLoginResult?> LoginWithPrecomputedHashAsync(string login, string passwordHash, CancellationToken ct = default) =>
            Task.FromResult<DiaryLoginResult?>(null);

        public Task<bool> ReloginAsync(string login, string passwordHash, CancellationToken ct = default) =>
            Task.FromResult(false);

        public Task<AccountSettingsDto?> GetAccountSettingsAsync(CancellationToken ct = default) =>
            Task.FromResult<AccountSettingsDto?>(null);

        public Task<AccountSettingsDto?> GetAccountSettingsWithCookiesAsync(string cookieData, CancellationToken ct = default) =>
            Task.FromResult<AccountSettingsDto?>(null);
    }
}
