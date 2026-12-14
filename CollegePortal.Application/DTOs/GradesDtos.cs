namespace CollegePortal.Application.DTOs;

public record SubjectGradeResponseDto(
    int Id,
    string Name,
    double AverageMark
);

public record GradesResponseDto(
    SubjectGradeResponseDto[] Subjects
);

public record SubjectHoursDto(
    string SubjectName, string? SubjectIndex, int? TotalHours, int CompletedPairs, bool IsEstimated)
{
    public decimal? TotalPairs => TotalHours / 2m;
    public decimal? RemainingPairs => TotalPairs is decimal total ? Math.Max(0, total - CompletedPairs) : null;
}

public record StudyHoursDto(DateOnly From, DateOnly To, SubjectHoursDto[] Subjects);
