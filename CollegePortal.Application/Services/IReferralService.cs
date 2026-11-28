using CollegePortal.Application.DTOs;

namespace CollegePortal.Application.Services;

/// <summary>
/// Referral program and KepkaCoin shop. Codes are generated lazily and are
/// safe to expose; attribution is claimed by the invitee's own account after
/// registration.
/// </summary>
public interface IReferralService
{
    Task<ReferralSummaryDto?> GetSummaryAsync(Guid userId, CancellationToken ct = default);

    Task<ShopResponseDto?> GetShopAsync(Guid userId, CancellationToken ct = default);

    Task<PurchaseResultDto> PurchaseAsync(Guid userId, string itemCode, CancellationToken ct = default);

    Task<ClaimReferralResultDto> ClaimAsync(Guid userId, string code, CancellationToken ct = default);

    Task<ReferralCodeValidationDto> ValidateCodeAsync(string code, CancellationToken ct = default);

    Task<NicknameColorResultDto> SetNicknameColorAsync(
        Guid userId,
        string? color,
        CancellationToken ct = default);

    /// <summary>
    /// Updates the visual settings of owned rewards: frame color, frame on/off
    /// and badges on/off. Null fields are left untouched.
    /// </summary>
    Task<CosmeticsResultDto> SetCosmeticsAsync(
        Guid userId,
        SetCosmeticsRequestDto request,
        CancellationToken ct = default);

    /// <summary>Current chat background settings of the user (owned or not).</summary>
    Task<ChatBackgroundDto?> GetChatBackgroundAsync(Guid userId, CancellationToken ct = default);

    /// <summary>
    /// Updates the chat background effect, its tuning and the custom image.
    /// Requires the "chat-background" shop item; null fields are untouched.
    /// </summary>
    Task<ChatBackgroundResultDto> SetChatBackgroundAsync(
        Guid userId,
        SetChatBackgroundRequestDto request,
        CancellationToken ct = default);

    /// <summary>Decoded custom chat background image, or null when absent.</summary>
    Task<ChatBackgroundImageResult?> GetChatBackgroundImageAsync(
        Guid userId,
        CancellationToken ct = default);

    /// <summary>Current full-site appearance settings of the user (owned or not).</summary>
    Task<AppAppearanceDto?> GetAppAppearanceAsync(Guid userId, CancellationToken ct = default);

    /// <summary>
    /// Updates the full-site theme, the background image and its blur/opacity.
    /// Requires the "app-theme" shop item; null fields are untouched.
    /// </summary>
    Task<AppAppearanceResultDto> SetAppAppearanceAsync(
        Guid userId,
        SetAppAppearanceRequestDto request,
        CancellationToken ct = default);

    /// <summary>Decoded full-site background image, or null when absent.</summary>
    Task<AppBackgroundImageResult?> GetAppBackgroundImageAsync(
        Guid userId,
        CancellationToken ct = default);

    /// <summary>
    /// Returns the configured protected file for an owned downloadable reward,
    /// or null when the item does not exist or is not owned.
    /// </summary>
    Task<RewardFileResult?> GetRewardFileAsync(
        Guid userId,
        string itemCode,
        CancellationToken ct = default);

    /// <summary>Aggregated referral, shop and coin statistics for the admin panel.</summary>
    Task<AdminReferralDashboardDto> GetAdminDashboardAsync(
        int days = 30,
        CancellationToken ct = default);

    /// <summary>
    /// Credits KepkaCoins to a user on behalf of an administrator. The ledger
    /// row, the audit entry and the user's balance are written together.
    /// </summary>
    Task<AdminGrantCoinsResultDto> GrantCoinsAsync(
        Guid adminUserId,
        Guid userId,
        int amount,
        string? reason,
        CancellationToken ct = default);
}
