using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using CollegePortal.Application.DTOs;
using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure.Data;
using CollegePortal.Infrastructure.Services;
using FluentAssertions;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace CollegePortal.Tests;

// Unit tests for the refresh-token session flow (AuthService.RefreshSessionAsync
// and friends) against the in-memory provider; no external diary API involved.
public class RefreshTokenTests : IDisposable
{
    private readonly ServiceProvider _provider;
    private readonly IServiceScope _scope;
    private readonly CollegePortalDbContext _dbContext;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly AuthService _authService;

    public RefreshTokenTests()
    {
        var databaseName = Guid.NewGuid().ToString();

        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Key"] = new string('k', 64),
                ["Jwt:Issuer"] = "CollegePortal",
                ["Jwt:Audience"] = "CollegePortalClient",
                ["Auth:AccessTokenMinutes"] = "15",
                ["Auth:RefreshTokenDays"] = "30"
            })
            .Build();

        var httpContextAccessor = new HttpContextAccessor();

        var services = new ServiceCollection();
        services.AddLogging();
        var postgres = Environment.GetEnvironmentVariable("COLLEGIUM_TEST_POSTGRES");
        services.AddDbContext<CollegePortalDbContext>(options => {
            if (string.IsNullOrEmpty(postgres)) options.UseInMemoryDatabase(databaseName);
            else options.UseNpgsql(postgres);
        });
        services.AddIdentity<ApplicationUser, IdentityRole<Guid>>()
            .AddEntityFrameworkStores<CollegePortalDbContext>()
            .AddDefaultTokenProviders();
        services.AddSingleton<IHttpContextAccessor>(httpContextAccessor);
        services.AddSingleton<IConfiguration>(configuration);
        services.AddSingleton<IDataProtectionProvider, StubDataProtectionProvider>();
        services.AddScoped(sp => new AuthService(
            sp.GetRequiredService<UserManager<ApplicationUser>>(),
            sp.GetRequiredService<SignInManager<ApplicationUser>>(),
            sp.GetRequiredService<CollegePortalDbContext>(),
            configuration,
            null!,
            null!,
            null!,
            null!,
            sp.GetRequiredService<IDataProtectionProvider>(),
            NullLogger<AuthService>.Instance));

        _provider = services.BuildServiceProvider();
        // SignInManager.SignOutAsync requires an HttpContext with request services.
        httpContextAccessor.HttpContext = new DefaultHttpContext { RequestServices = _provider };
        _scope = _provider.CreateScope();
        _dbContext = _scope.ServiceProvider.GetRequiredService<CollegePortalDbContext>();
        if (!string.IsNullOrEmpty(postgres)) _dbContext.Database.Migrate();
        _userManager = _scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        _authService = _scope.ServiceProvider.GetRequiredService<AuthService>();
    }

    public void Dispose()
    {
        _scope.Dispose();
        _provider.Dispose();
        _dbContext.Dispose();
    }

    [Fact]
    public async Task Refresh_WithValidToken_RotatesTokenAndReturnsNewPair()
    {
        var (user, rawToken) = await SeedSessionAsync();

        var result = await _authService.RefreshSessionAsync(rawToken);

        result.Should().NotBeNull();
        result!.User.Id.Should().Be(user.Id);
        result.AccessToken.Should().NotBeNullOrEmpty();
        result.RefreshToken.Should().NotBeNullOrEmpty();
        result.RefreshToken.Should().NotBe(rawToken);

        var oldRow = await _dbContext.RefreshTokens.AsNoTracking().SingleAsync(t => t.TokenHash == Hash(rawToken));
        oldRow.RevokedAt.Should().NotBeNull("the presented token must be revoked on rotation");

        var newRow = await _dbContext.RefreshTokens.SingleAsync(t => t.TokenHash == Hash(result.RefreshToken));
        newRow.RevokedAt.Should().BeNull();
        newRow.UserId.Should().Be(user.Id);
        newRow.ExpiresAt.Should().BeAfter(DateTime.UtcNow.AddDays(29));
    }

    [Fact]
    public async Task Refresh_WithRotatedToken_Succeeds_SlidingSession()
    {
        var (_, rawToken) = await SeedSessionAsync();

        var first = await _authService.RefreshSessionAsync(rawToken);
        first.Should().NotBeNull();

        var second = await _authService.RefreshSessionAsync(first!.RefreshToken);

        second.Should().NotBeNull();
        second!.RefreshToken.Should().NotBe(first.RefreshToken);
    }

    [Fact]
    public async Task Refresh_AccessTokenContainsUserAndStampClaims()
    {
        var (user, rawToken) = await SeedSessionAsync();

        var result = await _authService.RefreshSessionAsync(rawToken);

        result.Should().NotBeNull();

        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(result!.AccessToken);
        jwt.Claims.First(c => c.Type == ClaimTypes.NameIdentifier).Value.Should().Be(user.Id.ToString());
        jwt.Claims.First(c => c.Type == "sstamp").Value.Should().Be(user.SecurityStamp);
        jwt.ValidTo.Should().BeAfter(DateTime.UtcNow.AddMinutes(14));
    }

    [Fact]
    public async Task Refresh_WithUnknownToken_ReturnsNull()
    {
        await SeedSessionAsync();

        var result = await _authService.RefreshSessionAsync(GenerateRawToken());

        result.Should().BeNull();
    }

    [Fact]
    public async Task Refresh_WithRevokedToken_ReturnsNull()
    {
        var (user, rawToken) = await SeedSessionAsync();
        await _authService.LogoutAsync(rawToken);

        var result = await _authService.RefreshSessionAsync(rawToken);

        result.Should().BeNull();
    }

    [Fact]
    public async Task Refresh_WithExpiredToken_ReturnsNull()
    {
        var (user, _) = await SeedSessionAsync();
        var expiredRaw = GenerateRawToken();
        _dbContext.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = Hash(expiredRaw),
            CreatedAt = DateTime.UtcNow.AddDays(-31),
            ExpiresAt = DateTime.UtcNow.AddMinutes(-1)
        });
        await _dbContext.SaveChangesAsync();

        var result = await _authService.RefreshSessionAsync(expiredRaw);

        result.Should().BeNull();
    }

    [Fact]
    public async Task Refresh_WithDisabledUser_ReturnsNullAndRevokesToken()
    {
        var (user, rawToken) = await SeedSessionAsync(isActive: false);

        var result = await _authService.RefreshSessionAsync(rawToken);

        result.Should().BeNull();
        var row = await _dbContext.RefreshTokens.SingleAsync(t => t.TokenHash == Hash(rawToken));
        row.RevokedAt.Should().NotBeNull("a dangling credential of a disabled account must be revoked");
    }

    [Fact]
    public async Task Logout_RevokesOnlyPresentedToken_OtherSessionsSurvive()
    {
        var (user, rawTokenA) = await SeedSessionAsync();
        var rawTokenB = GenerateRawToken();
        _dbContext.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = Hash(rawTokenB),
            CreatedAt = DateTime.UtcNow,
            ExpiresAt = DateTime.UtcNow.AddDays(30)
        });
        await _dbContext.SaveChangesAsync();

        await _authService.LogoutAsync(rawTokenA);

        var rowA = await _dbContext.RefreshTokens.SingleAsync(t => t.TokenHash == Hash(rawTokenA));
        var rowB = await _dbContext.RefreshTokens.SingleAsync(t => t.TokenHash == Hash(rawTokenB));
        rowA.RevokedAt.Should().NotBeNull();
        rowB.RevokedAt.Should().BeNull("logging out of one device must not kill other sessions");
    }

    [Fact]
    public async Task RevokeAll_RevokesEverySessionOfTheUser()
    {
        var (user, rawTokenA) = await SeedSessionAsync();
        var rawTokenB = GenerateRawToken();
        _dbContext.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = Hash(rawTokenB),
            CreatedAt = DateTime.UtcNow,
            ExpiresAt = DateTime.UtcNow.AddDays(30)
        });
        await _dbContext.SaveChangesAsync();

        await _authService.RevokeAllRefreshTokensAsync(user.Id);

        var rows = await _dbContext.RefreshTokens.Where(t => t.UserId == user.Id).ToListAsync();
        rows.Should().HaveCount(2);
        rows.Should().OnlyContain(t => t.RevokedAt != null);
    }

    [PostgresFact]
    public async Task ParallelRefresh_OnlyOneSuccessorRemainsActive()
    {
        var (user, token) = await SeedSessionAsync();
        async Task<LoginResponseDto?> Rotate()
        {
            using var scope = _provider.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<AuthService>().RefreshSessionAsync(token);
        }
        var results = await Task.WhenAll(Rotate(), Rotate());
        Assert.Single(results, r => r != null);
        Assert.Equal(1, await _dbContext.RefreshTokens.CountAsync(t => t.UserId == user.Id && t.RevokedAt == null));
    }

    [PostgresFact]
    public async Task RankedReplay_ConcurrentSubmissionsKeepOneBest()
    {
        var (user, _) = await SeedSessionAsync();
        var protection = new EphemeralDataProtectionProvider();
        var game = new GameService(_dbContext, protection);
        var attempt = game.Start(user.Id, "escape", "physics")!;
        var frames = Enumerable.Range(1, 350).First(n => RunnerReplay.Score(attempt.Seed, new string('0', n)).HasValue);
        var run = new GameScoreSubmissionRequestDto("physics", attempt.Ticket, new string('0', frames));
        Assert.Null(await game.SubmitScoreAsync(user.Id, "escape", run));
        await Task.Delay(TimeSpan.FromSeconds(frames / 60d));
        async Task<GameScoreSubmissionDto?> Submit()
        {
            using var scope = _provider.CreateScope();
            return await new GameService(scope.ServiceProvider.GetRequiredService<CollegePortalDbContext>(), protection)
                .SubmitScoreAsync(user.Id, "escape", run);
        }
        var results = await Task.WhenAll(Submit(), Submit());
        Assert.All(results, result => Assert.Equal(RunnerReplay.Score(attempt.Seed, run.Inputs), result?.PersonalBest));
        Assert.Single(results, r => r!.IsPersonalBest);
    }

    [PostgresFact]
    public async Task SpaceCombatRanksVerifiedStudentsByTheirBestFinishedFlight()
    {
        var (first, _) = await SeedSessionAsync();
        var (second, _) = await SeedSessionAsync();
        var protection = new EphemeralDataProtectionProvider();
        var game = new GameService(_dbContext, protection);
        GameScoreSubmissionRequestDto Flight(Guid id, string inputs) => new("survival",
            protection.CreateProtector("Collegium.SpaceCombat.v1").Protect(System.Text.Json.JsonSerializer.Serialize(new
            {
                UserId = id, Mode = "survival", Seed = 41, StartedAt = DateTime.UtcNow.AddMinutes(-1)
            })), inputs);
        var low = Flight(first.Id, "w500,922:1");
        var high = Flight(first.Id, "w500,200:515,w450,1:1,144:515,358:819,282:210");
        // A ticket belongs to the account that bought it.
        Assert.Null(await game.SubmitScoreAsync(second.Id, "space-combat", high));
        Assert.Equal(50, (await game.SubmitScoreAsync(first.Id, "space-combat", high))?.Score);
        // A worse flight updates nothing but still reports the standing best.
        var downgrade = (await game.SubmitScoreAsync(first.Id, "space-combat", low))!;
        Assert.Equal(50, downgrade.PersonalBest);
        Assert.False(downgrade.IsPersonalBest);
        Assert.Equal(20, (await game.SubmitScoreAsync(second.Id, "space-combat", Flight(second.Id, low.Inputs)))?.Score);

        var firstRank = (await game.GetLeaderboardAsync(first.Id, "space-combat", "survival"))!.CurrentUserRank;
        var secondView = (await game.GetLeaderboardAsync(second.Id, "space-combat", "survival"))!;
        Assert.True(secondView.CurrentUserRank > firstRank, "a lower score must rank below the better flight");

        await game.SubmitScoreAsync(second.Id, "space-combat", Flight(second.Id, high.Inputs));
        secondView = (await game.GetLeaderboardAsync(second.Id, "space-combat", "survival"))!;
        // Equal scores share a place regardless of who reads the board.
        Assert.Equal(firstRank, secondView.CurrentUserRank);
        Assert.Equal(secondView.CurrentUserRank, Assert.Single(secondView.Entries, e => e.UserId == second.Id).Rank);
        Assert.True(Assert.Single(secondView.Entries, e => e.UserId == second.Id).IsCurrentUser);
    }

    // A diary link has nothing to do with a flight, so it must not hide a
    // student's result from the Space Combat board.
    [PostgresFact]
    public async Task SpaceCombatAdmitsStudentsWithoutADiaryLink()
    {
        var (user, _) = await SeedSessionAsync();
        var protection = new EphemeralDataProtectionProvider();
        var game = new GameService(_dbContext, protection);
        Assert.True(await game.CanRankAsync(user.Id, "space-combat"));
        // The runner's diary requirement lives in the HTTP policy, not here.
        Assert.True(await game.CanRankAsync(user.Id, "escape"));
        var flight = new GameScoreSubmissionRequestDto("survival",
            protection.CreateProtector("Collegium.SpaceCombat.v1").Protect(System.Text.Json.JsonSerializer.Serialize(new
            {
                UserId = user.Id, Mode = "survival", Seed = 41, StartedAt = DateTime.UtcNow.AddMinutes(-1)
            })), "w500,922:1");
        Assert.Equal(20, (await game.SubmitScoreAsync(user.Id, "space-combat", flight))?.Score);
        var board = (await game.GetLeaderboardAsync(user.Id, "space-combat", "survival"))!;
        var row = Assert.Single(board.Entries, e => e.UserId == user.Id);
        Assert.True(row.IsCurrentUser);
        Assert.Equal(20, row.Score);
        Assert.Equal(row.Rank, board.CurrentUserRank);
        Assert.True(board.TotalPlayers >= 1);
    }

    [PostgresFact]
    public async Task SpaceCombatRanksActiveAdminsAndHidesDisabledAccounts()
    {
        var (user, _) = await SeedSessionAsync();
        user.Role = "Admin";
        await _userManager.UpdateAsync(user);
        var protection = new EphemeralDataProtectionProvider();
        var game = new GameService(_dbContext, protection);
        Assert.True(await game.CanRankAsync(user.Id, "space-combat"));
        var flight = new GameScoreSubmissionRequestDto("survival",
            protection.CreateProtector("Collegium.SpaceCombat.v1").Protect(System.Text.Json.JsonSerializer.Serialize(new
            {
                UserId = user.Id, Mode = "survival", Seed = 41, StartedAt = DateTime.UtcNow.AddMinutes(-1),
                ReplayPrefix = SpaceCombatReplay.CurrentPrefix
            })), "v3,w500,877:1");
        Assert.Null(await game.SubmitScoreAsync(user.Id, "space-combat", flight with { Inputs = "w500,922:1" }));
        var saved = await game.SubmitScoreAsync(user.Id, "space-combat", flight);
        Assert.Equal(20, saved?.Score);
        var board = (await game.GetLeaderboardAsync(user.Id, "space-combat", "survival"))!;
        var row = Assert.Single(board.Entries, e => e.IsCurrentUser);
        Assert.Equal(saved!.Rank, row.Rank);
        Assert.Equal(row.Rank, board.CurrentUserRank);
        user.IsActive = false;
        await _userManager.UpdateAsync(user);
        Assert.False(await game.CanRankAsync(user.Id, "space-combat"));
        Assert.Null(await game.SubmitScoreAsync(user.Id, "space-combat", flight));
        Assert.Null((await game.GetLeaderboardAsync(user.Id, "space-combat", "survival"))!.CurrentUserRank);
    }

    // Ties share a place, and a player outside the visible page still sees the
    // same rank as the server assigns to their row.
    [PostgresFact]
    public async Task SpaceCombatKeepsTiesAndPersonalRankConsistent()
    {
        var (first, _) = await SeedSessionAsync();
        var (second, _) = await SeedSessionAsync();
        var protection = new EphemeralDataProtectionProvider();
        var game = new GameService(_dbContext, protection);
        GameScoreSubmissionRequestDto Flight(Guid id) => new("survival",
            protection.CreateProtector("Collegium.SpaceCombat.v1").Protect(System.Text.Json.JsonSerializer.Serialize(new
            {
                UserId = id, Mode = "survival", Seed = 41, StartedAt = DateTime.UtcNow.AddMinutes(-1)
            })), "w500,922:1");
        Assert.Equal(20, (await game.SubmitScoreAsync(first.Id, "space-combat", Flight(first.Id)))?.Score);
        Assert.Equal(20, (await game.SubmitScoreAsync(second.Id, "space-combat", Flight(second.Id)))?.Score);
        // A shared test database can already hold other rows, so each player's
        // rank is read from their own view instead of assuming top-20 membership.
        var firstView = (await game.GetLeaderboardAsync(first.Id, "space-combat", "survival"))!;
        var secondView = (await game.GetLeaderboardAsync(second.Id, "space-combat", "survival"))!;
        Assert.Equal(20, firstView.CurrentUserBest);
        Assert.Equal(20, secondView.CurrentUserBest);
        Assert.Equal(firstView.CurrentUserRank, secondView.CurrentUserRank);
        Assert.Equal(secondView.CurrentUserRank, Assert.Single(secondView.Entries, e => e.UserId == second.Id).Rank);
        Assert.True(Assert.Single(secondView.Entries, e => e.UserId == second.Id).IsCurrentUser);
    }

    private sealed class PostgresFactAttribute : FactAttribute
    {
        public PostgresFactAttribute()
        {
            if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("COLLEGIUM_TEST_POSTGRES")))
                Skip = "Requires a disposable PostgreSQL test database.";
        }
    }

    private async Task<(ApplicationUser User, string RawToken)> SeedSessionAsync(bool isActive = true)
    {
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = $"user{Guid.NewGuid():N}"[..24],
            Email = $"user{Guid.NewGuid():N}@test.local",
            DisplayName = "Test User",
            Role = "Student",
            IsActive = isActive,
            EmailConfirmed = true
        };

        var createResult = await _userManager.CreateAsync(user, "Password1!");
        createResult.Succeeded.Should().BeTrue(
            string.Join("; ", createResult.Errors.Select(e => e.Description)));

        // Reload to pick up the generated SecurityStamp.
        user = await _userManager.FindByIdAsync(user.Id.ToString()) ?? user;

        var rawToken = GenerateRawToken();
        _dbContext.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = Hash(rawToken),
            CreatedAt = DateTime.UtcNow,
            ExpiresAt = DateTime.UtcNow.AddDays(30)
        });
        await _dbContext.SaveChangesAsync();

        return (user, rawToken);
    }

    private static string GenerateRawToken()
    {
        var bytes = new byte[64];
        RandomNumberGenerator.Fill(bytes);
        return Convert.ToBase64String(bytes);
    }

    // Mirrors AuthService.HashRefreshToken (SHA-256 as uppercase hex).
    private static string Hash(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private sealed class StubDataProtectionProvider : IDataProtectionProvider
    {
        public IDataProtector CreateProtector(string purpose) => new StubDataProtector();
    }

    private sealed class StubDataProtector : IDataProtector
    {
        public byte[] Protect(byte[] plaintext) => plaintext;
        public byte[] Unprotect(byte[] protectedData) => protectedData;
        public IEnumerable<string> GetAllPurposes() => [];
        public IDataProtector CreateProtector(string purpose) => this;
    }
}
