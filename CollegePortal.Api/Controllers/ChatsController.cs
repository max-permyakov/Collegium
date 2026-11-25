using System.Security.Claims;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Enums;
using CollegePortal.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegePortal.Api.Controllers;

[ApiController]
[Route("api/chats")]
[Authorize]
public class ChatsController : ControllerBase
{
    /// <summary>Matches the biggest allowed upload: 512 MB attachments.</summary>
    private const long MaxRequestBodyBytes = 537_000_000;

    private readonly IChatService _chatService;
    private readonly IChatFileStore _fileStore;
    private readonly ILogger<ChatsController> _logger;

    public ChatsController(IChatService chatService, IChatFileStore fileStore, ILogger<ChatsController> logger)
    {
        _chatService = chatService;
        _fileStore = fileStore;
        _logger = logger;
    }

    [HttpGet("unread-total")]
    public async Task<IActionResult> UnreadTotal(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        return Ok(new { count = await _chatService.UnreadTotalAsync(userId.Value, ct) });
    }

    [HttpGet("search")]
    public async Task<IActionResult> Search([FromQuery] string? q, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        return Ok(await _chatService.SearchAsync(userId.Value, q, ct));
    }

    [HttpPost("find-or-create/{otherUserId:guid}")]
    public async Task<IActionResult> FindOrCreate(Guid otherUserId, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        try
        {
            var chat = await _chatService.FindOrCreateAsync(userId.Value, otherUserId, ct);
            if (chat == null)
                return NotFound(new { message = "Пользователь не найден" });
            return Ok(chat);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>Returns the caller's «Избранное» thread, creating it on first access.</summary>
    [HttpPost("saved")]
    public async Task<IActionResult> GetOrCreateSaved(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        return Ok(await _chatService.GetOrCreateSpecialAsync(userId.Value, ChatKind.Saved, ct));
    }

    /// <summary>Returns the caller's «Поддержка» thread, creating it on first access.</summary>
    [HttpPost("support")]
    public async Task<IActionResult> GetOrCreateSupport(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        return Ok(await _chatService.GetOrCreateSpecialAsync(userId.Value, ChatKind.Support, ct));
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetChat(Guid id, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var chat = await _chatService.GetAsync(id, userId.Value, User.IsInRole("Admin"), ct);
        return chat == null ? NotFound(new { message = "Чат не найден" }) : Ok(chat);
    }

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        return Ok(await _chatService.GetListAsync(userId.Value, ct));
    }

    [HttpGet("{id:guid}/messages")]
    public async Task<IActionResult> GetMessages(
        Guid id,
        [FromQuery] int? latest,
        [FromQuery] long? beforeSeq,
        [FromQuery] long? afterSeq,
        [FromQuery] int? limit,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var messages = await _chatService.GetMessagesAsync(
            id, userId.Value, latest, beforeSeq, afterSeq, limit, User.IsInRole("Admin"), ct);
        return messages == null ? NotFound(new { message = "Чат не найден" }) : Ok(messages);
    }

    /// <summary>
    /// Attachments of one chat for the info panel: media, files, audio or links.
    /// Returned newest first; the client groups them exactly as requested.
    /// </summary>
    [HttpGet("{id:guid}/attachments")]
    public async Task<IActionResult> GetAttachments(
        Guid id,
        [FromQuery] string kind,
        [FromQuery] int? limit,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var messages = await _chatService.GetAttachmentsAsync(
            id, userId.Value, kind, limit, User.IsInRole("Admin"), ct);
        return messages == null ? NotFound(new { message = "Чат не найден" }) : Ok(messages);
    }

    /// <summary>In-chat message search: only messages of this conversation.</summary>
    [HttpGet("{id:guid}/search")]
    public async Task<IActionResult> SearchMessages(
        Guid id,
        [FromQuery] string? q,
        [FromQuery] int? limit,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var messages = await _chatService.SearchMessagesAsync(
            id, userId.Value, q, limit, User.IsInRole("Admin"), ct);
        return messages == null ? NotFound(new { message = "Чат не найден" }) : Ok(messages);
    }

    [HttpPost("{id:guid}/messages")]
    public async Task<IActionResult> SendMessage(Guid id, [FromBody] SendChatMessageDto? dto, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _chatService.SendAsync(
            id, userId.Value, dto ?? new SendChatMessageDto(null, null, null), User.IsInRole("Admin"), ct);
        if (result.Error != null)
            return BadRequest(new { message = result.Error });
        return Ok(result.Message);
    }

    /// <summary>
    /// Raw-body upload: the request stream is written straight to disk, so even
    /// a 512 MB attachment never materializes in memory. Metadata arrives via
    /// query (?kind=file|voice|circle&fileName=...), the binary via the body.
    /// </summary>
    [HttpPost("{id:guid}/upload")]
    [RequestSizeLimit(537_000_000)]
    public async Task<IActionResult> Upload(
        Guid id,
        [FromQuery] string kind,
        [FromQuery] string? fileName,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        if (Request.ContentLength is > MaxRequestBodyBytes)
            return BadRequest(new { message = "Файл превышает лимит 512 МБ" });

        var contentType = Request.ContentType;

        try
        {
            var result = await _chatService.SaveUploadAsync(
                id, userId.Value, kind, Request.Body, fileName, contentType, User.IsInRole("Admin"), ct);
            if (result.Error != null)
                return BadRequest(new { message = result.Error });
            return Ok(result.Upload);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
    }

    [HttpPost("{id:guid}/read")]
    public async Task<IActionResult> MarkRead(Guid id, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var ok = await _chatService.MarkReadAsync(id, userId.Value, User.IsInRole("Admin"), ct);
        return ok ? Ok(new { updated = true }) : NotFound(new { message = "Чат не найден" });
    }

    /// <summary>Heartbeat: the caller has this chat open, so new messages need no notification.</summary>
    [HttpPost("{id:guid}/presence")]
    public async Task<IActionResult> Presence(Guid id, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var ok = await _chatService.TouchPresenceAsync(id, userId.Value, User.IsInRole("Admin"), ct);
        return ok ? Ok(new { watching = true }) : NotFound(new { message = "Чат не найден" });
    }

    [HttpDelete("messages/{messageId:long}")]
    public async Task<IActionResult> DeleteMessage(long messageId, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _chatService.DeleteMessageAsync(messageId, userId.Value, ct);
        return result.Success ? Ok() : BadRequest(new { message = result.Error });
    }

    [HttpPatch("messages/{messageId:long}")]
    public async Task<IActionResult> EditMessage(long messageId, [FromBody] UpdateChatMessageDto? dto, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _chatService.EditMessageAsync(messageId, userId.Value, dto ?? new UpdateChatMessageDto(""), ct);
        if (result.Error != null)
            return BadRequest(new { message = result.Error });
        return Ok(result.Message);
    }

    [HttpPost("messages/{messageId:long}/forward")]
    public async Task<IActionResult> ForwardMessage(long messageId, [FromBody] ForwardChatMessageDto? dto, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        if (dto == null)
            return BadRequest(new { message = "Не передан чат назначения" });

        var result = await _chatService.ForwardMessageAsync(messageId, userId.Value, dto.TargetChatId, User.IsInRole("Admin"), ct);
        if (result.Error != null)
            return BadRequest(new { message = result.Error });
        return Ok(result.Message);
    }

    /// <summary>Typing / recording indicator; empty or missing activity clears it.</summary>
    [HttpPost("{id:guid}/status")]
    public async Task<IActionResult> SetStatus(Guid id, [FromBody] SetChatActivityDto? dto, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var ok = await _chatService.SetActivityAsync(id, userId.Value, dto?.Activity, ct);
        return ok ? Ok(new { active = true }) : NotFound(new { message = "Чат не найден" });
    }

    /// <summary>Header status of the conversation partner for the direct chat.</summary>
    [HttpGet("{id:guid}/presence")]
    public async Task<IActionResult> GetPresence(Guid id, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var presence = await _chatService.GetPresenceAsync(id, userId.Value, ct);
        return presence == null ? NotFound(new { message = "Чат не найден" }) : Ok(presence);
    }

    /// <summary>Закрепить / открепить чат в списке вызывающего.</summary>
    [HttpPost("{id:guid}/pin")]
    public async Task<IActionResult> SetPinned(Guid id, [FromBody] SetChatPinnedDto? dto, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var ok = await _chatService.SetPinnedAsync(id, userId.Value, dto?.Pinned ?? false, ct);
        return ok ? Ok(new { pinned = dto?.Pinned ?? false }) : NotFound(new { message = "Чат не найден" });
    }

    /// <summary>Удалить чат из списка вызывающего (не удаляет и не скрывает его у собеседника).</summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteChat(Guid id, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _chatService.DeleteChatAsync(id, userId.Value, ct);
        return result.Success ? Ok() : BadRequest(new { message = result.Error });
    }

    /// <summary>
    /// Streams a chat attachment with cookie auth (works for img/video/audio
    /// and plain downloads) and HTTP range processing so media controls seek.
    /// Каждая ошибка логируется и возвращается с текстом — «пустые» 500 не дают
    /// разглядеть настоящую причину сбоя выдачи файла.
    /// </summary>
    [HttpGet("files/{messageId:long}")]
    public async Task<IActionResult> GetFile(long messageId, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        ChatFileAccess? access;
        try
        {
            access = await _chatService.GetFileAsync(messageId, userId.Value, User.IsInRole("Admin"), ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Reading chat file metadata failed for message {MessageId}", messageId);
            return StatusCode(500, new { message = $"Ошибка чтения метаданных файла: {ex.Message}" });
        }

        if (access == null)
            return NotFound(new { message = "Файл не найден" });

        string path;
        try
        {
            path = _fileStore.GetPath(access.StorageKey);
        }
        catch (ArgumentException ex)
        {
            _logger.LogWarning(
                "Message {MessageId} has a broken storage key {StorageKey}: {Error}",
                messageId,
                access.StorageKey,
                ex.Message);
            return NotFound(new { message = "Некорректный путь файла" });
        }

        if (!System.IO.File.Exists(path))
        {
            _logger.LogWarning(
                "Chat file is missing on disk: {Path} (message {MessageId})",
                path,
                messageId);
            return NotFound(new { message = "Файл не найден на сервере" });
        }

        try
        {
            Response.Headers.CacheControl = "private, max-age=3600";
            var lastModified = new DateTimeOffset(access.CreatedAt, TimeSpan.Zero);

            var forceDownload = Request.Query.ContainsKey("download");
            return new PhysicalFileResult(path, access.ContentType)
            {
                FileDownloadName = forceDownload || !access.Inline ? access.FileName : string.Empty,
                LastModified = lastModified,
                EnableRangeProcessing = true
            };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Serving chat file {Path} (message {MessageId}) failed", path, messageId);
            return StatusCode(500, new { message = $"Не удалось выдать файл: {ex.Message}" });
        }
    }

    private Guid? GetCurrentUserId()
    {
        var claim = User.FindFirst(ClaimTypes.NameIdentifier);
        if (claim != null && Guid.TryParse(claim.Value, out var id))
            return id;
        return null;
    }
}
