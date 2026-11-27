namespace CollegePortal.Application.Referrals;

/// <summary>One animated chat background effect available to the client.</summary>
public record ChatBackgroundEffectDefinition(
    string Code,
    string Title,
    string Description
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
            "Падающие звёзды",
            "Редкие звёзды прочерчивают ночное небо и растворяются."),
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

    public static bool IsKnownEffect(string? code) =>
        Effects.Any(effect => string.Equals(effect.Code, code, StringComparison.OrdinalIgnoreCase));

    public static ChatBackgroundEffectDefinition? FindEffect(string? code) =>
        Effects.FirstOrDefault(effect =>
            string.Equals(effect.Code, code, StringComparison.OrdinalIgnoreCase));
}
