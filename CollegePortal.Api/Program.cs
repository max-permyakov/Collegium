using System.Security.Claims;
using System.Threading.RateLimiting;
using CollegePortal.Api.Middleware;
using CollegePortal.Api.Serialization;
using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure;
using CollegePortal.Infrastructure.Data;
using CollegePortal.Infrastructure.Extensions;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.EntityFrameworkCore;

namespace CollegePortal.Api;

public class Program
{
    public static async Task Main(string[] args)
    {
        var builder = WebApplication.CreateBuilder(args);

        // Chat attachments are streamed up to 512 MB; the Kestrel default cap
        // (30 MB) would abort such uploads before the endpoint ever sees them.
        // Per-request fine-grained caps live on the upload endpoint itself.
        builder.WebHost.ConfigureKestrel(options =>
        {
            options.Limits.MaxRequestBodySize = 537_000_000; // ~512 MB + margin
        });

        builder.Services.AddControllers()
            .AddJsonOptions(options =>
            {
                options.JsonSerializerOptions.Converters.Add(new UtcDateTimeJsonConverter());
                // Serialize enums (e.g. Permission) by name so clients and the
                // database stay decoupled from numeric ordering.
                options.JsonSerializerOptions.Converters.Add(
                    new System.Text.Json.Serialization.JsonStringEnumConverter());
            });
        builder.Services.AddEndpointsApiExplorer();
        builder.Services.AddSwaggerGen();
        builder.Services.AddMemoryCache();
        builder.Services.AddHttpClient("cap-agent", client => client.Timeout = TimeSpan.FromSeconds(110));

        // Compress JSON responses — some payloads (e.g. /admin/users) are large
        // and mobile clients time out without gzip/brotli.
        builder.Services.AddResponseCompression(options =>
        {
            options.EnableForHttps = true;
            options.MimeTypes = ResponseCompressionDefaults.MimeTypes.Concat(new[] { "application/json" });
        });

        // CORS: only explicitly allowed frontend origins may call the API.
        // Credentials are enabled because the access token travels in an HttpOnly cookie.
        var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
            ?? new[] { "http://localhost:5173", "https://localhost:5173" };

        builder.Services.AddCors(options =>
        {
            options.AddPolicy("Client", policy =>
                policy.WithOrigins(allowedOrigins)
                      .AllowAnyMethod()
                      .AllowAnyHeader()
                      .AllowCredentials()
                      // Lets the client reuse the server-provided download name.
                      .WithExposedHeaders("Content-Disposition"));
        });

        // Rate limiting for authentication endpoints (per client IP).
        builder.Services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddConcurrencyLimiter("cap-agent", limiter =>
            {
                limiter.PermitLimit = 1;
                limiter.QueueLimit = 0;
            });
            options.AddPolicy("auth", httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 10,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0
                    }));

            // Subscription changes are rare; 20/min per account is plenty and
            // stops a signed-in client from churning rows.
            options.AddPolicy("push", httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier)
                        ?? httpContext.Connection.RemoteIpAddress?.ToString()
                        ?? "unknown",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 20,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0
                    }));
        });

        builder.Services.AddInfrastructure(builder.Configuration);

        // Trust the reverse proxy (nginx/Caddy) in front of the app so that
        // X-Forwarded-For / X-Forwarded-Proto are honoured. Clearing known
        // networks/proxies is safe here because the app is only reachable
        // through that proxy on the internal Docker network.
        builder.Services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            options.KnownIPNetworks.Clear();
            options.KnownProxies.Clear();
        });

        var app = builder.Build();

        app.UseForwardedHeaders();
        app.UseResponseCompression();

        if (app.Environment.IsDevelopment())
        {
            app.UseSwagger();
            app.UseSwaggerUI();
        }

        app.UseHttpsRedirection();

        if (!app.Environment.IsDevelopment())
        {
            app.UseHsts();
        }

        app.UseMiddleware<SecurityHeadersMiddleware>();

        app.UseCors("Client");

        app.UseAuthentication();

        // Endpoint policies can partition by the authenticated account, so
        // authentication must run first.
        app.UseRateLimiter();
        app.UseWhen(ctx => !(HttpMethods.IsPost(ctx.Request.Method) && ctx.Request.Path.Equals("/api/auth/logout", StringComparison.OrdinalIgnoreCase)),
            branch => branch.UseMiddleware<BannedUsersMiddleware>());
        app.UseMiddleware<ActivityTrackerMiddleware>();
        app.UseAuthorization();

        app.MapControllers();

        // Seed roles and the bootstrap admin user.
        using (var scope = app.Services.CreateScope())
        {
            // Optionally apply EF migrations on startup (used by the container
            // deployment). Waits for the database to become available.
            if (builder.Configuration.GetValue<bool>("Database:AutoMigrate"))
            {
                var db = scope.ServiceProvider.GetRequiredService<CollegePortalDbContext>();
                await MigrateWithRetryAsync(db, app.Logger);
            }

            var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole<Guid>>>();

            foreach (var roleName in new[] { "Student", "Admin" })
            {
                if (!await roleManager.RoleExistsAsync(roleName))
                {
                    await roleManager.CreateAsync(new IdentityRole<Guid>(roleName));
                }
            }

            var adminEmail = builder.Configuration["Admin:Email"];
            if (!string.IsNullOrWhiteSpace(adminEmail))
            {
                var adminUser = await userManager.FindByEmailAsync(adminEmail);
                if (adminUser == null)
                {
                    var adminPassword = builder.Configuration["Admin:Password"];
                    if (string.IsNullOrWhiteSpace(adminPassword))
                    {
                        throw new InvalidOperationException(
                            "Admin:Password is not configured but the bootstrap admin user does not exist. " +
                            "Set it via user secrets or environment variables, e.g. " +
                            "dotnet user-secrets set \"Admin:Password\" \"<strong-password>\".");
                    }

                    adminUser = new ApplicationUser
                    {
                        UserName = adminEmail,
                        Email = adminEmail,
                        DisplayName = builder.Configuration["Admin:DisplayName"] ?? "Administrator",
                        Role = "Admin",
                        IsActive = true,
                        EmailConfirmed = true
                    };

                    var result = await userManager.CreateAsync(adminUser, adminPassword);
                    if (!result.Succeeded)
                    {
                        throw new InvalidOperationException(
                            "Failed to create bootstrap admin: " +
                            string.Join("; ", result.Errors.Select(e => e.Description)));
                    }

                    await userManager.AddToRoleAsync(adminUser, "Admin");
                }
                else if (!await userManager.IsInRoleAsync(adminUser, "Admin"))
                {
                    await userManager.AddToRoleAsync(adminUser, "Admin");
                }
            }

            // Optional: promote configured accounts to protected admins. No defaults
            // are baked into the code; these lists must be provided explicitly via
            // configuration (PrimaryAdmin:Logins / PrimaryAdmin:UserIds).
            var primaryLogins = (builder.Configuration["PrimaryAdmin:Logins"] ?? string.Empty)
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            var primaryIds = (builder.Configuration["PrimaryAdmin:UserIds"] ?? string.Empty)
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

            foreach (var login in primaryLogins)
            {
                var primaryUser = await userManager.FindByNameAsync(login);
                if (primaryUser != null)
                    await ApplyPrimaryAdminAsync(userManager, primaryUser);
            }

            foreach (var id in primaryIds)
            {
                var primaryUser = await userManager.FindByIdAsync(id);
                if (primaryUser != null)
                    await ApplyPrimaryAdminAsync(userManager, primaryUser);
            }
        }

        await app.RunAsync();
    }

    private static async Task MigrateWithRetryAsync(
        CollegePortalDbContext db,
        ILogger logger,
        int attempts = 20,
        int delaySeconds = 5)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await db.Database.MigrateAsync();
                logger.LogInformation("Database migrations applied successfully.");
                return;
            }
            catch (Exception ex) when (attempt < attempts)
            {
                logger.LogWarning(
                    ex,
                    "Database is not ready yet (attempt {Attempt}/{Attempts}); retrying in {Delay}s...",
                    attempt,
                    attempts,
                    delaySeconds);
                await Task.Delay(TimeSpan.FromSeconds(delaySeconds));
            }
        }
    }

    private static async Task ApplyPrimaryAdminAsync(UserManager<ApplicationUser> userManager, ApplicationUser user)
    {
        var changed = false;
        if (user.Role != "Admin")
        {
            user.Role = "Admin";
            changed = true;
        }
        if (!user.IsProtected)
        {
            user.IsProtected = true;
            changed = true;
        }
        if (!await userManager.IsInRoleAsync(user, "Admin"))
        {
            var roleResult = await userManager.AddToRoleAsync(user, "Admin");
            changed |= roleResult.Succeeded;
        }

        if (changed)
            await userManager.UpdateAsync(user);
    }
}
