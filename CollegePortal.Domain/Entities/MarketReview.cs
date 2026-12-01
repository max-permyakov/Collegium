namespace CollegePortal.Domain.Entities;

public class MarketReview
{
    public Guid SellerId { get; set; }
    public Guid AuthorId { get; set; }
    public ApplicationUser Author { get; set; } = null!;
    public int Rating { get; set; }
    public string Text { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; }
}
