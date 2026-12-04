namespace CollegePortal.Domain.Entities;

/// <summary>A single dropped chip in a Connect Four match.</summary>
public class Connect4Move
{
    public Guid Id { get; set; }

    public Guid GameId { get; set; }
    public Connect4Game Game { get; set; } = null!;

    /// <summary>1-based sequence number inside the match.</summary>
    public int Number { get; set; }

    /// <summary>Seat that made the move: 1 or 2.</summary>
    public int Player { get; set; }

    /// <summary>Column 0-6 (left to right).</summary>
    public int Column { get; set; }

    /// <summary>Landing row 0-5 (0 is the bottom row).</summary>
    public int Row { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
