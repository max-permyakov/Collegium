using CollegePortal.Application.DTOs;
using CollegePortal.Domain.Enums;

namespace CollegePortal.Application.Services;

public interface IMarketService
{
    Task<MarketPage<MarketListingDto>> ListAsync(Guid userId, bool mine, string? search, MarketCategory? category, int page, CancellationToken ct);
    Task<MarketListingDto?> GetAsync(Guid id, CancellationToken ct);
    Task<Guid?> SaveAsync(Guid? id, Guid sellerId, MarketListingInput input, CancellationToken ct);
    Task<bool> DeleteAsync(Guid id, Guid userId, bool isAdmin, CancellationToken ct);
    Task<MarketPhotoDto?> GetPhotoAsync(Guid listingId, Guid photoId, CancellationToken ct, bool thumbnail = false);
    Task<MarketReviewsDto?> GetReviewsAsync(Guid listingId, Guid userId, int page, CancellationToken ct);
    Task<bool> SaveReviewAsync(Guid listingId, Guid authorId, int rating, string text, CancellationToken ct);
    Task<bool> DeleteReviewAsync(Guid listingId, Guid authorId, CancellationToken ct);
}
