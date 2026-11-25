using System.Linq.Expressions;
using System.Net.Mime;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Entities;
using CollegePortal.Domain.Enums;
using CollegePortal.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CollegePortal.Infrastructure.Services;

internal static class ChatEntityExtensions
{
    /// <summary>Id of the participant that is not <paramref name="currentUserId"/>, or null for a stranger.</summary>
    public static Guid? Other(this Chat chat, Guid currentUserId) =>
        chat.User1Id == currentUserId ? chat.User2Id :
        chat.User2Id == currentUserId ? chat.User1Id : null;
}

/// <summary>
/// Direct (1:1) user-to-user chats: listing, cursor pagination, attachments on
/// disk, read receipts and message notifications. Storage for binaries is
/// delegated to IChatFileStore; notification fan-out to INotificationService.
/// </summary>
public class ChatService : IChatService
{
    public const int MaxTextLength = 4000;

    /// <summary>Hard cap for file attachments (512 MB).</summary>
    public const long MaxFileBytes = 512L * 1024 * 1024;

    /// <summary>Voice notes are short recordings; a higher cap forbids them as a file transfer channel.</summary>
    public const long MaxVoiceBytes = 25L * 1024 * 1024;

    /// <summary>Video circles are one minute long, but bitrate varies by codec.</summary>
    public const long MaxCircleBytes = 100L * 1024 * 1024;

    public const int MaxVoiceSeconds = 600;
    public const int MaxCircleSeconds = 60;

    private const int DefaultMessagesLimit = 50;
    private const int MaxMessagesLimit = 500;
    private const int MaxSearchResults = 10;
    private const int MaxMessageSearchResults = 25;
    private const int DefaultAttachmentLimit = 200;
    private const int MaxAttachmentLimit = 500;
    private const int DefaultInChatSearchLimit = 50;
    private const int MaxInChatSearchLimit = 100;

    private static readonly TimeSpan UploadTtl = TimeSpan.FromHours(24);

    /// <summary>
    /// Message projection used by the feed. It must be applied *after* filtering,
    /// ordering and paging: EF Core cannot translate a query that sorts or filters
    /// by a DTO constructor's members.
    /// </summary>
    private static readonly Expression<Func<ChatMessage, ChatMessageDto>> MessageDtoProjection =
        m => new ChatMessageDto(
            m.Id,
            m.ChatId,
            m.SenderId,
            m.Sender.DisplayName,
            null,
            m.Kind,
            m.Text,
            m.FileName,
            m.SizeBytes,
            m.ContentType,
            m.DurationMs,
            m.CreatedAt,
            m.ReadAt,
            m.DeletedAt,
            m.EditedAt,
            m.Sender.NicknameColor);

    private readonly CollegePortalDbContext _dbContext;
    private readonly INotificationService _notifications;
    private readonly IChatFileStore _fileStore;
    private readonly IChatPresenceTracker _presence;
    private readonly ILogger<ChatService> _logger;

    public ChatService(
        CollegePortalDbContext dbContext,
        INotificationService notifications,
        IChatFileStore fileStore,
        IChatPresenceTracker presence,
        ILogger<ChatService> logger)
    {
        _dbContext = dbContext;
        _notifications = notifications;
        _fileStore = fileStore;
        _presence = presence;
        _logger = logger;
    }

    public async Task<ChatListItemDto[]> GetListAsync(Guid userId, CancellationToken ct = default)
    {
        // «Избранное» и «Поддержка» exist for every user and are always listed.
        await EnsureSpecialChatsAsync(userId, ct);

        var chats = await _dbContext.Chats.AsNoTracking()
            .Where(c => c.User1Id == userId || c.User2Id == userId)
            // Скрытый удаляется самостоятельно: список не показывает его, пока собеседник снова не напишет.
            .Where(c => c.User1Id != userId || !c.HiddenByUser1)
            .Where(c => c.User2Id != userId || !c.HiddenByUser2)
            .Select(c => new
            {
                c.Id,
                c.Kind,
                c.CreatedAt,
                c.LastMessageAt,
                Pinned = c.User1Id == userId ? c.PinnedByUser1 : c.PinnedByUser2,
                OtherId = c.User1Id == userId ? c.User2Id : c.User1Id
            })
            .ToListAsync(ct);

        return await BuildListItemsAsync(
            chats.Select(c => (c.Id, c.Kind, c.OtherId, c.LastMessageAt ?? c.CreatedAt, c.Pinned)).ToArray(),
            userId,
            ct);
    }

    public async Task<ChatSearchResultDto> SearchAsync(Guid userId, string? query, CancellationToken ct = default)
    {
        var q = (query ?? string.Empty).Trim();
        if (q.Length == 0)
            return new ChatSearchResultDto([], [], []);

        var lowered = q.ToLowerInvariant();

        var list = await GetListAsync(userId, ct);
        var chats = list
            .Where(c => c.Kind == ChatKind.Direct)
            .Where(c => c.OtherUser.DisplayName?.ToLowerInvariant().Contains(lowered) == true)
            .Take(MaxSearchResults)
            .ToArray();

        var users = await _dbContext.Users.AsNoTracking()
            .Where(u => u.Id != userId && u.IsActive && u.DisplayName.ToLower().Contains(lowered))
            .OrderBy(u => u.DisplayName)
            .Take(MaxSearchResults)
            .Select(u => new ChatUserDto(
                u.Id,
                u.DisplayName,
                u.StudentProfile != null && u.StudentProfile.AvatarDataUrl != null,
                u.StudentProfile != null && u.StudentProfile.StudyGroup != null ? u.StudentProfile.StudyGroup.Name : null,
                u.NicknameColor))
            .ToListAsync(ct);

        // Message search is scoped to the visible chat list, so hidden chats and
        // foreign conversations never leak through the search endpoint.
        var messages = Array.Empty<ChatMessageHitDto>();
        if (list.Length > 0)
        {
            var chatIds = list.Select(c => c.Id).ToArray();
            var rows = await _dbContext.ChatMessages.AsNoTracking()
                .Where(m => chatIds.Contains(m.ChatId))
                .Where(m => m.DeletedAt == null && m.Text != null && m.Text.ToLower().Contains(lowered))
                .OrderByDescending(m => m.Id)
                .Take(MaxMessageSearchResults)
                .Select(MessageDtoProjection)
                .ToArrayAsync(ct);

            var byId = list.ToDictionary(c => c.Id);
            messages = rows
                .Where(m => byId.ContainsKey(m.ChatId))
                .Select(m =>
                {
                    var chat = byId[m.ChatId];
                    return new ChatMessageHitDto(m.ChatId, chat.Kind, chat.OtherUser, m);
                })
                .ToArray();
        }

        return new ChatSearchResultDto(chats, users.ToArray(), messages);
    }

    public async Task<ChatMessageDto[]?> GetAttachmentsAsync(
        Guid chatId,
        Guid userId,
        string kind,
        int? limit = null,
        bool isAdmin = false,
        CancellationToken ct = default)
    {
        if (!await CanAccessChatAsync(chatId, userId, isAdmin, ct))
            return null;

        var take = Math.Clamp(limit ?? DefaultAttachmentLimit, 1, MaxAttachmentLimit);

        var query = _dbContext.ChatMessages
            .AsNoTracking()
            .Where(m => m.ChatId == chatId && m.DeletedAt == null);

        query = kind switch
        {
            "media" => query.Where(m =>
                m.Kind == ChatMessageKind.VideoCircle ||
                (m.Kind == ChatMessageKind.File &&
                 m.ContentType != null &&
                 (m.ContentType.StartsWith("image/") || m.ContentType.StartsWith("video/")))),
            "files" => query.Where(m =>
                m.Kind == ChatMessageKind.File &&
                (m.ContentType == null ||
                 (!m.ContentType.StartsWith("image/") &&
                  !m.ContentType.StartsWith("video/") &&
                  !m.ContentType.StartsWith("audio/")))),
            "audio" => query.Where(m =>
                m.Kind == ChatMessageKind.Voice ||
                (m.Kind == ChatMessageKind.File &&
                 m.ContentType != null &&
                 m.ContentType.StartsWith("audio/"))),
            "links" => query.Where(m =>
                m.Kind == ChatMessageKind.Text &&
                m.Text != null &&
                (m.Text.Contains("http://") || m.Text.Contains("https://"))),
            _ => query.Where(_ => false)
        };

        return await query
            .OrderByDescending(m => m.Id)
            .Take(take)
            .Select(MessageDtoProjection)
            .ToArrayAsync(ct);
    }

    public async Task<ChatDto?> GetAsync(Guid chatId, Guid userId, bool isAdmin = false, CancellationToken ct = default)
    {
        _logger.LogDebug("Loading chat {ChatId}", chatId);

        var chat = await _dbContext.Chats.AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == chatId, ct);
        if (chat == null)
            return null;

        var otherId = chat.Other(userId);
        if (otherId == null)
        {
            // Admins may open any Support thread; the «other side» is its owner.
            if (!(isAdmin && chat.Kind == ChatKind.Support))
                return null;
            otherId = chat.User1Id;
        }

        return await BuildChatDtoAsync(chat.Id, chat.Kind, otherId.Value, chat.CreatedAt, ct);
    }

    public async Task<ChatDto?> FindOrCreateAsync(Guid userId, Guid otherUserId, CancellationToken ct = default)
    {
        if (userId == otherUserId)
            throw new ArgumentException("Нельзя создать чат с самим собой");

        var targetExists = await _dbContext.Users
            .AsNoTracking()
            .AnyAsync(u => u.Id == otherUserId && u.IsActive, ct);
        if (!targetExists)
            return null;

        var (user1Id, user2Id) = NormalizePair(userId, otherUserId);

        var existing = await _dbContext.Chats.AsNoTracking()
            .FirstOrDefaultAsync(c => c.User1Id == user1Id && c.User2Id == user2Id && c.Kind == ChatKind.Direct, ct);
        if (existing != null)
            return await BuildChatDtoAsync(existing.Id, ChatKind.Direct, otherUserId, existing.CreatedAt, ct);

        var chat = new Chat
        {
            Id = Guid.NewGuid(),
            Kind = ChatKind.Direct,
            User1Id = user1Id,
            User2Id = user2Id,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.Chats.Add(chat);
        try
        {
            await _dbContext.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Another request created the same pair concurrently — reload it.
            _dbContext.Entry(chat).State = EntityState.Detached;
            existing = await _dbContext.Chats.AsNoTracking()
                .FirstOrDefaultAsync(c => c.User1Id == user1Id && c.User2Id == user2Id && c.Kind == ChatKind.Direct, ct);
            if (existing == null)
                throw;

            return await BuildChatDtoAsync(existing.Id, ChatKind.Direct, otherUserId, existing.CreatedAt, ct);
        }

        return await BuildChatDtoAsync(chat.Id, ChatKind.Direct, otherUserId, chat.CreatedAt, ct);
    }

    public async Task<ChatDto> GetOrCreateSpecialAsync(Guid userId, ChatKind kind, CancellationToken ct = default)
    {
        if (kind == ChatKind.Direct)
            throw new ArgumentException("Прямой чат создаётся через поиск пользователя");

        var chat = await EnsureSpecialChatAsync(userId, kind, ct);
        return await BuildChatDtoAsync(chat.Id, kind, userId, chat.CreatedAt, ct);
    }

    public async Task<ChatMessageDto[]?> GetMessagesAsync(
        Guid chatId,
        Guid userId,
        int? latest = null,
        long? beforeSeq = null,
        long? afterSeq = null,
        int? limit = null,
        bool isAdmin = false,
        CancellationToken ct = default)
    {
        if (!await CanAccessChatAsync(chatId, userId, isAdmin, ct))
            return null;

        var take = Math.Clamp(limit ?? (latest ?? DefaultMessagesLimit), 1, MaxMessagesLimit);

        // Filter/order/page on the entity first and project to the DTO last:
        // EF cannot translate OrderBy/Where over a projected DTO constructor.
        // The projection also avoids Include(Sender.StudentProfile), which used
        // to drag the base64 avatar (up to a few MB) into every message.
        var query = _dbContext.ChatMessages
            .AsNoTracking()
            .Where(m => m.ChatId == chatId);

        // Cross-partition range: messages newer than the client's newest copy.
        if (afterSeq.HasValue)
        {
            return await query
                .Where(m => m.Id > afterSeq.Value)
                .OrderBy(m => m.Id)
                .Take(take)
                .Select(MessageDtoProjection)
                .ToArrayAsync(ct);
        }

        if (beforeSeq.HasValue)
            query = query.Where(m => m.Id < beforeSeq.Value);

        var messages = await query
            .OrderByDescending(m => m.Id)
            .Take(take)
            .Select(MessageDtoProjection)
            .ToArrayAsync(ct);

        Array.Reverse(messages);
        return messages;
    }

    public async Task<ChatMessageDto[]?> SearchMessagesAsync(
        Guid chatId,
        Guid userId,
        string? query,
        int? limit = null,
        bool isAdmin = false,
        CancellationToken ct = default)
    {
        if (!await CanAccessChatAsync(chatId, userId, isAdmin, ct))
            return null;

        var q = (query ?? string.Empty).Trim();
        if (q.Length == 0)
            return [];

        var lowered = q.ToLowerInvariant();
        var take = Math.Clamp(limit ?? DefaultInChatSearchLimit, 1, MaxInChatSearchLimit);

        // Scoped to this chat only; deleted messages and attachments without a
        // caption are never search hits.
        return await _dbContext.ChatMessages
            .AsNoTracking()
            .Where(m => m.ChatId == chatId &&
                        m.DeletedAt == null &&
                        m.Text != null &&
                        m.Text.ToLower().Contains(lowered))
            .OrderByDescending(m => m.Id)
            .Take(take)
            .Select(MessageDtoProjection)
            .ToArrayAsync(ct);
    }

    public async Task<ChatMessageResult> SendAsync(Guid chatId, Guid userId, SendChatMessageDto dto, bool isAdmin = false, CancellationToken ct = default)
    {
        dto ??= new SendChatMessageDto(null, null, null);

        var chat = await _dbContext.Chats
            .FirstOrDefaultAsync(c => c.Id == chatId, ct);
        if (chat == null)
            return new ChatMessageResult(null, "Чат не найден");

        var isParticipant = chat.User1Id == userId || chat.User2Id == userId;
        var isSupportAdmin = isAdmin && chat.Kind == ChatKind.Support;
        if (!isParticipant && !isSupportAdmin)
            return new ChatMessageResult(null, "Чат не найден");

        var text = dto.Text is null ? null : TextSanitizer.CleanChat(dto.Text, MaxTextLength);

        ChatUpload? upload = null;
        if (dto.UploadId.HasValue)
        {
            upload = await _dbContext.ChatUploads
                .FirstOrDefaultAsync(u => u.Id == dto.UploadId.Value && u.ChatId == chatId && u.UploaderId == userId, ct);
            if (upload == null)
                return new ChatMessageResult(null, "Вложение не найдено — загрузите файл заново");
        }
        else if (string.IsNullOrWhiteSpace(text))
        {
            return new ChatMessageResult(null, "Сообщение пустое");
        }

        var sender = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.DisplayName, u.NicknameColor })
            .FirstOrDefaultAsync(ct);

        var senderName = sender?.DisplayName ?? "Пользователь";

        var isMedia = upload is { Kind: ChatMessageKind.Voice or ChatMessageKind.VideoCircle };
        var message = new ChatMessage
        {
            ChatId = chatId,
            SenderId = userId,
            Kind = upload?.Kind ?? ChatMessageKind.Text,
            // An attachment with a caption keeps the caption; a plain text
            // message keeps the body; a media note without caption has none.
            Text = upload != null ? (string.IsNullOrWhiteSpace(text) ? null : text) : text,
            FileName = upload?.FileName,
            ContentType = upload?.ContentType,
            SizeBytes = upload?.SizeBytes,
            StorageKey = upload?.StorageKey,
            DurationMs = isMedia && dto.DurationMs.HasValue
                ? Math.Clamp(dto.DurationMs.Value, 0, 600_000)
                : null,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.ChatMessages.Add(message);
        if (upload != null)
            _dbContext.ChatUploads.Remove(upload);

        chat.LastMessageAt = message.CreatedAt;
        await _dbContext.SaveChangesAsync(ct);

        // The counterpart gets an in-app notification + Web Push. Delivery
        // failure must not fail the message that is already saved. Saved
        // threads have no counterpart; in Support the owner is notified about
        // staff replies, while owner messages do not notify anyone.
        Guid? recipientId = null;
        if (chat.Kind == ChatKind.Direct)
            recipientId = chat.Other(userId);
        else if (chat.Kind == ChatKind.Support && chat.User1Id != userId)
            recipientId = chat.User1Id;

        if (recipientId is Guid recipient)
        {
            // Удалённый чат возвращается в список получателя, когда ему снова пишут.
            if (chat.User1Id == recipient) chat.HiddenByUser1 = false;
            if (chat.User2Id == recipient) chat.HiddenByUser2 = false;

            // No notification for a message the recipient is already looking at;
            // the open conversation receives it through its own polling.
            if (_presence.IsViewing(recipient, chatId))
            {
                _logger.LogDebug(
                    "Skipping chat notification for message {MessageId}: recipient {RecipientId} is viewing chat {ChatId}",
                    message.Id,
                    recipient,
                    chatId);
            }
            else
            {
                try
                {
                    await _notifications.NotifyUsersAsync(
                        [recipient],
                        new NotificationMessage(
                            NotificationType.ChatMessage,
                            senderName,
                            BuildPreview(message.Kind, message.Text, message.FileName),
                            $"/chats/{chatId}"),
                        ct);
                }
                catch (Exception ex)
                {
                    _logger.LogError(
                        ex,
                        "Failed to notify chat partner about message {MessageId} in chat {ChatId}",
                        message.Id,
                        chatId);
                }
            }
        }

        return new ChatMessageResult(ToDtoWithSender(message, senderName, null, sender?.NicknameColor));
    }

    public async Task<bool> MarkReadAsync(Guid chatId, Guid userId, bool isAdmin = false, CancellationToken ct = default)
    {
        if (!await CanAccessChatAsync(chatId, userId, isAdmin, ct))
            return false;

        await _dbContext.ChatMessages
            .Where(m => m.ChatId == chatId && m.SenderId != userId && m.ReadAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.ReadAt, DateTime.UtcNow), ct);

        return true;
    }

    public async Task<bool> TouchPresenceAsync(Guid chatId, Guid userId, bool isAdmin = false, CancellationToken ct = default)
    {
        if (!await CanAccessChatAsync(chatId, userId, isAdmin, ct))
            return false;

        _presence.Touch(userId, chatId);
        return true;
    }

    public async Task<ChatActionResult> DeleteMessageAsync(long messageId, Guid userId, CancellationToken ct = default)
    {
        var message = await _dbContext.ChatMessages
            .FirstOrDefaultAsync(m => m.Id == messageId, ct);

        if (message == null)
            return ChatActionResult.Ok(); // Nothing to delete — treat as success.

        if (message.SenderId != userId)
            return ChatActionResult.Fail("Удалять можно только свои сообщения");

        var chatId = message.ChatId;
        var storageKey = message.StorageKey;

        // Hard delete: the row disappears for both participants and no
        // tombstone is left on either side of the conversation.
        _dbContext.ChatMessages.Remove(message);

        var chat = await _dbContext.Chats.FirstOrDefaultAsync(c => c.Id == chatId, ct);
        if (chat != null)
        {
            chat.LastMessageAt = await _dbContext.ChatMessages
                .Where(m => m.ChatId == chatId && m.Id != messageId)
                .OrderByDescending(m => m.Id)
                .Select(m => (DateTime?)m.CreatedAt)
                .FirstOrDefaultAsync(ct);
        }

        await _dbContext.SaveChangesAsync(ct);

        if (!string.IsNullOrWhiteSpace(storageKey))
            _fileStore.Delete(storageKey);

        return ChatActionResult.Ok();
    }

    public async Task<ChatMessageResult> EditMessageAsync(long messageId, Guid userId, UpdateChatMessageDto dto, CancellationToken ct = default)
    {
        var message = await _dbContext.ChatMessages
            .Include(m => m.Sender)
            .FirstOrDefaultAsync(m => m.Id == messageId, ct);

        if (message == null)
            return new ChatMessageResult(null, "Сообщение не найдено");

        if (message.SenderId != userId)
            return new ChatMessageResult(null, "Редактировать можно только свои сообщения");

        if (message.Kind != ChatMessageKind.Text || message.StorageKey != null)
            return new ChatMessageResult(null, "Этот тип сообщения редактировать нельзя");

        var text = TextSanitizer.CleanChat(dto.Text ?? string.Empty, MaxTextLength);
        if (string.IsNullOrWhiteSpace(text))
            return new ChatMessageResult(null, "Сообщение пустое");

        message.Text = text;
        message.EditedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(ct);

        return new ChatMessageResult(ToDto(message));
    }

    public async Task<ChatMessageResult> ForwardMessageAsync(long messageId, Guid userId, Guid targetChatId, bool isAdmin = false, CancellationToken ct = default)
    {
        var message = await _dbContext.ChatMessages.AsNoTracking()
            .FirstOrDefaultAsync(m => m.Id == messageId && m.DeletedAt == null, ct);
        if (message == null)
            return new ChatMessageResult(null, "Сообщение не найдено");

        if (!await CanAccessChatAsync(message.ChatId, userId, isAdmin, ct))
            return new ChatMessageResult(null, "Сообщение не найдено");

        var sourceChat = await _dbContext.Chats.AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == message.ChatId, ct);
        if (sourceChat == null)
            return new ChatMessageResult(null, "Сообщение не найдено");

        var targetChat = await _dbContext.Chats
            .FirstOrDefaultAsync(c => c.Id == targetChatId, ct);
        if (targetChat == null)
            return new ChatMessageResult(null, "Чат не найден");

        var isParticipant = targetChat.User1Id == userId || targetChat.User2Id == userId;
        var isSupportAdmin = isAdmin && targetChat.Kind == ChatKind.Support;
        if (!isParticipant && !isSupportAdmin)
            return new ChatMessageResult(null, "Чат не найден");

        // Each message owns its binary: the forwarder gets a private copy so
        // that hard-deleting one of the two messages cannot break the other.
        string? storageKey = null;
        if (!string.IsNullOrWhiteSpace(message.StorageKey))
        {
            try
            {
                await using var stream = File.OpenRead(_fileStore.GetPath(message.StorageKey));
                storageKey = (await _fileStore.SaveAsync(stream, ct)).StorageKey;
            }
            catch (FileNotFoundException)
            {
                storageKey = null;
            }
        }

        var isMedia = message.Kind is ChatMessageKind.Voice or ChatMessageKind.VideoCircle;
        var text = message.Text is null ? null : TextSanitizer.CleanChat(message.Text, MaxTextLength);
        var forwarder = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.DisplayName, u.NicknameColor })
            .FirstOrDefaultAsync(ct);

        var forwarderName = forwarder?.DisplayName ?? "Пользователь";

        var copy = new ChatMessage
        {
            ChatId = targetChatId,
            SenderId = userId,
            Kind = message.Kind,
            Text = text,
            FileName = message.FileName,
            ContentType = message.ContentType,
            SizeBytes = message.SizeBytes,
            StorageKey = storageKey,
            DurationMs = isMedia ? message.DurationMs : null,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.ChatMessages.Add(copy);
        targetChat.LastMessageAt = copy.CreatedAt;
        await _dbContext.SaveChangesAsync(ct);

        // Same fan-out rules as a fresh message; the recipient's open chat
        // receives the copy through polling instead of a notification.
        Guid? recipientId = null;
        if (targetChat.Kind == ChatKind.Direct)
            recipientId = targetChat.Other(userId);
        else if (targetChat.Kind == ChatKind.Support && targetChat.User1Id != userId)
            recipientId = targetChat.User1Id;

        if (recipientId is Guid recipient)
        {
            if (_presence.IsViewing(recipient, targetChatId))
            {
                _logger.LogDebug(
                    "Skipping forwarded-message notification for message {MessageId}: recipient {RecipientId} is viewing chat {ChatId}",
                    copy.Id,
                    recipient,
                    targetChatId);
            }
            else
            {
                try
                {
                    await _notifications.NotifyUsersAsync(
                        [recipient],
                        new NotificationMessage(
                            NotificationType.ChatMessage,
                            forwarderName,
                            BuildPreview(message.Kind, message.Text, message.FileName),
                            $"/chats/{targetChatId}"),
                        ct);
                }
                catch (Exception ex)
                {
                    _logger.LogError(
                        ex,
                        "Failed to notify chat partner about forwarded message {MessageId} into chat {ChatId}",
                        copy.Id,
                        targetChatId);
                }
            }
        }

        return new ChatMessageResult(ToDtoWithSender(copy, forwarderName, null, forwarder?.NicknameColor));
    }

    public async Task<bool> SetActivityAsync(Guid chatId, Guid userId, string? activity, CancellationToken ct = default)
    {
        if (activity is not (null or "typing" or "recordingVoice" or "recordingCircle"))
            return false;

        if (!await CanAccessChatAsync(chatId, userId, isAdmin: false, ct))
            return false;

        _presence.SetActivity(userId, chatId, activity);
        return true;
    }

    public async Task<ChatPresenceDto?> GetPresenceAsync(Guid chatId, Guid userId, CancellationToken ct = default)
    {
        var chat = await _dbContext.Chats.AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == chatId && (c.User1Id == userId || c.User2Id == userId), ct);
        if (chat == null)
            return null;

        var otherId = chat.Other(userId) ?? userId;
        var lastSeen = _presence.GetLastSeen(otherId);
        var isOnline = lastSeen != null && DateTime.UtcNow - lastSeen <= ChatPresenceTracker.OnlineWindow;

        // TouchLastSeen runs on the sender's own heartbeats, including this
        // chat's heartbeat loop, so the requester never sees themselves cold.
        return new ChatPresenceDto(isOnline, _presence.GetActivity(otherId, chatId), lastSeen);
    }

    public async Task<bool> SetPinnedAsync(Guid chatId, Guid userId, bool pinned, CancellationToken ct = default)
    {
        var chat = await _dbContext.Chats
            .FirstOrDefaultAsync(c => c.Id == chatId && (c.User1Id == userId || c.User2Id == userId), ct);
        if (chat == null)
            return false;

        if (chat.User1Id == userId) chat.PinnedByUser1 = pinned;
        else chat.PinnedByUser2 = pinned;

        await _dbContext.SaveChangesAsync(ct);
        return true;
    }

    public async Task<ChatActionResult> DeleteChatAsync(Guid chatId, Guid userId, CancellationToken ct = default)
    {
        var chat = await _dbContext.Chats
            .FirstOrDefaultAsync(c => c.Id == chatId && (c.User1Id == userId || c.User2Id == userId), ct);
        if (chat == null)
            return ChatActionResult.Fail("Чат не найден");

        if (chat.Kind != ChatKind.Direct)
            return ChatActionResult.Fail("Служебные чаты удалить нельзя");

        if (chat.User1Id == userId) chat.HiddenByUser1 = true;
        else chat.HiddenByUser2 = true;

        await _dbContext.SaveChangesAsync(ct);
        return ChatActionResult.Ok();
    }

    public Task<int> UnreadTotalAsync(Guid userId, CancellationToken ct = default) =>
        _dbContext.ChatMessages.AsNoTracking()
            .Where(m =>
                m.SenderId != userId &&
                m.ReadAt == null &&
                m.DeletedAt == null &&
                (m.Chat.User1Id == userId || m.Chat.User2Id == userId))
            .CountAsync(ct);

    public async Task<ChatListItemDto[]> GetSupportInboxAsync(CancellationToken ct = default)
    {
        var chats = await _dbContext.Chats.AsNoTracking()
            // Support threads are created for every user on first list access;
            // only ones with actual messages are real requests.
            .Where(c => c.Kind == ChatKind.Support && c.LastMessageAt != null)
            .Select(c => new { c.Id, c.User1Id, c.CreatedAt, c.LastMessageAt })
            .ToListAsync(ct);

        if (chats.Count == 0)
            return [];

        var chatIds = chats.Select(c => c.Id).ToArray();
        var ownerIds = chats.Select(c => c.User1Id).Distinct().ToArray();

        var owners = await _dbContext.Users.AsNoTracking()
            .Where(u => ownerIds.Contains(u.Id))
            .Select(u => new ChatUserDto(
                u.Id,
                u.DisplayName,
                u.StudentProfile != null && u.StudentProfile.AvatarDataUrl != null,
                u.StudentProfile != null && u.StudentProfile.StudyGroup != null ? u.StudentProfile.StudyGroup.Name : null,
                u.NicknameColor))
            .ToDictionaryAsync(u => u.Id, ct);

        var lastMessageIds = await _dbContext.ChatMessages.AsNoTracking()
            .Where(m => chatIds.Contains(m.ChatId) && m.DeletedAt == null)
            .GroupBy(m => m.ChatId)
            .Select(g => new { ChatId = g.Key, MaxId = g.Max(m => m.Id) })
            .ToListAsync(ct);

        var lastMessageIdSet = lastMessageIds.Select(x => x.MaxId).ToArray();
        var lastMessages = await _dbContext.ChatMessages.AsNoTracking()
            .Where(m => lastMessageIdSet.Contains(m.Id))
            .Select(m => new
            {
                m.Id,
                m.ChatId,
                m.SenderId,
                m.Sender.DisplayName,
                m.Sender.NicknameColor,
                m.Kind,
                m.Text,
                m.FileName,
                m.ContentType,
                m.SizeBytes,
                m.DurationMs,
                m.CreatedAt,
                m.ReadAt,
                m.DeletedAt,
                m.EditedAt
            })
            .ToDictionaryAsync(m => m.ChatId, ct);

        // Unread = messages written by the thread owner and not read by staff yet.
        var unreadCounts = await _dbContext.ChatMessages.AsNoTracking()
            .Where(m =>
                chatIds.Contains(m.ChatId) &&
                m.ReadAt == null &&
                m.SenderId == m.Chat.User1Id)
            .GroupBy(m => m.ChatId)
            .Select(g => new { ChatId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.ChatId, x => x.Count, ct);

        return chats
            .Select(chat =>
            {
                owners.TryGetValue(chat.User1Id, out var owner);
                lastMessages.TryGetValue(chat.Id, out var last);

                var lastMessage = last == null ? null : new ChatMessageDto(
                    last.Id,
                    last.ChatId,
                    last.SenderId,
                    last.DisplayName,
                    null,
                    last.Kind,
                    last.Text,
                    last.FileName,
                    last.SizeBytes,
                    last.ContentType,
                    last.DurationMs,
                    last.CreatedAt,
                    last.ReadAt,
                    last.DeletedAt,
                    last.EditedAt,
                    last.NicknameColor);

                return new ChatListItemDto(
                    chat.Id,
                    ChatKind.Support,
                    owner ?? new ChatUserDto(chat.User1Id, "Пользователь", false, null),
                    chat.LastMessageAt ?? chat.CreatedAt,
                    lastMessage,
                    unreadCounts.TryGetValue(chat.Id, out var count) ? count : 0);
            })
            .OrderByDescending(i => i.LastMessage?.CreatedAt ?? i.CreatedAt)
            .ToArray();
    }

    public async Task<ChatUploadResult> SaveUploadAsync(
        Guid chatId,
        Guid userId,
        string kind,
        Stream content,
        string? fileName,
        string? contentType,
        bool isAdmin = false,
        CancellationToken ct = default)
    {
        if (!await CanAccessChatAsync(chatId, userId, isAdmin, ct))
            return new ChatUploadResult(null, "Чат не найден");

        var chatKindAndLimit = ResolveKind(kind, contentType);
        if (chatKindAndLimit == null)
            return new ChatUploadResult(null, "Неподдерживаемый тип вложения");

        var (chatKind, limit) = chatKindAndLimit.Value;

        var safeName = SanitizeFileName(fileName);
        var type = SanitizeContentType(contentType);

        var uploaded = await _fileStore.SaveAsync(content, ct);
        var path = _fileStore.GetPath(uploaded.StorageKey);

        var size = new FileInfo(path).Length;
        if (size > limit)
        {
            _fileStore.Delete(uploaded.StorageKey);
            return new ChatUploadResult(null, $"Файл превышает лимит {FormatBytes(limit)} ({chatKind switch { ChatMessageKind.Voice => "голосовые", ChatMessageKind.VideoCircle => "кружки", _ => "файлы" }})");
        }

        var upload = new ChatUpload
        {
            Id = Guid.NewGuid(),
            ChatId = chatId,
            UploaderId = userId,
            Kind = chatKind,
            FileName = safeName,
            ContentType = type,
            SizeBytes = size,
            StorageKey = uploaded.StorageKey
        };

        _dbContext.ChatUploads.Add(upload);
        await _dbContext.SaveChangesAsync(ct);

        return new ChatUploadResult(new ChatUploadDtoResult(
            upload.Id,
            upload.Kind,
            upload.FileName,
            upload.ContentType,
            upload.SizeBytes));
    }

    public async Task<ChatFileAccess?> GetFileAsync(long messageId, Guid userId, bool isAdmin = false, CancellationToken ct = default)
    {
        var message = await _dbContext.ChatMessages
            .AsNoTracking()
            .Where(m => m.Id == messageId)
            .Select(m => new
            {
                m.ChatId,
                m.Kind,
                m.FileName,
                m.ContentType,
                m.StorageKey,
                m.CreatedAt,
                m.DeletedAt
            })
            .FirstOrDefaultAsync(ct);

        if (message == null ||
            message.DeletedAt != null ||
            string.IsNullOrEmpty(message.StorageKey))
            return null;

        if (!await CanAccessChatAsync(message.ChatId, userId, isAdmin, ct))
            return null;

        // Прогоняем через SanitizeContentType и старые записи в базе: у сообщений,
        // сохранённых до фикса, тип может содержать параметры MediaRecorder
        // («video/webm;codecs=vp8,opus»), которые ASP.NET отказывается выдавать заголовком.
        var contentType = SanitizeContentType(string.IsNullOrWhiteSpace(message.ContentType)
            ? MediaTypeNames.Application.Octet
            : message.ContentType!);
        var fileName = string.IsNullOrWhiteSpace(message.FileName) ? "файл" : message.FileName!;

        // Only browser-safe families render inline; everything is forced to
        // attachment disposition (text/html can never XSS through the viewer).
        var inline = contentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase)
            || contentType.StartsWith("audio/", StringComparison.OrdinalIgnoreCase)
            || contentType.StartsWith("video/", StringComparison.OrdinalIgnoreCase)
            || string.Equals(contentType, "text/plain", StringComparison.OrdinalIgnoreCase)
            || string.Equals(contentType, "application/pdf", StringComparison.OrdinalIgnoreCase);

        return new ChatFileAccess(message.StorageKey, contentType, fileName, message.CreatedAt, inline);
    }

    // ---------------------------------------------------------------- helpers

    private static (Guid First, Guid Second) NormalizePair(Guid a, Guid b) =>
        a.CompareTo(b) <= 0 ? (a, b) : (b, a);

    /// <summary>Creates the user's Saved/Support thread on first access (race-safe).</summary>
    private async Task<Chat> EnsureSpecialChatAsync(Guid userId, ChatKind kind, CancellationToken ct)
    {
        var existing = await _dbContext.Chats
            .FirstOrDefaultAsync(c => c.User1Id == userId && c.User2Id == userId && c.Kind == kind, ct);
        if (existing != null)
            return existing;

        var chat = new Chat
        {
            Id = Guid.NewGuid(),
            Kind = kind,
            User1Id = userId,
            User2Id = userId,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.Chats.Add(chat);
        try
        {
            await _dbContext.SaveChangesAsync(ct);
            return chat;
        }
        catch (DbUpdateException)
        {
            // Concurrent first access created it — reuse that row.
            _dbContext.Entry(chat).State = EntityState.Detached;
            return await _dbContext.Chats
                .FirstOrDefaultAsync(c => c.User1Id == userId && c.User2Id == userId && c.Kind == kind, ct)
                ?? throw new InvalidOperationException("Не удалось создать служебный чат");
        }
    }

    private async Task EnsureSpecialChatsAsync(Guid userId, CancellationToken ct)
    {
        await EnsureSpecialChatAsync(userId, ChatKind.Saved, ct);
        await EnsureSpecialChatAsync(userId, ChatKind.Support, ct);
    }

    private static string SpecialDisplayName(ChatKind kind) => kind switch
    {
        ChatKind.Saved => "Избранное",
        ChatKind.Support => "Поддержка",
        _ => "Пользователь"
    };

    /// <summary>
    /// Chat access rule: participants always have access; an admin additionally
    /// gets read/write access to any Support thread (the shared support inbox).
    /// </summary>
    private async Task<bool> CanAccessChatAsync(Guid chatId, Guid userId, bool isAdmin, CancellationToken ct)
    {
        var chat = await _dbContext.Chats.AsNoTracking()
            .Where(c => c.Id == chatId)
            .Select(c => new { c.Kind, c.User1Id, c.User2Id })
            .FirstOrDefaultAsync(ct);

        if (chat == null)
            return false;
        if (chat.User1Id == userId || chat.User2Id == userId)
            return true;
        return isAdmin && chat.Kind == ChatKind.Support;
    }

    private async Task<ChatDto> BuildChatDtoAsync(Guid chatId, ChatKind kind, Guid otherId, DateTime createdAt, CancellationToken ct)
    {
        // Saved is a personal notes thread: the card is synthetic. Direct and
        // Support both resolve the real user (for Support that is its owner,
        // which the admin inbox displays).
        if (kind == ChatKind.Saved)
        {
            var self = new ChatUserDto(otherId, SpecialDisplayName(kind), false, null);
            return new ChatDto(chatId, kind, self, createdAt);
        }

        var other =
            await _dbContext.Users
                .AsNoTracking()
                .Where(u => u.Id == otherId)
                .Select(u => new ChatUserDto(
                    u.Id,
                    u.DisplayName,
                    u.StudentProfile != null && u.StudentProfile.AvatarDataUrl != null,
                    u.StudentProfile != null && u.StudentProfile.StudyGroup != null ? u.StudentProfile.StudyGroup.Name : null,
                    u.NicknameColor))
                .FirstOrDefaultAsync(ct)
            ?? new ChatUserDto(otherId, "Пользователь", false, null);

        return new ChatDto(chatId, kind, other, createdAt);
    }

    private async Task<ChatListItemDto[]> BuildListItemsAsync(
        IReadOnlyCollection<(Guid Id, ChatKind Kind, Guid OtherId, DateTime Activity, bool Pinned)> chats,
        Guid userId,
        CancellationToken ct)
    {
        if (chats.Count == 0)
            return [];

        var otherIds = chats.Select(c => c.OtherId).Distinct().ToArray();
        var users = await _dbContext.Users.AsNoTracking()
            .Where(u => otherIds.Contains(u.Id))
            .Select(u => new ChatUserDto(
                u.Id,
                u.DisplayName,
                u.StudentProfile != null && u.StudentProfile.AvatarDataUrl != null,
                u.StudentProfile != null && u.StudentProfile.StudyGroup != null ? u.StudentProfile.StudyGroup.Name : null,
                u.NicknameColor))
            .ToDictionaryAsync(u => u.Id, ct);

        var chatIds = chats.Select(c => c.Id).ToArray();

        var lastMessageIds = await _dbContext.ChatMessages.AsNoTracking()
            .Where(m => chatIds.Contains(m.ChatId) && m.DeletedAt == null)
            .GroupBy(m => m.ChatId)
            .Select(g => new { ChatId = g.Key, MaxId = g.Max(m => m.Id) })
            .ToListAsync(ct);

        var lastMessageIdSet = lastMessageIds.Select(x => x.MaxId).ToArray();
        var lastMessages = await _dbContext.ChatMessages.AsNoTracking()
            .Where(m => lastMessageIdSet.Contains(m.Id))
            .Select(m => new
            {
                m.Id,
                m.ChatId,
                m.SenderId,
                m.Sender.NicknameColor,
                m.Kind,
                m.Text,
                m.FileName,
                m.ContentType,
                m.SizeBytes,
                m.DurationMs,
                m.CreatedAt,
                m.ReadAt,
                m.DeletedAt,
                m.EditedAt
            })
            .ToDictionaryAsync(m => m.ChatId, ct);

        var unreadCounts = await _dbContext.ChatMessages.AsNoTracking()
            .Where(m =>
                chatIds.Contains(m.ChatId) &&
                m.SenderId != userId &&
                m.ReadAt == null &&
                m.DeletedAt == null)
            .GroupBy(m => m.ChatId)
            .Select(g => new { ChatId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.ChatId, x => x.Count, ct);

        var items = new List<ChatListItemDto>(chats.Count);
        foreach (var chat in chats)
        {
            users.TryGetValue(chat.OtherId, out var user);
            lastMessages.TryGetValue(chat.Id, out var last);

            var other = chat.Kind == ChatKind.Direct
                ? user ?? new ChatUserDto(chat.OtherId, "Пользователь", false, null)
                : new ChatUserDto(chat.OtherId, SpecialDisplayName(chat.Kind), false, null);

            var lastMessage = last == null ? null : new ChatMessageDto(
                last.Id,
                last.ChatId,
                last.SenderId,
                users.TryGetValue(last.SenderId, out var lastSender) ? lastSender.DisplayName : "Пользователь",
                null,
                last.Kind,
                last.Text,
                last.FileName,
                last.SizeBytes,
                last.ContentType,
                last.DurationMs,
                last.CreatedAt,
                last.ReadAt,
                last.DeletedAt,
                last.EditedAt,
                last.NicknameColor);

            items.Add(new ChatListItemDto(
                chat.Id,
                chat.Kind,
                other,
                chat.Activity,
                lastMessage,
                unreadCounts.TryGetValue(chat.Id, out var count) ? count : 0,
                chat.Pinned));
        }

        return items
            .OrderByDescending(i => i.IsPinned)
            .ThenByDescending(i => i.LastMessage?.CreatedAt ?? i.CreatedAt)
            .ToArray();
    }

    /// <summary>Maps an upload kind name plus content type to a validated (kind, byte limit) pair.</summary>
    private static (ChatMessageKind Kind, long Limit)? ResolveKind(string? kind, string? contentType)
    {
        var normalized = (kind ?? "").Trim().ToLowerInvariant();
        var type = (contentType ?? "").Trim();

        if (normalized == "voice")
        {
            if (!type.StartsWith("audio/", StringComparison.OrdinalIgnoreCase))
                return null;
            return (ChatMessageKind.Voice, MaxVoiceBytes);
        }

        if (normalized == "circle")
        {
            if (!type.StartsWith("video/", StringComparison.OrdinalIgnoreCase))
                return null;
            return (ChatMessageKind.VideoCircle, MaxCircleBytes);
        }

        if (normalized == "file")
        {
            if (string.IsNullOrEmpty(type))
                return null;
            return (ChatMessageKind.File, MaxFileBytes);
        }

        return null;
    }

    private static string SanitizeFileName(string? raw)
    {
        var name = raw ?? string.Empty;
        foreach (var banned in new[] { '/', '\\', ':', '*', '?', '"', '<', '>', '|', '\r', '\n', '\t', '\0' })
            name = name.Replace(banned, ' ');

        name = name.Trim().TrimEnd('.');

        if (name.Length == 0)
            name = "файл";
        if (name.Length > 200)
            name = name[..200];

        return name;
    }

    private static string SanitizeContentType(string? raw)
    {
        var type = (raw ?? string.Empty).Trim().ToLowerInvariant();

        // MediaRecorder сохраняет типы вида «video/webm;codecs=vp8,opus»: параметры
        // с запятой нельзя выдать заголовком Content-Type (ASP.NET отвечает
        // «The header contains invalid values»). Храним и отдаём только базовый
        // тип («video/webm») — для проигрывателя этого достаточно.
        var baseType = type.Split(';', 2)[0].Trim();
        if (baseType.Length == 0 || baseType.Length > 120 || !baseType.Contains('/'))
            return MediaTypeNames.Application.Octet;

        return baseType;
    }

    private static string BuildPreview(ChatMessageKind kind, string? text, string? fileName)
    {
        var preview = kind switch
        {
            ChatMessageKind.Voice => "🎤 Голосовое сообщение",
            ChatMessageKind.VideoCircle => "🎥 Видеокружок",
            ChatMessageKind.File => $"📎 {fileName ?? "Файл"}",
            _ => text ?? string.Empty
        };

        return string.IsNullOrWhiteSpace(preview) ? string.Empty : preview.Trim();
    }

    private static string FormatBytes(long bytes)
    {
        if (bytes >= 1024 * 1024 * 1024)
            return $"{bytes / (1024.0 * 1024 * 1024):0.#} ГБ";
        return $"{bytes / (1024.0 * 1024):0.#} МБ";
    }

    private static ChatMessageDto ToDto(ChatMessage m) =>
        ToDtoWithSender(m, m.Sender.DisplayName, null, m.Sender.NicknameColor);

    /// <summary>
    /// Builds the DTO for a message that was just created in memory. The Sender
    /// navigation is not loaded there, so the sender's display data must be
    /// passed in explicitly instead of being read from the entity.
    /// </summary>
    private static ChatMessageDto ToDtoWithSender(
        ChatMessage m,
        string senderName,
        string? senderAvatar,
        string? senderNicknameColor = null) =>
        new(
            m.Id,
            m.ChatId,
            m.SenderId,
            senderName,
            senderAvatar,
            m.Kind,
            m.Text,
            m.FileName,
            m.SizeBytes,
            m.ContentType,
            m.DurationMs,
            m.CreatedAt,
            m.ReadAt,
            m.DeletedAt,
            m.EditedAt,
            senderNicknameColor);
}
