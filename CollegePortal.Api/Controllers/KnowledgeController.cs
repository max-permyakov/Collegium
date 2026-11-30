using System.Security.Claims;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegePortal.Api.Controllers;

/// <summary>
/// Shared group knowledge base. Any signed-in user can read and upload;
/// deleting is limited to the uploader or an admin. The 3 GB/day allowance is
/// enforced in <see cref="IKnowledgeService"/>.
/// </summary>
[ApiController]
[Route("api/knowledge")]
[Authorize]
public class KnowledgeController : ControllerBase
{
    /// <summary>Matches the single-file cap used by the service and the chat uploads.</summary>
    private const long MaxRequestBodyBytes = 537_000_000;

    private readonly IKnowledgeService _knowledgeService;
    private readonly ILogger<KnowledgeController> _logger;

    public KnowledgeController(
        IKnowledgeService knowledgeService,
        ILogger<KnowledgeController> logger)
    {
        _knowledgeService = knowledgeService;
        _logger = logger;
    }

    [HttpGet("overview")]
    public async Task<IActionResult> GetOverview(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        return Ok(await _knowledgeService.GetOverviewAsync(userId.Value, ct));
    }

    [HttpGet("files")]
    public async Task<IActionResult> GetFiles(
        [FromQuery] string? group,
        [FromQuery] string? category,
        [FromQuery] string? search,
        [FromQuery] Guid? folderId,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 30,
        CancellationToken ct = default)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        KnowledgeFileCategory? parsedCategory = null;
        if (!string.IsNullOrWhiteSpace(category))
        {
            if (!Enum.TryParse<KnowledgeFileCategory>(category, ignoreCase: true, out var parsed))
                return BadRequest(new { message = "Неизвестный раздел базы знаний" });

            parsedCategory = parsed;
        }

        var result = await _knowledgeService.GetFilesAsync(
            userId.Value,
            User.IsInRole("Admin"),
            group,
            parsedCategory,
            search,
            folderId,
            page,
            pageSize,
            ct);

        return Ok(result);
    }

    [HttpGet("folders")]
    public async Task<IActionResult> GetFolders(
        [FromQuery] string? group,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        return Ok(await _knowledgeService.GetFoldersAsync(
            userId.Value,
            User.IsInRole("Admin"),
            group,
            ct));
    }

    [HttpPost("folders")]
    public async Task<IActionResult> CreateFolder(
        [FromBody] CreateKnowledgeFolderRequest request,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _knowledgeService.CreateFolderAsync(
            userId.Value,
            request.GroupKey,
            request.Name,
            request.Description,
            ct);

        return result.Success
            ? Ok(result)
            : BadRequest(new { message = result.Error });
    }

    [HttpDelete("folders/{id:guid}")]
    public async Task<IActionResult> DeleteFolder(Guid id, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _knowledgeService.DeleteFolderAsync(
            userId.Value,
            User.IsInRole("Admin"),
            id,
            ct);

        return result.Success
            ? Ok(new { deleted = true })
            : BadRequest(new { message = result.Error });
    }

    /// <summary>
    /// Raw-body upload: metadata arrives via query (?group=ИСП&amp;category=Practical
    /// &amp;fileName=...), the binary via the request body, so large files never
    /// materialize in memory.
    /// </summary>
    [HttpPost("files")]
    [RequestSizeLimit(MaxRequestBodyBytes)]
    public async Task<IActionResult> Upload(
        [FromQuery] string? group,
        [FromQuery] string? category,
        [FromQuery] string? fileName,
        [FromQuery] string? description,
        [FromQuery] Guid? folderId,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        if (Request.ContentLength is > MaxRequestBodyBytes)
            return BadRequest(new { message = "Файл больше 512 МБ" });

        KnowledgeFileCategory? parsedCategory = null;
        if (!string.IsNullOrWhiteSpace(category))
        {
            if (!Enum.TryParse<KnowledgeFileCategory>(category, ignoreCase: true, out var parsed))
                return BadRequest(new { message = "Неизвестный раздел базы знаний" });

            parsedCategory = parsed;
        }

        var result = await _knowledgeService.SaveAsync(
            userId.Value,
            group,
            parsedCategory,
            fileName,
            Request.ContentType,
            Request.ContentLength,
            Request.Body,
            description,
            folderId,
            ct);

        return result.Success ? Ok(result) : BadRequest(new { message = result.Error, quota = result.Quota });
    }

    [HttpGet("files/{id:guid}/download")]
    public async Task<IActionResult> Download(Guid id, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var file = await _knowledgeService.GetFileAsync(id, ct);
        if (file is null)
            return NotFound(new { message = "Файл не найден" });

        try
        {
            if (!System.IO.File.Exists(file.PhysicalPath))
            {
                _logger.LogWarning("Knowledge file {FileId} is missing on disk: {Path}", id, file.PhysicalPath);
                return NotFound(new { message = "Файл не найден на диске" });
            }

            return new PhysicalFileResult(file.PhysicalPath, file.ContentType)
            {
                FileDownloadName = file.FileName,
                LastModified = new DateTimeOffset(file.CreatedAt, TimeSpan.Zero),
                EnableRangeProcessing = true
            };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Serving knowledge file {FileId} failed", id);
            return StatusCode(500, new { message = "Не удалось отдать файл" });
        }
    }

    [HttpDelete("files/{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _knowledgeService.DeleteAsync(
            userId.Value,
            User.IsInRole("Admin"),
            id,
            ct);

        return result.Success
            ? Ok(new { deleted = true })
            : BadRequest(new { message = result.Error });
    }

    private Guid? GetCurrentUserId()
    {
        var claim = User.FindFirst(ClaimTypes.NameIdentifier);
        return claim != null && Guid.TryParse(claim.Value, out var id) ? id : null;
    }
}
