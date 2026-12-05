using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;
using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Delivery.Hubs;
using Lamma.Api.Modules.Identity;
using Lamma.Api.Modules.Notifications;
using Lamma.Api.Modules.Notifications.Hubs;
using Lamma.Api.Modules.Orders;
using Lamma.Api.Modules.Promotions;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// ---------- Core services ----------
builder.Services.AddSignalR();
builder.Services.AddControllers().AddJsonOptions(options =>
    options.JsonSerializerOptions.ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles);
builder.Services.Configure<ApiBehaviorOptions>(options =>
{
    // Return the same { message } shape the frontend uses for every other error.
    options.InvalidModelStateResponseFactory = context =>
    {
        var first = context.ModelState.Where(x => x.Value?.Errors.Count > 0)
            .Select(x => new { field = x.Key, error = x.Value!.Errors[0].ErrorMessage }).FirstOrDefault();
        return new BadRequestObjectResult(new { message = "البيانات المرسلة غير صحيحة. راجع الحقول وحاول مرة أخرى.", field = first?.field, detail = first?.error });
    };
});
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddProblemDetails();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddMemoryCache();
builder.Services.AddOutputCache();
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
    options.Providers.Add<BrotliCompressionProvider>();
    options.Providers.Add<GzipCompressionProvider>();
});
builder.Services.AddDbContext<LammaDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")));
builder.Services.AddCors(options => options.AddPolicy("Frontend", policy =>
    policy.WithOrigins(builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? ["http://localhost:5173"])
          .AllowAnyHeader().AllowAnyMethod().AllowCredentials().WithExposedHeaders("X-Total-Count")));

builder.Services.AddScoped<IOrderService, OrderService>();
builder.Services.AddScoped<OrderWorkflow>();
builder.Services.AddScoped<NotificationService>();
builder.Services.AddScoped<CouponService>();
builder.Services.AddSingleton<IEmailSender, SmtpEmailSender>();
builder.Services.AddHttpClient("otp", c => c.Timeout = TimeSpan.FromSeconds(15));
builder.Services.AddHttpClient("paymob", c => c.Timeout = TimeSpan.FromSeconds(30));
builder.Services.AddHttpClient("push", c => c.Timeout = TimeSpan.FromSeconds(15));
builder.Services.AddHttpClient("storage", c => c.Timeout = TimeSpan.FromSeconds(60));
if (string.Equals(builder.Configuration["Storage:Provider"], "S3", StringComparison.OrdinalIgnoreCase))
    builder.Services.AddSingleton<IFileStorage, S3FileStorage>();
else
    builder.Services.AddSingleton<IFileStorage, LocalFileStorage>();
builder.Services.AddHealthChecks().AddCheck<Lamma.Api.Common.DatabaseHealthCheck>("database", tags: ["ready"]);
builder.Services.AddSingleton<Lamma.Api.Modules.Notifications.VapidKeys>();
builder.Services.AddSingleton<Lamma.Api.Modules.Notifications.PushQueue>();
builder.Services.AddMemoryCache();
builder.Services.AddScoped<Lamma.Api.Modules.Platform.PlatformService>();
builder.Services.AddHostedService<Lamma.Api.Modules.Notifications.PushWorker>();
builder.Services.AddScoped<Lamma.Api.Modules.Payments.PaymobService>();
// OTP channels in priority order; the first configured one is used.
builder.Services.AddSingleton<IOtpChannel, HttpSmsChannel>();
builder.Services.AddSingleton<IOtpChannel, WhatsAppOtpChannel>();
builder.Services.Configure<Lamma.Api.Modules.Delivery.OperationsOptions>(builder.Configuration.GetSection("Operations"));
builder.Services.AddScoped<Lamma.Api.Modules.Delivery.DispatchService>();
builder.Services.AddHostedService<Lamma.Api.Modules.Delivery.OperationsWorker>();

// ---------- Rate limiting ----------
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, ct) =>
        await context.HttpContext.Response.WriteAsJsonAsync(new { message = "طلبات كتير في وقت قصير. استنى دقيقة وحاول تاني." }, ct);
    static string ClientKey(HttpContext http) => http.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http =>
        RateLimitPartition.GetFixedWindowLimiter(ClientKey(http), _ => new FixedWindowRateLimiterOptions { PermitLimit = 600, Window = TimeSpan.FromMinutes(1) }));
    options.AddPolicy(RateLimitPolicies.Auth, http =>
        RateLimitPartition.GetFixedWindowLimiter(ClientKey(http), _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1) }));
    options.AddPolicy(RateLimitPolicies.Uploads, http =>
        RateLimitPartition.GetFixedWindowLimiter(ClientKey(http), _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) }));
});

// ---------- Authentication ----------
var jwtKey = builder.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtKey) || Encoding.UTF8.GetByteCount(jwtKey) < 32)
    throw new InvalidOperationException("Jwt:Key must be configured with at least 32 bytes. Use User Secrets or environment variables outside Development.");
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
{
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidateAudience = true, ValidateLifetime = true, ValidateIssuerSigningKey = true,
        ValidIssuer = builder.Configuration["Jwt:Issuer"] ?? "Lamma.Api",
        ValidAudience = builder.Configuration["Jwt:Audience"] ?? "Lamma.Client",
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
        ClockSkew = TimeSpan.FromMinutes(1)
    };
    options.Events = new JwtBearerEvents
    {
        OnMessageReceived = context =>
        {
            var accessToken = context.Request.Query["access_token"];
            var path = context.HttpContext.Request.Path;
            if (!string.IsNullOrEmpty(accessToken) && (path.StartsWithSegments("/hubs/tracking") || path.StartsWithSegments("/hubs/notifications")))
                context.Token = accessToken;
            return Task.CompletedTask;
        },
        // Reject tokens of users that were deactivated after the token was issued (cached for one minute).
        OnTokenValidated = async context =>
        {
            if (!Guid.TryParse(context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) { context.Fail("invalid subject"); return; }
            var cache = context.HttpContext.RequestServices.GetRequiredService<IMemoryCache>();
            var active = await cache.GetOrCreateAsync($"user-active:{userId}", async entry =>
            {
                entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(1);
                var db = context.HttpContext.RequestServices.GetRequiredService<LammaDbContext>();
                return await db.Users.AsNoTracking().AnyAsync(x => x.Id == userId && x.IsActive);
            });
            if (!active) context.Fail("user inactive");
        }
    };
});
builder.Services.AddAuthorization();

var app = builder.Build();

Lamma.Api.Modules.Catalog.DeliveryPricing.Settings = app.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<Lamma.Api.Modules.Delivery.OperationsOptions>>().Value;

// ---------- Pipeline ----------
app.UseExceptionHandler();
if (app.Environment.IsDevelopment()) { app.UseSwagger(); app.UseSwaggerUI(); }
else app.UseHsts();
app.UseHttpsRedirection();
app.UseResponseCompression();
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    await next();
});
// Only wwwroot (public catalog images under /media) is served. Payment proofs live in PrivateUploads, outside wwwroot.
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx => ctx.Context.Response.Headers.CacheControl = "public,max-age=604800"
});
app.UseCors("Frontend");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.UseMiddleware<AuditMiddleware>();
app.UseOutputCache();
app.MapControllers();
// Readiness (database reachable) for Docker / load balancers; /health below is liveness.
app.MapHealthChecks("/health/ready", new Microsoft.AspNetCore.Diagnostics.HealthChecks.HealthCheckOptions { Predicate = c => c.Tags.Contains("ready") });
app.MapHub<TrackingHub>("/hubs/tracking");
app.MapHub<NotificationHub>("/hubs/notifications");
app.MapGet("/health", () => Results.Ok(new { status = "Healthy", app = "LAMMA API", timeUtc = DateTime.UtcNow }));

// ---------- Database bootstrap ----------
await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<LammaDbContext>();
    if (app.Configuration.GetValue("Database:AutoMigrate", false))
        await db.Database.MigrateAsync();

    await ReferenceData.SeedAsync(db, includeDemoAreas: app.Environment.IsDevelopment() && app.Configuration.GetValue("Seed:DemoData", false));
    await Lamma.Api.Modules.Platform.PlatformService.BackfillSearchAsync(db, CancellationToken.None);

    // Optional one-time admin bootstrap: set BootstrapAdmin__Email, __Password and __FullName as environment variables.
    var bootstrapEmail = app.Configuration["BootstrapAdmin:Email"];
    var bootstrapPassword = app.Configuration["BootstrapAdmin:Password"];
    var bootstrapName = app.Configuration["BootstrapAdmin:FullName"];
    if (!string.IsNullOrWhiteSpace(bootstrapEmail) && !string.IsNullOrWhiteSpace(bootstrapPassword) && !string.IsNullOrWhiteSpace(bootstrapName))
    {
        if (bootstrapPassword.Length < 10) throw new InvalidOperationException("BootstrapAdmin:Password must contain at least 10 characters.");
        if (!await db.Users.AnyAsync(x => x.Role == Roles.Admin))
        {
            var normalizedEmail = bootstrapEmail.Trim().ToLowerInvariant();
            if (await db.Users.AnyAsync(x => x.Email == normalizedEmail))
                throw new InvalidOperationException("BootstrapAdmin email already belongs to a non-admin user. Choose a different email.");
            var admin = new User { FullName = bootstrapName.Trim(), Email = normalizedEmail, Role = Roles.Admin };
            admin.PasswordHash = new PasswordHasher<User>().HashPassword(admin, bootstrapPassword);
            db.Users.Add(admin);
            await db.SaveChangesAsync();
            app.Logger.LogWarning("Initial LAMMA administrator account was created for {Email}. Remove BootstrapAdmin environment variables after setup.", admin.Email);
        }
    }

    if (app.Environment.IsDevelopment() && app.Configuration.GetValue("Seed:DemoData", false))
    {
        await DemoDataSeeder.SeedAsync(db, app.Logger);
        await DemoDataSeeder.EnrichAsync(db, app.Logger);
    }
}

app.Run();
