using System.Security.Claims;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegePortal.Api.Controllers;

[ApiController]
[Route("api/connect4")]
[Authorize]
public class Connect4Controller : ControllerBase
{
    private readonly IConnect4Service _service;

    public Connect4Controller(IConnect4Service service)
    {
        _service = service;
    }

    [HttpGet("lobby")]
    public async Task<IActionResult> Lobby(CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        return Ok(await _service.GetLobbyAsync(userId, ct));
    }

    [HttpPost("heartbeat")]
    public async Task<IActionResult> Heartbeat(CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        await _service.TouchAsync(userId, ct);
        return Ok(new { ok = true });
    }

    [HttpPost("bot")]
    public async Task<IActionResult> CreateBot(CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        return GameResult(await _service.CreateBotGameAsync(userId, ct));
    }

    [HttpPost("link")]
    public async Task<IActionResult> CreateLink(CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        return GameResult(await _service.CreateLinkGameAsync(userId, ct));
    }

    [HttpPost("friend")]
    public async Task<IActionResult> CreateFriend(
        [FromBody] Connect4FriendInviteRequestDto body,
        CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        if (body == null || body.FriendId == Guid.Empty)
            return BadRequest(new { code = "invalid_friend", message = "Выберите собеседника из чатов" });

        return GameResult(await _service.CreateFriendGameAsync(userId, body.FriendId, ct));
    }

    [HttpGet("queue")]
    public async Task<IActionResult> QueueState(CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        return Ok(await _service.GetQueueStateAsync(userId, ct));
    }

    [HttpPost("queue/join")]
    public async Task<IActionResult> JoinQueue(CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        return Ok(await _service.JoinQueueAsync(userId, ct));
    }

    [HttpPost("queue/leave")]
    public async Task<IActionResult> LeaveQueue(CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        return Ok(await _service.LeaveQueueAsync(userId, ct));
    }

    [HttpPost("join")]
    public async Task<IActionResult> Join(
        [FromBody] Connect4JoinRequestDto body,
        CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        if (body == null || string.IsNullOrWhiteSpace(body.Code))
            return BadRequest(new { code = "invite_invalid", message = "Ссылка-приглашение недействительна" });

        return GameResult(await _service.JoinByCodeAsync(userId, body.Code, ct));
    }

    [HttpGet("games/{gameId:guid}")]
    public async Task<IActionResult> GetGame(Guid gameId, CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        var game = await _service.GetStateAsync(userId, gameId, ct);
        return game == null
            ? NotFound(new { code = "not_found", message = "Игра не найдена" })
            : Ok(game);
    }

    [HttpPost("games/{gameId:guid}/move")]
    public async Task<IActionResult> Move(
        Guid gameId,
        [FromBody] Connect4MoveRequestDto body,
        CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        if (body == null)
            return BadRequest(new { code = "invalid_column", message = "Некорректный столбец" });

        return GameResult(await _service.MakeMoveAsync(userId, gameId, body.Column, ct));
    }

    [HttpPost("games/{gameId:guid}/rematch")]
    public async Task<IActionResult> Rematch(Guid gameId, CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        return GameResult(await _service.CreateRematchAsync(userId, gameId, ct));
    }

    [HttpPost("games/{gameId:guid}/cancel")]
    public async Task<IActionResult> Cancel(Guid gameId, CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        return GameResult(await _service.CancelGameAsync(userId, gameId, ct));
    }

    // ─── Helpers ────────────────────────────────────────────────

    private IActionResult GameResult(Connect4GameResult result) =>
        result.Game != null ? Ok(result.Game) : GameError(result.Error);

    private IActionResult GameError(string? error) => error switch
    {
        "not_found" => NotFound(new { code = error, message = "Игра не найдена" }),
        "not_participant" => Forbid(),
        "self_invite" => BadRequest(new { code = error, message = "Нельзя вызвать самого себя" }),
        "not_friends" => BadRequest(new { code = error, message = "Сыграть по приглашению можно только с собеседником из чатов" }),
        "friend_not_found" => NotFound(new { code = error, message = "Пользователь не найден" }),
        "invite_invalid" => NotFound(new { code = error, message = "Ссылка-приглашение недействительна" }),
        "invite_reserved" => BadRequest(new { code = error, message = "Это приглашение предназначено другому игроку" }),
        "invite_full" => BadRequest(new { code = error, message = "К этой игре уже присоединились" }),
        "game_finished" => BadRequest(new { code = error, message = "Игра уже завершена" }),
        "game_cancelled" => BadRequest(new { code = error, message = "Игра отменена" }),
        "not_started" => BadRequest(new { code = error, message = "Соперник ещё не присоединился" }),
        "not_your_turn" => BadRequest(new { code = error, message = "Сейчас ход соперника" }),
        "invalid_column" => BadRequest(new { code = error, message = "Некорректный столбец" }),
        "column_full" => BadRequest(new { code = error, message = "Этот столбец уже заполнен" }),
        "not_finished" => BadRequest(new { code = error, message = "Игра ещё не завершена" }),
        "no_opponent" => BadRequest(new { code = error, message = "У этой игры нет соперника для реванша" }),
        "stale" => Conflict(new { code = error, message = "Ход уже сделал кто-то другой. Обновите поле." }),
        "rematch_failed" => Conflict(new { code = error, message = "Не удалось начать реванш. Попробуйте ещё раз." }),
        _ => BadRequest(new { code = "error", message = "Не удалось выполнить действие" })
    };

    private Guid? GetCurrentUserId()
    {
        var claim = User.FindFirst(ClaimTypes.NameIdentifier);
        if (claim != null && Guid.TryParse(claim.Value, out var id)) return id;
        return null;
    }
}
