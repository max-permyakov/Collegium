namespace CollegePortal.Application.DTOs;

public record ScheduleResponseDto(
    DateTime Date,
    bool IsHoliday,
    bool IsShort,
    LessonDto[] Lessons,
    string Source = "diary",
    DateTime? UpdatedAt = null
);

public record WeekScheduleResponseDto(
    DateTime StartDate,
    DateTime EndDate,
    ScheduleResponseDto[] Days,
    bool DiaryUnavailable = false,
    DateTime? DiaryUpdatedAt = null
);

public record GroupScheduleRequestDto(
    string GroupName,
    DateTime? Date
);

public record KkepikScheduleResponseDto(
    DateTime Date,
    string GroupName,
    LessonDto[] Lessons,
    DateTime? UpdatedAt
);

/// <summary>
/// Obligatory works (gradebook tasks with <c>isRequired</c>) grouped by day.
/// The diary shows them as dots; the portal renders a dot on days where a
/// required work still has no <c>mark</c>.
/// </summary>
public record RequiredTasksResponseDto(
    DateTime StartDate,
    DateTime EndDate,
    RequiredTaskDayDto[] Days
);

public record RequiredTaskDayDto(
    DateTime Date,
    RequiredTaskDto[] Tasks
);

public record RequiredTaskDto(
    int Id,
    string SubjectName,
    string LessonType,
    string Type,
    string Topic,
    string? Condition,
    string? Mark
);