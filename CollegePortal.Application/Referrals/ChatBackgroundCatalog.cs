namespace CollegePortal.Application.Referrals;

/// <summary>One animated chat background effect available to the client.</summary>
public record ChatBackgroundEffectDefinition(
    string Code,
    string Title,
    string Description
);

/// <summary>
/// A tint palette entry. Effects use the tint's two hex stops to build their
/// own gradients, so one effect can render emerald rain or violet rain without
/// a separate code per combination.
/// </summary>
public record ChatBackgroundTintDefinition(
    string Code,
    string Title,
    // Primary colour, hex.
    string Primary,
    // Secondary colour used for gradients and the trailing edge.
    string Secondary
);

/// <summary>
/// Code-defined chat background effects. The server only validates and stores
/// the selected code; the actual animation is rendered by the web client.
/// Codes are stored in <c>ApplicationUser.ChatBackgroundEffect</c> and are a
/// stable API contract, so they must not be renamed.
/// </summary>
public static class ChatBackgroundCatalog
{
    public const int MinBrightness = 20;
    public const int MaxBrightness = 160;
    public const int MinSpeed = 20;
    public const int MaxSpeed = 250;
    public const int MinOpacity = 5;
    public const int MaxOpacity = 100;

    /// <summary>Upper bound for the stored base64 data URL (~3 MB column).</summary>
    public const int MaxImageDataUrlLength = 2_900_000;

    /// <summary>Upper bound for the decoded image itself.</summary>
    public const int MaxImageBytes = 2_100_000;

    public static readonly ChatBackgroundEffectDefinition[] Effects =
    [
        new(
            "matrix",
            "Цифровой дождь",
            "Столбцы символов стекают сверху вниз, как в «Матрице»."),
        new(
            "stars",
            "Звёздное небо",
            "Ночное небо с мерцающими звёздами и падающими метеорами."),
        new(
            "snow",
            "Снегопад",
            "Мягкие снежинки медленно опускаются и покачиваются."),
        new(
            "bubbles",
            "Пузырьки",
            "Полупрозрачные пузыри поднимаются вверх и лопаются."),
        new(
            "fireflies",
            "Светлячки",
            "Тёплые огоньки блуждают по фону и мерцают."),
        new(
            "aurora",
            "Северное сияние",
            "Волны света медленно переливаются за сообщениями.")
    ];

    /// <summary>
    /// Tint palettes. <c>auto</c> keeps each effect's native colours; every
    /// other entry recolours the whole effect.
    /// </summary>
    public static readonly ChatBackgroundTintDefinition[] Tints =
    [
        new("auto", "Как задумано", "#4ade80", "#bbf7d0"),
        new("emerald", "Изумруд", "#34d399", "#a7f3d0"),
        new("cyan", "Лазурь", "#22d3ee", "#bae6fd"),
        new("violet", "Фиалка", "#a78bfa", "#ddd6fe"),
        new("rose", "Роза", "#fb7185", "#fecdd3"),
        new("amber", "Янтарь", "#fbbf24", "#fde68a"),
        new("ice", "Лёд", "#e2e8f0", "#94a3b8")
    ];

    public const string DefaultTint = "auto";

    public static bool IsKnownEffect(string? code) =>
        Effects.Any(effect => string.Equals(effect.Code, code, StringComparison.OrdinalIgnoreCase));

    public static ChatBackgroundEffectDefinition? FindEffect(string? code) =>
        Effects.FirstOrDefault(effect =>
            string.Equals(effect.Code, code, StringComparison.OrdinalIgnoreCase));

    public static bool IsKnownTint(string? code) =>
        Tints.Any(tint => string.Equals(tint.Code, code, StringComparison.OrdinalIgnoreCase));

    public static ChatBackgroundTintDefinition? FindTint(string? code) =>
        Tints.FirstOrDefault(tint =>
            string.Equals(tint.Code, code, StringComparison.OrdinalIgnoreCase));
}
