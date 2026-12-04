using CollegePortal.Domain.Enums;

namespace CollegePortal.Domain.Entities;

/// <summary>
/// One Connect Four match. The board is a 42-character string (6 rows ×
/// 7 columns, row 0 is the bottom row): '0' empty, '1' player one, '2'
/// player two. Moves keep the full history so clients can animate every chip.
/// </summary>
public class Connect4Game
{
    public Guid Id { get; set; }

    public Connect4Mode Mode { get; set; }

    public Connect4Status Status { get; set; } = Connect4Status.Waiting;

    /// <summary>Creator of the match; always a real user.</summary>
    public Guid Player1Id { get; set; }
    public ApplicationUser Player1 { get; set; } = null!;

    /// <summary>Second player; null while the match is waiting and for bot games.</summary>
    public Guid? Player2Id { get; set; }
    public ApplicationUser? Player2 { get; set; }

    /// <summary>True when player two is the built-in bot instead of a real user.</summary>
    public bool IsBot { get; set; }

    public string Board { get; set; } = "000000000000000000000000000000000000000000";

    /// <summary>Seat that must move next: 1 or 2.</summary>
    public int CurrentTurn { get; set; } = 1;

    /// <summary>Winning seat (1 or 2); 0 when nobody has won yet.</summary>
    public int Winner { get; set; }

    /// <summary>True when the board is full and nobody connected four.</summary>
    public bool IsDraw { get; set; }

    /// <summary>Public code used by /games/connect4?invite=CODE links.</summary>
    public string? InviteCode { get; set; }

    /// <summary>Set for friend invitations so only that account may accept.</summary>
    public Guid? InvitedUserId { get; set; }
    public ApplicationUser? InvitedUser { get; set; }

    /// <summary>When set, this game is a rematch of the referenced finished game.</summary>
    public Guid? RematchOfGameId { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? StartedAt { get; set; }
    public DateTime? FinishedAt { get; set; }
    public DateTime? LastMoveAt { get; set; }

    /// <summary>Optimistic concurrency guard: two simultaneous moves cannot both win.</summary>
    public int Version { get; set; }

    public ICollection<Connect4Move> Moves { get; set; } = new List<Connect4Move>();
}
