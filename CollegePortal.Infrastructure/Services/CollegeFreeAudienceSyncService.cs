using CollegePortal.Application.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace CollegePortal.Infrastructure.Services;

/// <summary>
/// Recalculates free auditoriums every day at 18:00 Moscow time for the next
/// calendar day. Also warms up the current relevant snapshot on startup so the
/// portal is not empty right after a deploy.
/// </summary>
public class CollegeFreeAudienceSyncService : BackgroundService
{
    private const int RunHourMoscow = 18;

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<CollegeFreeAudienceSyncService> _logger;

    public CollegeFreeAudienceSyncService(
        IServiceScopeFactory scopeFactory,
        ILogger<CollegeFreeAudienceSyncService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await TryComputeOnStartupAsync(stoppingToken);

        while (!stoppingToken.IsCancellationRequested)
        {
            var delay = GetDelayUntilNextRun();
            try
            {
                await Task.Delay(delay, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }

            await TryComputeNextDayAsync(stoppingToken);
        }
    }

    private async Task TryComputeOnStartupAsync(CancellationToken ct)
    {
        var moscowNow = DateTime.UtcNow.AddHours(3);
        var target = moscowNow.Hour >= RunHourMoscow
            ? moscowNow.Date.AddDays(1)
            : moscowNow.Date;

        await EnsureComputedAsync(target, ct);
    }

    private async Task TryComputeNextDayAsync(CancellationToken ct)
    {
        var target = DateTime.UtcNow.AddHours(3).Date.AddDays(1);
        await EnsureComputedAsync(target, ct);
    }

    private async Task EnsureComputedAsync(DateTime target, CancellationToken ct)
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICollegeFreeAudienceService>();

            var existing = await service.GetAsync(target, ct);
            if (existing.Date.HasValue)
                return;

            await service.ComputeAndStoreAsync(target, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // Host is shutting down.
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Free audience sync failed for {Date}", target.ToString("yyyy-MM-dd"));
        }
    }

    private static TimeSpan GetDelayUntilNextRun()
    {
        // Moscow is UTC+3 all year round (no DST since 2014).
        var moscowNow = DateTime.UtcNow.AddHours(3);
        var next = moscowNow.Date.AddHours(RunHourMoscow);
        if (moscowNow >= next)
            next = next.AddDays(1);

        return next - moscowNow;
    }
}
