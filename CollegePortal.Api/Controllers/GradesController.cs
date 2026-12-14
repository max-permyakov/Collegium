using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegePortal.Api.Controllers;

[ApiController]
[Route("api/grades")]
[Authorize]
public class GradesController : ControllerBase
{
    private readonly IGradesService _gradesService;

    public GradesController(IGradesService gradesService)
    {
        _gradesService = gradesService;
    }

    [HttpGet]
    public async Task<IActionResult> GetGrades()
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        GradesResponseDto? grades;
        try
        {
            grades = await _gradesService.GetGradesAsync(userId.Value, HttpContext.RequestAborted);
        }
        catch (Exception ex) when (ex is HttpRequestException || ex is OperationCanceledException && !HttpContext.RequestAborted.IsCancellationRequested)
        {
            return StatusCode(502, new { message = "Дневник временно недоступен" });
        }
        
        if (grades == null)
            return DiaryRequired();

        return Ok(grades);
    }

    [HttpGet("performance")]
    public async Task<IActionResult> GetPerformance()
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        PerformanceDto? performance;
        try
        {
            performance = await _gradesService.GetPerformanceAsync(userId.Value, HttpContext.RequestAborted);
        }
        catch (Exception ex) when (ex is HttpRequestException || ex is OperationCanceledException && !HttpContext.RequestAborted.IsCancellationRequested)
        {
            return StatusCode(502, new { message = "Дневник временно недоступен" });
        }
        
        if (performance == null)
            return DiaryRequired();

        return Ok(performance);
    }

    [HttpGet("hours")]
    public async Task<IActionResult> GetStudyHours(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        try
        {
            var hours = await _gradesService.GetStudyHoursAsync(userId.Value, ct);
            return hours == null ? DiaryRequired() : Ok(hours);
        }
        catch (Exception ex) when (ex is HttpRequestException || ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            return StatusCode(502, new { message = "Дневник временно недоступен" });
        }
    }

    [HttpGet("attestation")]
    public async Task<IActionResult> GetAttestation()
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        AttestationDto? attestation;
        try
        {
            attestation = await _gradesService.GetAttestationAsync(userId.Value, HttpContext.RequestAborted);
        }
        catch (Exception ex) when (ex is HttpRequestException || ex is OperationCanceledException && !HttpContext.RequestAborted.IsCancellationRequested)
        {
            return StatusCode(502, new { message = "Дневник временно недоступен" });
        }

        if (attestation == null)
            return DiaryRequired();

        return Ok(attestation);
    }

    /// <summary>
    /// Manual refresh requested by the student: pulls the diary dashboard again
    /// and persists the new average mark in the database, so group ratings read
    /// the stored value without per-user admin recalculations.
    /// </summary>
    [HttpPost("refresh")]
    public async Task<IActionResult> Refresh(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var result = await _gradesService.RefreshGradesAsync(userId.Value, ct);
        if (result == null)
            return DiaryRequired();

        if (!result.Success)
            return StatusCode(StatusCodes.Status502BadGateway, new { message = result.Error });

        return Ok(new { averageMark = result.AverageMark });
    }

    private ObjectResult DiaryRequired() => StatusCode(
        StatusCodes.Status403Forbidden,
        new { code = "diary_required", message = "Оценки доступны после привязки дневника" });

    private Guid? GetCurrentUserId()
    {
        var userIdClaim = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier);
        if (userIdClaim != null && Guid.TryParse(userIdClaim.Value, out var userId))
            return userId;
        return null;
    }
}
