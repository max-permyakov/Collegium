using CollegePortal.Application.DTOs;
using CollegePortal.Domain.Entities;
using CollegePortal.Domain.Enums;
using CollegePortal.Infrastructure.Data;
using CollegePortal.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace CollegePortal.Tests;

public class MarketServiceTests : IAsyncLifetime
{
    private static readonly byte[] Photo = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN4N1MQAAQRAZlW8UNMAAAAAElFTkSuQmCC");
    private readonly CollegePortalDbContext _db = new(new DbContextOptionsBuilder<CollegePortalDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private readonly Guid _seller = Guid.NewGuid();
    private readonly Guid _buyer = Guid.NewGuid();
    private readonly Guid _otherBuyer = Guid.NewGuid();
    private static readonly CancellationToken Ct = CancellationToken.None;

    public async Task InitializeAsync()
    {
        _db.Users.AddRange(
            new ApplicationUser { Id = _seller, DisplayName = "Продавец" },
            new ApplicationUser { Id = _buyer, DisplayName = "Покупатель" },
            new ApplicationUser { Id = _otherBuyer, DisplayName = "Другой покупатель" });
        await _db.SaveChangesAsync(Ct);
        _db.ChangeTracker.Clear();
    }

    public Task DisposeAsync() => _db.DisposeAsync().AsTask();

    [Fact]
    public async Task EditingListing_KeepsOnlySelectedPhotosAndRejectsStaleOrForeignEdits()
    {
        var service = new MarketService(_db);
        var id = (await service.SaveAsync(null, _seller, Listing() with { Photos = [Photo, Photo] }, Ct))!.Value;
        var original = Assert.IsType<MarketListingDto>(await service.GetAsync(id, Ct));
        Assert.Equal(2, original.PhotoIds.Length);
        Assert.Equal("student_help", original.TelegramUserName);
        _db.ChangeTracker.Clear();

        var edited = Listing() with
        {
            Title = "Проверю курсовую",
            Category = MarketCategory.Coursework,
            Version = original.Version,
            KeepPhotoIds = [original.PhotoIds[1]],
            Photos = [Photo]
        };
        Assert.Null(await service.SaveAsync(id, _buyer, edited, Ct));
        Assert.False(await service.DeleteAsync(id, _buyer, false, Ct));
        Assert.Equal(id, await service.SaveAsync(id, _seller, edited, Ct));
        _db.ChangeTracker.Clear();
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => service.SaveAsync(id, _seller, edited, Ct));

        var listings = await service.ListAsync(_seller, true, "КУРСОВУЮ", MarketCategory.Coursework, 1, Ct);
        var listing = Assert.Single(listings.Items);
        Assert.Equal(2, listing.PhotoIds.Length);
        Assert.Equal(original.PhotoIds[1], listing.PhotoIds[0]);
        Assert.Null(await service.GetPhotoAsync(id, original.PhotoIds[0], Ct));
        var photo = Assert.IsType<MarketPhotoDto>(await service.GetPhotoAsync(id, listing.PhotoIds[1], Ct));
        Assert.Equal("image/png", photo.ContentType);
        Assert.Equal(Photo, photo.Content);
        var thumbnail = await service.GetPhotoAsync(id, listing.PhotoIds[1], Ct, thumbnail: true);
        Assert.Equal("image/jpeg", thumbnail!.ContentType);
        Assert.StartsWith("FFD8", Convert.ToHexString(thumbnail.Content));
    }

    [Fact]
    public async Task Reviews_BelongToSellerAcrossListingsAndCountEachAuthorOnce()
    {
        var service = new MarketService(_db);
        var first = (await service.SaveAsync(null, _seller, Listing(), Ct))!.Value;
        var second = (await service.SaveAsync(null, _seller, Listing() with { Title = "Эссе" }, Ct))!.Value;

        await Assert.ThrowsAsync<ArgumentException>(() => service.SaveReviewAsync(first, _seller, 5, "Свой отзыв", Ct));
        await Assert.ThrowsAsync<ArgumentException>(() => service.SaveReviewAsync(first, _buyer, 6, "Неверная оценка", Ct));
        Assert.True(await service.SaveReviewAsync(first, _buyer, 3, "Первый отзыв", Ct));
        Assert.True(await service.SaveReviewAsync(second, _buyer, 5, "Обновлённый отзыв", Ct));
        Assert.True(await service.SaveReviewAsync(first, _otherBuyer, 2, "Другой отзыв", Ct));

        var reviews = Assert.IsType<MarketReviewsDto>(await service.GetReviewsAsync(first, _buyer, 1, Ct));
        Assert.Equal(2, reviews.Items.Count);
        Assert.Equal("Обновлённый отзыв", reviews.MyReview?.Text);
        var listing = Assert.IsType<MarketListingDto>(await service.GetAsync(second, Ct));
        Assert.Equal(2, listing.ReviewCount);
        Assert.Equal(3.5, listing.Rating);

        Assert.True(await service.DeleteReviewAsync(second, _buyer, Ct));
        listing = Assert.IsType<MarketListingDto>(await service.GetAsync(first, Ct));
        Assert.Equal(1, listing.ReviewCount);
        Assert.Equal(2, listing.Rating);
    }

    private static MarketListingInput Listing() =>
        new("Помощь с практической", "Разберём задания вместе", MarketCategory.Practical, "@student_help", null, [], []);
}
