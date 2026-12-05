using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Admin;

public sealed record UserStatusRequest(bool IsActive);
public sealed record RestaurantAdminStatusRequest(bool? IsActive, bool? IsFeatured, Guid? OwnerUserId = null, decimal? CommissionRate = null, string? StoreType = null);
public sealed record AreaRequest(string Name, string City, bool IsActive = true, int SortOrder = 0, double? Latitude = null, double? Longitude = null);
public sealed record AdminAccountRequest(string FullName, string Email, string? Password, string[] Permissions);

[ApiController]
[Authorize(Roles = Roles.Admin)]
[Route("api/v1/admin")]
public sealed class AdminController(LammaDbContext db) : ControllerBase
{
    /// <summary>Operational overview for the admin home screen.</summary>
    [HttpGet("dashboard")]
    public async Task<IActionResult> Dashboard([FromQuery] int days = 14, CancellationToken ct = default)
    {
        days = Math.Clamp(days, 1, 90);
        var since = DateTime.UtcNow.Date.AddDays(-(days - 1));
        var today = DateTime.UtcNow.Date;

        var period = await db.Orders.AsNoTracking().Where(x => x.CreatedAtUtc >= since)
            .Select(x => new { x.CreatedAtUtc, x.Status, x.Total, x.PlatformCommissionAmount, x.DeliveryRevenue, x.RestaurantId }).ToListAsync(ct);
        var delivered = period.Where(x => x.Status == OrderStatuses.Delivered).ToList();
        var series = Enumerable.Range(0, days).Select(i => since.AddDays(i)).Select(day => new
        {
            date = day,
            orders = period.Count(x => x.CreatedAtUtc.Date == day && x.Status != OrderStatuses.Cancelled),
            gmv = delivered.Where(x => x.CreatedAtUtc.Date == day).Sum(x => x.Total),
            revenue = delivered.Where(x => x.CreatedAtUtc.Date == day).Sum(x => x.PlatformCommissionAmount + x.DeliveryRevenue)
        }).ToList();
        var byStatus = await db.Orders.AsNoTracking().Where(x => x.Status != OrderStatuses.Delivered && x.Status != OrderStatuses.Cancelled)
            .GroupBy(x => x.Status).Select(g => new { status = g.Key, count = g.Count() }).ToListAsync(ct);

        var restaurantNames = await db.Restaurants.AsNoTracking().Select(x => new { x.Id, x.Name }).ToDictionaryAsync(x => x.Id, x => x.Name, ct);
        var topRestaurants = delivered.GroupBy(x => x.RestaurantId)
            .Select(g => new { restaurantId = g.Key, name = restaurantNames.GetValueOrDefault(g.Key, "—"), orders = g.Count(), gmv = g.Sum(x => x.Total) })
            .OrderByDescending(x => x.gmv).Take(5).ToList();

        return Ok(new
        {
            days,
            today = new
            {
                orders = period.Count(x => x.CreatedAtUtc >= today && x.Status != OrderStatuses.Cancelled),
                gmv = delivered.Where(x => x.CreatedAtUtc >= today).Sum(x => x.Total),
                revenue = delivered.Where(x => x.CreatedAtUtc >= today).Sum(x => x.PlatformCommissionAmount + x.DeliveryRevenue)
            },
            period = new
            {
                orders = period.Count(x => x.Status != OrderStatuses.Cancelled),
                delivered = delivered.Count,
                cancelled = period.Count(x => x.Status == OrderStatuses.Cancelled),
                gmv = delivered.Sum(x => x.Total),
                revenue = delivered.Sum(x => x.PlatformCommissionAmount + x.DeliveryRevenue),
                cancellationRate = period.Count == 0 ? 0 : Math.Round(100.0 * period.Count(x => x.Status == OrderStatuses.Cancelled) / period.Count, 1)
            },
            openByStatus = byStatus,
            readyWithoutCourier = await db.Orders.CountAsync(x => x.Status == OrderStatuses.ReadyForPickup && x.AssignedCourierId == null, ct),
            counts = new
            {
                customers = await db.Users.CountAsync(x => x.Role == Roles.Customer, ct),
                restaurants = await db.Restaurants.CountAsync(x => x.IsActive, ct),
                openRestaurants = await db.Restaurants.CountAsync(x => x.IsActive && x.IsOpen, ct),
                couriers = await db.Users.CountAsync(x => x.Role == Roles.Courier && x.IsActive, ct),
                couriersOnShift = await db.Users.CountAsync(x => x.Role == Roles.Courier && x.IsActive && x.IsOnShift, ct),
                pendingTopUps = await db.WalletTopUpRequests.CountAsync(x => x.Status == "Pending", ct),
                pendingSettlements = await db.FinancialSettlements.CountAsync(x => x.Status == "Pending", ct)
            },
            series,
            topRestaurants
        });
    }

    [HttpGet("users"), RequirePermission(Permissions.Users)]
    public async Task<IActionResult> Users([FromQuery] string? role, [FromQuery] string? q, [FromQuery] int take = 100, [FromQuery] int skip = 0, CancellationToken ct = default)
    {
        var query = db.Users.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(role)) query = query.Where(x => x.Role == role);
        if (!string.IsNullOrWhiteSpace(q)) { var term = q.Trim(); query = query.Where(x => x.FullName.Contains(term) || x.Email.Contains(term) || x.PhoneNumber.Contains(term)); }
        take = Math.Clamp(take, 1, 500);
        Response.Headers["X-Total-Count"] = (await query.CountAsync(ct)).ToString();
        var rows = await query.OrderByDescending(x => x.CreatedAtUtc).Skip(Math.Max(0, skip)).Take(take).Select(x => new
        {
            x.Id, x.FullName, x.Email, x.PhoneNumber, x.Role, x.IsActive, x.IsOnShift, x.CreatedAtUtc, x.LastLoginAtUtc,
            ordersCount = db.Orders.Count(o => o.CustomerId == x.Id)
        }).ToListAsync(ct);
        return Ok(rows);
    }

    [HttpPatch("users/{id:guid}/status"), RequirePermission(Permissions.Users)]
    public async Task<IActionResult> UserStatus(Guid id, UserStatusRequest request, CancellationToken ct)
    {
        if (id == User.GetUserId()) throw ApiException.BadRequest("مينفعش توقف حسابك انت.");
        var user = await db.Users.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw ApiException.NotFound("المستخدم غير موجود.");
        user.IsActive = request.IsActive;
        if (!request.IsActive)
        {
            user.IsOnShift = false;
            await db.RefreshTokens.Where(x => x.UserId == id && x.RevokedAtUtc == null).ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAtUtc, DateTime.UtcNow), ct);
        }
        await db.SaveChangesAsync(ct);
        return Ok(new { user.Id, user.IsActive });
    }

    [HttpPatch("restaurants/{id:guid}"), RequirePermission(Permissions.Catalog)]
    public async Task<IActionResult> RestaurantStatus(Guid id, RestaurantAdminStatusRequest request, CancellationToken ct)
    {
        var restaurant = await db.Restaurants.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw ApiException.NotFound("المطعم غير موجود.");
        if (request.IsActive.HasValue) restaurant.IsActive = request.IsActive.Value;
        if (request.IsFeatured.HasValue) restaurant.IsFeatured = request.IsFeatured.Value;
        if (request.StoreType is not null)
        {
            if (!StoreTypes.IsValid(request.StoreType)) throw ApiException.BadRequest("نوع المتجر غير صحيح.");
            restaurant.StoreType = StoreTypes.Normalize(request.StoreType);
        }
        if (request.CommissionRate.HasValue)
        {
            if (request.CommissionRate is < 0 or > 0.5m) throw ApiException.BadRequest("العمولة لازم تكون بين 0% و50%.");
            restaurant.CommissionRate = decimal.Round(request.CommissionRate.Value, 4);
        }
        if (request.OwnerUserId.HasValue)
        {
            if (!await db.Users.AnyAsync(x => x.Id == request.OwnerUserId && x.Role == Roles.Restaurant, ct)) throw ApiException.BadRequest("الحساب المختار ليس حساب مطعم.");
            restaurant.OwnerUserId = request.OwnerUserId;
        }
        await db.SaveChangesAsync(ct);
        return Ok(new { restaurant.Id, restaurant.IsActive, restaurant.IsFeatured, restaurant.OwnerUserId, restaurant.CommissionRate, restaurant.StoreType });
    }

    // ---------------- Delivery areas ----------------

    [HttpGet("areas")]
    public async Task<IActionResult> Areas(CancellationToken ct) => Ok(await db.DeliveryAreas.AsNoTracking()
        .OrderBy(x => x.City).ThenBy(x => x.SortOrder).ThenBy(x => x.Name)
        .Select(x => new
        {
            x.Id, x.Name, x.City, x.IsActive, x.SortOrder, x.Latitude, x.Longitude,
            restaurants = db.RestaurantDeliveryZones.Count(z => z.AreaId == x.Id),
            addresses = db.CustomerAddresses.Count(a => a.AreaId == x.Id)
        }).ToListAsync(ct));

    [HttpPost("areas"), RequirePermission(Permissions.Catalog)]
    public async Task<IActionResult> CreateArea(AreaRequest request, CancellationToken ct)
    {
        var (name, city) = ValidateArea(request);
        if (await db.DeliveryAreas.AnyAsync(x => x.Name == name && x.City == city, ct)) throw ApiException.Conflict("المنطقة دي موجودة بالفعل.");
        ValidateCoordinates(request);
        var area = new DeliveryArea { Name = name, City = city, IsActive = request.IsActive, SortOrder = request.SortOrder, Latitude = request.Latitude, Longitude = request.Longitude };
        db.DeliveryAreas.Add(area);
        await db.SaveChangesAsync(ct);
        return Ok(new { area.Id, area.Name, area.City, area.IsActive });
    }

    [HttpPut("areas/{id:guid}"), RequirePermission(Permissions.Catalog)]
    public async Task<IActionResult> UpdateArea(Guid id, AreaRequest request, CancellationToken ct)
    {
        var area = await db.DeliveryAreas.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw ApiException.NotFound("المنطقة غير موجودة.");
        var (name, city) = ValidateArea(request);
        if (await db.DeliveryAreas.AnyAsync(x => x.Id != id && x.Name == name && x.City == city, ct)) throw ApiException.Conflict("المنطقة دي موجودة بالفعل.");
        ValidateCoordinates(request);
        area.Name = name; area.City = city; area.IsActive = request.IsActive; area.SortOrder = request.SortOrder;
        // Requests that omit the coordinates (e.g. the on/off switch) keep what is stored.
        if (request.Latitude.HasValue && request.Longitude.HasValue) { area.Latitude = request.Latitude; area.Longitude = request.Longitude; }
        await db.SaveChangesAsync(ct);
        // Keep the address snapshots readable after a rename.
        await db.CustomerAddresses.Where(x => x.AreaId == id).ExecuteUpdateAsync(s => s.SetProperty(x => x.Area, name), ct);
        return Ok(new { area.Id, area.Name, area.City, area.IsActive });
    }

    // ---------------- Admin accounts & audit (super admins only) ----------------

    private void RequireSuperAdmin()
    {
        if (User.FindAll(Permissions.ClaimType).Any()) throw ApiException.Forbidden("الجزء ده للمدير العام بس.");
    }

    [HttpGet("admins")]
    public async Task<IActionResult> Admins(CancellationToken ct)
    {
        RequireSuperAdmin();
        var rows = await db.Users.AsNoTracking().Where(x => x.Role == Roles.Admin).OrderBy(x => x.FullName)
            .Select(x => new { x.Id, x.FullName, x.Email, x.IsActive, x.AdminPermissions, x.LastLoginAtUtc }).ToListAsync(ct);
        return Ok(rows.Select(x => new { x.Id, x.FullName, x.Email, x.IsActive, x.LastLoginAtUtc, permissions = Permissions.Parse(x.AdminPermissions), isSuperAdmin = Permissions.Parse(x.AdminPermissions).Length == 0 }));
    }

    [HttpPost("admins")]
    public async Task<IActionResult> CreateAdmin(AdminAccountRequest request, CancellationToken ct)
    {
        RequireSuperAdmin();
        var name = Text.Clean(request.FullName, 120); var mail = Text.Clean(request.Email, 256).ToLowerInvariant();
        if (name.Length < 2 || !mail.Contains('@')) throw ApiException.BadRequest("الاسم والبريد مطلوبين.");
        if (request.Password is null || request.Password.Length < 10) throw ApiException.BadRequest("كلمة المرور 10 حروف على الأقل.");
        var perms = Permissions.Parse(string.Join(',', request.Permissions ?? []));
        if (perms.Length == 0) throw ApiException.BadRequest("اختار صلاحية واحدة على الأقل. المدير العام بيتعمل من الإعدادات بس.");
        if (await db.Users.AnyAsync(x => x.Email == mail, ct)) throw ApiException.Conflict("البريد مستخدم بالفعل.");
        var user = new User { FullName = name, Email = mail, Role = Roles.Admin, AdminPermissions = string.Join(',', perms) };
        user.PasswordHash = new Microsoft.AspNetCore.Identity.PasswordHasher<User>().HashPassword(user, request.Password);
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        return Ok(new { user.Id, user.FullName, user.Email, permissions = perms });
    }

    [HttpPut("admins/{id:guid}/permissions")]
    public async Task<IActionResult> SetPermissions(Guid id, AdminAccountRequest request, CancellationToken ct)
    {
        RequireSuperAdmin();
        if (id == User.GetUserId()) throw ApiException.BadRequest("مينفعش تغيّر صلاحياتك انت.");
        var user = await db.Users.FirstOrDefaultAsync(x => x.Id == id && x.Role == Roles.Admin, ct) ?? throw ApiException.NotFound("الحساب غير موجود.");
        var perms = Permissions.Parse(string.Join(',', request.Permissions ?? []));
        if (perms.Length == 0) throw ApiException.BadRequest("اختار صلاحية واحدة على الأقل.");
        user.AdminPermissions = string.Join(',', perms);
        // New permissions apply at next sign-in; revoke sessions so it happens now.
        await db.RefreshTokens.Where(x => x.UserId == id && x.RevokedAtUtc == null).ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAtUtc, DateTime.UtcNow), ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { user.Id, permissions = perms });
    }

    [HttpGet("audit")]
    public async Task<IActionResult> Audit([FromQuery] string? q, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        RequireSuperAdmin();
        var query = db.AuditLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q)) { var term = q.Trim(); query = query.Where(x => x.UserName.Contains(term) || x.Path.Contains(term)); }
        page = Math.Max(1, page);
        var total = await query.CountAsync(ct);
        var rows = await query.OrderByDescending(x => x.CreatedAtUtc).Skip((page - 1) * 50).Take(50)
            .Select(x => new { x.Id, x.UserName, x.Role, x.Method, x.Path, x.StatusCode, x.Ip, x.CreatedAtUtc }).ToListAsync(ct);
        return Ok(new { items = rows, total, page, pageSize = 50 });
    }

    private static void ValidateCoordinates(AreaRequest r)
    {
        if (r.Latitude.HasValue != r.Longitude.HasValue) throw ApiException.BadRequest("حدد خط العرض وخط الطول مع بعض.");
        if (r.Latitude is < -90 or > 90 || r.Longitude is < -180 or > 180) throw ApiException.BadRequest("الإحداثيات غير صحيحة.");
    }

    private static (string Name, string City) ValidateArea(AreaRequest r)
    {
        var name = Text.Clean(r.Name, 80); var city = Text.Clean(r.City, 60);
        if (name.Length < 2 || city.Length < 2) throw ApiException.BadRequest("اكتب اسم المنطقة والمدينة.");
        return (name, city);
    }
}
