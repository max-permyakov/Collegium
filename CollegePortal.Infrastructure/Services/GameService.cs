using Microsoft.AspNetCore.DataProtection;
using System.Security.Cryptography;
using System.Text.Json;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace CollegePortal.Infrastructure.Services;

public class GameService : IGameService
{
    private readonly IDataProtector _tickets;
    private const int LeaderboardSize = 20;

    // Allowed game ids with their game-level modes. Scores and leaderboards
    // are scoped by this pair so new games and modes can be added here only.
    private static readonly IReadOnlyDictionary<string, string[]> Games =
        new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
        {
            ["escape"] = new[] { "physics", "1c" },
        };

    private readonly CollegePortalDbContext _dbContext;

    public GameService(CollegePortalDbContext dbContext, IDataProtectionProvider protection)
    {
        _dbContext = dbContext;
        _tickets = protection.CreateProtector("Collegium.Runner.v1");
    }

    public Task<GameLeaderboardDto?> GetLeaderboardAsync(Guid userId, string gameId, string mode, CancellationToken ct = default)
    {
        if (!IsKnownMode(gameId, mode)) return Task.FromResult<GameLeaderboardDto?>(null);

        return GetLeaderboardInternalAsync(userId, gameId.ToLowerInvariant(), mode.ToLowerInvariant(), ct);
    }

    private async Task<GameLeaderboardDto?> GetLeaderboardInternalAsync(Guid userId, string gameId, string mode, CancellationToken ct)
    {
        var entries = await _dbContext.GameScores
            .AsNoTracking()
            .Where(s => s.GameId == gameId && s.Mode == mode)
            .OrderByDescending(s => s.Score)
            .ThenBy(s => s.BestAt).ThenBy(s => s.UserId)
            .Take(LeaderboardSize)
            .Select(s => new { s.UserId, s.User.DisplayName, s.User.NicknameColor, s.Score, s.BestAt })
            .ToListAsync(ct);

        var leaderboardEntries = entries
            .Select((e, index) => new GameLeaderboardEntryDto(
                e.UserId,
                string.IsNullOrWhiteSpace(e.DisplayName) ? "Студент" : e.DisplayName,
                e.Score,
                entries.FindIndex(row => row.Score == e.Score) + 1,
                e.UserId == userId,
                e.BestAt,
                e.NicknameColor))
            .ToArray();

        int? currentUserRank = null;
        int? currentUserBest = null;

        var own = await _dbContext.GameScores
            .AsNoTracking()
            .Where(s => s.GameId == gameId && s.Mode == mode && s.UserId == userId)
            .Select(s => new { s.Score })
            .FirstOrDefaultAsync(ct);
        if (own != null)
        {
            currentUserBest = own.Score;
            var higherCount = await _dbContext.GameScores
                .AsNoTracking()
                .Where(s => s.GameId == gameId && s.Mode == mode && s.Score > own.Score)
                .CountAsync(ct);
            currentUserRank = higherCount + 1;
        }

        return new GameLeaderboardDto(gameId, mode, leaderboardEntries, currentUserRank, currentUserBest);
    }

    private sealed record Attempt(Guid UserId, string Mode, int Seed, DateTime StartedAt);

    public RunnerStartDto? Start(Guid userId, string gameId, string mode)
    {
        if (!IsKnownMode(gameId, mode)) return null;
        var attempt = new Attempt(userId, mode.ToLowerInvariant(), RandomNumberGenerator.GetInt32(int.MaxValue), DateTime.UtcNow);
        return new(attempt.Seed, _tickets.Protect(JsonSerializer.Serialize(attempt)));
    }

    public async Task<GameScoreSubmissionDto?> SubmitScoreAsync(Guid userId, string gameId, GameScoreSubmissionRequestDto request, CancellationToken ct = default)
    {
        if (!IsKnownMode(gameId, request.Mode) || request.Inputs is not { Length: > 0 and <= 18000 } ||
            request.Ticket is not { Length: > 0 and <= 2048 }) return null;
        Attempt? attempt;
        try { attempt = JsonSerializer.Deserialize<Attempt>(_tickets.Unprotect(request.Ticket)); }
        catch (CryptographicException) { return null; }
        var mode = request.Mode.ToLowerInvariant();
        if (attempt == null || attempt.UserId != userId || attempt.Mode != mode) return null;
        var elapsed = DateTime.UtcNow - attempt.StartedAt;
        if (elapsed.TotalHours > 1 || request.Inputs.Length > elapsed.TotalSeconds * 60 + 3) return null;
        var score = RunnerReplay.Score(attempt.Seed, request.Inputs, mode);
        if (!score.HasValue) return null;
        gameId = gameId.ToLowerInvariant();
        var changed = await _dbContext.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "GameScores" ("Id","GameId","Mode","UserId","Score","BestAt")
            VALUES ({Guid.NewGuid()},{gameId},{mode},{userId},{score.Value},{DateTime.UtcNow})
            ON CONFLICT ("GameId","Mode","UserId") DO UPDATE
            SET "Score" = EXCLUDED."Score", "BestAt" = EXCLUDED."BestAt"
            WHERE "GameScores"."Score" < EXCLUDED."Score"
            """, ct);
        var board = await GetLeaderboardInternalAsync(userId, gameId, mode, ct);
        return new(score.Value, board!.CurrentUserBest!.Value, changed > 0, board.CurrentUserRank);
    }

    private static bool IsKnownMode(string gameId, string mode)
    {
        if (!Games.TryGetValue(gameId, out var modes)) return false;
        return modes.Contains(mode, StringComparer.OrdinalIgnoreCase);
    }
}
