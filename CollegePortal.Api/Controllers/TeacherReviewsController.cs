using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using CollegePortal.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CollegePortal.Api.Controllers;

[ApiController]
[Route("api/college-info/teachers/{teacherId:guid}/reviews")]
[Authorize]
public class TeacherReviewsController(ITeacherReviewService reviews) : ControllerBase
{
    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Get(Guid teacherId, CancellationToken ct, [Range(1, 100000)] int page = 1)
    {
        if (CurrentUserId() is not Guid userId)
            return Unauthorized();
        return await reviews.GetAsync(teacherId, userId, page, ct) is { } result ? Ok(result) : NotFound();
    }

    [HttpPut("me")]
    [RequestSizeLimit(16_384)]
    public async Task<IActionResult> Save(Guid teacherId, TeacherReviewRequest request, CancellationToken ct)
    {
        if (CurrentUserId() is not Guid userId)
            return Unauthorized();
        try
        {
            return await reviews.SaveAsync(teacherId, userId, request.Rating, request.Text, request.IsAnonymous, ct)
                ? NoContent()
                : NotFound();
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(new { message = "Отзыв изменился в другом запросе. Повторите сохранение." });
        }
    }

    [HttpDelete("me")]
    public async Task<IActionResult> Delete(Guid teacherId, CancellationToken ct)
    {
        if (CurrentUserId() is not Guid userId)
            return Unauthorized();
        await reviews.DeleteAsync(teacherId, userId, ct);
        return NoContent();
    }

    private Guid? CurrentUserId() =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}

public record TeacherReviewRequest(int Rating, [StringLength(1500)] string Text, bool IsAnonymous);
