using System.Security.Claims;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegePortal.Api.Controllers;

[ApiController]
[Route("api/word404")]
[Authorize(Policy = "GameParticipant")]
public class Word404Controller : ControllerBase
{
    private readonly IWord404Service _service;

    public Word404Controller(IWord404Service service) { _service = service; }

    [HttpPost("start")]
    public async Task<IActionResult> Start([FromBody] Word404StartRequestDto body, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue) return Unauthorized();

        if (body.Length < 4 || body.Length > 6)
            return BadRequest(new { code = "invalid_length", message = "Длина слова должна быть 4, 5 или 6" });

        var state = await _service.StartOrResumeAsync(userId.Value, body.Length, ct);
        return Ok(state);
    }

    [HttpPost("rounds/{roundId:guid}/guess")]
    public async Task<IActionResult> Guess(Guid roundId, [FromBody] Word404GuessRequestDto body, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue) return Unauthorized();

        if (string.IsNullOrWhiteSpace(body.Guess))
            return BadRequest(new { code = "empty_guess", message = "Введите слово" });

        var result = await _service.SubmitGuessAsync(userId.Value, roundId, body.Guess.Trim(), ct);

        if (!result.Success)
        {
            return result.Error switch
            {
                "round_not_found" => NotFound(new { code = "round_not_found", message = "Раунд не найден" }),
                "not_your_round" => Forbid(),
                "wrong_length" => BadRequest(new { code = "wrong_length", message = "Неверная длина слова" }),
                "invalid_chars" => BadRequest(new { code = "invalid_chars", message = "Только русские буквы" }),
                "round_finished" => BadRequest(new { code = "round_finished", message = "Раунд уже завершён" }),
                _ => BadRequest(new { code = "error", message = result.Error }),
            };
        }

        return Ok(result.State);
    }

    [HttpGet("leaderboard")]
    public async Task<IActionResult> Leaderboard([FromQuery] int length, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue) return Unauthorized();

        var board = await _service.GetLeaderboardAsync(userId.Value, length, ct);
        return Ok(board);
    }

    private Guid? GetCurrentUserId()
    {
        var claim = User.FindFirst(ClaimTypes.NameIdentifier);
        if (claim != null && Guid.TryParse(claim.Value, out var id)) return id;
        return null;
    }
}

public record Word404StartRequestDto(int Length);