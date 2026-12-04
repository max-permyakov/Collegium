using CollegePortal.Application.DTOs;

namespace CollegePortal.Application.Services;

/// <summary>
/// Server-authoritative Connect Four. The API never trusts the client for the
/// board, turn order, win detection or matchmaking: every request is validated
/// against the persisted game.
/// </summary>
public interface IConnect4Service
{
    /// <summary>Online counter, queue sizes and the game the user can resume.</summary>
    Task<Connect4LobbyDto> GetLobbyAsync(Guid userId, CancellationToken ct = default);

    /// <summary>Keeps the user in the online window while the lobby is open.</summary>
    Task TouchAsync(Guid userId, CancellationToken ct = default);

    /// <summary>Full state of one match; null when the match is missing or foreign.</summary>
    Task<Connect4GameStateDto?> GetStateAsync(Guid userId, Guid gameId, CancellationToken ct = default);

    /// <summary>Starts an immediate match against the server bot.</summary>
    Task<Connect4GameResult> CreateBotGameAsync(Guid userId, CancellationToken ct = default);

    /// <summary>Creates a challenge for a chat friend and notifies them.</summary>
    Task<Connect4GameResult> CreateFriendGameAsync(Guid userId, Guid friendId, CancellationToken ct = default);

    /// <summary>Creates an open match with a shareable invite code.</summary>
    Task<Connect4GameResult> CreateLinkGameAsync(Guid userId, CancellationToken ct = default);

    /// <summary>Joins the random queue or matches with a waiting user.</summary>
    Task<Connect4QueueStateDto> JoinQueueAsync(Guid userId, CancellationToken ct = default);

    /// <summary>Current queue state; consumes a matched entry exactly once.</summary>
    Task<Connect4QueueStateDto> GetQueueStateAsync(Guid userId, CancellationToken ct = default);

    Task<Connect4QueueStateDto> LeaveQueueAsync(Guid userId, CancellationToken ct = default);

    /// <summary>Accepts a friend or link invitation.</summary>
    Task<Connect4GameResult> JoinByCodeAsync(Guid userId, string code, CancellationToken ct = default);

    /// <summary>Drops a chip for the caller; the bot answers inside the same request.</summary>
    Task<Connect4GameResult> MakeMoveAsync(Guid userId, Guid gameId, int column, CancellationToken ct = default);

    /// <summary>Starts a new match against the same opponent / bot.</summary>
    Task<Connect4GameResult> CreateRematchAsync(Guid userId, Guid gameId, CancellationToken ct = default);

    /// <summary>Withdraws a waiting game or declines an invitation.</summary>
    Task<Connect4GameResult> CancelGameAsync(Guid userId, Guid gameId, CancellationToken ct = default);
}
