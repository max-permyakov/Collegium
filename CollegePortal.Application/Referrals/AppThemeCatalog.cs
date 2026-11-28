namespace CollegePortal.Application.Referrals;

/// <summary>One full-site theme unlocked by the "app-theme" shop item.</summary>
public record AppThemeDefinition(
    string Code,
    string Title,
    string Description
);

/// <summary>
/// Code-defined app-wide appearance themes. The server only validates and
/// stores the selected code; colours, fonts and background effects are rendered
/// by the web client. Codes are stored in <c>ApplicationUser.AppTheme</c> and are
/// a stable API contract, so they must not be renamed.
/// </summary>
public static class AppThemeCatalog
{
    public const string Default = "default";
    public const string CustomGradient = "custom-gradient";

    public const string DefaultGradientStart = "#ec4899";
    public const string DefaultGradientEnd = "#8b5cf6";

    public const int MinBlur = 0;
    public const int MaxBlur = 40;
    public const int DefaultBlur = 18;

    public const int MinOpacity = 20;
    public const int MaxOpacity = 100;
    public const int DefaultOpacity = 100;

    public static readonly AppThemeDefinition[] Themes =
    [
        new(
            Default,
            "Тёмная",
            "Привычное оформление портала: глубокий синий фон и голубые акценты."),
        new(
            "hacker",
            "Хакерская",
            "Терминальная зелёная тема с моноширинным шрифтом и сеткой."),
        new(
            "space",
            "Космическая",
            "Тёмное звёздное небо с индиго-акцентами."),
        new(
            "vscode",
            "VS Code",
            "Спокойная тема редактора кода: серые панели и синий акцент."),
        new(
            "math",
            "Математическая",
            "Тёмная доска в клетку, серифный шрифт и изумрудные акценты."),
        new(
            "light",
            "Светлая",
            "Светлое оформление для дневной работы и чтения."),
        new(
            "gradient",
            "Градиент",
            "Живой переливающийся градиент из розовых и фиолетовых оттенков."),
        new(
            CustomGradient,
            "Свой градиент",
            "Тот же живой градиент, но цвета выбираете вы сами.")
    ];

    public static bool IsKnownTheme(string? code) =>
        Themes.Any(theme => string.Equals(theme.Code, code, StringComparison.OrdinalIgnoreCase));

    public static AppThemeDefinition? FindTheme(string? code) =>
        Themes.FirstOrDefault(theme =>
            string.Equals(theme.Code, code, StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// Accepts only <c>#rrggbb</c> colours. Returns the lower-cased value so
    /// equal colours are stored identically.
    /// </summary>
    public static bool TryNormalizeHexColor(string? value, out string normalized)
    {
        normalized = string.Empty;
        if (string.IsNullOrWhiteSpace(value))
            return false;

        var trimmed = value.Trim();
        if (trimmed.Length != 7 || trimmed[0] != '#')
            return false;

        for (var i = 1; i < trimmed.Length; i++)
        {
            if (!Uri.IsHexDigit(trimmed[i]))
                return false;
        }

        normalized = trimmed.ToLowerInvariant();
        return true;
    }
}
