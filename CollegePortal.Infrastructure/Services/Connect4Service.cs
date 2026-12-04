using System.Security.Cryptography;
using CollegePortal.Application;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Entities;
using CollegePortal.Domain.Enums;
using CollegePortal.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CollegePortal.Infrastructure.Services;

/// <summary>
/// Server-authoritative Connect Four. All rules live here: the client only
/// sends a column, and the response is always a full state snapshot.
/// </summary>
public class Connect4Service : IConnect4Service
{
    private const int Columns = 7;
    private const int Rows = 6;
    private const int Cells = Columns * Rows;

    /// <summary>How long a queue entry stays matchable before it is dropped.</summary>
    private static readonly TimeSpan QueueTtl = TimeSpan.FromMinutes(10);

    /// <summary>Serializes matchmaking so two pollers cannot claim the same waiter.</summary>
    private static readonly SemaphoreSlim MatchLock = new(1, 1);

    private readonly CollegePortalDbContext _db;
    private readonly INotificationService _notifications;
    private readonly ILogger<Connect4Service> _logger;

    public Connect4Service(
        CollegePortalDbContext db,
        INotificationService notifications,
        ILogger<Connect4Service> logger)
    {
        _db = db;
        _notifications = notifications;
        _logger = logger;
    }

    // ─── Lobby ──────────────────────────────────────────────────

    public async Task<Connect4LobbyDto> GetLobbyAsync(Guid userId, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var onlineCutoff = now - ActivityTracking.OnlineWindow;
        var queueCutoff = now - QueueTtl;

        var onlineCount = await _db.Users
            .CountAsync(u => u.IsActive && u.LastActivityAt >= onlineCutoff, ct);

        var searchingCount = await _db.Connect4QueueEntries
            .CountAsync(e => e.MatchedGameId == null && e.CreatedAt >= queueCutoff, ct);

        var activeGamesCount = await _db.Connect4Games
            .CountAsync(g => g.Status == Connect4Status.Active, ct);

        var mine = await _db.Connect4QueueEntries
            .AsNoTracking()
            .FirstOrDefaultAsync(e => e.UserId == userId, ct);

        // Resume the most recent live match. Waiting games belong to their
        // creator; invited friends resume through the notification code.
        var activeGameId = await _db.Connect4Games
            .AsNoTracking()
            .Where(g => (g.Player1Id == userId || g.Player2Id == userId) &&
                        (g.Status == Connect4Status.Active ||
                         (g.Status == Connect4Status.Waiting && g.Player1Id == userId)))
            .OrderByDescending(g => g.LastMoveAt ?? g.StartedAt ?? g.CreatedAt)
            .Select(g => (Guid?)g.Id)
            .FirstOrDefaultAsync(ct);

        var freshEntry = mine != null && mine.CreatedAt >= queueCutoff;
        var searching = freshEntry && mine!.MatchedGameId == null;
        var queueGameId = freshEntry ? mine!.MatchedGameId : null;

        return new Connect4LobbyDto(
            onlineCount,
            searchingCount,
            activeGamesCount,
            searching,
            queueGameId,
            freshEntry ? mine!.CreatedAt : null,
            activeGameId);
    }

    public async Task TouchAsync(Guid userId, CancellationToken ct = default)
    {
        // The activity middleware already debounces writes to one per minute.
        // A slightly tighter window keeps the online counter truthful while a
        // player sits on the lobby without doing anything else.
        var cutoff = DateTime.UtcNow - TimeSpan.FromSeconds(20);
        var user = await _db.Users
            .FirstOrDefaultAsync(u => u.Id == userId && (u.LastActivityAt == null || u.LastActivityAt < cutoff), ct);
        if (user == null)
            return;

        user.LastActivityAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
    }

    // ─── State ──────────────────────────────────────────────────

    public async Task<Connect4GameStateDto?> GetStateAsync(Guid userId, Guid gameId, CancellationToken ct = default)
    {
        var game = await LoadGameAsync(gameId, ct);
        if (game == null || !CanView(game, userId))
            return null;

        return await MapAsync(game, userId, ct);
    }

    // ─── Match creation ─────────────────────────────────────────

    public async Task<Connect4GameResult> CreateBotGameAsync(Guid userId, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var game = NewGame(userId, player2Id: null, Connect4Mode.Bot, now);
        game.IsBot = true;
        game.Status = Connect4Status.Active;
        game.StartedAt = now;

        _db.Connect4Games.Add(game);
        await RemoveQueueEntryAsync(userId, ct);
        await _db.SaveChangesAsync(ct);

        return Connect4GameResult.Ok(await MapAsync(game.Id, userId, ct));
    }

    public async Task<Connect4GameResult> CreateLinkGameAsync(Guid userId, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var game = NewGame(userId, player2Id: null, Connect4Mode.Link, now);
        game.InviteCode = await UniqueInviteCodeAsync(ct);

        _db.Connect4Games.Add(game);
        await RemoveQueueEntryAsync(userId, ct);
        await _db.SaveChangesAsync(ct);

        return Connect4GameResult.Ok(await MapAsync(game.Id, userId, ct));
    }

    public async Task<Connect4GameResult> CreateFriendGameAsync(Guid userId, Guid friendId, CancellationToken ct = default)
    {
        if (friendId == userId || friendId == Guid.Empty)
            return Connect4GameResult.Fail("self_invite");

        var (first, second) = NormalizePair(userId, friendId);
        var areFriends = await _db.Chats.AnyAsync(
            c => c.Kind == ChatKind.Direct && c.User1Id == first && c.User2Id == second, ct);
        if (!areFriends)
            return Connect4GameResult.Fail("not_friends");

        var inviter = await _db.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.DisplayName })
            .FirstOrDefaultAsync(ct);

        var friend = await _db.Users
            .AsNoTracking()
            .Where(u => u.Id == friendId && u.IsActive)
            .Select(u => new { u.DisplayName })
            .FirstOrDefaultAsync(ct);
        if (friend == null)
            return Connect4GameResult.Fail("friend_not_found");

        var now = DateTime.UtcNow;
        var game = NewGame(userId, player2Id: null, Connect4Mode.Friend, now);
        game.InvitedUserId = friendId;
        game.InviteCode = await UniqueInviteCodeAsync(ct);

        _db.Connect4Games.Add(game);
        await RemoveQueueEntryAsync(userId, ct);
        await _db.SaveChangesAsync(ct);

        try
        {
            await _notifications.NotifyUsersAsync(
                [friendId],
                new NotificationMessage(
                    NotificationType.System,
                    "Приглашение в «4 в ряд»",
                    $"{inviter?.DisplayName ?? "Студент"} приглашает вас сыграть. Откройте игру, чтобы принять вызов.",
                    $"/games/connect4?invite={game.InviteCode}"),
                ct);
        }
        catch (Exception ex)
        {
            // A failed notification must not invalidate the created challenge.
            _logger.LogWarning(ex, "Could not notify {FriendId} about a Connect Four invite", friendId);
        }

        return Connect4GameResult.Ok(await MapAsync(game.Id, userId, ct));
    }

    // ─── Random matchmaking ─────────────────────────────────────

    public async Task<Connect4QueueStateDto> JoinQueueAsync(Guid userId, CancellationToken ct = default)
    {
        await CleanupQueueAsync(ct);

        await MatchLock.WaitAsync(ct);
        try
        {
            var now = DateTime.UtcNow;
            var cutoff = now - QueueTtl;

            var mine = await _db.Connect4QueueEntries
                .FirstOrDefaultAsync(e => e.UserId == userId, ct);

            // A previously matched entry points at a game that may already be
            // over. Reuse it only while that game is still playable.
            if (mine?.MatchedGameId is Guid existingId)
            {
                var alive = await _db.Connect4Games.AnyAsync(
                    g => g.Id == existingId &&
                         (g.Status == Connect4Status.Waiting || g.Status == Connect4Status.Active), ct);
                if (alive)
                    return new Connect4QueueStateDto(false, existingId, mine.CreatedAt);

                _db.Connect4QueueEntries.Remove(mine);
                mine = null;
            }

            if (mine != null && mine.CreatedAt < cutoff)
            {
                _db.Connect4QueueEntries.Remove(mine);
                mine = null;
            }

            var opponent = await _db.Connect4QueueEntries
                .Where(e => e.UserId != userId && e.MatchedGameId == null && e.CreatedAt >= cutoff)
                .OrderBy(e => e.CreatedAt)
                .FirstOrDefaultAsync(ct);

            if (opponent != null)
            {
                var game = NewGame(opponent.UserId, userId, Connect4Mode.Random, now);
                game.Status = Connect4Status.Active;
                game.StartedAt = now;
                game.CurrentTurn = 1;

                _db.Connect4Games.Add(game);
                opponent.MatchedGameId = game.Id;
                opponent.MatchedAt = now;
                opponent.Version++;

                if (mine != null)
                    _db.Connect4QueueEntries.Remove(mine);

                await _db.SaveChangesAsync(ct);
                return new Connect4QueueStateDto(false, game.Id, null);
            }

            if (mine == null)
            {
                _db.Connect4QueueEntries.Add(new Connect4QueueEntry
                {
                    UserId = userId,
                    CreatedAt = now,
                    Version = 0
                });
                await _db.SaveChangesAsync(ct);
                return new Connect4QueueStateDto(true, null, now);
            }

            return new Connect4QueueStateDto(true, null, mine.CreatedAt);
        }
        finally
        {
            MatchLock.Release();
        }
    }

    public async Task<Connect4QueueStateDto> GetQueueStateAsync(Guid userId, CancellationToken ct = default)
    {
        var entry = await _db.Connect4QueueEntries
            .FirstOrDefaultAsync(e => e.UserId == userId, ct);
        if (entry == null)
            return new Connect4QueueStateDto(false, null, null);

        if (entry.MatchedGameId is Guid gameId)
        {
            // Consume the match notification exactly once. The caller now has
            // the game id and switches to the board.
            _db.Connect4QueueEntries.Remove(entry);
            await _db.SaveChangesAsync(ct);

            var alive = await _db.Connect4Games.AnyAsync(
                g => g.Id == gameId && g.Status != Connect4Status.Cancelled, ct);
            return new Connect4QueueStateDto(false, alive ? gameId : null, entry.CreatedAt);
        }

        if (entry.CreatedAt < DateTime.UtcNow - QueueTtl)
        {
            _db.Connect4QueueEntries.Remove(entry);
            await _db.SaveChangesAsync(ct);
            return new Connect4QueueStateDto(false, null, null);
        }

        return new Connect4QueueStateDto(true, null, entry.CreatedAt);
    }

    public async Task<Connect4QueueStateDto> LeaveQueueAsync(Guid userId, CancellationToken ct = default)
    {
        await RemoveQueueEntryAsync(userId, ct);
        return new Connect4QueueStateDto(false, null, null);
    }

    // ─── Joining invitations ────────────────────────────────────

    public async Task<Connect4GameResult> JoinByCodeAsync(Guid userId, string code, CancellationToken ct = default)
    {
        var normalized = (code ?? string.Empty).Trim().ToUpperInvariant();
        if (normalized.Length == 0)
            return Connect4GameResult.Fail("invite_invalid");

        var game = await _db.Connect4Games
            .Include(g => g.Moves)
            .FirstOrDefaultAsync(g => g.InviteCode == normalized && g.Status != Connect4Status.Cancelled, ct);
        if (game == null)
            return Connect4GameResult.Fail("invite_invalid");

        // The creator opening their own link simply resumes the match.
        if (game.Player1Id == userId || game.Player2Id == userId)
            return Connect4GameResult.Ok(await MapAsync(game.Id, userId, ct));

        if (game.Status == Connect4Status.Finished)
            return Connect4GameResult.Fail("game_finished");

        if (game.Status == Connect4Status.Active)
            return Connect4GameResult.Fail("invite_full");

        // A friend challenge is reserved for the invited account; an open
        // link game accepts any other authenticated student.
        if (game.Mode == Connect4Mode.Friend && game.InvitedUserId != userId)
            return Connect4GameResult.Fail("invite_reserved");

        var now = DateTime.UtcNow;
        game.Player2Id = userId;
        game.Status = Connect4Status.Active;
        game.StartedAt = now;
        game.CurrentTurn = 1;
        game.Version++;

        await RemoveQueueEntryAsync(userId, ct);
        await _db.SaveChangesAsync(ct);

        return Connect4GameResult.Ok(await MapAsync(game.Id, userId, ct));
    }

    // ─── Moves ──────────────────────────────────────────────────

    public async Task<Connect4GameResult> MakeMoveAsync(Guid userId, Guid gameId, int column, CancellationToken ct = default)
    {
        var game = await LoadGameTrackedAsync(gameId, ct);
        if (game == null)
            return Connect4GameResult.Fail("not_found");

        var seat = SeatOf(game, userId);
        if (seat == 0)
            return Connect4GameResult.Fail("not_participant");

        if (game.Status == Connect4Status.Waiting)
            return Connect4GameResult.Fail("not_started");

        if (game.Status == Connect4Status.Finished)
            return Connect4GameResult.Fail("game_finished");

        if (game.Status == Connect4Status.Cancelled)
            return Connect4GameResult.Fail("game_cancelled");

        if (seat != game.CurrentTurn)
            return Connect4GameResult.Fail("not_your_turn");

        if (column < 0 || column >= Columns)
            return Connect4GameResult.Fail("invalid_column");

        var board = NormalizeBoard(game.Board).ToCharArray();
        if (DropRow(board, column) < 0)
            return Connect4GameResult.Fail("column_full");

        var now = DateTime.UtcNow;
        ApplyMove(game, board, seat, column, now);

        // The bot answers immediately. The response contains both moves, and
        // the client animates them one after another.
        if (game.IsBot && game.Status == Connect4Status.Active && game.CurrentTurn == 2)
        {
            var botColumn = ChooseBotColumn(board);
            if (botColumn >= 0)
                ApplyMove(game, board, 2, botColumn, now);
        }

        game.Version++;

        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Two devices (or a double click) raced; the caller polls again.
            _db.ChangeTracker.Clear();
            return Connect4GameResult.Fail("stale");
        }

        return Connect4GameResult.Ok(await MapAsync(gameId, userId, ct));
    }

    // ─── Rematch / cancel ───────────────────────────────────────

    public async Task<Connect4GameResult> CreateRematchAsync(Guid userId, Guid gameId, CancellationToken ct = default)
    {
        var previous = await _db.Connect4Games
            .AsNoTracking()
            .FirstOrDefaultAsync(g => g.Id == gameId, ct);
        if (previous == null)
            return Connect4GameResult.Fail("not_found");

        if (SeatOf(previous, userId) == 0)
            return Connect4GameResult.Fail("not_participant");

        if (previous.Status != Connect4Status.Finished)
            return Connect4GameResult.Fail("not_finished");

        // Both players may press "play again"; the unique index on
        // RematchOfGameId makes sure only one new match is created.
        var existingId = await _db.Connect4Games
            .AsNoTracking()
            .Where(g => g.RematchOfGameId == gameId)
            .OrderByDescending(g => g.CreatedAt)
            .Select(g => (Guid?)g.Id)
            .FirstOrDefaultAsync(ct);
        if (existingId is Guid existing)
            return Connect4GameResult.Ok(await MapAsync(existing, userId, ct));

        var now = DateTime.UtcNow;
        Connect4Game game;

        if (previous.IsBot)
        {
            game = NewGame(userId, player2Id: null, Connect4Mode.Bot, now);
            game.IsBot = true;
            game.Status = Connect4Status.Active;
            game.StartedAt = now;
            game.RematchOfGameId = gameId;
        }
        else
        {
            var opponentId = previous.Player1Id == userId ? previous.Player2Id : previous.Player1Id;
            if (opponentId is not Guid)
                return Connect4GameResult.Fail("no_opponent");

            // Alternate the opening turn: whoever moved second in the finished
            // match opens the rematch. Both players still receive one shared
            // game because RematchOfGameId is unique.
            var first = previous.Player2Id ?? previous.Player1Id;
            var second = previous.Player1Id;
            game = NewGame(first, second, previous.Mode, now);
            game.Status = Connect4Status.Active;
            game.StartedAt = now;
            game.RematchOfGameId = gameId;
        }

        _db.Connect4Games.Add(game);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Another request created the rematch first; return that one.
            _db.ChangeTracker.Clear();
            var winnerId = await _db.Connect4Games
                .AsNoTracking()
                .Where(g => g.RematchOfGameId == gameId)
                .OrderByDescending(g => g.CreatedAt)
                .Select(g => (Guid?)g.Id)
                .FirstOrDefaultAsync(ct);
            if (winnerId is Guid winner)
                return Connect4GameResult.Ok(await MapAsync(winner, userId, ct));
            return Connect4GameResult.Fail("rematch_failed");
        }

        return Connect4GameResult.Ok(await MapAsync(game.Id, userId, ct));
    }

    public async Task<Connect4GameResult> CancelGameAsync(Guid userId, Guid gameId, CancellationToken ct = default)
    {
        var game = await _db.Connect4Games
            .Include(g => g.Moves)
            .FirstOrDefaultAsync(g => g.Id == gameId, ct);
        if (game == null)
            return Connect4GameResult.Fail("not_found");

        var isPlayer = game.Player1Id == userId || game.Player2Id == userId;
        var isInvited = game.InvitedUserId == userId;
        if (!isPlayer && !isInvited)
            return Connect4GameResult.Fail("not_participant");

        if (game.Status != Connect4Status.Waiting)
            return Connect4GameResult.Fail("not_cancellable");

        game.Status = Connect4Status.Cancelled;
        game.FinishedAt = DateTime.UtcNow;
        game.Version++;

        await _db.SaveChangesAsync(ct);
        return Connect4GameResult.Ok(await MapAsync(gameId, userId, ct));
    }

    // ─── Helpers: creation ──────────────────────────────────────

    private static Connect4Game NewGame(Guid player1Id, Guid? player2Id, Connect4Mode mode, DateTime now) =>
        new()
        {
            Id = Guid.NewGuid(),
            Mode = mode,
            Status = player2Id.HasValue ? Connect4Status.Active : Connect4Status.Waiting,
            Player1Id = player1Id,
            Player2Id = player2Id,
            Board = EmptyBoard(),
            CurrentTurn = 1,
            CreatedAt = now,
            StartedAt = player2Id.HasValue ? now : null,
            Version = 0
        };

    private static string EmptyBoard() => new('0', Cells);

    private static string NormalizeBoard(string? board)
    {
        if (string.IsNullOrEmpty(board))
            return EmptyBoard();
        if (board.Length == Cells)
            return board;
        return board.Length > Cells ? board[..Cells] : board.PadRight(Cells, '0');
    }

    private async Task<string> UniqueInviteCodeAsync(CancellationToken ct)
    {
        for (var attempt = 0; attempt < 8; attempt++)
        {
            var code = Convert.ToHexString(RandomNumberGenerator.GetBytes(4));
            if (!await _db.Connect4Games.AnyAsync(g => g.InviteCode == code, ct))
                return code;
        }

        return Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
    }

    private async Task RemoveQueueEntryAsync(Guid userId, CancellationToken ct)
    {
        var entry = await _db.Connect4QueueEntries.FirstOrDefaultAsync(e => e.UserId == userId, ct);
        if (entry != null)
            _db.Connect4QueueEntries.Remove(entry);
    }

    private async Task CleanupQueueAsync(CancellationToken ct)
    {
        var cutoff = DateTime.UtcNow - QueueTtl;
        // Matched entries are dropped from the queue on the first poll, but a
        // player who closed the tab never polls. Expire those too: the match
        // itself stays available through the lobby's "continue" card.
        var stale = await _db.Connect4QueueEntries
            .Where(e => (e.MatchedAt ?? e.CreatedAt) < cutoff)
            .ToArrayAsync(ct);
        if (stale.Length == 0)
            return;

        _db.Connect4QueueEntries.RemoveRange(stale);
        await _db.SaveChangesAsync(ct);
    }

    // ─── Helpers: loading / mapping ─────────────────────────────

    private Task<Connect4Game?> LoadGameAsync(Guid gameId, CancellationToken ct) =>
        _db.Connect4Games
            .AsNoTracking()
            // StudentProfile holds diary cookies and password hashes; only the
            // "has avatar" flag is needed, so it is queried separately below.
            .Include(g => g.Player1)
            .Include(g => g.Player2)
            .Include(g => g.Moves)
            .FirstOrDefaultAsync(g => g.Id == gameId, ct);

    private Task<Connect4Game?> LoadGameTrackedAsync(Guid gameId, CancellationToken ct) =>
        _db.Connect4Games
            .Include(g => g.Moves)
            .FirstOrDefaultAsync(g => g.Id == gameId, ct);

    private static bool CanView(Connect4Game game, Guid userId) =>
        game.Player1Id == userId || game.Player2Id == userId || game.InvitedUserId == userId;

    private static int SeatOf(Connect4Game game, Guid userId) =>
        game.Player1Id == userId ? 1 : game.Player2Id == userId ? 2 : 0;

    private async Task<Connect4GameStateDto> MapAsync(Connect4Game game, Guid userId, CancellationToken ct)
    {
        var rematchId = await _db.Connect4Games
            .AsNoTracking()
            .Where(g => g.RematchOfGameId == game.Id)
            .OrderByDescending(g => g.CreatedAt)
            .Select(g => (Guid?)g.Id)
            .FirstOrDefaultAsync(ct);

        var playerIds = new[] { game.Player1Id, game.Player2Id }
            .Where(id => id.HasValue)
            .Select(id => id!.Value)
            .ToArray();

        // Project only the boolean: fetching AvatarDataUrl itself would pull a
        // multi-megabyte data URL on every poll.
        var withAvatar = await _db.StudentProfiles
            .AsNoTracking()
            .Where(p => playerIds.Contains(p.UserId) && p.AvatarDataUrl != null)
            .Select(p => p.UserId)
            .ToArrayAsync(ct);

        return Map(game, userId, rematchId, withAvatar.ToHashSet());
    }

    private async Task<Connect4GameStateDto> MapAsync(Guid gameId, Guid userId, CancellationToken ct)
    {
        var game = await LoadGameAsync(gameId, ct)
            ?? throw new InvalidOperationException($"Connect Four game {gameId} disappeared after saving.");
        return await MapAsync(game, userId, ct);
    }

    private static Connect4GameStateDto Map(
        Connect4Game game,
        Guid userId,
        Guid? rematchId,
        IReadOnlySet<Guid> withAvatar)
    {
        var seat = SeatOf(game, userId);
        var moves = game.Moves
            .OrderBy(m => m.Number)
            .Select(m => new Connect4MoveDto(m.Number, m.Player, m.Column, m.Row))
            .ToArray();

        var board = NormalizeBoard(game.Board);
        var winningCells = game.Winner > 0 ? FindWinningCells(board, game.Winner) : [];

        return new Connect4GameStateDto(
            game.Id,
            game.Mode.ToString().ToLowerInvariant(),
            game.Status.ToString().ToLowerInvariant(),
            board,
            game.CurrentTurn,
            game.Winner,
            game.IsDraw,
            seat,
            MapPlayer(game.Player1, withAvatar.Contains(game.Player1Id)),
            game.IsBot
                ? new Connect4PlayerDto(null, "Бот Кепка", false, true)
                : game.Player2 != null
                    ? MapPlayer(game.Player2, withAvatar.Contains(game.Player2.Id))
                    : null,
            moves,
            winningCells,
            seat > 0 ? game.InviteCode : null,
            rematchId,
            game.Status == Connect4Status.Finished && seat > 0,
            game.CreatedAt,
            game.StartedAt,
            game.FinishedAt);
    }

    private static Connect4PlayerDto MapPlayer(ApplicationUser user, bool hasAvatar) =>
        new(
            user.Id,
            user.DisplayName,
            hasAvatar,
            false,
            user.NicknameColor);

    // ─── Helpers: board rules ───────────────────────────────────

    private static int DropRow(char[] board, int column)
    {
        // Row 0 is the bottom row, so the first empty cell from the bottom is
        // where a chip lands.
        for (var row = 0; row < Rows; row++)
        {
            if (board[row * Columns + column] == '0')
                return row;
        }

        return -1;
    }

    private void ApplyMove(Connect4Game game, char[] board, int seat, int column, DateTime now)
    {
        var row = DropRow(board, column);
        if (row < 0)
            return;

        board[row * Columns + column] = seat == 1 ? '1' : '2';
        game.Board = new string(board);
        game.LastMoveAt = now;

        var move = new Connect4Move
        {
            Id = Guid.NewGuid(),
            GameId = game.Id,
            Number = game.Moves.Count + 1,
            Player = seat,
            Column = column,
            Row = row,
            CreatedAt = now
        };

        game.Moves.Add(move);
        // An entity discovered through a navigation can be treated as an
        // existing row when its Guid key is preset. Tracking the insert
        // explicitly keeps the move in the Added state.
        _db.Connect4Moves.Add(move);

        if (HasFour(board, row, column, seat))
        {
            game.Winner = seat;
            game.Status = Connect4Status.Finished;
            game.FinishedAt = now;
            return;
        }

        if (game.Moves.Count >= Cells)
        {
            game.IsDraw = true;
            game.Status = Connect4Status.Finished;
            game.FinishedAt = now;
            return;
        }

        game.CurrentTurn = 3 - seat;
    }

    private static bool HasFour(char[] board, int row, int column, int seat) =>
        WinningCells(board, row, column, seat).Length >= 4;

    private static int[] WinningCells(char[] board, int row, int column, int seat)
    {
        var target = seat == 1 ? '1' : '2';
        ReadOnlySpan<(int Dr, int Dc)> directions =
        [
            (1, 0),  // vertical
            (0, 1),  // horizontal
            (1, 1),  // diagonal up-right
            (1, -1)  // diagonal up-left
        ];

        foreach (var (dr, dc) in directions)
        {
            var cells = new List<int> { row * Columns + column };

            for (var step = 1; step < 4; step++)
            {
                var r = row + dr * step;
                var c = column + dc * step;
                if (!Inside(r, c) || board[r * Columns + c] != target)
                    break;
                cells.Add(r * Columns + c);
            }

            for (var step = 1; step < 4; step++)
            {
                var r = row - dr * step;
                var c = column - dc * step;
                if (!Inside(r, c) || board[r * Columns + c] != target)
                    break;
                cells.Add(r * Columns + c);
            }

            if (cells.Count >= 4)
                return cells.ToArray();
        }

        return [];
    }

    private static int[] FindWinningCells(string board, int seat)
    {
        var cells = board.ToCharArray();
        for (var row = 0; row < Rows; row++)
        {
            for (var column = 0; column < Columns; column++)
            {
                if (cells[row * Columns + column] != (seat == 1 ? '1' : '2'))
                    continue;

                var line = WinningCells(cells, row, column, seat);
                if (line.Length >= 4)
                    return line;
            }
        }

        return [];
    }

    private static bool Inside(int row, int column) =>
        row >= 0 && row < Rows && column >= 0 && column < Columns;

    // ─── Helpers: bot ───────────────────────────────────────────

    /// <summary>
    /// Small heuristic opponent: take an immediate win, block the human's
    /// immediate win, otherwise prefer the centre and columns that extend the
    /// bot's own chips.
    /// </summary>
    private static int ChooseBotColumn(char[] board)
    {
        var valid = Enumerable.Range(0, Columns).Where(c => DropRow(board, c) >= 0).ToArray();
        if (valid.Length == 0)
            return -1;

        foreach (var column in valid)
        {
            if (WouldWin(board, column, 2))
                return column;
        }

        var blocks = valid.Where(column => WouldWin(board, column, 1)).ToArray();
        var candidates = blocks.Length > 0 ? blocks : valid;

        return candidates
            .OrderByDescending(column => ColumnScore(board, column))
            .ThenBy(_ => Random.Shared.Next())
            .First();
    }

    private static bool WouldWin(char[] board, int column, int seat)
    {
        var row = DropRow(board, column);
        if (row < 0)
            return false;

        var clone = (char[])board.Clone();
        clone[row * Columns + column] = seat == 1 ? '1' : '2';
        return HasFour(clone, row, column, seat);
    }

    private static int ColumnScore(char[] board, int column)
    {
        // Centre control first, then reward touching the bot's own chips.
        var score = (3 - Math.Abs(3 - column)) * 10;
        var row = DropRow(board, column);
        if (row < 0)
            return score;

        foreach (var (dr, dc) in new[] { (0, -1), (0, 1), (-1, 0), (-1, -1), (-1, 1), (1, 0) })
        {
            var r = row + dr;
            var c = column + dc;
            if (Inside(r, c) && board[r * Columns + c] == '2')
                score += 4;
        }

        return score;
    }

    // ─── Helpers: misc ──────────────────────────────────────────

    private static (Guid First, Guid Second) NormalizePair(Guid a, Guid b) =>
        a.CompareTo(b) <= 0 ? (a, b) : (b, a);
}
