using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CollegePortal.Infrastructure.Services;

public class KnowledgeStorageOptions
{
    /// <summary>
    /// Root folder for knowledge-base files. A relative path is resolved against
    /// the content root; deployments point this at a persistent volume
    /// (docker-compose sets Knowledge__FilesRoot=/data/knowledge-files).
    /// </summary>
    public string FilesRoot { get; set; } = "Storage/knowledge-files";
}

/// <summary>Descriptor of a freshly stored knowledge file.</summary>
public record KnowledgeStoredFile(string StorageKey, long SizeBytes);

/// <summary>
/// On-disk storage for knowledge-base uploads. The copy loop counts bytes so a
/// client that lies about Content-Length still cannot exceed the cap.
/// </summary>
public interface IKnowledgeFileStore
{
    /// <summary>
    /// Copies the stream to a random-name file. Returns null when the content
    /// exceeds <paramref name="maxBytes"/>; the partial file is removed.
    /// </summary>
    Task<KnowledgeStoredFile?> SaveAsync(Stream content, long maxBytes, CancellationToken ct = default);

    /// <summary>Deletes a stored file (best effort, does not throw).</summary>
    void Delete(string storageKey);

    /// <summary>Physical path of a relative storage key.</summary>
    string GetPath(string storageKey);
}

public class KnowledgeFileStore : IKnowledgeFileStore
{
    private const int BufferSize = 128 * 1024;

    private readonly string _root;
    private readonly ILogger<KnowledgeFileStore> _logger;

    public KnowledgeFileStore(
        IOptions<KnowledgeStorageOptions> options,
        IHostEnvironment environment,
        ILogger<KnowledgeFileStore> logger)
    {
        var configured = options.Value.FilesRoot;
        if (string.IsNullOrWhiteSpace(configured))
            configured = "Storage/knowledge-files";

        _root = Path.IsPathRooted(configured)
            ? configured
            : Path.GetFullPath(Path.Combine(environment.ContentRootPath, configured));

        _logger = logger;
    }

    public async Task<KnowledgeStoredFile?> SaveAsync(
        Stream content,
        long maxBytes,
        CancellationToken ct = default)
    {
        // The storage key is generated entirely server-side, so the original
        // file name never reaches the filesystem.
        var storageKey = $"{DateTime.UtcNow:yyyy}/{DateTime.UtcNow:MM}/{Guid.NewGuid():N}";
        var path = GetPath(storageKey);

        Directory.CreateDirectory(Path.GetDirectoryName(path)!);

        long written = 0;
        var buffer = new byte[BufferSize];

        try
        {
            await using (var target = new FileStream(
                path,
                FileMode.CreateNew,
                FileAccess.Write,
                FileShare.None,
                BufferSize,
                useAsync: true))
            {
                int read;
                while ((read = await content.ReadAsync(buffer, ct)) > 0)
                {
                    written += read;
                    if (written > maxBytes)
                    {
                        await target.DisposeAsync();
                        TryDelete(path);
                        return null;
                    }

                    await target.WriteAsync(buffer.AsMemory(0, read), ct);
                }
            }
        }
        catch
        {
            TryDelete(path);
            throw;
        }

        if (written == 0)
        {
            TryDelete(path);
            return null;
        }

        return new KnowledgeStoredFile(storageKey, written);
    }

    public void Delete(string storageKey)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(storageKey))
                return;

            var path = GetPath(storageKey);
            if (File.Exists(path))
                File.Delete(path);

            TryCleanEmptyDirs(Path.GetDirectoryName(path));
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to delete knowledge file {StorageKey}", storageKey);
        }
    }

    public string GetPath(string storageKey)
    {
        // Defense in depth: reject any traversal attempt before combining.
        if (storageKey.Contains("..") || storageKey.StartsWith('/') || storageKey.Contains('\\'))
            throw new ArgumentException("Invalid storage key", nameof(storageKey));

        return Path.Combine(_root, storageKey.Replace('/', Path.DirectorySeparatorChar));
    }

    private void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path))
                File.Delete(path);
        }
        catch
        {
            // Cosmetic cleanup only; the daily quota does not depend on it.
        }
    }

    private void TryCleanEmptyDirs(string? directory)
    {
        try
        {
            while (!string.IsNullOrEmpty(directory))
            {
                var root = Path.GetFullPath(_root).TrimEnd(Path.DirectorySeparatorChar);
                if (!directory.StartsWith(root, StringComparison.OrdinalIgnoreCase) ||
                    directory.TrimEnd(Path.DirectorySeparatorChar).Equals(root, StringComparison.OrdinalIgnoreCase))
                    break;

                var info = new DirectoryInfo(directory);
                if (!info.Exists || info.EnumerateFileSystemInfos().Any())
                    break;

                info.Delete();
                directory = info.Parent?.FullName;
            }
        }
        catch
        {
            // Cosmetic cleanup only.
        }
    }
}
