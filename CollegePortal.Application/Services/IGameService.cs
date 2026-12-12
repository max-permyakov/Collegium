using CollegePortal.Application.DTOs;

namespace CollegePortal.Application.Services;

public interface IGameService
{
    /// <summary>Returns null when the game/mode pair is unknown.</summary>
    Task<GameLeaderboardDto?> GetLeaderboardAsync(Guid userId, string gameId, string mode, CancellationToken ct = default);

    RunnerStartDto? Start(Guid userId, string gameId, string mode);

    /// <summary>Whether the player's finished runs are accepted on this game's leaderboard.</summary>
    Task<bool> CanRankAsync(Guid userId, string gameId, CancellationToken ct = default);

    /// <summary>Registers a finished run. Returns null when the game/mode pair is unknown.</summary>
    Task<GameScoreSubmissionDto?> SubmitScoreAsync(Guid userId, string gameId, GameScoreSubmissionRequestDto request, CancellationToken ct = default);
}
