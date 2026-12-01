using CollegePortal.Application.DTOs;

namespace CollegePortal.Application.Services;

public interface ITeacherReviewService
{
    Task<TeacherReviewsDto?> GetAsync(Guid teacherId, Guid authorId, int page, CancellationToken ct);
    Task<bool> SaveAsync(Guid teacherId, Guid authorId, int rating, string text, bool isAnonymous, CancellationToken ct);
    Task DeleteAsync(Guid teacherId, Guid authorId, CancellationToken ct);
}
