using CollegePortal.Domain.Enums;
using Microsoft.AspNetCore.Identity;

namespace CollegePortal.Domain.Entities;

public class ApplicationUser : IdentityUser<Guid>
{
    public string DisplayName { get; set; } = string.Empty;
    public string Role { get; set; } = "Student";
    public bool IsActive { get; set; } = true;
    public bool IsProtected { get; set; }
    public AuthMethod RegistrationSource { get; set; } = AuthMethod.Diary;
    public AuthMethod? LastAuthMethod { get; set; }
    public DateTime? LastAuthAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? LastLoginAt { get; set; }
    public DateTime? LastActivityAt { get; set; }

    /// <summary>Contact handle the user opted to share on their profile (Telegram @username).</summary>
    public string? TelegramUserName { get; set; }

    /// <summary>Short public referral code; generated on first use.</summary>
    public string? ReferralCode { get; set; }

    /// <summary>Inviter this account was attributed to, if any.</summary>
    public Guid? ReferredByUserId { get; set; }

    public DateTime? ReferredAt { get; set; }

    /// <summary>Internal loyalty currency earned for invited users.</summary>
    public int KepkaCoins { get; set; }

    /// <summary>Selected nickname color token from the reward palette.</summary>
    public string? NicknameColor { get; set; }

    /// <summary>Selected avatar frame color; null means the default gold frame.</summary>
    public string? AvatarFrameColor { get; set; }

    /// <summary>Whether the purchased avatar frame is shown at all.</summary>
    public bool ShowAvatarFrame { get; set; } = true;

    /// <summary>Whether reward badges (ambassador, gold) are shown next to the name.</summary>
    public bool ShowBadges { get; set; } = true;

    /// <summary>
    /// Selected chat background effect code from <c>ChatBackgroundCatalog</c>;
    /// null means a plain chat background.
    /// </summary>
    public string? ChatBackgroundEffect { get; set; }

    /// <summary>
    /// Selected tint code from <c>ChatBackgroundCatalog.Tints</c>; null means
    /// each effect keeps its own native colours.
    /// </summary>
    public string? ChatBackgroundTint { get; set; }

    /// <summary>Effect brightness in percent (100 = neutral).</summary>
    public int ChatBackgroundBrightness { get; set; } = 100;

    /// <summary>Effect animation speed in percent (100 = normal).</summary>
    public int ChatBackgroundSpeed { get; set; } = 100;

    /// <summary>Effect opacity in percent (100 = fully opaque).</summary>
    public int ChatBackgroundOpacity { get; set; } = 100;

    /// <summary>Custom background image stored as a downscaled data URL.</summary>
    public string? ChatBackgroundImageDataUrl { get; set; }

    /// <summary>When the custom background image last changed (cache busting).</summary>
    public DateTime? ChatBackgroundImageUpdatedAt { get; set; }

    /// <summary>
    /// Selected full-site theme code from <c>AppThemeCatalog</c>; null means the
    /// default dark portal theme.
    /// </summary>
    public string? AppTheme { get; set; }

    /// <summary>Start colour of the user-configured gradient theme.</summary>
    public string? AppThemeGradientStart { get; set; }

    /// <summary>End colour of the user-configured gradient theme.</summary>
    public string? AppThemeGradientEnd { get; set; }

    /// <summary>Blur applied to the full-site background image, in pixels.</summary>
    public int AppBackgroundBlur { get; set; } = 18;

    /// <summary>Opacity of the full-site background image in percent.</summary>
    public int AppBackgroundOpacity { get; set; } = 100;

    /// <summary>Custom full-site background image stored as a downscaled data URL.</summary>
    public string? AppBackgroundImageDataUrl { get; set; }

    /// <summary>When the full-site background image last changed (cache busting).</summary>
    public DateTime? AppBackgroundImageUpdatedAt { get; set; }

    public StudentProfile? StudentProfile { get; set; }
    public ICollection<UserAuthProvider> AuthProviders { get; set; } = new List<UserAuthProvider>();
}