using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegePortal.Api.Controllers;

[ApiController]
[Route("api/games")]
[Authorize(Policy = "GameParticipant")]
public class GamesController : ControllerBase
{
    private readonly IGameService _gameService;

    public GamesController(IGameService gameService)
    {
        _gameService = gameService;
    }

    [HttpGet("{gameId}/leaderboard")]
    public async Task<IActionResult> GetLeaderboard(
        [FromRoute] string gameId,
        [FromQuery] string mode,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue) return Unauthorized();

        var leaderboard = await _gameService.GetLeaderboardAsync(userId.Value, gameId, mode ?? string.Empty, ct);
        if (leaderboard == null) return UnknownGame(gameId, mode);

        return Ok(leaderboard);
    }

    [HttpGet("{gameId}/eligibility")]
    public async Task<IActionResult> GetEligibility([FromRoute] string gameId, CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        return Ok(new { canRank = await _gameService.CanRankAsync(userId, gameId, ct) });
    }

    [HttpPost("{gameId}/start")]
    public async Task<IActionResult> Start(string gameId, [FromQuery] string mode, CancellationToken ct)
    {
        if (GetCurrentUserId() is not Guid userId) return Unauthorized();
        if (!await _gameService.CanRankAsync(userId, gameId, ct))
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                code = "not_eligible",
                message = "Результаты этой игры попадают в рейтинг только для студентов."
            });
        var attempt = _gameService.Start(userId, gameId, mode);
        return attempt is null ? UnknownGame(gameId, mode) : Ok(attempt);
    }

    // Pointer controls can produce a longer replay than the runner's key log.
    [RequestSizeLimit(3_300_000)]
    [HttpPost("space-combat/score")]
    public Task<IActionResult> SubmitSpaceCombatScore([FromBody] GameScoreSubmissionRequestDto request, CancellationToken ct)
        => SubmitScore("space-combat", request, ct);

    [RequestSizeLimit(24576)]
    [HttpPost("{gameId}/score")]
    public async Task<IActionResult> SubmitScore(
        [FromRoute] string gameId,
        [FromBody] GameScoreSubmissionRequestDto request,
        CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue) return Unauthorized();

        if (request == null || string.IsNullOrWhiteSpace(request.Mode))
            return BadRequest(new { code = "invalid_request", message = "Некорректные данные результата" });

        var result = await _gameService.SubmitScoreAsync(userId.Value, gameId, request, ct);
        if (result == null) return BadRequest(new { message = "Не удалось подтвердить результат игры." });

        return Ok(result);
    }

    private ObjectResult UnknownGame(string gameId, string? mode) => BadRequest(new
    {
        code = "unknown_game",
        message = $"Неизвестная игра {gameId} или режим {mode}"
    });

    private Guid? GetCurrentUserId()
    {
        var userIdClaim = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier);
        if (userIdClaim != null && Guid.TryParse(userIdClaim.Value, out var userId)) return userId;
        return null;
    }
}
