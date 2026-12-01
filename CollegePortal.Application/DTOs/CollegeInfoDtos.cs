namespace CollegePortal.Application.DTOs;

public record CollegeCatalogDto(
    string[] Groups,
    string[] Teachers,
    string[] Audiences
);

public record CollegeScheduleSearchDto(
    string Type,
    string Query,
    DateTime Date,
    CollegeLessonItemDto[] Lessons
);

public record CollegeLessonItemDto(
    TimeSpan StartTime,
    TimeSpan EndTime,
    string Name,
    string? TeacherName,
    string? Audience
);

public record CollegeTeacherDto(
    Guid Id,
    string FullName,
    string? Position,
    string? PageUrl,
    string? Phone,
    string? Email,
    string? PhotoUrl,
    string[] Disciplines,
    DateTime UpdatedAt,
    double? Rating,
    int ReviewCount
);

public record TeacherReviewDto(
    Guid Id, string? AuthorName, int Rating, string Text, bool IsAnonymous, DateTime UpdatedAt);

public record TeacherReviewsDto(
    IReadOnlyList<TeacherReviewDto> Items, bool HasMore, TeacherReviewDto? MyReview);

public record CollegeInfoActionResult(
    bool Success,
    string? Error = null
);

public record CollegeFreeAudiencesDto(
    DateTime? Date,
    string[] FreeAudiences,
    string[] OccupiedAudiences,
    int GroupsChecked,
    int GroupsWithSchedule,
    int GroupsFailed,
    int LessonsCount,
    DateTime? UpdatedAt
);
