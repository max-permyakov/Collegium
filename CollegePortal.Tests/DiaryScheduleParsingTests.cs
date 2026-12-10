using CollegePortal.Infrastructure.ExternalApis.Diary;

namespace CollegePortal.Tests;

public class DiaryScheduleParsingTests
{
    // Дневник отдаёт "пустые" слоты парой startTime/endTime без имени для
    // занятий, которых в этот день нет. Раньше отсутствие "name" бросало
    // KeyNotFoundException и валило разбор всей недели — в расписании
    // оставались только дни, опубликованные через kkepik.
    private const string WeekJson = """
    [
      {
        "date": "2026-10-11T00:00:00.0000000",
        "lessons": [],
        "isHoliday": false,
        "isShort": false
      },
      {
        "date": "2026-10-12T00:00:00.0000000",
        "lessons": [
          { "startTime": "08:45", "endTime": "10:05" },
          {
            "startTime": "10:25",
            "endTime": "11:45",
            "name": "Физическая культура",
            "timetable": {
              "classroom": { "buildingName": "1", "buildingId": 1, "name": "51", "id": 114 },
              "teacher": { "firstName": "Иван", "lastName": "Петров", "middleName": "Сергеевич", "id": 58 }
            }
          }
        ],
        "isHoliday": false,
        "isShort": false
      },
      {
        "date": "2026-10-13T00:00:00.0000000",
        "lessons": [ { "startTime": "08:45", "endTime": "10:05" } ],
        "isHoliday": false,
        "isShort": false
      }
    ]
    """;

    [Fact]
    public void EmptySlotsWithoutNameAreSkippedAndDoNotBreakTheWeek()
    {
        var days = DiaryApiClient.ParseSchedule(WeekJson);

        // All three days survive: the week is not discarded.
        Assert.Equal(3, days.Length);

        // Days that only had empty slots parse to "no lessons" instead of
        // throwing and wiping out the whole week.
        Assert.Empty(days[0].Lessons);
        Assert.Empty(days[2].Lessons);

        // A real lesson next to an empty slot is kept.
        var monday = Assert.Single(days[1].Lessons);
        Assert.Equal("Физическая культура", monday.Name);
        Assert.Equal(new TimeSpan(10, 25, 0), monday.StartTime);
        Assert.Equal("51", monday.Classroom?.Name);
        Assert.Equal("Петров", monday.Teacher?.LastName);
    }

    [Fact]
    public void MissingOptionalTimetableFieldsDoNotThrow()
    {
        const string json = """
        [
          {
            "date": "2026-10-12T00:00:00.0000000",
            "lessons": [
              { "startTime": "08:45", "endTime": "10:05", "name": "Математика", "timetable": { "classroom": { "name": "12" } } }
            ]
          }
        ]
        """;

        var day = Assert.Single(DiaryApiClient.ParseSchedule(json));
        var lesson = Assert.Single(day.Lessons);
        Assert.Equal("Математика", lesson.Name);
        Assert.Equal("12", lesson.Classroom?.Name);
        Assert.Null(lesson.Teacher);
    }

    [Fact]
    public void GradebookTasksKeepTheRequiredFlag()
    {
        const string json = """
        [
          {
            "date": "2026-12-08T00:00:00.0000000",
            "lessons": [
              {
                "startTime": "08:45",
                "endTime": "10:05",
                "name": "Информатика",
                "gradebook": {
                  "id": 42,
                  "themes": ["Алгоритмы"],
                  "lessonType": "PracticalTraining",
                  "tasks": [
                    { "id": 1, "type": "Home", "topic": "Блок-схема", "isRequired": true, "condition": "Сдать до пятницы", "attachments": [] },
                    { "id": 2, "type": "Class", "topic": "Разминка", "isRequired": false, "mark": "Four", "attachments": [] }
                  ]
                }
              }
            ]
          }
        ]
        """;

        var lesson = Assert.Single(Assert.Single(DiaryApiClient.ParseSchedule(json)).Lessons);
        var gradebook = lesson.Gradebook;
        Assert.NotNull(gradebook);
        Assert.Equal("PracticalTraining", gradebook!.LessonType);
        Assert.Equal(2, gradebook.Tasks.Length);

        var required = gradebook.Tasks[0];
        Assert.True(required.IsRequired);
        Assert.Equal("Блок-схема", required.Topic);
        Assert.Equal("Сдать до пятницы", required.Condition);
        Assert.Null(required.Mark);

        var optional = gradebook.Tasks[1];
        Assert.False(optional.IsRequired);
        Assert.Null(optional.Condition);
        Assert.Equal("Four", optional.Mark);
    }
}
