using CollegePortal.Application.Referrals;

namespace CollegePortal.Application.DTOs;

public record ReferralInviteDto(
    string DisplayName,
    string? AvatarDataUrl,
    DateTime JoinedAt,
    int CoinsAwarded
);

public record ReferralSummaryDto(
    string ReferralCode,
    int KepkaCoins,
    int TotalInvited,
    ReferralInviteDto[] Invites,
    string[] RewardCodes,
    string? NicknameColor,
    string? AvatarFrameColor = null,
    bool ShowAvatarFrame = true,
    bool ShowBadges = true
);

public record ShopItemDto(
    string Code,
    string Title,
    string Description,
    string Icon,
    int Price,
    bool Purchased
);

public record ShopResponseDto(
    int KepkaCoins,
    ShopItemDto[] Items
);

public record PurchaseResultDto(
    bool Success,
    string? Error,
    int KepkaCoins,
    string? ItemCode = null
);

public record ClaimReferralRequestDto(
    string Code
);

public record ClaimReferralResultDto(
    bool Success,
    string? Error,
    int CoinsAwarded = 0,
    bool AlreadyClaimed = false
);

public record ReferralCodeValidationDto(
    bool Valid,
    string? InviterDisplayName = null
);

public record SetNicknameColorRequestDto(
    string? Color
);

public record NicknameColorResultDto(
    bool Success,
    string? Error,
    string? NicknameColor = null
);

/// <summary>
/// Appearance settings for the rewards a user already owns. Every field is
/// optional: only the values present in the request are changed, so the client
/// can toggle one switch without resending the whole state.
/// </summary>
public record SetCosmeticsRequestDto(
    string? AvatarFrameColor,
    bool? ShowAvatarFrame,
    bool? ShowBadges
);

public record CosmeticsResultDto(
    bool Success,
    string? Error,
    string? AvatarFrameColor = null,
    bool ShowAvatarFrame = true,
    bool ShowBadges = true
);

public record RewardFileResult(
    string StoragePath,
    string FileName,
    string ContentType
);

/// <summary>
/// Personal chat appearance. The effect, brightness, speed and opacity apply to
/// the owner's own view of every chat; the custom image is served separately
/// so a multi-hundred-kilobyte data URL is not sent with every settings read.
/// </summary>
public record ChatBackgroundDto(
    bool Owned,
    string? Effect,
    string? Tint,
    int Brightness,
    int Speed,
    int Opacity,
    bool HasImage,
    DateTime? ImageUpdatedAt
);

/// <summary>
/// Partial update: only the fields present in the request are changed, so the
/// client can move one slider without resending the whole appearance.
/// </summary>
public record SetChatBackgroundRequestDto(
    string? Effect,
    string? Tint,
    int? Brightness,
    int? Speed,
    int? Opacity,
    string? ImageDataUrl,
    bool? RemoveImage
);

public record ChatBackgroundResultDto(
    bool Success,
    string? Error,
    string? Effect = null,
    string? Tint = null,
    int Brightness = 100,
    int Speed = 100,
    int Opacity = 100,
    bool HasImage = false,
    DateTime? ImageUpdatedAt = null
);

public record ChatBackgroundImageResult(
    byte[] Bytes,
    string ContentType,
    DateTime? UpdatedAt
);

/// <summary>
/// Full-site appearance purchased with the "app-theme" shop item: a theme code
/// plus an optional blurred background image shared by every page.
/// </summary>
public record AppAppearanceDto(
    bool Owned,
    string? Theme,
    int BackgroundBlur,
    int BackgroundOpacity,
    bool HasBackgroundImage,
    DateTime? BackgroundImageUpdatedAt,
    string? GradientStart,
    string? GradientEnd
);

/// <summary>
/// Partial update: only the fields present in the request are changed, so the
/// client can pick a theme or move one slider without resending the rest.
/// </summary>
public record SetAppAppearanceRequestDto(
    string? Theme,
    int? BackgroundBlur,
    int? BackgroundOpacity,
    string? BackgroundImageDataUrl,
    bool? RemoveBackgroundImage,
    string? GradientStart = null,
    string? GradientEnd = null
);

public record AppAppearanceResultDto(
    bool Success,
    string? Error,
    string? Theme = null,
    int BackgroundBlur = AppThemeCatalog.DefaultBlur,
    int BackgroundOpacity = AppThemeCatalog.DefaultOpacity,
    bool HasBackgroundImage = false,
    DateTime? BackgroundImageUpdatedAt = null,
    string? GradientStart = null,
    string? GradientEnd = null
);

public record AppBackgroundImageResult(
    byte[] Bytes,
    string ContentType,
    DateTime? UpdatedAt
);

