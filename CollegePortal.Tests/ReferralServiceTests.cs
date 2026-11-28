using CollegePortal.Application.DTOs;
using CollegePortal.Application.Referrals;
using CollegePortal.Domain.Entities;
using CollegePortal.Domain.Enums;
using CollegePortal.Infrastructure.Data;
using CollegePortal.Infrastructure.Notifications;
using CollegePortal.Infrastructure.Services;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;

namespace CollegePortal.Tests;

public class ReferralServiceTests : IDisposable
{
    private readonly CollegePortalDbContext _db;
    private readonly ReferralService _service;

    public ReferralServiceTests()
    {
        var options = new DbContextOptionsBuilder<CollegePortalDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        _db = new CollegePortalDbContext(options);

        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Referrals:ClaimWindowHours"] = "24",
                ["Referrals:RewardsRoot"] = Path.Combine(Path.GetTempPath(), "collegium-tests-rewards"),
                ["Referrals:ReportFormatterFileName"] = "R2F_Report_Formatter.exe"
            })
            .Build();

        var notificationService = new NotificationService(
            _db,
            new NotificationQueue(),
            NullLogger<NotificationService>.Instance);

        _service = new ReferralService(
            _db,
            configuration,
            new TestHostEnvironment(),
            notificationService,
            NullLogger<ReferralService>.Instance);
    }

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task ClaimAsync_CreditsInviterAndGiftsReportFormatter()
    {
        var inviter = NewUser("inviter");
        inviter.ReferralCode = "invite123";
        var invitee = NewUser("newbie");
        _db.Users.AddRange(inviter, invitee);
        await _db.SaveChangesAsync();

        var result = await _service.ClaimAsync(invitee.Id, "INVITE123");

        result.Success.Should().BeTrue();
        result.CoinsAwarded.Should().Be(1);

        var storedInviter = await _db.Users.AsNoTracking().SingleAsync(u => u.Id == inviter.Id);
        storedInviter.KepkaCoins.Should().Be(1);

        (await _db.Referrals.CountAsync()).Should().Be(1);
        var referral = await _db.Referrals.AsNoTracking().SingleAsync();
        referral.InviterUserId.Should().Be(inviter.Id);
        referral.InviteeUserId.Should().Be(invitee.Id);

        var storedInvitee = await _db.Users.AsNoTracking().SingleAsync(u => u.Id == invitee.Id);
        storedInvitee.ReferredByUserId.Should().Be(inviter.Id);
        storedInvitee.ReferredAt.Should().NotBeNull();

        var gift = await _db.UserPurchases.AsNoTracking().SingleAsync();
        gift.UserId.Should().Be(invitee.Id);
        gift.ItemCode.Should().Be(ReferralShopCatalog.ReportFormatter);
        gift.PricePaid.Should().Be(0);

        var notification = await _db.Notifications.AsNoTracking().SingleAsync();
        notification.UserId.Should().Be(inviter.Id);
        notification.Type.Should().Be(NotificationType.Referral);
        notification.Url.Should().Be("/profile?tab=referrals");
    }

    [Fact]
    public async Task ClaimAsync_IsIdempotentAndOnlyAwardsOnce()
    {
        var inviter = NewUser("inviter");
        inviter.ReferralCode = "invite123";
        var invitee = NewUser("newbie");
        _db.Users.AddRange(inviter, invitee);
        await _db.SaveChangesAsync();

        (await _service.ClaimAsync(invitee.Id, "invite123")).Success.Should().BeTrue();
        var second = await _service.ClaimAsync(invitee.Id, "invite123");

        second.Success.Should().BeFalse();
        second.AlreadyClaimed.Should().BeTrue();
        (await _db.Referrals.CountAsync()).Should().Be(1);
        (await _db.Users.AsNoTracking().SingleAsync(u => u.Id == inviter.Id)).KepkaCoins.Should().Be(1);
        (await _db.Notifications.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task ClaimAsync_RejectsAccountsOlderThanTheClaimWindow()
    {
        var inviter = NewUser("inviter");
        inviter.ReferralCode = "invite123";
        var invitee = NewUser("newbie");
        invitee.CreatedAt = DateTime.UtcNow.AddDays(-2);
        _db.Users.AddRange(inviter, invitee);
        await _db.SaveChangesAsync();

        var result = await _service.ClaimAsync(invitee.Id, "invite123");

        result.Success.Should().BeFalse();
        result.Error.Should().Contain("24");
        (await _db.Referrals.CountAsync()).Should().Be(0);
        (await _db.Users.AsNoTracking().SingleAsync(u => u.Id == inviter.Id)).KepkaCoins.Should().Be(0);
    }

    [Fact]
    public async Task ClaimAsync_RejectsOwnReferralCode()
    {
        var user = NewUser("self");
        user.ReferralCode = "selfcode1";
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var result = await _service.ClaimAsync(user.Id, "selfcode1");

        result.Success.Should().BeFalse();
        result.Error.Should().Contain("собственную");
    }

    [Fact]
    public async Task PurchaseAsync_DeductsCoinsAndPreventsDuplicatePurchase()
    {
        var user = NewUser("buyer");
        user.KepkaCoins = 5;
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var first = await _service.PurchaseAsync(user.Id, ReferralShopCatalog.AmbassadorBadge);

        first.Success.Should().BeTrue();
        first.KepkaCoins.Should().Be(3);
        var purchase = await _db.UserPurchases.AsNoTracking().SingleAsync();
        purchase.ItemCode.Should().Be(ReferralShopCatalog.AmbassadorBadge);
        purchase.PricePaid.Should().Be(2);
        var transaction = await _db.CoinTransactions.AsNoTracking().SingleAsync();
        transaction.Amount.Should().Be(-2);

        var second = await _service.PurchaseAsync(user.Id, ReferralShopCatalog.AmbassadorBadge);

        second.Success.Should().BeFalse();
        (await _db.UserPurchases.CountAsync()).Should().Be(1);
        (await _db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id)).KepkaCoins.Should().Be(3);
    }

    [Fact]
    public async Task PurchaseAsync_RejectsInsufficientBalance()
    {
        var user = NewUser("poor");
        user.KepkaCoins = 1;
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var result = await _service.PurchaseAsync(user.Id, ReferralShopCatalog.GoldBadge);

        result.Success.Should().BeFalse();
        result.Error.Should().Contain("Не хватает");
        (await _db.UserPurchases.CountAsync()).Should().Be(0);
        (await _db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id)).KepkaCoins.Should().Be(1);
    }

    [Fact]
    public async Task SetNicknameColorAsync_RequiresThePalettePurchase()
    {
        var user = NewUser("stylist");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var denied = await _service.SetNicknameColorAsync(user.Id, "amber");
        denied.Success.Should().BeFalse();

        _db.UserPurchases.Add(new UserPurchase
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            ItemCode = ReferralShopCatalog.NicknameColor,
            PricePaid = 2
        });
        await _db.SaveChangesAsync();

        var allowed = await _service.SetNicknameColorAsync(user.Id, "AMBER");
        allowed.Success.Should().BeTrue();
        allowed.NicknameColor.Should().Be("amber");
        (await _db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id)).NicknameColor.Should().Be("amber");

        var reset = await _service.SetNicknameColorAsync(user.Id, null);
        reset.Success.Should().BeTrue();
        reset.NicknameColor.Should().BeNull();
    }

    [Fact]
    public async Task GetRewardFileAsync_ServesTheExeOnlyToItsOwner()
    {
        var owner = NewUser("owner");
        var stranger = NewUser("stranger");
        _db.Users.AddRange(owner, stranger);
        _db.UserPurchases.Add(new UserPurchase
        {
            Id = Guid.NewGuid(),
            UserId = owner.Id,
            ItemCode = ReferralShopCatalog.ReportFormatter,
            PricePaid = 1
        });
        await _db.SaveChangesAsync();

        var file = await _service.GetRewardFileAsync(owner.Id, ReferralShopCatalog.ReportFormatter);
        var denied = await _service.GetRewardFileAsync(stranger.Id, ReferralShopCatalog.ReportFormatter);

        file.Should().NotBeNull();
        file!.FileName.Should().Be("R2F_Report_Formatter.exe");
        file.ContentType.Should().Be("application/octet-stream");
        file.StoragePath.Should().EndWith("R2F_Report_Formatter.exe");
        denied.Should().BeNull();
    }

    [Fact]
    public async Task GetSummaryAsync_GeneratesAStableCode()
    {
        var user = NewUser("sharer");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var first = await _service.GetSummaryAsync(user.Id);
        var second = await _service.GetSummaryAsync(user.Id);

        first.Should().NotBeNull();
        first!.ReferralCode.Should().HaveLength(9);
        second!.ReferralCode.Should().Be(first.ReferralCode);
    }

    [Fact]
    public async Task ValidateCodeAsync_OnlyAcceptsActiveInviters()
    {
        var inviter = NewUser("inviter");
        inviter.ReferralCode = "valid1234";
        var inactive = NewUser("inactive");
        inactive.ReferralCode = "inactive1";
        inactive.IsActive = false;
        _db.Users.AddRange(inviter, inactive);
        await _db.SaveChangesAsync();

        var valid = await _service.ValidateCodeAsync("VALID1234");
        var blocked = await _service.ValidateCodeAsync("inactive1");

        valid.Valid.Should().BeTrue();
        valid.InviterDisplayName.Should().Be(inviter.DisplayName);
        blocked.Valid.Should().BeFalse();
    }

    [Fact]
    public async Task GrantCoinsAsync_CreditsBalanceAndWritesLedgerAuditAndNotification()
    {
        var admin = NewUser("admin");
        var target = NewUser("lucky");
        _db.Users.AddRange(admin, target);
        await _db.SaveChangesAsync();

        var result = await _service.GrantCoinsAsync(admin.Id, target.Id, 5, "Победитель конкурса");

        result.Success.Should().BeTrue();
        result.KepkaCoins.Should().Be(5);

        var stored = await _db.Users.AsNoTracking().SingleAsync(u => u.Id == target.Id);
        stored.KepkaCoins.Should().Be(5);

        var transaction = await _db.CoinTransactions.AsNoTracking().SingleAsync();
        transaction.UserId.Should().Be(target.Id);
        transaction.Amount.Should().Be(5);
        transaction.Reason.Should().Contain("Победитель конкурса");

        var audit = await _db.AdminAuditLogs.AsNoTracking().SingleAsync();
        audit.AdminUserId.Should().Be(admin.Id);
        audit.TargetUserId.Should().Be(target.Id);
        audit.Action.Should().Be("GrantKepkaCoins");
        audit.Details.Should().Contain("+5");

        var notification = await _db.Notifications.AsNoTracking().SingleAsync();
        notification.UserId.Should().Be(target.Id);
        notification.Type.Should().Be(NotificationType.System);
        notification.Url.Should().Be("/profile?tab=referrals");
    }

    [Fact]
    public async Task GrantCoinsAsync_RejectsInvalidAmountsAndSelfGrant()
    {
        var admin = NewUser("admin");
        var target = NewUser("lucky");
        _db.Users.AddRange(admin, target);
        await _db.SaveChangesAsync();

        (await _service.GrantCoinsAsync(admin.Id, target.Id, 0, null)).Success.Should().BeFalse();
        (await _service.GrantCoinsAsync(admin.Id, target.Id, 1001, null)).Success.Should().BeFalse();
        (await _service.GrantCoinsAsync(admin.Id, admin.Id, 3, null)).Success.Should().BeFalse();
        (await _service.GrantCoinsAsync(admin.Id, Guid.NewGuid(), 3, null)).Success.Should().BeFalse();

        (await _db.CoinTransactions.CountAsync()).Should().Be(0);
        (await _db.Users.AsNoTracking().SingleAsync(u => u.Id == target.Id)).KepkaCoins.Should().Be(0);
    }

    [Fact]
    public async Task GetAdminDashboardAsync_AggregatesInvitesPurchasesAndCoins()
    {
        var inviter = NewUser("inviter");
        var invitee = NewUser("invitee");
        var buyer = NewUser("buyer");
        inviter.KepkaCoins = 7;
        buyer.KepkaCoins = 2;
        _db.Users.AddRange(inviter, invitee, buyer);

        _db.Referrals.Add(new Referral
        {
            Id = Guid.NewGuid(),
            InviterUserId = inviter.Id,
            InviteeUserId = invitee.Id,
            CoinsAwarded = 1,
            CreatedAt = DateTime.UtcNow.AddHours(-2)
        });
        _db.UserPurchases.AddRange(
            new UserPurchase
            {
                Id = Guid.NewGuid(),
                UserId = invitee.Id,
                ItemCode = ReferralShopCatalog.ReportFormatter,
                PricePaid = 0,
                PurchasedAt = DateTime.UtcNow.AddHours(-1)
            },
            new UserPurchase
            {
                Id = Guid.NewGuid(),
                UserId = buyer.Id,
                ItemCode = ReferralShopCatalog.AmbassadorBadge,
                PricePaid = 2,
                PurchasedAt = DateTime.UtcNow
            });
        _db.CoinTransactions.AddRange(
            new CoinTransaction
            {
                Id = Guid.NewGuid(),
                UserId = inviter.Id,
                Amount = 1,
                Reason = "Реферал: invitee",
                CounterpartyUserId = invitee.Id,
                CreatedAt = DateTime.UtcNow.AddHours(-2)
            },
            new CoinTransaction
            {
                Id = Guid.NewGuid(),
                UserId = buyer.Id,
                Amount = -2,
                Reason = "Покупка награды",
                CreatedAt = DateTime.UtcNow
            });
        await _db.SaveChangesAsync();

        var dashboard = await _service.GetAdminDashboardAsync();

        dashboard.TotalInvites.Should().Be(1);
        dashboard.TotalCoinsEarned.Should().Be(1);
        dashboard.TotalCoinsSpent.Should().Be(2);
        dashboard.TotalGrantedCoins.Should().Be(0);
        dashboard.CoinsInCirculation.Should().Be(9);
        dashboard.ActiveInviters.Should().Be(1);
        dashboard.RewardOwners.Should().Be(2);

        dashboard.TopInviters.Should().ContainSingle();
        dashboard.TopInviters[0].UserId.Should().Be(inviter.Id);
        dashboard.TopInviters[0].InvitedCount.Should().Be(1);

        var ambassador = dashboard.ShopStats.Single(s => s.Code == ReferralShopCatalog.AmbassadorBadge);
        ambassador.PurchasedCount.Should().Be(1);
        ambassador.CoinsSpent.Should().Be(2);

        dashboard.InvitesPerDay.Should().HaveCount(30);
        dashboard.InvitesPerDay[^1].Count.Should().Be(1);

        dashboard.RecentInvites.Should().ContainSingle();
        dashboard.RecentInvites[0].InviteeName.Should().Be(invitee.DisplayName);
        dashboard.RecentPurchases.Should().HaveCount(2);
        dashboard.RecentTransactions.Should().HaveCount(2);
    }

    [Fact]
    public async Task SetCosmeticsAsync_RequiresTheFramePurchaseAndStoresTheColor()
    {
        var user = NewUser("stylist");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var denied = await _service.SetCosmeticsAsync(
            user.Id,
            new SetCosmeticsRequestDto("emerald", null, null));
        denied.Success.Should().BeFalse();
        denied.Error.Should().Contain("рамку");

        _db.UserPurchases.Add(new UserPurchase
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            ItemCode = ReferralShopCatalog.AvatarFrame,
            PricePaid = 3
        });
        await _db.SaveChangesAsync();

        var allowed = await _service.SetCosmeticsAsync(
            user.Id,
            new SetCosmeticsRequestDto("EMERALD", null, null));
        allowed.Success.Should().BeTrue();
        allowed.AvatarFrameColor.Should().Be("emerald");
        allowed.ShowAvatarFrame.Should().BeTrue();

        var stored = await _db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id);
        stored.AvatarFrameColor.Should().Be("emerald");
        stored.ShowAvatarFrame.Should().BeTrue();
    }

    [Fact]
    public async Task SetCosmeticsAsync_TogglesVisibilityWithoutLosingThePurchase()
    {
        var user = NewUser("stylist");
        _db.Users.Add(user);
        _db.UserPurchases.AddRange(
            new UserPurchase
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                ItemCode = ReferralShopCatalog.AvatarFrame,
                PricePaid = 3
            },
            new UserPurchase
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                ItemCode = ReferralShopCatalog.GoldBadge,
                PricePaid = 5
            });
        await _db.SaveChangesAsync();

        var hidden = await _service.SetCosmeticsAsync(
            user.Id,
            new SetCosmeticsRequestDto(null, false, false));

        hidden.Success.Should().BeTrue();
        hidden.ShowAvatarFrame.Should().BeFalse();
        hidden.ShowBadges.Should().BeFalse();
        hidden.AvatarFrameColor.Should().BeNull();

        var restored = await _service.SetCosmeticsAsync(
            user.Id,
            new SetCosmeticsRequestDto(null, true, true));

        restored.Success.Should().BeTrue();
        restored.ShowAvatarFrame.Should().BeTrue();
        restored.ShowBadges.Should().BeTrue();

        (await _db.UserPurchases.CountAsync()).Should().Be(2);
    }

    [Fact]
    public async Task SetCosmeticsAsync_RejectsUnknownFrameColors()
    {
        var user = NewUser("stylist");
        _db.Users.Add(user);
        _db.UserPurchases.Add(new UserPurchase
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            ItemCode = ReferralShopCatalog.AvatarFrame,
            PricePaid = 3
        });
        await _db.SaveChangesAsync();

        var result = await _service.SetCosmeticsAsync(
            user.Id,
            new SetCosmeticsRequestDto("ultraviolet", null, null));

        result.Success.Should().BeFalse();
        result.Error.Should().Contain("палитре");
    }

    // ── chat background ───────────────────────────────────────────

        [Fact]
    public async Task SetChatBackgroundAsync_RequiresTheBackgroundPurchase()
    {
        var user = NewUser("would-be-decorator");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var denied = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                Effect: "matrix",
                Tint: null,
                Brightness: 120,
                Speed: 80,
                Opacity: 60,
                ImageDataUrl: null,
                RemoveImage: null));

        denied.Success.Should().BeFalse();
        denied.Error.Should().Contain("Фон чата");

        var stored = await _db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id);
        stored.ChatBackgroundEffect.Should().BeNull();
        stored.ChatBackgroundBrightness.Should().Be(100);

        await GrantBackgroundAsync(user.Id);

        var allowed = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                Effect: "MATRIX",
                Tint: null,
                Brightness: 120,
                Speed: 80,
                Opacity: 60,
                ImageDataUrl: null,
                RemoveImage: null));

        allowed.Success.Should().BeTrue();
        allowed.Effect.Should().Be("matrix");
        allowed.Brightness.Should().Be(120);
        allowed.Speed.Should().Be(80);
        allowed.Opacity.Should().Be(60);
    }

    [Fact]
    public async Task SetChatBackgroundAsync_ClampsSettingsToCatalogRanges()
    {
        var user = NewUser("clamp-me");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();
        await GrantBackgroundAsync(user.Id);

        var tooHigh = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                null, null, 9_999, 9_999, 9_999, null, null));

        tooHigh.Success.Should().BeTrue();
        tooHigh.Brightness.Should().Be(ChatBackgroundCatalog.MaxBrightness);
        tooHigh.Speed.Should().Be(ChatBackgroundCatalog.MaxSpeed);
        tooHigh.Opacity.Should().Be(ChatBackgroundCatalog.MaxOpacity);

        var tooLow = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                null, null, -50, -50, -50, null, null));

        tooLow.Success.Should().BeTrue();
        tooLow.Brightness.Should().Be(ChatBackgroundCatalog.MinBrightness);
        tooLow.Speed.Should().Be(ChatBackgroundCatalog.MinSpeed);
        tooLow.Opacity.Should().Be(ChatBackgroundCatalog.MinOpacity);
    }

    [Fact]
    public async Task SetChatBackgroundAsync_RejectsUnknownEffectButAcceptsReset()
    {
        var user = NewUser("effect-tester");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();
        await GrantBackgroundAsync(user.Id);

        var rejected = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                "lava-lamp", null, null, null, null, null, null));

        rejected.Success.Should().BeFalse();
        rejected.Error.Should().Contain("коллекции");
        (await _db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id))
            .ChatBackgroundEffect.Should().BeNull();

        (await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                "aurora", null, null, null, null, null, null)))
            .Effect.Should().Be("aurora");

        // "none" is the documented way for the client to clear the effect.
        var cleared = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                "none", null, null, null, null, null, null));

        cleared.Success.Should().BeTrue();
        cleared.Effect.Should().BeNull();
    }

    [Fact]
    public async Task SetChatBackgroundAsync_StoresAndClearsTheTint()
    {
        var user = NewUser("tinter");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();
        await GrantBackgroundAsync(user.Id);

        var rejected = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                null, "ultraviolet", null, null, null, null, null));

        rejected.Success.Should().BeFalse();
        rejected.Error.Should().Contain("палитре");

        var tinted = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                Effect: "stars", Tint: "VIOLET", Brightness: null,
                Speed: null, Opacity: null, ImageDataUrl: null, RemoveImage: null));

        tinted.Success.Should().BeTrue();
        tinted.Tint.Should().Be("violet");
        (await _db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id))
            .ChatBackgroundTint.Should().Be("violet");

        // The tint survives an effect-only update.
        var effectOnly = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                "snow", null, null, null, null, null, null));

        effectOnly.Tint.Should().Be("violet");

        // "auto" restores each effect's native colours.
        var restored = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                null, "auto", null, null, null, null, null));

        restored.Success.Should().BeTrue();
        restored.Tint.Should().BeNull();
    }

    [Fact]
    public async Task SetChatBackgroundAsync_ValidatesAndServesTheCustomImage()
    {
        var user = NewUser("photographer");
        var stranger = NewUser("no-photo");
        _db.Users.AddRange(user, stranger);
        await _db.SaveChangesAsync();
        await GrantBackgroundAsync(user.Id);
        await GrantBackgroundAsync(stranger.Id);

        var malformed = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                null, null, null, null, null, "not-a-data-url", null));

        malformed.Success.Should().BeFalse();
        malformed.Error.Should().Contain("Некорректный");

        var wrongType = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                null, null, null, null, null, "data:text/plain;base64,aGVsbG8=", null));

        wrongType.Success.Should().BeFalse();
        wrongType.Error.Should().Contain("JPEG");

        // A one-pixel PNG: valid data URL that must decode and round-trip.
        var png =
            "data:image/png;base64,"
            + "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

        var stored = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                null, null, null, null, null, png, null));

        stored.Success.Should().BeTrue();
        stored.HasImage.Should().BeTrue();
        stored.ImageUpdatedAt.Should().NotBeNull();

        var image = await _service.GetChatBackgroundImageAsync(user.Id);
        image.Should().NotBeNull();
        image!.ContentType.Should().Be("image/png");
        image.Bytes.Should().NotBeEmpty();
        image.UpdatedAt.Should().Be(stored.ImageUpdatedAt);

        // The image is owner-only, exactly like the reward file download.
        (await _service.GetChatBackgroundImageAsync(stranger.Id)).Should().BeNull();

        var removed = await _service.SetChatBackgroundAsync(
            user.Id,
            new SetChatBackgroundRequestDto(
                null, null, null, null, null, null, true));

        removed.Success.Should().BeTrue();
        removed.HasImage.Should().BeFalse();
        (await _service.GetChatBackgroundImageAsync(user.Id)).Should().BeNull();
    }

    [Fact]
    public async Task GetChatBackgroundAsync_ReportsOwnershipAndDefaults()
    {
        var user = NewUser("reader");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var beforePurchase = await _service.GetChatBackgroundAsync(user.Id);

        beforePurchase.Should().NotBeNull();
        beforePurchase!.Owned.Should().BeFalse();
        beforePurchase.Effect.Should().BeNull();
        beforePurchase.Tint.Should().BeNull();
        beforePurchase.Brightness.Should().Be(100);
        beforePurchase.Speed.Should().Be(100);
        beforePurchase.Opacity.Should().Be(100);
        beforePurchase.HasImage.Should().BeFalse();

        await GrantBackgroundAsync(user.Id);

        (await _service.GetChatBackgroundAsync(user.Id))!.Owned.Should().BeTrue();
        (await _service.GetChatBackgroundAsync(Guid.NewGuid())).Should().BeNull();
    }

    // ── full-site appearance ──────────────────────────────────────

    [Fact]
    public async Task SetAppAppearanceAsync_RequiresTheThemePurchase()
    {
        var user = NewUser("would-be-themer");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var denied = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto(
                Theme: "hacker",
                BackgroundBlur: 12,
                BackgroundOpacity: 80,
                BackgroundImageDataUrl: null,
                RemoveBackgroundImage: null));

        denied.Success.Should().BeFalse();
        denied.Error.Should().Contain("Оформление");
        (await _db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id))
            .AppTheme.Should().BeNull();

        await GrantAppThemeAsync(user.Id);

        var allowed = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto(
                Theme: "HACKER",
                BackgroundBlur: 12,
                BackgroundOpacity: 80,
                BackgroundImageDataUrl: null,
                RemoveBackgroundImage: null));

        allowed.Success.Should().BeTrue();
        allowed.Theme.Should().Be("hacker");
        allowed.BackgroundBlur.Should().Be(12);
        allowed.BackgroundOpacity.Should().Be(80);
    }

    [Fact]
    public async Task SetAppAppearanceAsync_RejectsUnknownThemeButAcceptsReset()
    {
        var user = NewUser("theme-tester");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();
        await GrantAppThemeAsync(user.Id);

        var rejected = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto("neon-dreams", null, null, null, null));

        rejected.Success.Should().BeFalse();
        rejected.Error.Should().Contain("коллекции");

        var selected = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto("gradient", null, null, null, null));
        selected.Theme.Should().Be("gradient");

        // "default" is the documented way for the client to clear the theme.
        var cleared = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto("default", null, null, null, null));

        cleared.Success.Should().BeTrue();
        cleared.Theme.Should().BeNull();
        (await _db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id))
            .AppTheme.Should().BeNull();
    }

    [Fact]
    public async Task SetAppAppearanceAsync_ClampsSettingsAndServesTheImage()
    {
        var user = NewUser("app-photographer");
        var stranger = NewUser("app-no-photo");
        _db.Users.AddRange(user, stranger);
        await _db.SaveChangesAsync();
        await GrantAppThemeAsync(user.Id);
        await GrantAppThemeAsync(stranger.Id);

        var tooHigh = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto(null, 9_999, 9_999, null, null));

        tooHigh.Success.Should().BeTrue();
        tooHigh.BackgroundBlur.Should().Be(AppThemeCatalog.MaxBlur);
        tooHigh.BackgroundOpacity.Should().Be(AppThemeCatalog.MaxOpacity);

        var tooLow = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto(null, -50, -50, null, null));

        tooLow.BackgroundBlur.Should().Be(AppThemeCatalog.MinBlur);
        tooLow.BackgroundOpacity.Should().Be(AppThemeCatalog.MinOpacity);

        var malformed = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto(null, null, null, "not-a-data-url", null));

        malformed.Success.Should().BeFalse();
        malformed.Error.Should().Contain("Некорректный");

        // A one-pixel PNG: valid data URL that must decode and round-trip.
        var png =
            "data:image/png;base64,"
            + "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

        var stored = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto(null, null, null, png, null));

        stored.Success.Should().BeTrue();
        stored.HasBackgroundImage.Should().BeTrue();
        stored.BackgroundImageUpdatedAt.Should().NotBeNull();

        var image = await _service.GetAppBackgroundImageAsync(user.Id);
        image.Should().NotBeNull();
        image!.ContentType.Should().Be("image/png");
        image.Bytes.Should().NotBeEmpty();
        image.UpdatedAt.Should().Be(stored.BackgroundImageUpdatedAt);

        (await _service.GetAppBackgroundImageAsync(stranger.Id)).Should().BeNull();

        var removed = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto(null, null, null, null, true));

        removed.Success.Should().BeTrue();
        removed.HasBackgroundImage.Should().BeFalse();
        (await _service.GetAppBackgroundImageAsync(user.Id)).Should().BeNull();
    }

    [Fact]
    public async Task GetAppAppearanceAsync_ReportsOwnershipAndDefaults()
    {
        var user = NewUser("appearance-reader");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var beforePurchase = await _service.GetAppAppearanceAsync(user.Id);

        beforePurchase.Should().NotBeNull();
        beforePurchase!.Owned.Should().BeFalse();
        beforePurchase.Theme.Should().BeNull();
        beforePurchase.BackgroundBlur.Should().Be(AppThemeCatalog.DefaultBlur);
        beforePurchase.BackgroundOpacity.Should().Be(AppThemeCatalog.DefaultOpacity);
        beforePurchase.HasBackgroundImage.Should().BeFalse();

        await GrantAppThemeAsync(user.Id);

        (await _service.GetAppAppearanceAsync(user.Id))!.Owned.Should().BeTrue();
        (await _service.GetAppAppearanceAsync(Guid.NewGuid())).Should().BeNull();
    }

    [Fact]
    public async Task SetAppAppearanceAsync_StoresCustomGradientColours()
    {
        var user = NewUser("gradient-artist");
        _db.Users.Add(user);
        await _db.SaveChangesAsync();
        await GrantAppThemeAsync(user.Id);

        var selected = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto(
                AppThemeCatalog.CustomGradient,
                null,
                null,
                null,
                null,
                "#FF00AA",
                "#00ff7f"));

        selected.Success.Should().BeTrue();
        selected.Theme.Should().Be(AppThemeCatalog.CustomGradient);
        // Colours are normalised to lower case so equal colours compare equal.
        selected.GradientStart.Should().Be("#ff00aa");
        selected.GradientEnd.Should().Be("#00ff7f");

        var stored = await _service.GetAppAppearanceAsync(user.Id);
        stored!.GradientStart.Should().Be("#ff00aa");
        stored.GradientEnd.Should().Be("#00ff7f");

        foreach (var invalid in new[] { "red", "#abc", "#1234567", "ff00aa", "#gggggg" })
        {
            var rejected = await _service.SetAppAppearanceAsync(
                user.Id,
                new SetAppAppearanceRequestDto(
                    null, null, null, null, null, invalid, null));

            rejected.Success.Should().BeFalse();
            rejected.Error.Should().Contain("цвет");
        }

        // A rejected colour must not overwrite the stored one.
        (await _service.GetAppAppearanceAsync(user.Id))!.GradientStart.Should().Be("#ff00aa");

        // The gradient colours survive switching to another theme and back.
        await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto("hacker", null, null, null, null));
        var back = await _service.SetAppAppearanceAsync(
            user.Id,
            new SetAppAppearanceRequestDto(AppThemeCatalog.CustomGradient, null, null, null, null));

        back.GradientStart.Should().Be("#ff00aa");
        back.GradientEnd.Should().Be("#00ff7f");
    }

    /// <summary>Grants the full-site appearance purchase to a user.</summary>
    private async Task GrantAppThemeAsync(Guid userId)
    {
        _db.UserPurchases.Add(new UserPurchase
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            ItemCode = ReferralShopCatalog.AppTheme,
            PricePaid = 4
        });
        await _db.SaveChangesAsync();
    }

    /// <summary>Grants the chat background purchase to a user.</summary>
    private async Task GrantBackgroundAsync(Guid userId)
    {
        _db.UserPurchases.Add(new UserPurchase
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            ItemCode = ReferralShopCatalog.ChatBackground,
            PricePaid = 3
        });
        await _db.SaveChangesAsync();
    }

    private static ApplicationUser NewUser(string name)
    {
        var id = Guid.NewGuid();
        return new ApplicationUser
        {
            Id = id,
            UserName = $"{name}@example.test",
            Email = $"{name}@example.test",
            DisplayName = $"{name} display",
            Role = "Student",
            IsActive = true,
            EmailConfirmed = true,
            CreatedAt = DateTime.UtcNow
        };
    }

    private sealed class TestHostEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Development";
        public string ApplicationName { get; set; } = "CollegePortal.Tests";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
