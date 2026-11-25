namespace CollegePortal.Application.DTOs;

public record ClubListDto(
    Guid Id,
    string Name,
    string? Description,
    bool HasAvatar,
    bool IsPrivate,
    bool JoinByLink,
    bool IsPinned,
    Guid OwnerId,
    string OwnerName,
    int MemberCount,
    bool IsMember,
    bool IsLeader,
    DateTime CreatedAt
);

public record ClubMemberDto(
    Guid UserId,
    string DisplayName,
    bool HasAvatar,
    bool IsLeader,
    DateTime JoinedAt,
    string? NicknameColor = null
);

public record ClubMessageDto(
    Guid Id,
    Guid ClubId,
    Guid UserId,
    string UserName,
    string? UserAvatar,
    string Text,
    DateTime CreatedAt,
    DateTime? UpdatedAt,
    string? UserNicknameColor = null
);

/// <summary>A club message matched by search, with enough club context to render it.</summary>
public record ClubMessageHitDto(
    Guid ClubId,
    string ClubName,
    bool HasAvatar,
    ClubMessageDto Message);

public record ClubSearchResultDto(
    ClubListDto[] Clubs,
    ClubMessageHitDto[] Messages);

public record ClubDetailDto(
    Guid Id,
    string Name,
    string? Description,
    string? AvatarDataUrl,
    bool IsPrivate,
    bool JoinByLink,
    bool IsPinned,
    string? InviteToken,
    Guid OwnerId,
    string OwnerName,
    int MemberCount,
    bool IsMember,
    bool IsLeader,
    bool CanManage,
    bool CanJoin,
    DateTime CreatedAt,
    ClubMemberDto[] Members
);

public record CreateClubDto(
    string Name,
    string? Description,
    string? AvatarDataUrl,
    bool IsPrivate,
    bool JoinByLink
);

public record UpdateClubDto(
    string Name,
    string? Description,
    string? AvatarDataUrl,
    bool IsPrivate,
    bool JoinByLink
);

public record CreateClubMessageDto(
    string Text
);

public record SetClubLeaderDto(
    bool IsLeader
);

public record SetClubPinDto(
    bool IsPinned
);

public record JoinClubDto(
    string? Token
);

public record ClubActionResult(
    bool Success,
    string? Error = null
);
