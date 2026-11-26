namespace CollegePortal.Domain.Entities;

public class Word404Guess
{
    public Guid Id { get; set; }
    public Guid RoundId { get; set; }

    /// <summary>1‑based index (1..MaxAttempts).</summary>
    public int Number { get; set; }

    /// <summary>The player's guessed word.</summary>
    public string Guess { get; set; } = string.Empty;

    /// <summary>Per‑letter result string: "2" = correct, "1" = present, "0" = absent.</summary>
    public string Marks { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public Word404Round Round { get; set; } = null!;
}