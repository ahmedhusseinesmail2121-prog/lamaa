using System.Security.Cryptography;
using System.Text;
using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Identity;
using Lamma.Api.Modules.Notifications;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Management;

public sealed record PartnerApplicationRequest(string RestaurantName, string OwnerName, string Phone, string? Email, string Category, Guid? AreaId, string Address, int? BranchesCount, string? Notes, string? StoreType = null);
public sealed record ReviewApplicationRequest(string Decision, string? Note, decimal? CommissionRate);
public sealed record AddMemberRequest(string FullName, string Phone, string Role);
public sealed record MenuImportRow(string Category, string Name, string? Description, decimal Price, string? ImageUrl, bool? IsPopular);
public sealed record MenuImportRequest(List<MenuImportRow> Rows, bool UpdateExisting = true);

/// <summary>"Partner with us": a restaurant applies publicly, an admin approves and the account + restaurant are created.</summary>
[ApiController]
[Route("api/v1")]
public sealed class PartnersController(LammaDbContext db, IEmailSender email, IConfiguration config, IWebHostEnvironment env, NotificationService notifications) : ControllerBase
{
    [HttpPost("partners/apply")]
    [EnableRateLimiting(RateLimitPolicies.Auth)]
    public async Task<IActionResult> Apply(PartnerApplicationRequest r, CancellationToken ct)
    {
        var name = Text.Clean(r.RestaurantName, 120);
        var owner = Text.Clean(r.OwnerName, 120);
        var phone = Phones.Normalize(r.Phone);
        if (name.Length < 2 || owner.Length < 2) throw ApiException.BadRequest("اكتب اسم المطعم واسمك.");
        if (phone is null) throw ApiException.BadRequest("رقم الموبايل غير صحيح.");
        if (Text.Clean(r.Address, 300).Length < 5) throw ApiException.BadRequest("اكتب عنوان المطعم.");
        var mail = Text.CleanOrNull(r.Email, 256)?.ToLowerInvariant();
        if (mail is not null && !mail.Contains('@')) throw ApiException.BadRequest("البريد الإلكتروني غير صحيح.");
        if (await db.RestaurantApplications.AnyAsync(x => x.Phone == phone && x.Status == "Pending", ct))
            return Ok(new { message = "طلبك وصلنا قبل كده وفريقنا هيكلمك قريب." });
        db.RestaurantApplications.Add(new RestaurantApplication
        {
            RestaurantName = name, OwnerName = owner, Phone = phone, Email = mail, Category = Text.Clean(r.Category, 60), StoreType = StoreTypes.Normalize(r.StoreType), AreaId = r.AreaId,
            Address = Text.Clean(r.Address, 300), BranchesCount = r.BranchesCount is > 0 and < 1000 ? r.BranchesCount : null, Notes = Text.CleanOrNull(r.Notes, 1000)
        });
        await db.SaveChangesAsync(ct);
        foreach (var admin in await db.Users.Where(x => x.Role == Roles.Admin && x.IsActive).Select(x => x.Id).Take(20).ToListAsync(ct))
            await notifications.CreateAsync(admin, "طلب انضمام مطعم", $"{name} عايز ينضم للمنصة.", "Admin", "/admin/applications", null, ct);
        return Ok(new { message = "شكرًا! طلبك وصلنا، وفريقنا هيكلمك خلال يومين عمل." });
    }

    [HttpGet("admin/applications")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Catalog)]
    public async Task<IActionResult> List([FromQuery] string status = "Pending", CancellationToken ct = default) =>
        Ok(await db.RestaurantApplications.AsNoTracking().Where(x => status == "all" || x.Status == status).OrderByDescending(x => x.CreatedAtUtc).Take(200)
            .Select(x => new
            {
                x.Id, x.RestaurantName, x.OwnerName, x.Phone, x.Email, x.Category, x.StoreType, x.Address, x.BranchesCount, x.Notes, x.Status, x.ReviewNote, x.CreatedAtUtc, x.RestaurantId,
                area = db.DeliveryAreas.Where(a => a.Id == x.AreaId).Select(a => a.Name).FirstOrDefault()
            }).ToListAsync(ct));

    /// <summary>Approve: creates (or reuses) the owner account, creates the restaurant closed and hidden until the menu is ready.</summary>
    [HttpPost("admin/applications/{id:guid}/review")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Catalog)]
    public async Task<IActionResult> Review(Guid id, ReviewApplicationRequest r, CancellationToken ct)
    {
        var app = await db.RestaurantApplications.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw ApiException.NotFound("الطلب غير موجود.");
        if (app.Status != "Pending") throw ApiException.Conflict("الطلب ده اتراجع قبل كده.");
        app.ReviewNote = Text.CleanOrNull(r.Note, 500);
        app.ReviewedAtUtc = DateTime.UtcNow;
        app.ReviewedByUserId = User.GetUserId();
        if (r.Decision == "Reject") { app.Status = "Rejected"; await db.SaveChangesAsync(ct); return Ok(new { app.Id, app.Status }); }
        if (r.Decision != "Approve") throw ApiException.BadRequest("القرار غير معروف.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var user = await db.Users.FirstOrDefaultAsync(x => x.PhoneNumber == app.Phone, ct);
        if (user is not null && user.Role is not (Roles.Restaurant or Roles.Customer)) throw ApiException.Conflict("الرقم ده مربوط بحساب إدارة أو مندوب.");
        if (user is not null && user.Role == Roles.Customer && await db.Orders.AnyAsync(x => x.CustomerId == user.Id, ct))
            throw ApiException.Conflict("الرقم ده عليه حساب عميل فيه طلبات. اطلب من صاحب المطعم رقم تاني.");
        if (user is null)
        {
            var mail = app.Email is not null && !await db.Users.AnyAsync(x => x.Email == app.Email, ct) ? app.Email : $"{app.Phone}@phone.lamma.invalid";
            user = new User { FullName = app.OwnerName, PhoneNumber = app.Phone, Email = mail, PasswordHash = "", Role = Roles.Restaurant };
            db.Users.Add(user);
        }
        else user.Role = Roles.Restaurant;

        var restaurant = new Restaurant
        {
            Name = app.RestaurantName, Category = app.Category, StoreType = app.StoreType, Address = app.Address, Phone = app.Phone, OwnerUser = user,
            IsActive = false, IsOpen = false, CommissionRate = r.CommissionRate is >= 0 and <= 0.5m ? r.CommissionRate.Value : 0.05m,
            DeliveryFee = 15, DeliveryMinutes = 40, MinOrderAmount = 0
        };
        db.Restaurants.Add(restaurant);
        if (app.AreaId is Guid areaId && await db.DeliveryAreas.AnyAsync(x => x.Id == areaId, ct))
            db.RestaurantDeliveryZones.Add(new RestaurantDeliveryZone { Restaurant = restaurant, AreaId = areaId, DeliveryFee = 15, DeliveryMinutes = 40, MinOrderAmount = 0 });
        app.Status = "Approved";
        app.RestaurantId = restaurant.Id;

        // A set-password link (same mechanism as "forgot password", valid 3 days) when there's a real email.
        string? link = null;
        if (!user.Email.EndsWith("@phone.lamma.invalid"))
        {
            var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
            user.PasswordResetTokenHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
            user.PasswordResetExpiresAtUtc = DateTime.UtcNow.AddDays(3);
            link = $"{(config["App:FrontendUrl"] ?? "http://localhost:5173").TrimEnd('/')}/reset-password?email={Uri.EscapeDataString(user.Email)}&token={token}";
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        if (link is not null)
            await email.SendAsync(user.Email, "أهلًا بيك في لَمّة",
                $"<div dir='rtl' style='font-family:Tahoma,Arial'><p>أهلًا {System.Net.WebUtility.HtmlEncode(user.FullName)}،</p><p>تمت الموافقة على انضمام {System.Net.WebUtility.HtmlEncode(restaurant.Name)}. اختار كلمة مرور من اللينك ده (شغال 3 أيام)، أو ادخل برقم موبايلك بالكود:</p><p><a href='{link}'>{link}</a></p><p>بعد الدخول ضيف المنيو ومواعيد الشغل، وفريقنا هيفعّل المطعم.</p></div>", ct);
        return Ok(new { app.Id, app.Status, restaurantId = restaurant.Id, ownerId = user.Id, devSetPasswordLink = env.IsDevelopment() && !email.IsConfigured ? link : null });
    }
}

/// <summary>Restaurant team (owner only) + finance view + menu import.</summary>
[ApiController]
[Authorize(Roles = $"{Roles.Restaurant},{Roles.Admin}")]
[Route("api/v1/management/restaurants/{restaurantId:guid}")]
[RequirePermission(Permissions.Catalog)]
public sealed class RestaurantTeamController(LammaDbContext db) : ControllerBase
{
    private bool IsAdmin => User.IsInRole(Roles.Admin);

    private async Task<Restaurant> Owned(Guid restaurantId, bool managersToo, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var isAdmin = IsAdmin;
        return await db.Restaurants.FirstOrDefaultAsync(x => x.Id == restaurantId &&
                   (isAdmin || x.OwnerUserId == userId || managersToo && x.Members.Any(m => m.UserId == userId && m.Role == "Manager")), ct)
               ?? throw ApiException.Forbidden("الصفحة دي لصاحب المطعم بس.");
    }

    [HttpGet("team")]
    public async Task<IActionResult> Team(Guid restaurantId, CancellationToken ct)
    {
        await Owned(restaurantId, true, ct);
        return Ok(await db.RestaurantMembers.AsNoTracking().Where(x => x.RestaurantId == restaurantId).OrderBy(x => x.CreatedAtUtc)
            .Select(x => new { x.Id, x.Role, x.CreatedAtUtc, x.User!.FullName, x.User.PhoneNumber, x.User.IsActive, x.User.LastLoginAtUtc }).ToListAsync(ct));
    }

    /// <summary>Adds a team member who signs in with their phone (OTP), no password to share.</summary>
    [HttpPost("team")]
    public async Task<IActionResult> AddMember(Guid restaurantId, AddMemberRequest r, CancellationToken ct)
    {
        await Owned(restaurantId, false, ct);
        if (r.Role is not ("Manager" or "Staff")) throw ApiException.BadRequest("اختار الصلاحية.");
        var phone = Phones.Normalize(r.Phone) ?? throw ApiException.BadRequest("رقم الموبايل غير صحيح.");
        var name = Text.Clean(r.FullName, 120);
        if (name.Length < 2) throw ApiException.BadRequest("اكتب الاسم.");
        if (await db.RestaurantMembers.CountAsync(x => x.RestaurantId == restaurantId, ct) >= 20) throw ApiException.Conflict("أقصى عدد 20 شخص في الفريق.");
        var user = await db.Users.FirstOrDefaultAsync(x => x.PhoneNumber == phone, ct);
        if (user is not null && user.Role != Roles.Restaurant)
            throw ApiException.Conflict("الرقم ده مستخدم لحساب عميل أو مندوب. استخدم رقم تاني للشغل.");
        if (user is null)
        {
            user = new User { FullName = name, PhoneNumber = phone, Email = $"{phone}@phone.lamma.invalid", PasswordHash = "", Role = Roles.Restaurant };
            db.Users.Add(user);
        }
        else if (await db.RestaurantMembers.AnyAsync(x => x.RestaurantId == restaurantId && x.UserId == user.Id, ct)) throw ApiException.Conflict("الشخص ده في الفريق بالفعل.");
        db.RestaurantMembers.Add(new RestaurantMember { RestaurantId = restaurantId, User = user, Role = r.Role });
        await db.SaveChangesAsync(ct);
        return Ok(new { message = $"اتضاف {name}. يدخل برقم موبايله والكود اللي هيوصله." });
    }

    [HttpDelete("team/{memberId:guid}")]
    public async Task<IActionResult> RemoveMember(Guid restaurantId, Guid memberId, CancellationToken ct)
    {
        await Owned(restaurantId, false, ct);
        var deleted = await db.RestaurantMembers.Where(x => x.Id == memberId && x.RestaurantId == restaurantId).ExecuteDeleteAsync(ct);
        return deleted == 0 ? NotFound() : NoContent();
    }

    /// <summary>What the restaurant earned and what's been paid out, for a period.</summary>
    [HttpGet("finance")]
    public async Task<IActionResult> Finance(Guid restaurantId, [FromQuery] DateTime? from, [FromQuery] DateTime? to, CancellationToken ct)
    {
        await Owned(restaurantId, false, ct);
        var end = (to ?? DateTime.UtcNow.Date).Date.AddDays(1);
        var start = (from ?? end.AddDays(-30)).Date;
        var delivered = db.Orders.AsNoTracking().Where(x => x.RestaurantId == restaurantId && x.Status == OrderStatuses.Delivered && x.DeliveredAtUtc >= start && x.DeliveredAtUtc < end);
        var totals = await delivered.GroupBy(_ => 1).Select(g => new
        {
            orders = g.Count(), sales = g.Sum(x => x.Subtotal), discounts = g.Sum(x => x.DiscountAmount),
            commission = g.Sum(x => x.PlatformCommissionAmount), payout = g.Sum(x => x.RestaurantPayoutAmount),
            cashOrders = g.Count(x => x.PaymentMethod == "CashOnDelivery")
        }).FirstOrDefaultAsync(ct);
        var daily = await delivered.GroupBy(x => x.DeliveredAtUtc!.Value.Date).Select(g => new { day = g.Key, orders = g.Count(), payout = g.Sum(x => x.RestaurantPayoutAmount) })
            .OrderBy(x => x.day).ToListAsync(ct);
        var settlements = await db.FinancialSettlements.AsNoTracking().Where(x => x.RestaurantId == restaurantId && x.SettlementType == "Restaurant")
            .OrderByDescending(x => x.CreatedAtUtc).Take(50)
            .Select(x => new { x.Id, x.Amount, x.Status, x.PaidAtUtc, x.PaymentReference, x.Notes, x.CreatedAtUtc, orderNumber = x.Order!.OrderNumber }).ToListAsync(ct);
        var allPayout = await db.Orders.Where(x => x.RestaurantId == restaurantId && x.Status == OrderStatuses.Delivered).SumAsync(x => (decimal?)x.RestaurantPayoutAmount, ct) ?? 0;
        var paid = await db.FinancialSettlements.Where(x => x.RestaurantId == restaurantId && x.SettlementType == "Restaurant" && x.Status == "Paid").SumAsync(x => (decimal?)x.Amount, ct) ?? 0;
        var cashReceived = await Lamma.Api.Modules.Finance.CashLedger.RestaurantCashAsync(db, restaurantId, ct);
        return Ok(new { from = start, to = end.AddDays(-1), totals, daily, settlements, balanceDue = allPayout - paid - cashReceived, paidTotal = paid, cashReceived });
    }

    /// <summary>Bulk menu import (rows parsed from CSV/Excel in the browser). Creates missing categories; matches products by name.</summary>
    [HttpPost("menu/import")]
    public async Task<IActionResult> Import(Guid restaurantId, MenuImportRequest r, CancellationToken ct)
    {
        await Owned(restaurantId, true, ct);
        if (r.Rows is null || r.Rows.Count == 0) throw ApiException.BadRequest("الملف فاضي.");
        if (r.Rows.Count > 1000) throw ApiException.BadRequest("أقصى عدد 1000 صنف في المرة.");
        var errors = new List<string>();
        var categories = await db.MenuCategories.Where(x => x.RestaurantId == restaurantId).ToListAsync(ct);
        var products = await db.Products.Where(x => x.RestaurantId == restaurantId).ToListAsync(ct);
        int created = 0, updated = 0, line = 1;
        foreach (var row in r.Rows)
        {
            line++;
            var name = Text.Clean(row.Name, 120);
            var catName = Text.Clean(row.Category, 80);
            if (name.Length < 2) { errors.Add($"سطر {line}: اسم الصنف ناقص"); continue; }
            if (row.Price is <= 0 or > 100000) { errors.Add($"سطر {line}: سعر «{name}» غير صحيح"); continue; }
            MenuCategory? category = null;
            if (catName.Length > 0)
            {
                category = categories.FirstOrDefault(c => Arabic.Normalize(c.Name) == Arabic.Normalize(catName));
                if (category is null)
                {
                    category = new MenuCategory { RestaurantId = restaurantId, Name = catName, SortOrder = categories.Count };
                    categories.Add(category); db.MenuCategories.Add(category);
                }
            }
            var image = Text.CleanOrNull(row.ImageUrl, 500);
            if (image is not null && !(image.StartsWith("https://") || image.StartsWith("/media/"))) image = null;
            var existing = products.FirstOrDefault(p => Arabic.Normalize(p.Name) == Arabic.Normalize(name));
            if (existing is not null)
            {
                if (!r.UpdateExisting) continue;
                existing.Price = decimal.Round(row.Price, 2);
                if (row.Description is not null) existing.Description = Text.Clean(row.Description, 500);
                if (image is not null) existing.ImageUrl = image;
                if (category is not null) existing.MenuCategory = category;
                if (row.IsPopular.HasValue) existing.IsPopular = row.IsPopular.Value;
                updated++;
            }
            else
            {
                var p = new Product
                {
                    RestaurantId = restaurantId, MenuCategory = category, Name = name, Description = Text.Clean(row.Description, 500),
                    Price = decimal.Round(row.Price, 2), ImageUrl = image ?? "", IsAvailable = true, IsPopular = row.IsPopular ?? false
                };
                products.Add(p); db.Products.Add(p);
                created++;
            }
        }
        await db.SaveChangesAsync(ct);
        return Ok(new { created, updated, skipped = errors.Count, errors = errors.Take(30) });
    }
}
