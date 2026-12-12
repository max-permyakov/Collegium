using Microsoft.AspNetCore.DataProtection;
using System.Security.Cryptography;
using System.Text.Json;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace CollegePortal.Infrastructure.Services;

public class GameService : IGameService
{
    private readonly IDataProtector _tickets;
    private readonly IDataProtector _spaceTickets;
    private const int LeaderboardSize = 20;

    // Allowed game ids with their game-level modes. Scores and leaderboards
    // are scoped by this pair so new games and modes can be added here only.
    private static readonly IReadOnlyDictionary<string, string[]> Games =
        new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
        {
            ["escape"] = new[] { "physics", "1c" },
            ["space-combat"] = new[] { "survival" },
        };

    private readonly CollegePortalDbContext _dbContext;

    public GameService(CollegePortalDbContext dbContext, IDataProtectionProvider protection)
    {
        _dbContext = dbContext;
        _tickets = protection.CreateProtector("Collegium.Runner.v1");
        _spaceTickets = protection.CreateProtector("Collegium.SpaceCombat.v1");
    }

    public async Task<GameLeaderboardDto?> GetLeaderboardAsync(Guid userId, string gameId, string mode, CancellationToken ct = default)
    {
        if (!IsKnownMode(gameId, mode)) return null;

        return await GetLeaderboardInternalAsync(userId, gameId.ToLowerInvariant(), mode.ToLowerInvariant(), ct);
    }

    public async Task<bool> CanRankAsync(Guid userId, string gameId, CancellationToken ct = default)
    {
        if (!Games.ContainsKey(gameId)) return false;

        // Space Combat ranks every active student. A diary link has nothing to
        // do with a flight, and requiring it hid nearly every result from the
        // board. The runner keeps its diary requirement, enforced by the
        // GameParticipant policy on the HTTP surface.
        if (!gameId.Equals("space-combat", StringComparison.OrdinalIgnoreCase)) return true;
        return await IsRankedStudentAsync(userId, ct);
    }

    private async Task<GameLeaderboardDto> GetLeaderboardInternalAsync(Guid userId, string gameId, string mode, CancellationToken ct)
    {
        var scores = RankedScores(gameId, mode);

        // Every score above the cut-off is necessarily in the visible page, so a
        // dense rank can be assigned while reading the ordered page alone.
        var top = await scores
            .OrderByDescending(s => s.Score)
            .ThenBy(s => s.BestAt).ThenBy(s => s.UserId)
            .Take(LeaderboardSize)
            .Select(s => new { s.UserId, s.User.DisplayName, s.User.NicknameColor, s.Score, s.BestAt })
            .ToListAsync(ct);

        int totalPlayers = await scores.CountAsync(ct);
        var entries = new List<GameLeaderboardEntryDto>(top.Count + 1);
        foreach (var row in top)
        {
            int rank = 1 + entries.Count(e => e.Score > row.Score);
            entries.Add(new GameLeaderboardEntryDto(
                row.UserId,
                DisplayNameOf(row.DisplayName),
                row.Score,
                rank,
                row.UserId == userId,
                row.BestAt,
                row.NicknameColor));
        }

        int? currentUserRank = null;
        int? currentUserBest = null;

        var own = await scores.Where(s => s.UserId == userId)
            .Select(s => new { s.Score, s.BestAt, s.User.NicknameColor, s.User.DisplayName })
            .FirstOrDefaultAsync(ct);
        if (own != null)
        {
            currentUserBest = own.Score;
            currentUserRank = 1 + await scores.CountAsync(s => s.Score > own.Score, ct);

            // Keep the player in the table even when they are outside the top 20.
            if (entries.All(e => e.UserId != userId))
            {
                entries.Add(new GameLeaderboardEntryDto(
                    userId,
                    DisplayNameOf(own.DisplayName),
                    own.Score,
                    currentUserRank.Value,
                    true,
                    own.BestAt,
                    own.NicknameColor));
            }
        }

        return new GameLeaderboardDto(gameId, mode, entries.ToArray(), currentUserRank, currentUserBest, totalPlayers);
    }

    // Space Combat ranks verified students only. A linked diary is not required:
    // otherwise everyone without one plays good flights that never reach the board.
    private IQueryable<GameScore> RankedScores(string gameId, string mode)
    {
        var scores = _dbContext.GameScores.AsNoTracking()
            .Where(s => s.GameId == gameId && s.Mode == mode);
        if (gameId == "space-combat")
            scores = scores.Where(s => s.Score > 0 && s.User.Role == "Student" && s.User.IsActive);
        return scores;
    }

    private static string DisplayNameOf(string? displayName) =>
        string.IsNullOrWhiteSpace(displayName) ? "Студент" : displayName;

    private sealed record Attempt(Guid UserId, string Mode, int Seed, DateTime StartedAt);

    public RunnerStartDto? Start(Guid userId, string gameId, string mode)
    {
        if (!IsKnownMode(gameId, mode)) return null;
        var attempt = new Attempt(userId, mode.ToLowerInvariant(), RandomNumberGenerator.GetInt32(int.MaxValue), DateTime.UtcNow);
        var protector = gameId.Equals("space-combat", StringComparison.OrdinalIgnoreCase) ? _spaceTickets : _tickets;
        return new(attempt.Seed, protector.Protect(JsonSerializer.Serialize(attempt)));
    }

    public async Task<GameScoreSubmissionDto?> SubmitScoreAsync(Guid userId, string gameId, GameScoreSubmissionRequestDto request, CancellationToken ct = default)
    {
        gameId = gameId.ToLowerInvariant();
        bool space = gameId == "space-combat";
        if (!IsKnownMode(gameId, request.Mode) || string.IsNullOrEmpty(request.Inputs) ||
            request.Inputs.Length > (space ? 3_200_000 : 18_000) ||
            request.Ticket is not { Length: > 0 and <= 2048 }) return null;
        Attempt? attempt;
        try { attempt = JsonSerializer.Deserialize<Attempt>((space ? _spaceTickets : _tickets).Unprotect(request.Ticket)); }
        catch (CryptographicException) { return null; }
        var mode = request.Mode.ToLowerInvariant();
        if (attempt == null || attempt.UserId != userId || attempt.Mode != mode) return null;
        var elapsed = DateTime.UtcNow - attempt.StartedAt;
        if (elapsed.TotalHours > (space ? 24 : 1) || elapsed < TimeSpan.Zero) return null;
        int frames = (int)(elapsed.TotalSeconds * 60) + 3;
        if (!space && request.Inputs.Length > frames) return null;
        if (!await CanRankAsync(userId, gameId, ct)) return null;
        var score = space ? SpaceCombatReplay.Score(attempt.Seed, request.Inputs, frames, ct)
                          : RunnerReplay.Score(attempt.Seed, request.Inputs, mode);
        if (!score.HasValue) return null;
        var changed = await _dbContext.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "GameScores" ("Id","GameId","Mode","UserId","Score","BestAt")
            VALUES ({Guid.NewGuid()},{gameId},{mode},{userId},{score.Value},{DateTime.UtcNow})
            ON CONFLICT ("GameId","Mode","UserId") DO UPDATE
            SET "Score" = EXCLUDED."Score", "BestAt" = EXCLUDED."BestAt"
            WHERE "GameScores"."Score" < EXCLUDED."Score"
            """, ct);
        var board = await GetLeaderboardInternalAsync(userId, gameId, mode, ct);
        return new(score.Value, board.CurrentUserBest ?? score.Value, changed > 0, board.CurrentUserRank);
    }

    private Task<bool> IsRankedStudentAsync(Guid userId, CancellationToken ct) =>
        _dbContext.Users.AsNoTracking()
            .AnyAsync(u => u.Id == userId && u.Role == "Student" && u.IsActive, ct);

    private static bool IsKnownMode(string gameId, string mode)
    {
        if (!Games.TryGetValue(gameId, out var modes)) return false;
        return modes.Contains(mode, StringComparer.OrdinalIgnoreCase);
    }
}
