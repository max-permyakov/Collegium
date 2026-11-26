using System.Security.Claims;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegePortal.Api.Controllers;

[ApiController]
[Route("api/admin/word404")]
[Authorize(Policy = "Permission.GamesManage")]
public class AdminWord404Controller : ControllerBase
{
    private readonly IWord404Service _service;

    public AdminWord404Controller(IWord404Service service) { _service = service; }

    [HttpGet("words")]
    public async Task<IActionResult> GetWords([FromQuery] int? length, CancellationToken ct)
    {
        var words = await _service.ListWordsAsync(length, ct);
        return Ok(words);
    }

    [HttpPost("words")]
    public async Task<IActionResult> CreateWord([FromBody] CreateWord404WordDto dto, CancellationToken ct)
    {
        try
        {
            var adminId = GetCurrentUserId();
            if (adminId == Guid.Empty) return Unauthorized();

            var word = await _service.CreateWordAsync(adminId, dto, ct);
            if (word == null) return BadRequest(new { message = "Не удалось создать слово" });
            return Ok(word);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPut("words/{id:guid}")]
    public async Task<IActionResult> UpdateWord(Guid id, [FromBody] UpdateWord404WordDto dto, CancellationToken ct)
    {
        try
        {
            var word = await _service.UpdateWordAsync(id, dto, ct);
            if (word == null) return NotFound();
            return Ok(word);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpDelete("words/{id:guid}")]
    public async Task<IActionResult> DeleteWord(Guid id, CancellationToken ct)
    {
        var ok = await _service.DeleteWordAsync(id, ct);
        if (!ok) return NotFound();
        return Ok();
    }

    [HttpGet("stats")]
    public async Task<IActionResult> GetStats(CancellationToken ct)
    {
        var stats = await _service.GetStatsAsync(ct);
        return Ok(stats);
    }

    private Guid GetCurrentUserId()
    {
        var claim = User.FindFirst(ClaimTypes.NameIdentifier);
        return claim != null && Guid.TryParse(claim.Value, out var id) ? id : Guid.Empty;
    }
}