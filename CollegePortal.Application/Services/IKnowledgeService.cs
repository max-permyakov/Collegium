using CollegePortal.Application.DTOs;
using CollegePortal.Domain.Enums;

namespace CollegePortal.Application.Services;

/// <summary>
/// Shared per-group knowledge base: practical works, reports and misc files.
/// Any signed-in user may upload; a 3 GB/day per-user allowance is enforced
/// server-side. Files are readable by all students.
/// </summary>
public interface IKnowledgeService
{
    Task<KnowledgeOverviewDto> GetOverviewAsync(Guid userId, CancellationToken ct = default);

    Task<KnowledgeFilesResponseDto> GetFilesAsync(
        Guid userId,
        bool isAdmin,
        string? groupKey,
        KnowledgeFileCategory? category,
        string? search,
        Guid? folderId,
        int page,
        int pageSize,
        CancellationToken ct = default);

    Task<KnowledgeFoldersResponseDto> GetFoldersAsync(
        Guid userId,
        bool isAdmin,
        string? groupKey,
        CancellationToken ct = default);

    Task<KnowledgeFolderResultDto> CreateFolderAsync(
        Guid userId,
        string? groupKey,
        string? name,
        string? description,
        CancellationToken ct = default);

    Task<KnowledgeDeleteResultDto> DeleteFolderAsync(
        Guid userId,
        bool isAdmin,
        Guid folderId,
        CancellationToken ct = default);

    /// <summary>
    /// Streams the request body to disk, enforcing the single-file cap and the
    /// caller's remaining daily allowance.
    /// </summary>
    Task<KnowledgeUploadResultDto> SaveAsync(
        Guid userId,
        string? groupKey,
        KnowledgeFileCategory? category,
        string? fileName,
        string? contentType,
        long? declaredLength,
        Stream content,
        string? description = null,
        Guid? folderId = null,
        CancellationToken ct = default);

    /// <summary>Physical location and metadata of a downloadable file.</summary>
    Task<KnowledgeFileDownload?> GetFileAsync(Guid fileId, CancellationToken ct = default);

    Task<KnowledgeDeleteResultDto> DeleteAsync(
        Guid userId,
        bool isAdmin,
        Guid fileId,
        CancellationToken ct = default);
}

/// <summary>Resolved download target for the controller.</summary>
public record KnowledgeFileDownload(
    string PhysicalPath,
    string FileName,
    string ContentType,
    DateTime CreatedAt
);
