namespace CollegePortal.Application.DTOs;

// ─── Board and players ──────────────────────────────────────────

/// <summary>
/// A player card shown around the board. Bot games have no second user id and
/// set <see cref="IsBot"/> so the client can draw the built-in opponent.
/// </summary>
public record Connect4PlayerDto(
    Guid? UserId,
    string DisplayName,
    bool HasAvatar,
    bool IsBot,
    string? NicknameColor = null);

public record Connect4MoveDto(
    int Number,
    int Player,
    int Column,
    int Row);

/// <summary>
/// Complete server-authoritative match state. The board is a 42-character
/// string (row 0 is the bottom row), but the move list is what the client
/// animates: every newly observed move becomes one falling KepkaCoin.
/// </summary>
public record Connect4GameStateDto(
    Guid Id,
    string Mode,
    string Status,
    string Board,
    int CurrentTurn,
    int Winner,
    bool IsDraw,
    int MySeat,
    Connect4PlayerDto Player1,
    Connect4PlayerDto? Player2,
    Connect4MoveDto[] Moves,
    int[] WinningCells,
    string? InviteCode,
    Guid? RematchGameId,
    bool CanPlayAgain,
    DateTime CreatedAt,
    DateTime? StartedAt,
    DateTime? FinishedAt);

/// <summary>Result envelope with a stable machine-readable error code.</summary>
public record Connect4GameResult(Connect4GameStateDto? Game, string? Error = null)
{
    public static Connect4GameResult Ok(Connect4GameStateDto game) => new(game);
    public static Connect4GameResult Fail(string error) => new(null, error);
}

// ─── Lobby and matchmaking ──────────────────────────────────────

public record Connect4LobbyDto(
    int OnlineCount,
    int SearchingCount,
    int ActiveGamesCount,
    bool Searching,
    Guid? QueueGameId,
    DateTime? QueueSince,
    Guid? ActiveGameId);

public record Connect4QueueStateDto(
    bool Searching,
    Guid? GameId,
    DateTime? Since);

// ─── Request bodies ─────────────────────────────────────────────

public record Connect4FriendInviteRequestDto(Guid FriendId);

public record Connect4JoinRequestDto(string Code);

public record Connect4MoveRequestDto(int Column);
