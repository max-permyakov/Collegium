using CollegePortal.Domain.Entities;
using CollegePortal.Domain.Enums;
using CollegePortal.Infrastructure.Data;
using CollegePortal.Infrastructure.Notifications;
using CollegePortal.Infrastructure.Services;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace CollegePortal.Tests;

public class Connect4ServiceTests : IDisposable
{
    private readonly CollegePortalDbContext _db;
    private readonly Connect4Service _service;

    public Connect4ServiceTests()
    {
        var options = new DbContextOptionsBuilder<CollegePortalDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        _db = new CollegePortalDbContext(options);

        var notifications = new NotificationService(
            _db,
            new NotificationQueue(),
            NullLogger<NotificationService>.Instance);

        _service = new Connect4Service(
            _db,
            notifications,
            NullLogger<Connect4Service>.Instance);
    }

    public void Dispose() => _db.Dispose();

    // ─── Bot ────────────────────────────────────────────────────

    [Fact]
    public async Task BotGame_HumanMove_IsAnsweredByBot()
    {
        var user = await AddUserAsync("human");

        var created = await _service.CreateBotGameAsync(user.Id);
        created.Game.Should().NotBeNull();
        created.Game!.Status.Should().Be("active");
        created.Game.MySeat.Should().Be(1);
        created.Game.Player2!.IsBot.Should().BeTrue();

        var moved = await _service.MakeMoveAsync(user.Id, created.Game.Id, 3);

        moved.Error.Should().BeNull();
        moved.Game.Should().NotBeNull();
        moved.Game!.Moves.Should().HaveCount(2);
        moved.Game.Moves[0].Player.Should().Be(1);
        moved.Game.Moves[1].Player.Should().Be(2);
        // Both chips are on the board, so the next turn belongs to the human.
        moved.Game.CurrentTurn.Should().Be(1);
        moved.Game.Board.Count(c => c != '0').Should().Be(2);
    }

    [Fact]
    public async Task BotGame_WinningMove_FinishesGameAndReportsWinningCells()
    {
        var user = await AddUserAsync("winner");
        var created = await _service.CreateBotGameAsync(user.Id);
        var game = await _db.Connect4Games.SingleAsync();
        // Three human chips already sit at the bottom of column 0.
        var board = new string('0', 42).ToCharArray();
        board[0] = '1';
        board[7] = '1';
        board[14] = '1';
        game.Board = new string(board);
        game.CurrentTurn = 1;
        await _db.SaveChangesAsync();

        var result = await _service.MakeMoveAsync(user.Id, game.Id, 0);

        result.Error.Should().BeNull();
        result.Game.Should().NotBeNull();
        result.Game!.Status.Should().Be("finished");
        result.Game.Winner.Should().Be(1);
        result.Game.WinningCells.Should().Contain(new[] { 0, 7, 14, 21 });
        result.Game.CurrentTurn.Should().Be(1);
        // The bot must not move after the human already won.
        result.Game.Moves.Should().ContainSingle();
        result.Game.CanPlayAgain.Should().BeTrue();
    }

    [Fact]
    public async Task Move_RejectsWrongSeatAndFullColumn()
    {
        var first = await AddUserAsync("first");
        var second = await AddUserAsync("second");
        var created = await _service.CreateLinkGameAsync(first.Id);
        var joined = await _service.JoinByCodeAsync(second.Id, created.Game!.InviteCode!);
        var gameId = joined.Game!.Id;

        var wrongSeat = await _service.MakeMoveAsync(second.Id, gameId, 0);
        wrongSeat.Error.Should().Be("not_your_turn");

        // Both players alternate into column 0 until it is full. The pattern
        // (rows 0/2/4 versus 1/3/5) never connects four.
        var sequence = new[] { first.Id, second.Id, first.Id, second.Id, first.Id, second.Id };
        foreach (var mover in sequence)
        {
            var outcome = await _service.MakeMoveAsync(mover, gameId, 0);
            outcome.Error.Should().BeNull();
        }

        var state = await _service.GetStateAsync(first.Id, gameId);
        state!.Board.Count(c => c != '0').Should().Be(6);
        state.CurrentTurn.Should().Be(1);

        var full = await _service.MakeMoveAsync(first.Id, gameId, 0);
        full.Error.Should().Be("column_full");
    }

    // ─── Matchmaking ────────────────────────────────────────────

    [Fact]
    public async Task RandomQueue_PairsTwoWaitingPlayers()
    {
        var first = await AddUserAsync("first");
        var second = await AddUserAsync("second");

        var queued = await _service.JoinQueueAsync(first.Id);
        queued.Searching.Should().BeTrue();
        queued.GameId.Should().BeNull();

        var matched = await _service.JoinQueueAsync(second.Id);
        matched.Searching.Should().BeFalse();
        matched.GameId.Should().NotBeNull();

        var firstPoll = await _service.GetQueueStateAsync(first.Id);
        firstPoll.GameId.Should().Be(matched.GameId);

        var state = await _service.GetStateAsync(first.Id, matched.GameId!.Value);
        state.Should().NotBeNull();
        state!.Status.Should().Be("active");
        state.Player1.UserId.Should().Be(first.Id);
        state.Player2!.UserId.Should().Be(second.Id);
        state.MySeat.Should().Be(1);

        // The waiting entry is consumed exactly once.
        var afterConsume = await _service.GetQueueStateAsync(first.Id);
        afterConsume.GameId.Should().BeNull();
        afterConsume.Searching.Should().BeFalse();
    }

    // ─── Invitations ────────────────────────────────────────────

    [Fact]
    public async Task FriendInvite_RequiresDirectChatAndNotifiesFriend()
    {
        var inviter = await AddUserAsync("inviter");
        var friend = await AddUserAsync("friend");
        var stranger = await AddUserAsync("stranger");

        var withoutChat = await _service.CreateFriendGameAsync(inviter.Id, friend.Id);
        withoutChat.Error.Should().Be("not_friends");

        AddDirectChat(inviter.Id, friend.Id);
        await _db.SaveChangesAsync();

        var created = await _service.CreateFriendGameAsync(inviter.Id, friend.Id);
        created.Game.Should().NotBeNull();
        created.Game!.Status.Should().Be("waiting");
        created.Game.InviteCode.Should().NotBeNullOrWhiteSpace();

        var notification = await _db.Notifications.SingleAsync();
        notification.UserId.Should().Be(friend.Id);
        notification.Type.Should().Be(NotificationType.System);
        notification.Url.Should().Be($"/games/connect4?invite={created.Game.InviteCode}");

        var reserved = await _service.JoinByCodeAsync(stranger.Id, created.Game.InviteCode!);
        reserved.Error.Should().Be("invite_reserved");

        var joined = await _service.JoinByCodeAsync(friend.Id, created.Game.InviteCode!);
        joined.Game.Should().NotBeNull();
        joined.Game!.Status.Should().Be("active");
        joined.Game.MySeat.Should().Be(2);
    }

    [Fact]
    public async Task LinkInvite_AcceptsOneOpponent()
    {
        var creator = await AddUserAsync("creator");
        var guest = await AddUserAsync("guest");
        var late = await AddUserAsync("late");

        var created = await _service.CreateLinkGameAsync(creator.Id);
        created.Game!.InviteCode.Should().NotBeNullOrWhiteSpace();

        var joined = await _service.JoinByCodeAsync(guest.Id, created.Game.InviteCode!);
        joined.Game!.Status.Should().Be("active");

        var full = await _service.JoinByCodeAsync(late.Id, created.Game.InviteCode!);
        full.Error.Should().Be("invite_full");
    }

    // ─── Rematch ────────────────────────────────────────────────

    [Fact]
    public async Task Rematch_SwapsOpeningTurnAndIsShared()
    {
        var first = await AddUserAsync("first");
        var second = await AddUserAsync("second");
        await _service.JoinQueueAsync(first.Id);
        var matched = await _service.JoinQueueAsync(second.Id);

        var game = await _db.Connect4Games.SingleAsync(g => g.Id == matched.GameId);
        game.Status = Connect4Status.Finished;
        game.Winner = 1;
        game.FinishedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        var rematch = await _service.CreateRematchAsync(second.Id, game.Id);

        rematch.Game.Should().NotBeNull();
        rematch.Game!.Status.Should().Be("active");
        rematch.Game.RematchGameId.Should().BeNull();
        // Player two of the finished match opens the new one.
        rematch.Game.Player1.UserId.Should().Be(second.Id);
        rematch.Game.Player2!.UserId.Should().Be(first.Id);
        rematch.Game.MySeat.Should().Be(1);

        // The other player pressing "play again" receives the same match.
        var same = await _service.CreateRematchAsync(first.Id, game.Id);
        same.Game!.Id.Should().Be(rematch.Game.Id);
        same.Game.MySeat.Should().Be(2);

        (await _db.Connect4Games.CountAsync(g => g.RematchOfGameId == game.Id)).Should().Be(1);
    }

    // ─── Helpers ────────────────────────────────────────────────

    private async Task<ApplicationUser> AddUserAsync(string name)
    {
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = $"{name}@example.test",
            Email = $"{name}@example.test",
            DisplayName = $"{name} display",
            Role = "Student",
            IsActive = true,
            EmailConfirmed = true,
            CreatedAt = DateTime.UtcNow
        };

        _db.Users.Add(user);
        await _db.SaveChangesAsync();
        return user;
    }

    private void AddDirectChat(Guid first, Guid second)
    {
        var (user1, user2) = first.CompareTo(second) <= 0 ? (first, second) : (second, first);
        _db.Chats.Add(new Chat
        {
            Id = Guid.NewGuid(),
            Kind = ChatKind.Direct,
            User1Id = user1,
            User2Id = user2,
            CreatedAt = DateTime.UtcNow
        });
    }
}
