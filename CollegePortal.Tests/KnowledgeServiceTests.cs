using System.Text;
using CollegePortal.Domain.Entities;
using CollegePortal.Domain.Enums;
using CollegePortal.Infrastructure.Data;
using CollegePortal.Infrastructure.Services;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CollegePortal.Tests;

public class KnowledgeServiceTests : IDisposable
{
    private readonly CollegePortalDbContext _db;
    private readonly KnowledgeFileStore _fileStore;
    private readonly KnowledgeService _service;
    private readonly string _root;

    public KnowledgeServiceTests()
    {
        var options = new DbContextOptionsBuilder<CollegePortalDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        _db = new CollegePortalDbContext(options);

        _root = Path.Combine(Path.GetTempPath(), "collegium-tests-knowledge", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_root);

        _fileStore = new KnowledgeFileStore(
            Options.Create(new KnowledgeStorageOptions { FilesRoot = _root }),
            new TestHostEnvironment(),
            NullLogger<KnowledgeFileStore>.Instance);

        _service = new KnowledgeService(_db, _fileStore, NullLogger<KnowledgeService>.Instance);
    }

    public void Dispose()
    {
        _db.Dispose();
        try
        {
            if (Directory.Exists(_root))
                Directory.Delete(_root, recursive: true);
        }
        catch
        {
            // Temp cleanup only.
        }
    }

    [Theory]
    [InlineData("ИСП-21", "ИСП")]
    [InlineData("ССА 22", "ССА")]
    [InlineData("кск-23/1", "КСК")]
    [InlineData(" КСК ", "КСК")]
    [InlineData("128-Д9-2ИСП", "ИСП")]
    [InlineData("РУПО-11", "РУПО")]
    [InlineData("122", null)]
    [InlineData("128", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void GroupKeyFromName_FindsDepartmentCode(string? name, string? expected)
    {
        KnowledgeService.GroupKeyFromName(name).Should().Be(expected);
    }

    [Theory]
    [InlineData("исп", "ИСП")]
    [InlineData(" кск ", "КСК")]
    [InlineData("рупо", "РУПО")]
    [InlineData("122", null)]
    [InlineData("", null)]
    [InlineData("../x", null)]
    [InlineData("A", null)]
    public void NormalizeGroupKey_ValidatesClientInput(string? key, string? expected)
    {
        KnowledgeService.NormalizeGroupKey(key).Should().Be(expected);
    }

    [Fact]
    public async Task GetOverview_IncludesDepartmentTabsAndQuota()
    {
        var userId = await SeedUserAsync();

        var overview = await _service.GetOverviewAsync(userId);

        overview.Groups.Select(g => g.Key).Should().Equal(KnowledgeService.GroupKeys);
        overview.Groups.Select(g => g.Key).Should().Contain(KnowledgeService.GeneralGroupKey);
        overview.Quota.LimitBytes.Should().Be(KnowledgeService.DailyLimitBytes);
        overview.Quota.UsedBytes.Should().Be(0);
        overview.Quota.RemainingBytes.Should().Be(KnowledgeService.DailyLimitBytes);
    }

    [Fact]
    public async Task SaveAsync_StoresFileMetadataAndSanitizesName()
    {
        var userId = await SeedUserAsync();
        var payload = Encoding.UTF8.GetBytes("practical work");
        using var content = new MemoryStream(payload);

        var result = await _service.SaveAsync(
            userId,
            "исп",
            KnowledgeFileCategory.Practical,
            "../../lab1.docx",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            payload.Length,
            content,
            "  Лабораторная   работа №1  ");

        result.Success.Should().BeTrue();
        result.Error.Should().BeNull();
        result.File.Should().NotBeNull();
        result.File!.FileName.Should().Be("lab1.docx");
        result.File.GroupKey.Should().Be("ИСП");
        result.File.Category.Should().Be(KnowledgeFileCategory.Practical);
        result.File.Description.Should().Be("Лабораторная работа №1");
        result.Quota!.UsedBytes.Should().Be(payload.Length);

        var stored = await _db.KnowledgeFiles.AsNoTracking().SingleAsync();
        stored.StorageKey.Should().NotBeNullOrWhiteSpace();
        stored.Description.Should().Be("Лабораторная работа №1");
        File.Exists(_fileStore.GetPath(stored.StorageKey)).Should().BeTrue();
    }

    [Fact]
    public async Task GetFilesAsync_FindsFilesByDescription()
    {
        var userId = await SeedUserAsync();
        var payload = Encoding.UTF8.GetBytes("report");

        await _service.SaveAsync(
            userId,
            "ИСП",
            KnowledgeFileCategory.Report,
            "report.docx",
            "application/octet-stream",
            payload.Length,
            new MemoryStream(payload),
            "Отчёт по практике на предприятии");

        var result = await _service.GetFilesAsync(
            userId, isAdmin: false, "ИСП", null, "практике", folderId: null, page: 1, pageSize: 10);

        result.Total.Should().Be(1);
        result.Items.Single().FileName.Should().Be("report.docx");
    }

    [Fact]
    public async Task GeneralGroupTab_ListsFilesOutsideDepartments()
    {
        var userId = await SeedUserAsync();
        var payload = Encoding.UTF8.GetBytes("shared");

        var upload = await _service.SaveAsync(
            userId,
            KnowledgeService.GeneralGroupKey,
            KnowledgeFileCategory.Other,
            "shared.txt",
            "text/plain",
            payload.Length,
            new MemoryStream(payload));

        upload.Success.Should().BeTrue();
        upload.File!.GroupKey.Should().Be(KnowledgeService.GeneralGroupKey);

        var overview = await _service.GetOverviewAsync(userId);
        overview.Groups.Select(g => g.Key).Should().Equal(KnowledgeService.GroupKeys);
        overview.Groups.Single(g => g.Key == KnowledgeService.GeneralGroupKey).FileCount.Should().Be(1);
    }

    [Fact]
    public async Task Folders_GroupFilesAndSurviveDeletion()
    {
        var userId = await SeedUserAsync();
        var payload = Encoding.UTF8.GetBytes("inside folder");

        var created = await _service.CreateFolderAsync(userId, "ИСП", "  Лабораторные   работы ", "  Семестр 1 ");
        created.Success.Should().BeTrue();
        created.Folder!.Name.Should().Be("Лабораторные работы");
        created.Folder.Description.Should().Be("Семестр 1");

        var duplicate = await _service.CreateFolderAsync(userId, "ИСП", "лабораторные работы", null);
        duplicate.Success.Should().BeFalse();

        var folderId = created.Folder.Id;
        var upload = await _service.SaveAsync(
            userId, "ИСП", KnowledgeFileCategory.Practical, "lab.docx", "application/octet-stream",
            payload.Length, new MemoryStream(payload), description: null, folderId: folderId);
        upload.Success.Should().BeTrue();
        upload.File!.FolderId.Should().Be(folderId);
        upload.File.FolderName.Should().Be("Лабораторные работы");

        var folders = await _service.GetFoldersAsync(userId, isAdmin: false, "ИСП");
        folders.Items.Should().ContainSingle();
        folders.Items[0].FileCount.Should().Be(1);
        folders.Items[0].TotalBytes.Should().Be(payload.Length);
        folders.Items[0].CanDelete.Should().BeTrue();

        var inFolder = await _service.GetFilesAsync(
            userId, isAdmin: false, "ИСП", null, null, folderId, page: 1, pageSize: 10);
        inFolder.Total.Should().Be(1);

        var notInFolder = await _service.GetFilesAsync(
            userId, isAdmin: false, "ИСП", null, null, null, page: 1, pageSize: 10);
        notInFolder.Total.Should().Be(1);

        var removed = await _service.DeleteFolderAsync(userId, isAdmin: false, folderId);
        removed.Success.Should().BeTrue();

        var file = await _db.KnowledgeFiles.AsNoTracking().SingleAsync();
        file.FolderId.Should().BeNull();
    }

    [Fact]
    public async Task SaveAsync_RejectsFolderFromAnotherGroup()
    {
        var userId = await SeedUserAsync();
        var folder = await _service.CreateFolderAsync(userId, "ИСП", "Моя папка", null);

        var payload = new byte[] { 1, 2, 3 };
        var result = await _service.SaveAsync(
            userId, "КСК", null, "file.txt", "text/plain", payload.Length,
            new MemoryStream(payload), description: null, folderId: folder.Folder!.Id);

        result.Success.Should().BeFalse();
        result.Error.Should().Contain("Папка");
    }

    [Fact]
    public async Task SaveAsync_RejectsUnknownGroupAndEmptyBody()
    {
        var userId = await SeedUserAsync();

        var badGroup = await _service.SaveAsync(
            userId, "!", null, "file.txt", "text/plain", 3, new MemoryStream(new byte[3]));

        badGroup.Success.Should().BeFalse();
        badGroup.Error.Should().Contain("группу");

        var empty = await _service.SaveAsync(
            userId, "ИСП", null, "file.txt", "text/plain", 0, new MemoryStream());

        empty.Success.Should().BeFalse();
        empty.Error.Should().Contain("пустой");
    }

    [Fact]
    public async Task SaveAsync_RejectsFilesAboveSingleFileCap()
    {
        var userId = await SeedUserAsync();

        var result = await _service.SaveAsync(
            userId,
            "ИСП",
            null,
            "huge.bin",
            "application/octet-stream",
            KnowledgeService.MaxFileBytes + 1,
            new MemoryStream(new byte[8]));

        result.Success.Should().BeFalse();
        result.Error.Should().Contain("больше");
        (await _db.KnowledgeFiles.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task DeleteAsync_OnlyAllowsUploaderOrAdmin()
    {
        var uploader = await SeedUserAsync("Uploader");
        var other = await SeedUserAsync("Other");

        var payload = new byte[] { 1, 2, 3 };
        var upload = await _service.SaveAsync(
            uploader, "ИСП", null, "file.bin", "application/octet-stream", payload.Length,
            new MemoryStream(payload));

        var forgot = await _service.DeleteAsync(other, isAdmin: false, upload.File!.Id);
        forgot.Success.Should().BeFalse();

        var removed = await _service.DeleteAsync(other, isAdmin: true, upload.File.Id);
        removed.Success.Should().BeTrue();
        (await _db.KnowledgeFiles.CountAsync()).Should().Be(0);
    }

    private async Task<Guid> SeedUserAsync(string name = "Student")
    {
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = $"{name.ToLowerInvariant()}-{Guid.NewGuid():N}",
            NormalizedUserName = $"{name.ToUpperInvariant()}-{Guid.NewGuid():N}",
            Email = $"{Guid.NewGuid():N}@example.com",
            DisplayName = name,
            Role = "Student"
        };

        _db.Users.Add(user);
        await _db.SaveChangesAsync();
        return user.Id;
    }

    private sealed class TestHostEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Development";
        public string ApplicationName { get; set; } = "CollegePortal.Tests";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
