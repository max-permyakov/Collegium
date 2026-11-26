namespace CollegePortal.Domain.Entities;

public class Word404Round
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid WordId { get; set; }

    public int Length { get; set; }
    public int Attempts { get; set; }

    public bool IsSolved { get; set; }
    public bool IsFailed { get; set; }

    public DateTime StartedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }

    public ApplicationUser User { get; set; } = null!;
    public Word404Word Word { get; set; } = null!;
    public ICollection<Word404Guess> Guesses { get; set; } = new List<Word404Guess>();
}