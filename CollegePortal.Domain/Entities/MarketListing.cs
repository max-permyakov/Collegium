using CollegePortal.Domain.Enums;

namespace CollegePortal.Domain.Entities;

public class MarketListing
{
    public Guid Id { get; set; }
    public Guid SellerId { get; set; }
    public ApplicationUser Seller { get; set; } = null!;
    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public MarketCategory Category { get; set; }
    public MarketFormat Format { get; set; }
    public MarketTerms Terms { get; set; }
    public string? TelegramUserName { get; set; }
    public DateTime CreatedAt { get; set; }
    public Guid Version { get; set; }
    public List<MarketPhoto> Photos { get; set; } = [];
}

public class MarketPhoto
{
    public Guid Id { get; set; }
    public Guid ListingId { get; set; }
    public MarketListing Listing { get; set; } = null!;
    public int Position { get; set; }
    public string ContentType { get; set; } = string.Empty;
    public byte[]? Thumbnail { get; set; }
    public byte[] Content { get; set; } = [];
}
