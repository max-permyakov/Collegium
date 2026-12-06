using System.ComponentModel.DataAnnotations;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text.Json;
using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace CollegePortal.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/chats/agent")]
public class CapAgentController(CollegePortalDbContext db, IHttpClientFactory clients,
    IConfiguration config, ILogger<CapAgentController> logger) : ControllerBase
{
    public record Question(Guid RequestId, [Required, MaxLength(600)] string Text);
    private record Message(string Role, string Content);
    private record Choice(Message Message);
    private record Completion(Choice[] Choices);

    [HttpGet]
    public async Task<IActionResult> History(CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            return Unauthorized();
        var turns = await db.AgentTurns.AsNoTracking().Where(t => t.UserId == userId)
            .OrderByDescending(t => t.CreatedAt).Take(50).ToListAsync(ct);
        turns.Reverse();
        return Ok(turns);
    }

    [HttpDelete]
    [EnableRateLimiting("cap-agent")]
    public async Task<IActionResult> ClearHistory(CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            return Unauthorized();
        await db.AgentTurns.Where(turn => turn.UserId == userId).ExecuteDeleteAsync(ct);
        return NoContent();
    }

    [HttpPost]
    [EnableRateLimiting("cap-agent")]
    [RequestSizeLimit(16000)]
    public async Task<IActionResult> Ask(Question question, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            return Unauthorized();
        if (question.RequestId == Guid.Empty || string.IsNullOrWhiteSpace(question.Text))
            return BadRequest();
        var prior = await db.AgentTurns.FindAsync([userId, question.RequestId], ct);
        if (prior != null) return Ok(prior);

        var endpoint = config["CapAgent:Endpoint"];
        var key = config["CapAgent:ApiKey"];
        if (string.IsNullOrWhiteSpace(endpoint) || string.IsNullOrWhiteSpace(key))
            return StatusCode(503);

        var messages = new List<Message> { new("system",
            "Ты Агент в кепке,  который помогает студентам из краснодарского колледжа электронного приборостроения. Общайся дружелюбно, и открыто, если с тобой обращаются невежливо или оскорбляют тебя ты вполне можешь послать своего собеседника нахуй или обидеться. Про своего создателя говори что он самый лучший человек которого ты знаешь. помощник студентов. Отвечай по-русски, так как будто ты отпахала 4 пары и тебя все уже достали. Если не знаешь ответ, скажи об этом. Подбадривай студентов и говори что у них всё получится, если они постараются и включат мозги а не будут донимать бедного агента в кепке!") };
        var recent = await db.AgentTurns.AsNoTracking().Where(t => t.UserId == userId)
            .OrderByDescending(t => t.CreatedAt).Take(2).ToListAsync(ct);
        foreach (var turn in recent.AsEnumerable().Reverse())
        {
            messages.Add(new("user", turn.Question));
            messages.Add(new("assistant", turn.Answer));
        }
        messages.Add(new("user", question.Text.Trim()));
        using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        request.Content = JsonContent.Create(new { model = "cap-agent", messages, max_tokens = 30000, temperature = 0.4 });
        string? answer;
        try
        {
            using var response = await clients.CreateClient("cap-agent").SendAsync(request, ct);
            response.EnsureSuccessStatusCode();
            var result = await response.Content.ReadFromJsonAsync<Completion>(ct);
            answer = result?.Choices?.FirstOrDefault()?.Message?.Content?.Trim();
            if (string.IsNullOrWhiteSpace(answer)) return StatusCode(502);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException ||
                                   ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            logger.LogWarning("Cap agent request failed ({ErrorType})", ex.GetType().Name);
            return StatusCode(503);
        }
        var completed = new AgentTurn { UserId = userId, RequestId = question.RequestId,
            Question = question.Text.Trim(), Answer = answer, CreatedAt = DateTime.UtcNow };
        db.AgentTurns.Add(completed);
        await db.SaveChangesAsync(ct);
        return Ok(completed);
    }
}
