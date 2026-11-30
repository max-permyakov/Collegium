using CollegePortal.Domain.Enums;

namespace CollegePortal.Application.DTOs;

/// <summary>One available group tab in the knowledge base.</summary>
public record KnowledgeGroupDto(
    string Key,
    int FileCount,
    long TotalBytes
);

/// <summary>
/// Per-user daily upload allowance. The window resets at Moscow midnight.
/// </summary>
public record KnowledgeQuotaDto(
    long LimitBytes,
    long UsedBytes,
    long RemainingBytes,
    DateTime ResetsAt
);

/// <summary>Overview used to paint the knowledge-base header and group tabs.</summary>
public record KnowledgeOverviewDto(
    KnowledgeGroupDto[] Groups,
    KnowledgeQuotaDto Quota,
    string? CurrentGroupKey
);

/// <summary>One file row in the knowledge-base list.</summary>
public record KnowledgeFileDto(
    Guid Id,
    string GroupKey,
    KnowledgeFileCategory Category,
    string FileName,
    string? Description,
    Guid? FolderId,
    string? FolderName,
    string ContentType,
    long SizeBytes,
    Guid UploaderId,
    string UploaderName,
    string? UploaderAvatarDataUrl,
    DateTime CreatedAt,
    bool CanDelete
);

public record KnowledgeFilesResponseDto(
    KnowledgeFileDto[] Items,
    int Total,
    int Page,
    int PageSize
);

public record KnowledgeUploadResultDto(
    bool Success,
    string? Error,
    KnowledgeFileDto? File,
    KnowledgeQuotaDto Quota
);

public record KnowledgeDeleteResultDto(
    bool Success,
    string? Error
);

public record KnowledgeFoldersResponseDto(
    KnowledgeFolderDto[] Items
);

/// <summary>One folder inside a department tab.</summary>
public record KnowledgeFolderDto(
    Guid Id,
    string GroupKey,
    string Name,
    string? Description,
    Guid CreatorId,
    string CreatorName,
    DateTime CreatedAt,
    int FileCount,
    long TotalBytes,
    bool CanDelete
);

/// <summary>Folder creation payload.</summary>
public record CreateKnowledgeFolderRequest(
    string? GroupKey,
    string? Name,
    string? Description
);

public record KnowledgeFolderResultDto(
    bool Success,
    string? Error,
    KnowledgeFolderDto? Folder
);
