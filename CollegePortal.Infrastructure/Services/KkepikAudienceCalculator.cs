using System.Text.RegularExpressions;

namespace CollegePortal.Infrastructure.Services;

public record KkepikAudienceExtraction(HashSet<string> OccupiedAudiences, int LessonsCount);

/// <summary>
/// Extracts occupied auditoriums from kkepik schedule text lines.
/// Lines like "▪️1 пара – Нет" are empty slots and must not mark anything.
/// </summary>
public static class KkepikAudienceCalculator
{
    private static readonly Regex AudiencePrefix = new(
        @"^\s*(ауд\.?|аудитория|каб\.?|кабинет)\s*",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex Whitespace = new(@"\s+", RegexOptions.Compiled);

    public static string Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
            return string.Empty;

        var normalized = AudiencePrefix.Replace(value.Trim(), string.Empty);
        return Whitespace.Replace(normalized, " ").Trim();
    }

    public static KkepikAudienceExtraction Extract(string[] lines, DayOfWeek dayOfWeek)
    {
        var occupied = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var lessonsCount = 0;

        foreach (var lesson in KkepikScheduleParser.Parse(lines, dayOfWeek))
        {
            var name = lesson.Name?.Trim() ?? string.Empty;
            if (name.Length == 0 || string.Equals(name, "Нет", StringComparison.OrdinalIgnoreCase))
                continue;

            lessonsCount++;

            var audience = Normalize(lesson.Classroom?.Name);
            if (audience.Length > 0)
                occupied.Add(audience);
        }

        return new KkepikAudienceExtraction(occupied, lessonsCount);
    }
}
