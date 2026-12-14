using System.Text.RegularExpressions;
using CollegePortal.Application.DTOs;

namespace CollegePortal.Infrastructure.Services;

internal static class StudyHoursCalculator
{
    private const int TwoWeekCycles = 9;

    public static (DateTime Start, DateTime End) Semester(DateTime now) =>
        now.Month >= 9
            ? (new(now.Year, 9, 1), new(now.Year, 12, 31))
            : (new(now.Year, 1, 1), new(now.Year, 6, 30));

    public static StudyHoursDto Calculate(SubjectPerformanceDto[] current, CurriculumSubjectDto[] plan,
        ScheduleDayDto[] days, DateTime now)
    {
        var (start, end) = Semester(now);
        var slots = days.Where(d => !d.IsHoliday && d.Date.Date >= start && d.Date.Date <= end)
            .SelectMany(d => d.Lessons.Where(l => l.EndTime > l.StartTime).Select(l => new
            {
                Subject = Key(l.Name),
                Start = d.Date.Date + l.StartTime,
                End = d.Date.Date + l.EndTime,
                Week = Monday(d.Date.Date)
            }))
            .DistinctBy(l => (l.Subject, l.Start))
            .ToArray();

        // Пустые дни дневник возвращает и за пределами опубликованного расписания.
        var lastDay = slots.Select(l => l.Start.Date).DefaultIfEmpty(start).Max();
        var weeks = slots.Select(l => l.Week).Distinct().Order().ToArray();
        var published = now.Date > end || (lastDay >= Monday(end)
            && weeks[0] <= start.AddDays(14)
            && weeks.Zip(weeks.Skip(1)).All(pair => (pair.Second - pair.First).Days <= 14));
        var fullWeeks = weeks.Where(w => w >= start && w.AddDays(5) <= lastDay).ToArray();
        var sample = fullWeeks.Length >= 2 ? fullWeeks : weeks;
        var byName = plan.ToLookup(p => Key(p.Name));
        var schedule = slots.ToLookup(l => l.Subject);
        var rows = new List<SubjectHoursDto>();

        foreach (var subject in current.DistinctBy(s => Key(s.SubjectName)))
        {
            var name = subject.SubjectName.Trim();
            var key = Key(name);
            if (key.Length == 0) continue;

            var candidates = byName[key].Distinct().ToArray();
            // Например, физкультура ОД.09 уже закрыта, а ОГСЭ.05 ещё идёт.
            if (candidates.Length > 1) candidates = candidates.Where(p => !p.HasFinalMark).ToArray();
            var match = candidates.Length == 1 ? candidates[0] : null;
            var lessons = schedule[key];
            var completed = lessons.Count(l => l.End <= now);
            var scheduledHours = lessons.Count() * 2;
            int? total = null;
            var estimated = false;

            if (match != null && scheduledHours >= match.Hours)
            {
                total = match.Hours;
            }
            else if (published && scheduledHours > 0)
            {
                total = scheduledHours;
            }
            else if (scheduledHours > 0)
            {
                var counts = lessons.CountBy(l => l.Week).ToDictionary();
                var forecast = EstimateHours(counts, sample, Monday(start));
                // Практика идёт отдельным блоком и не повторяется все 18 недель.
                if (match != null && (match.Index.StartsWith("УП.", StringComparison.OrdinalIgnoreCase)
                    || match.Index.StartsWith("ПП.", StringComparison.OrdinalIgnoreCase)))
                    forecast = match.Hours;
                if (forecast > 0)
                {
                    total = Math.Max(scheduledHours, Math.Min(forecast, match?.Hours ?? forecast));
                    estimated = true;
                }
            }

            rows.Add(new(name, match?.Index, total, completed, estimated));
        }

        return new(DateOnly.FromDateTime(start), DateOnly.FromDateTime(end), rows.ToArray());
    }

    private static int EstimateHours(Dictionary<DateTime, int> counts, DateTime[] weeks, DateTime firstMonday)
    {
        // Чётность определяем по календарю, чтобы каникулы не сдвигали цикл.
        // Неделя с другими занятиями, но без этой дисциплины, даёт ноль.
        var averages = weeks.GroupBy(w => (w - firstMonday).Days / 7 % 2)
            .Select(group => group.Average(w => counts.GetValueOrDefault(w)))
            .ToArray();
        var pairsPerCycle = (int)Math.Round(averages.Average() * 2, MidpointRounding.AwayFromZero);
        return pairsPerCycle * TwoWeekCycles * 2;
    }

    private static DateTime Monday(DateTime date) => date.AddDays(-((int)date.DayOfWeek + 6) % 7);

    private static string Key(string name)
    {
        var key = name.Trim().ToLowerInvariant().Replace('ё', 'е');
        key = Regex.Replace(key, @"/\s*гр\.?\s*\d+$", "");
        key = Regex.Replace(key, @"^(английский|немецкий|французский) язык\b", "иностранный язык");
        return string.Concat(key.Where(char.IsLetterOrDigit));
    }
}
