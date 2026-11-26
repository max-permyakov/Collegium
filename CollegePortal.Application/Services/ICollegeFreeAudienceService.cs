using CollegePortal.Application.DTOs;

namespace CollegePortal.Application.Services;

public interface ICollegeFreeAudienceService
{
    /// <summary>
    /// Returns the stored snapshot for the requested date, or the most relevant
    /// snapshot when no date is specified (today before 18:00, next day after).
    /// </summary>
    Task<CollegeFreeAudiencesDto> GetAsync(DateTime? date, CancellationToken ct = default);

    /// <summary>
    /// Fetches schedules of all groups for the date, calculates free auditoriums
    /// and stores the snapshot. Returns an empty DTO when the calculation failed.
    /// </summary>
    Task<CollegeFreeAudiencesDto> ComputeAndStoreAsync(DateTime date, CancellationToken ct = default);
}
