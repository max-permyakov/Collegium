using CollegePortal.Application.DTOs;

namespace CollegePortal.Application.Services;

public interface IWord404Service
{
    // ─── Player ─────────────────────────────────────────────────

    /// <summary>Start a new round or resume an active round for the user and length.</summary>
    Task<Word404StateDto> StartOrResumeAsync(Guid userId, int length, CancellationToken ct = default);

    /// <summary>Submit a guess for a round.</summary>
    Task<Word404GuessResultDto> SubmitGuessAsync(Guid userId, Guid roundId, string guess, CancellationToken ct = default);

    /// <summary>Get leaderboard. length=0 means all lengths combined.</summary>
    Task<Word404LeaderboardDto> GetLeaderboardAsync(Guid userId, int length = 0, CancellationToken ct = default);

    // ─── Admin ──────────────────────────────────────────────────

    Task<Word404WordDto[]> ListWordsAsync(int? length = null, CancellationToken ct = default);

    Task<Word404WordDto?> CreateWordAsync(Guid adminUserId, CreateWord404WordDto dto, CancellationToken ct = default);

    Task<Word404WordDto?> UpdateWordAsync(Guid id, UpdateWord404WordDto dto, CancellationToken ct = default);

    Task<bool> DeleteWordAsync(Guid id, CancellationToken ct = default);

    Task<Word404AdminStatsDto> GetStatsAsync(CancellationToken ct = default);
}