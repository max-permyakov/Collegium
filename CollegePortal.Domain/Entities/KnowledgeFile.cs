using CollegePortal.Domain.Enums;

namespace CollegePortal.Domain.Entities;

/// <summary>
/// A shared file in the group knowledge base. Files are publicly readable by
/// every signed-in student; the uploader and admins may delete them. The
/// binary lives on disk under the knowledge storage root, never in the DB.
/// </summary>
public class KnowledgeFile
{
    public Guid Id { get; set; }

    /// <summary>Department tab the file belongs to, e.g. "ИСП", "ССА", "КСК".</summary>
    public string GroupKey { get; set; } = string.Empty;

    public KnowledgeFileCategory Category { get; set; }

    public string FileName { get; set; } = string.Empty;

    /// <summary>Optional note from the uploader: what the file covers.</summary>
    public string? Description { get; set; }

    /// <summary>Optional folder inside the department tab.</summary>
    public Guid? FolderId { get; set; }
    public KnowledgeFolder? Folder { get; set; }

    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }

    /// <summary>Server-generated relative path; never derived from user input.</summary>
    public string StorageKey { get; set; } = string.Empty;

    public Guid UploaderId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ApplicationUser Uploader { get; set; } = null!;
}
