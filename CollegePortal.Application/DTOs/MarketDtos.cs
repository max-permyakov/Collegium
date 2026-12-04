using CollegePortal.Domain.Enums;

namespace CollegePortal.Application.DTOs;

public record MarketListingDto(
    Guid Id, Guid SellerId, string SellerName, string Title, string Description,
    MarketCategory Category, string? TelegramUserName, DateTime CreatedAt,
    Guid Version, Guid[] PhotoIds, double? Rating, int ReviewCount, MarketFormat Format, MarketTerms Terms);

public record MarketReviewDto(Guid AuthorId, string AuthorName, int Rating, string Text, DateTime UpdatedAt);

public record MarketPage<T>(IReadOnlyList<T> Items, bool HasMore);

public record MarketReviewsDto(IReadOnlyList<MarketReviewDto> Items, bool HasMore, MarketReviewDto? MyReview);

public record MarketListingInput(
    string Title, string Description, MarketCategory Category, string? TelegramUserName,
    Guid? Version, IReadOnlyList<Guid> KeepPhotoIds, IReadOnlyList<byte[]> Photos,
    MarketFormat Format = MarketFormat.Unspecified, MarketTerms Terms = MarketTerms.Unspecified);

public record MarketPhotoDto(string ContentType, byte[] Content);
