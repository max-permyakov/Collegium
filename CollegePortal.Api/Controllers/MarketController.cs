using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CollegePortal.Api.Controllers;

[ApiController]
[Route("api/market/listings")]
[Authorize]
public class MarketController(IMarketService market) : ControllerBase
{
    private const int MaxPhotoBytes = 2 * 1024 * 1024;
    private const int MaxRequestBytes = 5 * MaxPhotoBytes + 64 * 1024;

    [HttpGet]
    public async Task<IActionResult> List(
        CancellationToken ct, bool mine = false, [StringLength(120)] string? search = null,
        MarketCategory? category = null, [Range(1, 100000)] int page = 1)
    {
        if (CurrentUserId() is not Guid userId)
            return Unauthorized();
        if (category.HasValue && !Enum.IsDefined(category.Value))
            return BadRequest(new { message = "Неизвестная категория услуги." });
        return Ok(await market.ListAsync(userId, mine, search, category, page, ct));
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct) =>
        await market.GetAsync(id, ct) is { } listing ? Ok(listing) : NotFound();

    [HttpPost]
    [RequestSizeLimit(MaxRequestBytes)]
    public Task<IActionResult> Create([FromForm] MarketListingForm form, CancellationToken ct) =>
        SaveListing(null, form, ct);

    [HttpPut("{id:guid}")]
    [RequestSizeLimit(MaxRequestBytes)]
    public Task<IActionResult> Update(Guid id, [FromForm] MarketListingForm form, CancellationToken ct) =>
        SaveListing(id, form, ct);

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        if (CurrentUserId() is not Guid userId)
            return Unauthorized();
        try
        {
            return await market.DeleteAsync(id, userId, User.IsInRole("Admin"), ct) ? NoContent() : NotFound();
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrentChange();
        }
    }

    [HttpGet("{id:guid}/photos/{photoId:guid}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> GetPhoto(Guid id, Guid photoId, CancellationToken ct, [FromQuery] bool thumbnail = false) =>
        await market.GetPhotoAsync(id, photoId, ct, thumbnail) is { } photo
            ? File(photo.Content, photo.ContentType)
            : NotFound();

    [HttpGet("{id:guid}/reviews")]
    public async Task<IActionResult> GetReviews(Guid id, CancellationToken ct, [Range(1, 100000)] int page = 1)
    {
        if (CurrentUserId() is not Guid userId)
            return Unauthorized();
        return await market.GetReviewsAsync(id, userId, page, ct) is { } reviews ? Ok(reviews) : NotFound();
    }

    [HttpPut("{id:guid}/reviews/me")]
    [RequestSizeLimit(16_384)]
    public async Task<IActionResult> SaveReview(Guid id, MarketReviewRequest request, CancellationToken ct)
    {
        if (CurrentUserId() is not Guid userId)
            return Unauthorized();
        try
        {
            return await market.SaveReviewAsync(id, userId, request.Rating, request.Text, ct) ? NoContent() : NotFound();
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrentChange();
        }
    }

    [HttpDelete("{id:guid}/reviews/me")]
    public async Task<IActionResult> DeleteReview(Guid id, CancellationToken ct)
    {
        if (CurrentUserId() is not Guid userId)
            return Unauthorized();
        try
        {
            return await market.DeleteReviewAsync(id, userId, ct) ? NoContent() : NotFound();
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrentChange();
        }
    }

    private async Task<IActionResult> SaveListing(Guid? id, MarketListingForm form, CancellationToken ct)
    {
        if (CurrentUserId() is not Guid userId)
            return Unauthorized();
        if (form.Photos.Count + form.KeepPhotoIds.Count > 5)
            return BadRequest(new { message = "Можно прикрепить до пяти фотографий." });
        if (form.Photos.Any(x => x.Length is <= 0 or > MaxPhotoBytes))
            return BadRequest(new { message = "Размер каждой фотографии должен быть от 1 байта до 2 МБ." });

        var photos = new List<byte[]>(form.Photos.Count);
        foreach (var photo in form.Photos)
        {
            var bytes = new byte[photo.Length];
            await using var stream = photo.OpenReadStream();
            await stream.ReadExactlyAsync(bytes, ct);
            photos.Add(bytes);
        }

        try
        {
            var input = new MarketListingInput(form.Title, form.Description, form.Category,
                form.TelegramUserName, form.Version, form.KeepPhotoIds, photos, form.Format, form.Terms);
            var listingId = await market.SaveAsync(id, userId, input, ct);
            if (!listingId.HasValue)
                return NotFound();
            return id.HasValue
                ? Ok(new { id = listingId.Value })
                : CreatedAtAction(nameof(Get), new { id = listingId.Value }, new { id = listingId.Value });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrentChange();
        }
    }

    private Guid? CurrentUserId() =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    private ConflictObjectResult ConcurrentChange() =>
        Conflict(new { message = "Данные уже изменились. Обновите страницу и повторите действие." });
}

public class MarketListingForm
{
    [StringLength(120)]
    public string Title { get; set; } = string.Empty;
    [StringLength(3000)]
    public string Description { get; set; } = string.Empty;
    public MarketCategory Category { get; set; }
    public MarketFormat Format { get; set; }
    public MarketTerms Terms { get; set; }
    [StringLength(33)]
    public string? TelegramUserName { get; set; }
    public Guid? Version { get; set; }
    public List<Guid> KeepPhotoIds { get; set; } = [];
    public List<IFormFile> Photos { get; set; } = [];
}

public record MarketReviewRequest(int Rating, [StringLength(1500)] string Text);
