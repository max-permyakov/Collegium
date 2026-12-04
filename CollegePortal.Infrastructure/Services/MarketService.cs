using SkiaSharp;
using System.Text.RegularExpressions;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Entities;
using CollegePortal.Domain.Enums;
using CollegePortal.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace CollegePortal.Infrastructure.Services;

public class MarketService(CollegePortalDbContext db) : IMarketService
{
    private const int PageSize = 12;

    public async Task<MarketPage<MarketListingDto>> ListAsync(
        Guid userId, bool mine, string? search, MarketCategory? category, int page, CancellationToken ct)
    {
        var listings = ActiveListings();
        if (mine)
            listings = listings.Where(x => x.SellerId == userId);
        if (category.HasValue)
            listings = listings.Where(x => x.Category == category.Value);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            listings = listings.Where(x => x.Title.ToLower().Contains(term) || x.Description.ToLower().Contains(term));
        }

        var items = await SelectListings(listings.OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id).Skip((page - 1) * PageSize).Take(PageSize + 1)).ToListAsync(ct);
        return new(items.Take(PageSize).ToArray(), items.Count > PageSize);
    }

    public Task<MarketListingDto?> GetAsync(Guid id, CancellationToken ct) =>
        SelectListings(ActiveListings().Where(x => x.Id == id)).SingleOrDefaultAsync(ct);

    public async Task<Guid?> SaveAsync(Guid? id, Guid sellerId, MarketListingInput input, CancellationToken ct)
    {
        var title = TextSanitizer.Clean(input.Title);
        var description = TextSanitizer.Clean(input.Description);
        var telegram = input.TelegramUserName?.Trim().TrimStart('@');
        if (title.Length is < 1 or > 120 || description.Length is < 1 or > 3000)
            throw new ArgumentException("Укажите название до 120 символов и описание до 3000 символов.");
        if (!Enum.IsDefined(input.Format) || !Enum.IsDefined(input.Terms))
            throw new ArgumentException("Выберите формат и условия из списка.");
        if (!Enum.IsDefined(input.Category))
            throw new ArgumentException("Выберите категорию услуги.");
        if (!string.IsNullOrEmpty(telegram) && !Regex.IsMatch(telegram, @"\A[A-Za-z0-9_]{5,32}\z"))
            throw new ArgumentException("Укажите имя пользователя Telegram длиной от 5 до 32 символов.");
        if (input.Photos.Count + input.KeepPhotoIds.Count > 5)
            throw new ArgumentException("Можно прикрепить до пяти фотографий.");

        var newPhotos = input.Photos.Select(content => new MarketPhoto
        {
            Id = Guid.NewGuid(),
            Content = content,
            ContentType = GetImageType(content),
            Thumbnail = CreateThumbnail(content)
        }).ToArray();

        var listing = id.HasValue
            ? await ActiveListings().AsTracking().Include(x => x.Photos)
                .SingleOrDefaultAsync(x => x.Id == id.Value && x.SellerId == sellerId, ct)
            : new MarketListing { Id = Guid.NewGuid(), SellerId = sellerId, CreatedAt = DateTime.UtcNow };
        if (listing is null)
            return null;
        if (id.HasValue && listing.Version != input.Version)
            throw new DbUpdateConcurrencyException();

        var oldPhotos = listing.Photos.ToDictionary(x => x.Id);
        var keepIds = input.KeepPhotoIds.ToHashSet();
        if (keepIds.Count != input.KeepPhotoIds.Count || keepIds.Any(photoId => !oldPhotos.ContainsKey(photoId)))
            throw new ArgumentException("Некорректный список фотографий.");

        listing.Title = title;
        listing.Description = description;
        listing.Category = input.Category;
        listing.Format = input.Format;
        listing.Terms = input.Terms;
        listing.TelegramUserName = string.IsNullOrEmpty(telegram) ? null : telegram;
        listing.Version = Guid.NewGuid();

        if (!id.HasValue)
            db.MarketListings.Add(listing);
        db.MarketPhotos.RemoveRange(listing.Photos.Where(x => !keepIds.Contains(x.Id)).ToArray());
        for (var index = 0; index < input.KeepPhotoIds.Count; index++)
            oldPhotos[input.KeepPhotoIds[index]].Position = index;
        for (var index = 0; index < newPhotos.Length; index++)
        {
            newPhotos[index].ListingId = listing.Id;
            newPhotos[index].Position = keepIds.Count + index;
        }
        db.MarketPhotos.AddRange(newPhotos);
        await db.SaveChangesAsync(ct);
        return listing.Id;
    }

    public async Task<bool> DeleteAsync(Guid id, Guid userId, bool isAdmin, CancellationToken ct)
    {
        var listing = await db.MarketListings.SingleOrDefaultAsync(x => x.Id == id && (isAdmin || x.SellerId == userId), ct);
        if (listing is null)
            return false;

        db.MarketListings.Remove(listing);
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<MarketPhotoDto?> GetPhotoAsync(Guid listingId, Guid photoId, CancellationToken ct, bool thumbnail = false)
    {
        var photos = db.MarketPhotos.Where(x => x.ListingId == listingId && x.Id == photoId && x.Listing.Seller.IsActive);
        if (!thumbnail)
            return await photos.Select(x => new MarketPhotoDto(x.ContentType, x.Content)).SingleOrDefaultAsync(ct);

        var preview = await photos.Select(x => x.Thumbnail).SingleOrDefaultAsync(ct);
        if (preview is null)
        {
            // Older listings acquire a thumbnail on their first catalogue visit.
            var photo = await photos.SingleOrDefaultAsync(ct);
            if (photo is null) return null;
            try { preview = CreateThumbnail(photo.Content); }
            catch (ArgumentException) { return null; }
            photo.Thumbnail = preview;
            await db.SaveChangesAsync(ct);
        }
        return new MarketPhotoDto("image/jpeg", preview);
    }

    private static byte[] CreateThumbnail(byte[] content)
    {
        using var encoded = SKData.CreateCopy(content);
        using var codec = SKCodec.Create(encoded) ?? throw new ArgumentException("Не удалось прочитать фотографию.");
        var info = codec.Info;
        if ((long)info.Width * info.Height > 16_000_000)
            throw new ArgumentException("Максимальное разрешение фото — 16 мегапикселей.");
        var scale = Math.Min(1d, 480d / Math.Max(info.Width, info.Height));
        using var original = SKBitmap.Decode(codec) ?? throw new ArgumentException("Фотография повреждена.");
        using var preview = original.Resize(new SKImageInfo(Math.Max(1, (int)(info.Width * scale)), Math.Max(1, (int)(info.Height * scale))),
            new SKSamplingOptions(SKFilterMode.Linear)) ?? throw new ArgumentException("Не удалось создать миниатюру.");
        using var compressed = preview.Encode(SKEncodedImageFormat.Jpeg, 77);
        return compressed.ToArray();
    }

    public async Task<MarketReviewsDto?> GetReviewsAsync(Guid listingId, Guid userId, int page, CancellationToken ct)
    {
        var sellerId = await FindSellerAsync(listingId, ct);
        if (!sellerId.HasValue)
            return null;

        var reviews = db.MarketReviews.AsNoTracking().Where(x => x.SellerId == sellerId.Value && x.Author.IsActive)
            .Select(x => new MarketReviewDto(x.AuthorId, x.Author.DisplayName, x.Rating, x.Text, x.UpdatedAt));
        var items = await reviews.OrderByDescending(x => x.UpdatedAt).ThenByDescending(x => x.AuthorId)
            .Skip((page - 1) * PageSize).Take(PageSize + 1).ToListAsync(ct);
        var mine = await reviews.SingleOrDefaultAsync(x => x.AuthorId == userId, ct);
        return new(items.Take(PageSize).ToArray(), items.Count > PageSize, mine);
    }

    public async Task<bool> SaveReviewAsync(Guid listingId, Guid authorId, int rating, string text, CancellationToken ct)
    {
        var sellerId = await FindSellerAsync(listingId, ct);
        if (!sellerId.HasValue)
            return false;
        if (sellerId.Value == authorId)
            throw new ArgumentException("Нельзя оставить отзыв о себе.");
        text = TextSanitizer.Clean(text);
        if (rating is < 1 or > 5 || text.Length is < 1 or > 1500)
            throw new ArgumentException("Выберите оценку от 1 до 5 и напишите отзыв до 1500 символов.");

        var review = await db.MarketReviews.FindAsync([sellerId.Value, authorId], ct);
        if (review is null)
        {
            review = new MarketReview { SellerId = sellerId.Value, AuthorId = authorId };
            db.MarketReviews.Add(review);
        }
        SetReview(review, rating, text);

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "PK_MarketReviews" })
        {
            db.Entry(review).State = EntityState.Detached;
            review = await db.MarketReviews.FindAsync([sellerId.Value, authorId], ct);
            if (review is null)
                throw new DbUpdateConcurrencyException();
            SetReview(review, rating, text);
            await db.SaveChangesAsync(ct);
        }
        return true;
    }

    public async Task<bool> DeleteReviewAsync(Guid listingId, Guid authorId, CancellationToken ct)
    {
        var sellerId = await FindSellerAsync(listingId, ct);
        if (!sellerId.HasValue)
            return false;
        var review = await db.MarketReviews.FindAsync([sellerId.Value, authorId], ct);
        if (review is not null)
        {
            db.MarketReviews.Remove(review);
            await db.SaveChangesAsync(ct);
        }
        return true;
    }

    private IQueryable<MarketListing> ActiveListings() =>
        db.MarketListings.AsNoTracking().Where(x => x.Seller.IsActive);

    private IQueryable<MarketListingDto> SelectListings(IQueryable<MarketListing> listings)
    {
        var reviews = db.MarketReviews.Where(x => x.Author.IsActive);
        return listings.Select(x => new MarketListingDto(
            x.Id, x.SellerId, x.Seller.DisplayName, x.Title, x.Description, x.Category,
            x.TelegramUserName, x.CreatedAt, x.Version,
            x.Photos.OrderBy(p => p.Position).Select(p => p.Id).ToArray(),
            reviews.Where(r => r.SellerId == x.SellerId).Average(r => (double?)r.Rating),
            reviews.Count(r => r.SellerId == x.SellerId), x.Format, x.Terms));
    }

    private Task<Guid?> FindSellerAsync(Guid id, CancellationToken ct) =>
        ActiveListings().Where(x => x.Id == id).Select(x => (Guid?)x.SellerId).SingleOrDefaultAsync(ct);

    private static void SetReview(MarketReview review, int rating, string text)
    {
        review.Rating = rating;
        review.Text = text;
        review.UpdatedAt = DateTime.UtcNow;
    }

    private static string GetImageType(ReadOnlySpan<byte> content)
    {
        if (content.Length > 2 * 1024 * 1024)
            throw new ArgumentException("Размер каждой фотографии должен быть не больше 2 МБ.");
        if (content.Length >= 4 && content.StartsWith(new byte[] { 0xff, 0xd8, 0xff }) &&
            content.EndsWith(new byte[] { 0xff, 0xd9 }))
            return "image/jpeg";
        if (content.Length >= 33 && content.StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }) &&
            content.Slice(12, 4).SequenceEqual("IHDR"u8))
            return "image/png";
        if (content.Length >= 20 && content.StartsWith("RIFF"u8) && content.Slice(8, 4).SequenceEqual("WEBP"u8))
            return "image/webp";
        throw new ArgumentException("Загрузите фотографию в формате JPEG, PNG или WebP.");
    }
}
