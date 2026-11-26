namespace CollegePortal.Domain.Entities;

/// <summary>
/// Daily snapshot of auditorium occupancy calculated from all group schedules.
/// Stored once per calendar day (Moscow) and refreshed by the background job
/// at 18:00 for the next day.
/// </summary>
public class CollegeFreeAudienceSnapshot
{
    public Guid Id { get; set; }

    /// <summary>Moscow calendar date stored as UTC midnight.</summary>
    public DateTime Date { get; set; }

    public string FreeAudiencesJson { get; set; } = "[]";

    public string OccupiedAudiencesJson { get; set; } = "[]";

    public int GroupsChecked { get; set; }

    public int GroupsWithSchedule { get; set; }

    public int GroupsFailed { get; set; }

    public int LessonsCount { get; set; }

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
