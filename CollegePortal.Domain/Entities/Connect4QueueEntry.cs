namespace CollegePortal.Domain.Entities;

/// <summary>
/// A user waiting for a random Connect Four opponent. When two entries meet,
/// both are stamped with the created match id: the waiting user learns the
/// result on the next poll and the joining user receives it immediately.
/// </summary>
public class Connect4QueueEntry
{
    public Guid UserId { get; set; }
    public ApplicationUser User { get; set; } = null!;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>Match created for this entry; null while still searching.</summary>
    public Guid? MatchedGameId { get; set; }
    public DateTime? MatchedAt { get; set; }

    /// <summary>Optimistic guard so one waiting entry cannot be matched twice.</summary>
    public int Version { get; set; }
}
