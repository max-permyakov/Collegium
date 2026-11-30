using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Entities;
using CollegePortal.Domain.Enums;
using CollegePortal.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CollegePortal.Infrastructure.Services;

/// <summary>
/// Shared per-department knowledge base. Tabs are the college's departments
/// (КСК, РУПО, ИСП, …), fixed on the server so stray group names never create
/// tabs like "122" or "128".
/// </summary>
public class KnowledgeService : IKnowledgeService
{
    /// <summary>3 GB per user per Moscow day.</summary>
    public const long DailyLimitBytes = 3L * 1024 * 1024 * 1024;

    /// <summary>Kestrel/endpoint cap and the practical maximum for one file.</summary>
    public const long MaxFileBytes = 512L * 1024 * 1024;

    /// <summary>Department tabs, in the order they should be shown.</summary>
    public static readonly string[] DepartmentKeys =
    {
        "КСК", "РУПО", "ИСП", "ИНС", "ССА", "РЭС", "БТС", "ИНБ"
    };

    /// <summary>Shared tab for files that belong to no single department.</summary>
    public const string GeneralGroupKey = "ОБЩЕЕ";

    /// <summary>All visible tabs: departments plus the shared "ОБЩЕЕ" tab.</summary>
    public static readonly string[] GroupKeys =
        DepartmentKeys.Append(GeneralGroupKey).ToArray();

    private static readonly HashSet<string> GroupKeySet =
        new(GroupKeys, StringComparer.OrdinalIgnoreCase);

    // Matches a department code inside a group name ("128-Д9-2ИСП", "ИСП-21").
    // Letters are the only boundary, so codes glued to digits still match while
    // unrelated words that merely start with the same letters do not.
    private static readonly Regex DepartmentKeyPattern = new(
        $@"(?<![А-ЯЁA-Z])(?:{string.Join("|", DepartmentKeys.Select(Regex.Escape))})(?![А-ЯЁA-Z])",
        RegexOptions.Compiled | RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);

    private const int MaxFileNameLength = 200;
    private const int MaxFolderNameLength = 80;
    private const int MaxDescriptionLength = 500;
    private const int MaxContentTypeLength = 120;
    private const int DefaultPageSize = 30;
    private const int MaxPageSize = 100;

    // Serialises quota check + write + insert for one uploader, so two parallel
    // uploads cannot both slip under the daily limit. Single-instance process.
    private static readonly ConcurrentDictionary<Guid, SemaphoreSlim> UploadLocks = new();

    private readonly CollegePortalDbContext _dbContext;
    private readonly IKnowledgeFileStore _fileStore;
    private readonly ILogger<KnowledgeService> _logger;

    public KnowledgeService(
        CollegePortalDbContext dbContext,
        IKnowledgeFileStore fileStore,
        ILogger<KnowledgeService> logger)
    {
        _dbContext = dbContext;
        _fileStore = fileStore;
        _logger = logger;
    }

    public async Task<KnowledgeOverviewDto> GetOverviewAsync(Guid userId, CancellationToken ct = default)
    {
        var keys = GroupKeys;

        var stats = await _dbContext.KnowledgeFiles
            .AsNoTracking()
            .GroupBy(f => f.GroupKey)
            .Select(g => new { Key = g.Key, Count = g.Count(), Bytes = g.Sum(f => f.SizeBytes) })
            .ToListAsync(ct);

        var byKey = stats.ToDictionary(s => s.Key, StringComparer.OrdinalIgnoreCase);
        var groups = keys
            .Select(key => byKey.TryGetValue(key, out var stat)
                ? new KnowledgeGroupDto(key, stat.Count, stat.Bytes)
                : new KnowledgeGroupDto(key, 0, 0))
            .ToArray();

        var quota = await GetQuotaAsync(userId, ct);
        var currentGroupKey = await GetCurrentGroupKeyAsync(userId, ct);

        return new KnowledgeOverviewDto(groups, quota, currentGroupKey);
    }

    public async Task<KnowledgeFilesResponseDto> GetFilesAsync(
        Guid userId,
        bool isAdmin,
        string? groupKey,
        KnowledgeFileCategory? category,
        string? search,
        Guid? folderId,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        var normalizedGroup = NormalizeGroupKey(groupKey);
        var safePage = Math.Max(1, page);
        var safePageSize = Math.Clamp(pageSize <= 0 ? DefaultPageSize : pageSize, 1, MaxPageSize);

        var query = _dbContext.KnowledgeFiles.AsNoTracking();

        if (normalizedGroup is not null)
            query = query.Where(f => f.GroupKey == normalizedGroup);

        if (folderId.HasValue)
            query = query.Where(f => f.FolderId == folderId.Value);

        if (category.HasValue)
            query = query.Where(f => f.Category == category.Value);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var needle = search.Trim().ToLower();
            query = query.Where(f =>
                f.FileName.ToLower().Contains(needle) ||
                (f.Description != null && f.Description.ToLower().Contains(needle)));
        }

        var total = await query.CountAsync(ct);

        var items = await query
            .OrderByDescending(f => f.CreatedAt)
            .ThenByDescending(f => f.Id)
            .Skip((safePage - 1) * safePageSize)
            .Take(safePageSize)
            .Select(f => new KnowledgeFileDto(
                f.Id,
                f.GroupKey,
                f.Category,
                f.FileName,
                f.Description,
                f.FolderId,
                f.Folder == null ? null : f.Folder.Name,
                f.ContentType,
                f.SizeBytes,
                f.UploaderId,
                f.Uploader.DisplayName,
                f.Uploader.StudentProfile == null ? null : f.Uploader.StudentProfile.AvatarDataUrl,
                f.CreatedAt,
                isAdmin || f.UploaderId == userId))
            .ToListAsync(ct);

        return new KnowledgeFilesResponseDto(items.ToArray(), total, safePage, safePageSize);
    }

    public async Task<KnowledgeFoldersResponseDto> GetFoldersAsync(
        Guid userId,
        bool isAdmin,
        string? groupKey,
        CancellationToken ct = default)
    {
        var normalizedGroup = NormalizeGroupKey(groupKey);

        var query = _dbContext.KnowledgeFolders.AsNoTracking();
        if (normalizedGroup is not null)
            query = query.Where(f => f.GroupKey == normalizedGroup);

        var items = await query
            .OrderBy(f => f.Name)
            .Select(f => new KnowledgeFolderDto(
                f.Id,
                f.GroupKey,
                f.Name,
                f.Description,
                f.CreatorId,
                f.Creator.DisplayName,
                f.CreatedAt,
                f.Files.Count,
                f.Files.Sum(x => (long?)x.SizeBytes) ?? 0,
                isAdmin || f.CreatorId == userId))
            .ToListAsync(ct);

        return new KnowledgeFoldersResponseDto(items.ToArray());
    }

    public async Task<KnowledgeFolderResultDto> CreateFolderAsync(
        Guid userId,
        string? groupKey,
        string? name,
        string? description,
        CancellationToken ct = default)
    {
        var normalizedGroup = NormalizeGroupKey(groupKey);
        if (normalizedGroup is null)
            return new KnowledgeFolderResultDto(false, "Выберите группу для папки", null);

        var safeName = NormalizeFolderName(name);
        if (safeName is null)
            return new KnowledgeFolderResultDto(
                false,
                $"Название папки обязательно и не длиннее {MaxFolderNameLength} символов",
                null);

        var duplicate = await _dbContext.KnowledgeFolders
            .AsNoTracking()
            .AnyAsync(
                f => f.GroupKey == normalizedGroup && f.Name.ToLower() == safeName.ToLower(),
                ct);

        if (duplicate)
            return new KnowledgeFolderResultDto(false, "Папка с таким названием уже есть в этом разделе", null);

        var entity = new KnowledgeFolder
        {
            Id = Guid.NewGuid(),
            GroupKey = normalizedGroup,
            Name = safeName,
            Description = NormalizeDescription(description),
            CreatorId = userId,
            CreatedAt = DateTime.UtcNow
        };

        try
        {
            _dbContext.KnowledgeFolders.Add(entity);
            await _dbContext.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex)
        {
            _logger.LogWarning(ex, "Failed to create knowledge folder for user {UserId}", userId);
            return new KnowledgeFolderResultDto(false, "Папка с таким названием уже есть в этом разделе", null);
        }

        var creatorName = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => u.DisplayName)
            .FirstOrDefaultAsync(ct);

        return new KnowledgeFolderResultDto(
            true,
            null,
            new KnowledgeFolderDto(
                entity.Id,
                entity.GroupKey,
                entity.Name,
                entity.Description,
                entity.CreatorId,
                creatorName ?? "Пользователь",
                entity.CreatedAt,
                0,
                0,
                true));
    }

    public async Task<KnowledgeDeleteResultDto> DeleteFolderAsync(
        Guid userId,
        bool isAdmin,
        Guid folderId,
        CancellationToken ct = default)
    {
        var folder = await _dbContext.KnowledgeFolders
            .Include(f => f.Files)
            .FirstOrDefaultAsync(f => f.Id == folderId, ct);

        if (folder is null)
            return new KnowledgeDeleteResultDto(false, "Папка не найдена");

        if (!isAdmin && folder.CreatorId != userId)
            return new KnowledgeDeleteResultDto(false, "Удалять папку может только её автор или администратор");

        // Files survive: they move back to the root of the department tab.
        foreach (var file in folder.Files)
            file.FolderId = null;

        _dbContext.KnowledgeFolders.Remove(folder);
        await _dbContext.SaveChangesAsync(ct);

        return new KnowledgeDeleteResultDto(true, null);
    }

    public async Task<KnowledgeUploadResultDto> SaveAsync(
        Guid userId,
        string? groupKey,
        KnowledgeFileCategory? category,
        string? fileName,
        string? contentType,
        long? declaredLength,
        Stream content,
        string? description = null,
        Guid? folderId = null,
        CancellationToken ct = default)
    {
        var quotaNow = await GetQuotaAsync(userId, ct);

        var normalizedGroup = NormalizeGroupKey(groupKey);
        if (normalizedGroup is null)
            return new KnowledgeUploadResultDto(false, "Выберите группу для файла", null, quotaNow);

        KnowledgeFolder? folder = null;
        if (folderId.HasValue)
        {
            folder = await _dbContext.KnowledgeFolders
                .AsNoTracking()
                .FirstOrDefaultAsync(f => f.Id == folderId.Value, ct);

            if (folder is null || !string.Equals(folder.GroupKey, normalizedGroup, StringComparison.OrdinalIgnoreCase))
                return new KnowledgeUploadResultDto(false, "Папка не найдена в выбранной группе", null, quotaNow);
        }

        var safeName = NormalizeFileName(fileName);
        if (safeName is null)
            return new KnowledgeUploadResultDto(false, "Некорректное имя файла", null, quotaNow);

        if (declaredLength is > MaxFileBytes)
            return new KnowledgeUploadResultDto(
                false,
                $"Файл больше {FormatBytes(MaxFileBytes)}",
                null,
                quotaNow);

        if (declaredLength is <= 0)
            return new KnowledgeUploadResultDto(false, "Файл пустой", null, quotaNow);

        var safeContentType = NormalizeContentType(contentType);
        var safeDescription = NormalizeDescription(description);

        var gate = UploadLocks.GetOrAdd(userId, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            // Re-read inside the gate: the previous upload by this user may have
            // consumed part of the allowance while this request was waiting.
            var quota = await GetQuotaAsync(userId, ct);
            if (quota.RemainingBytes <= 0)
                return new KnowledgeUploadResultDto(
                    false,
                    $"Дневной лимит {FormatBytes(DailyLimitBytes)} исчерпан. Он обновится в 00:00 по Москве.",
                    null,
                    quota);

            var allowed = Math.Min(MaxFileBytes, quota.RemainingBytes);
            if (declaredLength is > 0 && declaredLength.Value > allowed)
                return new KnowledgeUploadResultDto(
                    false,
                    declaredLength.Value > MaxFileBytes
                        ? $"Файл больше {FormatBytes(MaxFileBytes)}"
                        : $"Не хватает дневного лимита: можно загрузить ещё {FormatBytes(allowed)}",
                    null,
                    quota);

            KnowledgeStoredFile? stored;
            try
            {
                stored = await _fileStore.SaveAsync(content, allowed, ct);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to store knowledge file for user {UserId}", userId);
                return new KnowledgeUploadResultDto(false, "Не удалось сохранить файл", null, quota);
            }

            if (stored is null)
                return new KnowledgeUploadResultDto(
                    false,
                    $"Не удалось сохранить файл: он пустой или больше {FormatBytes(allowed)}",
                    null,
                    quota);

            var entity = new KnowledgeFile
            {
                Id = Guid.NewGuid(),
                GroupKey = normalizedGroup,
                Category = category ?? KnowledgeFileCategory.Other,
                FileName = safeName,
                Description = safeDescription,
                FolderId = folder?.Id,
                ContentType = safeContentType,
                SizeBytes = stored.SizeBytes,
                StorageKey = stored.StorageKey,
                UploaderId = userId,
                CreatedAt = DateTime.UtcNow
            };

            try
            {
                _dbContext.KnowledgeFiles.Add(entity);
                await _dbContext.SaveChangesAsync(ct);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to persist knowledge file metadata for user {UserId}", userId);
                _fileStore.Delete(stored.StorageKey);
                return new KnowledgeUploadResultDto(false, "Не удалось сохранить файл", null, quota);
            }

            var uploader = await _dbContext.Users
                .AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => new
                {
                    u.DisplayName,
                    Avatar = u.StudentProfile == null ? null : u.StudentProfile.AvatarDataUrl
                })
                .FirstOrDefaultAsync(ct);

            var dto = new KnowledgeFileDto(
                entity.Id,
                entity.GroupKey,
                entity.Category,
                entity.FileName,
                entity.Description,
                entity.FolderId,
                folder?.Name,
                entity.ContentType,
                entity.SizeBytes,
                entity.UploaderId,
                uploader?.DisplayName ?? "Пользователь",
                uploader?.Avatar,
                entity.CreatedAt,
                true);

            var used = quota.UsedBytes + stored.SizeBytes;
            var updated = new KnowledgeQuotaDto(
                DailyLimitBytes,
                used,
                Math.Max(0, DailyLimitBytes - used),
                quota.ResetsAt);

            return new KnowledgeUploadResultDto(true, null, dto, updated);
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task<KnowledgeFileDownload?> GetFileAsync(Guid fileId, CancellationToken ct = default)
    {
        var file = await _dbContext.KnowledgeFiles
            .AsNoTracking()
            .FirstOrDefaultAsync(f => f.Id == fileId, ct);

        if (file is null)
            return null;

        return new KnowledgeFileDownload(
            _fileStore.GetPath(file.StorageKey),
            file.FileName,
            file.ContentType,
            file.CreatedAt);
    }

    public async Task<KnowledgeDeleteResultDto> DeleteAsync(
        Guid userId,
        bool isAdmin,
        Guid fileId,
        CancellationToken ct = default)
    {
        var file = await _dbContext.KnowledgeFiles.FirstOrDefaultAsync(f => f.Id == fileId, ct);
        if (file is null)
            return new KnowledgeDeleteResultDto(false, "Файл не найден");

        if (!isAdmin && file.UploaderId != userId)
            return new KnowledgeDeleteResultDto(false, "Удалять файл может только его автор или администратор");

        _dbContext.KnowledgeFiles.Remove(file);
        await _dbContext.SaveChangesAsync(ct);
        _fileStore.Delete(file.StorageKey);

        return new KnowledgeDeleteResultDto(true, null);
    }

    // ── helpers ──────────────────────────────────────────────────────────

    private async Task<KnowledgeQuotaDto> GetQuotaAsync(Guid userId, CancellationToken ct)
    {
        var (dayStartUtc, nextResetUtc) = GetMoscowDayBounds();

        var used = await _dbContext.KnowledgeFiles
            .AsNoTracking()
            .Where(f => f.UploaderId == userId && f.CreatedAt >= dayStartUtc)
            .SumAsync(f => (long?)f.SizeBytes, ct) ?? 0;

        return new KnowledgeQuotaDto(
            DailyLimitBytes,
            used,
            Math.Max(0, DailyLimitBytes - used),
            nextResetUtc);
    }

    private async Task<string?> GetCurrentGroupKeyAsync(Guid userId, CancellationToken ct)
    {
        var groupName = await _dbContext.StudentProfiles
            .AsNoTracking()
            .Where(p => p.UserId == userId)
            .Select(p => p.StudyGroup.Name)
            .FirstOrDefaultAsync(ct);

        return GroupKeyFromName(groupName);
    }

    /// <summary>Moscow day [start, next start) expressed as UTC instants.</summary>
    private static (DateTime StartUtc, DateTime NextResetUtc) GetMoscowDayBounds()
    {
        var moscowNow = DateTime.UtcNow.AddHours(3);
        var start = DateTime.SpecifyKind(moscowNow.Date.AddHours(-3), DateTimeKind.Utc);
        var next = DateTime.SpecifyKind(moscowNow.Date.AddDays(1).AddHours(-3), DateTimeKind.Utc);
        return (start, next);
    }

    /// <summary>
    /// Finds the department code anywhere in a group name: "ИСП-21",
    /// "128-Д9-2ИСП" and "кск 23/1" → "ИСП", "ИСП", "КСК". Numeric-only names
    /// return null instead of becoming a bogus tab.
    /// </summary>
    public static string? GroupKeyFromName(string? groupName)
    {
        if (string.IsNullOrWhiteSpace(groupName))
            return null;

        var match = DepartmentKeyPattern.Match(groupName.Trim());
        return match.Success ? match.Value.ToUpperInvariant() : null;
    }

    /// <summary>Uppercases and validates a client-supplied group key.</summary>
    public static string? NormalizeGroupKey(string? groupKey)
    {
        if (string.IsNullOrWhiteSpace(groupKey))
            return null;

        var key = groupKey.Trim().ToUpperInvariant();
        return GroupKeySet.Contains(key) ? key : null;
    }

    private static string? NormalizeFileName(string? fileName)
    {
        if (string.IsNullOrWhiteSpace(fileName))
            return null;

        // Drop any path component a client might send ("../../x.exe" → "x.exe").
        var name = Path.GetFileName(fileName.Trim());
        if (string.IsNullOrWhiteSpace(name))
            return null;

        if (name.Length > MaxFileNameLength)
            return null;

        return name;
    }

    private static string? NormalizeFolderName(string? folderName)
    {
        if (string.IsNullOrWhiteSpace(folderName))
            return null;

        var name = Regex.Replace(folderName.Trim(), @"\s+", " ");
        return name.Length <= MaxFolderNameLength ? name : null;
    }

    private static string? NormalizeDescription(string? description)
    {
        if (string.IsNullOrWhiteSpace(description))
            return null;

        // Collapse line breaks/extra spaces so a pasted description stays a
        // single tidy line in the list.
        var value = Regex.Replace(description.Trim(), @"\s+", " ");
        return value.Length > MaxDescriptionLength
            ? value[..MaxDescriptionLength]
            : value;
    }

    private static string NormalizeContentType(string? contentType)
    {
        if (string.IsNullOrWhiteSpace(contentType))
            return "application/octet-stream";

        var value = contentType.Trim();
        return value.Length > MaxContentTypeLength
            ? value[..MaxContentTypeLength]
            : value;
    }

    private static string FormatBytes(long bytes)
    {
        const long gb = 1024L * 1024 * 1024;
        const long mb = 1024L * 1024;
        if (bytes >= gb) return $"{bytes / (double)gb:0.##} ГБ";
        if (bytes >= mb) return $"{bytes / (double)mb:0.#} МБ";
        return $"{bytes / 1024d:0.#} КБ";
    }
}
