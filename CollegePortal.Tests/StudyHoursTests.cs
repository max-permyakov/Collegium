using CollegePortal.Application.DTOs;
using CollegePortal.Infrastructure.ExternalApis.Diary;
using CollegePortal.Infrastructure.Services;

namespace CollegePortal.Tests;

public class StudyHoursTests
{
    private static SubjectPerformanceDto Subject(string name) => new(name, [], 0);

    [Fact]
    public void SummaryMatchesCurrentSubjectsWithoutRequiringMarksOrAddingModuleTotals()
    {
        var plan = DiaryApiClient.ParseCurriculum("""
        {
          "disciplines": [
            {"subjectIndex":"ОД.09","subjectName":"Физическая культура","subjectMaxHours":"72"},
            {"subjectIndex":"ОГСЭ.05","subjectName":"Физическая культура","subjectMaxHours":"168"},
            {"subjectIndex":"ОГСЭ.04","subjectName":"Иностранный язык в профессиональной деятельности","subjectMaxHours":"168"}
          ],
          "profModules": [
            {"subjectIndex":"ПМ.01","subjectName":"Модуль","subjectMaxHours":"1202"},
            {"subjectIndex":"МДК.01.05","subjectName":"Разработка веб-приложений","subjectMaxHours":262},
            {"subjectIndex":"ПМ.01","subjectName":"Экзамен","subjectMaxHours":"x","isExam":true}
          ],
          "educationPractices": [{"subjectIndex":"УП.01","subjectName":"Практика","subjectMaxHours":"36"}],
          "courseWorks": [{"subjectName":"Разработка веб-приложений"}],
          "students": [{"disciplineMarks":[{"subjectIndex":"ОД.09","mark":"Five"},{"subjectIndex":"ОГСЭ.05"}]}]
        }
        """);
        var current = new[] {
            Subject("Физическая культура"), Subject("Английский язык в профессиональной деятельности/ГР2"),
            Subject("Разработка веб–приложений"), Subject("Практика"), Subject("Неизвестный предмет")
        };
        var rows = StudyHoursCalculator.Calculate(current, plan, [], new(2026, 12, 14)).Subjects;
        Assert.Equal(5, rows.Length);
        Assert.Equal("ОГСЭ.05", rows[0].SubjectIndex);
        Assert.Equal("ОГСЭ.04", rows[1].SubjectIndex);
        Assert.Equal("МДК.01.05", rows[2].SubjectIndex);
        Assert.Equal("УП.01", rows[3].SubjectIndex);
        Assert.All(rows, row => Assert.Null(row.RemainingPairs));
        Assert.Throws<HttpRequestException>(() => DiaryApiClient.ParseCurriculum("<html>VPN</html>"));
    }

    private static LessonDto Lesson(int start, string name = "Физика") =>
        new(TimeSpan.FromHours(start), TimeSpan.FromHours(start + 1.5), name, null, null, null);

    private static SubjectHoursDto Calculate(int hours, ScheduleDayDto[] days, DateTime now) =>
        Assert.Single(StudyHoursCalculator.Calculate([Subject("Физика")],
            [new("Физика", "ОД.11", hours, false)], days, now).Subjects);

    [Theory]
    [InlineData(1, 1, 168, 36)]
    [InlineData(2, 2, 144, 72)]
    [InlineData(1, 2, 262, 54)]
    [InlineData(2, 1, 152, 54)]
    [InlineData(1, 0, 168, 18)]
    [InlineData(2, 2, 68, 68)]
    public void ForecastUsesNineCyclesAndNeverExceedsCurriculum(int odd, int even, int plan, int expected)
    {
        var days = Enumerable.Range(0, 15).Select(week =>
        {
            var count = week % 2 == 0 ? odd : even;
            var lessons = Enumerable.Range(0, count).Select(i => Lesson(8 + 2 * i));
            return new ScheduleDayDto(new DateTime(2026, 9, 5).AddDays(week * 7), false, false,
                [.. lessons, Lesson(14, "История")]);
        }).ToArray();

        var row = Calculate(plan, [.. days, new(new(2026, 12, 31), false, false, [])], new(2026, 12, 14));
        Assert.True(row.IsEstimated);
        Assert.Equal(expected, row.TotalHours);
        Assert.Equal(odd * 8 + even * 7, row.CompletedPairs);
        Assert.Equal(expected / 2m - row.CompletedPairs, row.RemainingPairs);
    }

    [Fact]
    public void PublishedSemesterUsesScheduledPairsIncludingFutureOnesInsteadOfForecast()
    {
        var days = Enumerable.Range(0, 18).Select(week =>
            new ScheduleDayDto(new DateTime(2026, 9, 1).AddDays(week * 7), false, false,
                week == 17 ? [Lesson(8), Lesson(10)] : [Lesson(8)])).ToArray();
        var row = Calculate(168, days, new(2026, 12, 14));
        Assert.False(row.IsEstimated);
        Assert.Equal(38, row.TotalHours);
        Assert.Equal(15, row.CompletedPairs);
        Assert.Equal(4m, row.RemainingPairs);
    }

    [Fact]
    public void SpringOnlyCountsDistinctFinishedPairsSinceJanuary()
    {
        var today = new DateTime(2027, 2, 10);
        ScheduleDayDto[] days = [
            new(new(2026, 12, 25), false, false, [Lesson(8)]),
            new(today.AddDays(-1), true, false, [Lesson(8)]),
            new(today, false, false, [Lesson(8), Lesson(8), Lesson(10), Lesson(12), Lesson(14)]),
            new(today.AddDays(1), false, false, [Lesson(8)])
        ];
        var row = Calculate(5, days, today.AddHours(12.5));
        Assert.Equal(2, row.CompletedPairs);
        Assert.Equal(2.5m, row.TotalPairs);
        Assert.Equal(0.5m, row.RemainingPairs);
        Assert.Equal(0m, Calculate(5, days, today.AddHours(16)).RemainingPairs);
    }

    [Fact]
    public void PracticeIsNotExtrapolatedOverEighteenWeeks()
    {
        var result = StudyHoursCalculator.Calculate([Subject("Практика")], [new("Практика", "УП.11.01", 36, false)],
            [new(new(2026, 12, 10), false, false, [Lesson(8, "Практика"), Lesson(10, "Практика")])], new(2026, 12, 14));
        Assert.Equal(16m, result.Subjects[0].RemainingPairs);
    }
}
