namespace CollegePortal.Domain.Entities;

/// <summary>
/// A folder inside one department tab of the knowledge base. Files are
/// optionally assigned to a folder; deleting the folder moves its files back
/// to the department root instead of destroying them.
/// </summary>
public class KnowledgeFolder
{
    public Guid Id { get; set; }

    /// <summary>Department tab the folder belongs to, e.g. "ИСП".</summary>
    public string GroupKey { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    /// <summary>Optional note about what the folder contains.</summary>
    public string? Description { get; set; }

    public Guid CreatorId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ApplicationUser Creator { get; set; } = null!;
    public ICollection<KnowledgeFile> Files { get; set; } = new List<KnowledgeFile>();
}
