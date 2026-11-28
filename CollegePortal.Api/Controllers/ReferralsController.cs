using System.Security.Claims;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace CollegePortal.Api.Controllers;

[ApiController]
[Route("api/referrals")]
[Authorize]
public class ReferralsController : ControllerBase
{
    private readonly IReferralService _referralService;
    private readonly ILogger<ReferralsController> _logger;

    public ReferralsController(
        IReferralService referralService,
        ILogger<ReferralsController> logger)
    {
        _referralService = referralService;
        _logger = logger;
    }

    [HttpGet("me")]
    public async Task<IActionResult> GetMine(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var summary = await _referralService.GetSummaryAsync(userId.Value, ct);
        return summary is null ? NotFound() : Ok(summary);
    }

    [HttpGet("shop")]
    public async Task<IActionResult> GetShop(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var shop = await _referralService.GetShopAsync(userId.Value, ct);
        return shop is null ? NotFound() : Ok(shop);
    }

    [HttpPost("shop/{code}/purchase")]
    public async Task<IActionResult> Purchase(string code, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _referralService.PurchaseAsync(userId.Value, code, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("claim")]
    public async Task<IActionResult> Claim(
        [FromBody] ClaimReferralRequestDto request,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _referralService.ClaimAsync(userId.Value, request.Code, ct);
        return Ok(result);
    }

    [AllowAnonymous]
    [HttpGet("validate/{code}")]
    public async Task<IActionResult> Validate(string code, CancellationToken ct)
    {
        var result = await _referralService.ValidateCodeAsync(code, ct);
        return Ok(result);
    }

    [HttpPut("me/nickname-color")]
    public async Task<IActionResult> SetNicknameColor(
        [FromBody] SetNicknameColorRequestDto request,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _referralService.SetNicknameColorAsync(userId.Value, request.Color, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPut("me/cosmetics")]
    public async Task<IActionResult> SetCosmetics(
        [FromBody] SetCosmeticsRequestDto request,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _referralService.SetCosmeticsAsync(userId.Value, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("me/chat-background")]
    public async Task<IActionResult> GetChatBackground(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _referralService.GetChatBackgroundAsync(userId.Value, ct);
        return result is null ? NotFound() : Ok(result);
    }

    [HttpPut("me/chat-background")]
    public async Task<IActionResult> SetChatBackground(
        [FromBody] SetChatBackgroundRequestDto request,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _referralService.SetChatBackgroundAsync(userId.Value, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("me/chat-background/image")]
    public async Task<IActionResult> GetChatBackgroundImage(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var image = await _referralService.GetChatBackgroundImageAsync(userId.Value, ct);
        if (image is null)
            return NotFound();

        if (image.UpdatedAt.HasValue)
        {
            Response.Headers["Last-Modified"] = image.UpdatedAt.Value
                .ToUniversalTime()
                .ToString("R");
        }

        Response.Headers.CacheControl = "private, max-age=86400";
        return File(image.Bytes, image.ContentType);
    }

    [HttpGet("me/appearance")]
    public async Task<IActionResult> GetAppAppearance(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _referralService.GetAppAppearanceAsync(userId.Value, ct);
        return result is null ? NotFound() : Ok(result);
    }

    [HttpPut("me/appearance")]
    public async Task<IActionResult> SetAppAppearance(
        [FromBody] SetAppAppearanceRequestDto request,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _referralService.SetAppAppearanceAsync(userId.Value, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("me/appearance/image")]
    public async Task<IActionResult> GetAppBackgroundImage(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var image = await _referralService.GetAppBackgroundImageAsync(userId.Value, ct);
        if (image is null)
            return NotFound();

        if (image.UpdatedAt.HasValue)
        {
            Response.Headers["Last-Modified"] = image.UpdatedAt.Value
                .ToUniversalTime()
                .ToString("R");
        }

        Response.Headers.CacheControl = "private, max-age=86400";
        return File(image.Bytes, image.ContentType);
    }

    [HttpGet("rewards/{code}/download")]
    public async Task<IActionResult> DownloadReward(string code, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var file = await _referralService.GetRewardFileAsync(userId.Value, code, ct);
        if (file is null)
            return NotFound(new { message = "Награда не найдена или ещё не получена" });

        if (!System.IO.File.Exists(file.StoragePath))
        {
            _logger.LogWarning(
                "Reward file for {Code} is missing on disk: {Path}",
                code,
                file.StoragePath);
            return NotFound(new
            {
                message = "Файл награды ещё не загружен на сервер. Обратитесь к администратору."
            });
        }

        Response.Headers.CacheControl = "private, no-store";
        return new PhysicalFileResult(file.StoragePath, file.ContentType)
        {
            FileDownloadName = file.FileName
        };
    }

    private Guid? GetCurrentUserId()
    {
        var claim = User.FindFirst(ClaimTypes.NameIdentifier);
        return claim != null && Guid.TryParse(claim.Value, out var id) ? id : null;
    }
}
