using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Catalog;
using Lamma.Api.Modules.Notifications;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.OutputCaching;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Admin;

public sealed record BannerRequest(string Title, string? Subtitle, string ImageUrl, string? LinkUrl, string? ButtonText, int SortOrder, bool IsActive, DateTime? StartsAtUtc, DateTime? EndsAtUtc);
public sealed record BroadcastRequest(string Title, string Message, string? Link, string Audience, Guid? AreaId);

[ApiController]
[Route("api/v1")]
public sealed class AdminExtrasController(LammaDbContext db, PushQueue push, IOutputCacheStore cache) : ControllerBase
{
    // ---------- Home banners ----------

    [HttpGet("catalog/banners")]
    [OutputCache(Duration = 60, Tags = ["banners"])]
    public async Task<IActionResult> PublicBanners(CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        return Ok(await db.HomeBanners.AsNoTracking()
            .Where(x => x.IsActive && (x.StartsAtUtc == null || x.StartsAtUtc <= now) && (x.EndsAtUtc == null || x.EndsAtUtc > now))
            .OrderBy(x => x.SortOrder).Take(8)
            .Select(x => new { x.Id, x.Title, x.Subtitle, x.ImageUrl, x.LinkUrl, x.ButtonText }).ToListAsync(ct));
    }

    [HttpGet("admin/banners")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Marketing)]
    public async Task<IActionResult> Banners(CancellationToken ct) => Ok(await db.HomeBanners.AsNoTracking().OrderBy(x => x.SortOrder).ToListAsync(ct));

    [HttpPost("admin/banners")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Marketing)]
    public async Task<IActionResult> CreateBanner(BannerRequest r, CancellationToken ct)
    {
        var banner = new HomeBanner();
        Apply(banner, r);
        db.HomeBanners.Add(banner);
        await db.SaveChangesAsync(ct);
        await cache.EvictByTagAsync("banners", ct);
        return Ok(banner);
    }

    [HttpPut("admin/banners/{id:guid}")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Marketing)]
    public async Task<IActionResult> UpdateBanner(Guid id, BannerRequest r, CancellationToken ct)
    {
        var banner = await db.HomeBanners.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw ApiException.NotFound("البانر غير موجود.");
        Apply(banner, r);
        await db.SaveChangesAsync(ct);
        await cache.EvictByTagAsync("banners", ct);
        return Ok(banner);
    }

    [HttpDelete("admin/banners/{id:guid}")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Marketing)]
    public async Task<IActionResult> DeleteBanner(Guid id, CancellationToken ct)
    {
        await db.HomeBanners.Where(x => x.Id == id).ExecuteDeleteAsync(ct);
        await cache.EvictByTagAsync("banners", ct);
        return NoContent();
    }

    private static void Apply(HomeBanner b, BannerRequest r)
    {
        var title = Text.Clean(r.Title, 120);
        if (title.Length < 2) throw ApiException.BadRequest("اكتب عنوان البانر.");
        var image = Text.Clean(r.ImageUrl, 500);
        if (!(image.StartsWith("/media/") || image.StartsWith("https://"))) throw ApiException.BadRequest("ارفع صورة للبانر.");
        var link = Text.CleanOrNull(r.LinkUrl, 300);
        if (link is not null && !(link.StartsWith('/') || link.StartsWith("https://"))) throw ApiException.BadRequest("اللينك لازم يبدأ بـ / أو https://");
        if (r.StartsAtUtc.HasValue && r.EndsAtUtc.HasValue && r.EndsAtUtc <= r.StartsAtUtc) throw ApiException.BadRequest("ميعاد النهاية لازم يكون بعد البداية.");
        b.Title = title; b.Subtitle = Text.CleanOrNull(r.Subtitle, 200); b.ImageUrl = image; b.LinkUrl = link; b.ButtonText = Text.CleanOrNull(r.ButtonText, 40);
        b.SortOrder = r.SortOrder; b.IsActive = r.IsActive; b.StartsAtUtc = r.StartsAtUtc; b.EndsAtUtc = r.EndsAtUtc;
    }

    // ---------- Broadcast notifications ----------

    [HttpGet("admin/broadcasts")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Marketing)]
    public async Task<IActionResult> Broadcasts(CancellationToken ct) =>
        Ok(await db.Broadcasts.AsNoTracking().OrderByDescending(x => x.CreatedAtUtc).Take(50).ToListAsync(ct));

    /// <summary>Sends an in-app + Web Push notification to an audience. Customers in an area = customers with a saved address there.</summary>
    [HttpPost("admin/broadcasts")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Marketing)]
    public async Task<IActionResult> Send(BroadcastRequest r, CancellationToken ct)
    {
        var title = Text.Clean(r.Title, 120);
        var message = Text.Clean(r.Message, 500);
        if (title.Length < 2 || message.Length < 2) throw ApiException.BadRequest("اكتب العنوان والرسالة.");
        var link = Text.CleanOrNull(r.Link, 300);
        if (link is not null && !link.StartsWith('/')) throw ApiException.BadRequest("اللينك لازم يكون صفحة جوه الموقع ويبدأ بـ /");
        var users = db.Users.AsNoTracking().Where(x => x.IsActive);
        users = r.Audience switch
        {
            "Customers" => users.Where(x => x.Role == Roles.Customer),
            "Area" when r.AreaId.HasValue => users.Where(x => x.Role == Roles.Customer && db.CustomerAddresses.Any(a => a.UserId == x.Id && a.AreaId == r.AreaId)),
            "Restaurants" => users.Where(x => x.Role == Roles.Restaurant),
            "Couriers" => users.Where(x => x.Role == Roles.Courier),
            "Inactive" => users.Where(x => x.Role == Roles.Customer && !db.Orders.Any(o => o.CustomerId == x.Id && o.CreatedAtUtc > DateTime.UtcNow.AddDays(-30))),
            _ => throw ApiException.BadRequest("اختار الجمهور.")
        };
        var ids = await users.Select(x => x.Id).Take(100_000).ToListAsync(ct);
        foreach (var chunk in ids.Chunk(1000))
        {
            db.UserNotifications.AddRange(chunk.Select(id => new UserNotification { UserId = id, Title = title, Message = message, Type = "Promo", Link = link }));
            await db.SaveChangesAsync(ct);
            db.ChangeTracker.Clear();
        }
        foreach (var id in ids) push.Enqueue(new PushMessage(id, title, message, link, "broadcast"));
        var broadcast = new Broadcast { Title = title, Message = message, Link = link, Audience = r.Audience, AreaId = r.AreaId, Recipients = ids.Count, SentByUserId = User.GetUserId() };
        db.Broadcasts.Add(broadcast);
        await db.SaveChangesAsync(ct);
        return Ok(new { recipients = ids.Count, message = $"الرسالة اتبعتت لـ {ids.Count} مستخدم." });
    }

    [HttpGet("admin/broadcasts/estimate")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Marketing)]
    public async Task<IActionResult> Estimate([FromQuery] string audience, [FromQuery] Guid? areaId, CancellationToken ct)
    {
        var users = db.Users.AsNoTracking().Where(x => x.IsActive);
        var count = audience switch
        {
            "Customers" => await users.CountAsync(x => x.Role == Roles.Customer, ct),
            "Area" when areaId.HasValue => await users.CountAsync(x => x.Role == Roles.Customer && db.CustomerAddresses.Any(a => a.UserId == x.Id && a.AreaId == areaId), ct),
            "Restaurants" => await users.CountAsync(x => x.Role == Roles.Restaurant, ct),
            "Couriers" => await users.CountAsync(x => x.Role == Roles.Courier, ct),
            "Inactive" => await users.CountAsync(x => x.Role == Roles.Customer && !db.Orders.Any(o => o.CustomerId == x.Id && o.CreatedAtUtc > DateTime.UtcNow.AddDays(-30)), ct),
            _ => 0
        };
        return Ok(new { count });
    }

    // ---------- Reports ----------

    /// <summary>Sales by area, hour of day (Cairo time), restaurant, payment method, plus cancellation reasons.</summary>
    [HttpGet("admin/reports")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Finance)]
    public async Task<IActionResult> Reports([FromQuery] DateTime? from, [FromQuery] DateTime? to, CancellationToken ct)
    {
        var end = (to ?? DateTime.UtcNow.Date).Date.AddDays(1);
        var start = (from ?? end.AddDays(-30)).Date;
        if ((end - start).TotalDays > 366) throw ApiException.BadRequest("أقصى فترة سنة.");
        var rows = await db.Orders.AsNoTracking().Where(x => x.CreatedAtUtc >= start && x.CreatedAtUtc < end && x.Status != OrderStatuses.AwaitingPayment)
            .Select(x => new
            {
                x.CreatedAtUtc, x.Status, x.Total, x.Subtotal, x.DiscountAmount, x.PlatformCommissionAmount, x.ServiceFee, x.DeliveryFee, x.PaymentMethod,
                x.CancellationReason, x.RestaurantId, restaurant = x.Restaurant!.Name, area = x.DeliveryArea == null ? null : x.DeliveryArea.Name
            }).ToListAsync(ct);
        var delivered = rows.Where(x => x.Status == OrderStatuses.Delivered).ToList();

        var byArea = delivered.GroupBy(x => x.area ?? "غير محدد").Select(g => new { name = g.Key, orders = g.Count(), sales = g.Sum(x => x.Total), avg = decimal.Round(g.Average(x => x.Total), 2) })
            .OrderByDescending(x => x.sales).ToList();
        var byHour = Enumerable.Range(0, 24).Select(h => new
        {
            hour = h,
            orders = delivered.Count(x => TimeZoneInfo.ConvertTimeFromUtc(x.CreatedAtUtc, RestaurantRules.PlatformTimeZone).Hour == h)
        }).ToList();
        var byWeekday = Enumerable.Range(0, 7).Select(d => new
        {
            day = RestaurantRules.DayName(d),
            orders = delivered.Count(x => (int)TimeZoneInfo.ConvertTimeFromUtc(x.CreatedAtUtc, RestaurantRules.PlatformTimeZone).DayOfWeek == d)
        }).ToList();
        var byRestaurant = delivered.GroupBy(x => new { x.RestaurantId, x.restaurant }).Select(g => new
        {
            name = g.Key.restaurant, orders = g.Count(), sales = g.Sum(x => x.Subtotal - x.DiscountAmount), commission = g.Sum(x => x.PlatformCommissionAmount),
            cancelled = rows.Count(r => r.RestaurantId == g.Key.RestaurantId && r.Status == OrderStatuses.Cancelled)
        }).OrderByDescending(x => x.sales).Take(50).ToList();
        var byPayment = delivered.GroupBy(x => x.PaymentMethod).Select(g => new { method = g.Key, orders = g.Count(), sales = g.Sum(x => x.Total) }).ToList();
        var cancellations = rows.Where(x => x.Status == OrderStatuses.Cancelled).GroupBy(x => x.CancellationReason ?? "بدون سبب")
            .Select(g => new { reason = g.Key, count = g.Count() }).OrderByDescending(x => x.count).Take(15).ToList();
        return Ok(new
        {
            from = start, to = end.AddDays(-1),
            totals = new
            {
                orders = rows.Count, delivered = delivered.Count, cancelled = rows.Count(x => x.Status == OrderStatuses.Cancelled),
                gmv = delivered.Sum(x => x.Total), commission = delivered.Sum(x => x.PlatformCommissionAmount), serviceFees = delivered.Sum(x => x.ServiceFee),
                deliveryFees = delivered.Sum(x => x.DeliveryFee), discounts = delivered.Sum(x => x.DiscountAmount),
                avgOrder = delivered.Count == 0 ? 0 : decimal.Round(delivered.Average(x => x.Total), 2)
            },
            byArea, byHour, byWeekday, byRestaurant, byPayment, cancellations
        });
    }
}
