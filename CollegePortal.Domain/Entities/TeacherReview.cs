namespace CollegePortal.Domain.Entities;

public class TeacherReview
{
    public Guid Id { get; set; }
    public Guid TeacherId { get; set; }
    public CollegeTeacher Teacher { get; set; } = null!;
    public Guid AuthorId { get; set; }
    public ApplicationUser Author { get; set; } = null!;
    public int Rating { get; set; }
    public string Text { get; set; } = string.Empty;
    public bool IsAnonymous { get; set; }
    public DateTime UpdatedAt { get; set; }
}
