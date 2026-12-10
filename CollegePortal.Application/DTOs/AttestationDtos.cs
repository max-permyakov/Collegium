namespace CollegePortal.Application.DTOs;

public record AttestationDto(
    AttestationAcademicYearDto[] AcademicYears,
    AttestationSubjectDto[] Subjects
);

public record AttestationAcademicYearDto(
    string TermType,
    AttestationTermDto[] Terms,
    int Number,
    int Id
);

public record AttestationTermDto(
    bool IsActive,
    int Number,
    int Id
);

public record AttestationSubjectDto(
    string Name,
    Dictionary<string, AttestationMarkDto> Marks,
    AttestationMarkDto FinalMark
);

public record AttestationMarkDto(
    string? Value
);
