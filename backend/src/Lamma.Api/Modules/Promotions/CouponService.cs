using Lamma.Api.Common;
using System.Security.Claims;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Promotions;

public sealed record CouponRequest(string Code, string DiscountType, decimal DiscountValue, decimal MinOrderAmount, decimal? MaxDiscountAmount, DateTime StartsAtUtc, DateTime ExpiresAtUtc, int? UsageLimit, int PerUserLimit, bool FirstOrderOnly, bool IsActive, Guid? RestaurantId, string? Description = null, bool IsPublic = false);
public sealed record ValidateCouponRequest(string Code, Guid RestaurantId, decimal Subtotal);
public sealed record CouponQuote(string Code, string DiscountType, decimal DiscountValue, decimal DiscountAmount, decimal Subtotal, decimal TotalAfterDiscount);

public sealed class CouponService(LammaDbContext db)
{
    public async Task<CouponQuote> ValidateAsync(Guid userId, string code, Guid restaurantId, decimal subtotal, CancellationToken ct)
    {
        var coupon = await db.Coupons.SingleOrDefaultAsync(x => x.Code == Normalize(code), ct) ?? throw new InvalidOperationException("كود الخصم غير صحيح.");
        await EnsureEligibleAsync(coupon, userId, restaurantId, subtotal, ct);
        var discount = CalculateDiscount(coupon, subtotal);
        return new CouponQuote(coupon.Code, coupon.DiscountType, coupon.DiscountValue, discount, subtotal, subtotal - discount);
    }
    public async Task<(Coupon Coupon, decimal Discount)> ResolveForOrderAsync(Guid userId, string code, Guid restaurantId, decimal subtotal, CancellationToken ct)
    {
        var coupon = await db.Coupons.SingleOrDefaultAsync(x => x.Code == Normalize(code), ct) ?? throw new InvalidOperationException("كود الخصم غير صحيح.");
        await EnsureEligibleAsync(coupon, userId, restaurantId, subtotal, ct);
        return (coupon, CalculateDiscount(coupon, subtotal));
    }
    private async Task EnsureEligibleAsync(Coupon coupon, Guid userId, Guid restaurantId, decimal subtotal, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        if (!coupon.IsActive || now < coupon.StartsAtUtc || now > coupon.ExpiresAtUtc) throw new InvalidOperationException("الكوبون غير نشط أو انتهت صلاحيته.");
        if (coupon.RestaurantId.HasValue && coupon.RestaurantId != restaurantId) throw new InvalidOperationException("الكوبون غير متاح لهذا المطعم.");
        if (subtotal < coupon.MinOrderAmount) throw new InvalidOperationException($"الحد الأدنى للطلب لاستخدام الكوبون هو {coupon.MinOrderAmount:0.##} جنيه.");
        if (coupon.UsageLimit.HasValue && await db.CouponRedemptions.CountAsync(x => x.CouponId == coupon.Id, ct) >= coupon.UsageLimit.Value) throw new InvalidOperationException("تم استنفاد عدد مرات استخدام هذا الكوبون.");
        if (await db.CouponRedemptions.CountAsync(x => x.CouponId == coupon.Id && x.UserId == userId, ct) >= coupon.PerUserLimit) throw new InvalidOperationException("لقد استخدمت هذا الكوبون الحد الأقصى المسموح به.");
        if (coupon.FirstOrderOnly && await db.Orders.AnyAsync(x => x.CustomerId == userId && x.Status != OrderStatuses.Cancelled, ct)) throw new InvalidOperationException("هذا الكوبون مخصص لأول طلب فقط.");
    }
    public static decimal CalculateDiscount(Coupon coupon, decimal subtotal)
    {
        var amount = coupon.DiscountType == "Percentage" ? subtotal * coupon.DiscountValue / 100m : coupon.DiscountValue;
        if (coupon.MaxDiscountAmount.HasValue) amount = Math.Min(amount, coupon.MaxDiscountAmount.Value);
        return decimal.Round(Math.Clamp(amount, 0, subtotal), 2, MidpointRounding.AwayFromZero);
    }
    public static string Normalize(string code) => (code ?? string.Empty).Trim().ToUpperInvariant();
}

[ApiController]
[Authorize]
[Route("api/v1/coupons")]
public sealed class CouponsController(LammaDbContext db, CouponService coupons) : ControllerBase
{
    private Guid UserId => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    [HttpPost("validate")]
    public async Task<IActionResult> Validate(ValidateCouponRequest request, CancellationToken ct)
    {
        if (request.Subtotal <= 0 || request.Subtotal > 1_000_000) return BadRequest(new { message = "قيمة السلة غير صحيحة." });
        return Ok(await coupons.ValidateAsync(UserId, request.Code, request.RestaurantId, request.Subtotal, ct));
    }
    [HttpGet, Authorize(Roles = "Admin"), RequirePermission(Permissions.Marketing)]
    public async Task<IActionResult> List(CancellationToken ct) => Ok(await db.Coupons.AsNoTracking().OrderByDescending(x => x.CreatedAtUtc)
        .Select(x => new { x.Id, x.Code, x.DiscountType, x.DiscountValue, x.MinOrderAmount, x.MaxDiscountAmount, x.StartsAtUtc, x.ExpiresAtUtc, x.UsageLimit, x.PerUserLimit, x.FirstOrderOnly, x.IsActive, x.RestaurantId, x.Description, x.IsPublic, restaurantName = x.Restaurant != null ? x.Restaurant.Name : null, UsageCount = x.Redemptions.Count }).ToListAsync(ct));
    [HttpPost, Authorize(Roles = "Admin"), RequirePermission(Permissions.Marketing)]
    public async Task<IActionResult> Create(CouponRequest request, CancellationToken ct)
    {
        var error = ValidateRequest(request); if (error is not null) return BadRequest(new { message = error });
        var code = CouponService.Normalize(request.Code);
        if (await db.Coupons.AnyAsync(x => x.Code == code, ct)) return Conflict(new { message = "كود الكوبون مستخدم بالفعل." });
        if (request.RestaurantId.HasValue && !await db.Restaurants.AnyAsync(x => x.Id == request.RestaurantId, ct)) return BadRequest(new { message = "المطعم المحدد غير موجود." });
        var coupon = new Coupon { Code = code, DiscountType = request.DiscountType, DiscountValue = request.DiscountValue, MinOrderAmount = request.MinOrderAmount, MaxDiscountAmount = request.MaxDiscountAmount, StartsAtUtc = DateTime.SpecifyKind(request.StartsAtUtc, DateTimeKind.Utc), ExpiresAtUtc = DateTime.SpecifyKind(request.ExpiresAtUtc, DateTimeKind.Utc), UsageLimit = request.UsageLimit, PerUserLimit = request.PerUserLimit, FirstOrderOnly = request.FirstOrderOnly, IsActive = request.IsActive, RestaurantId = request.RestaurantId, Description = (request.Description ?? "").Trim(), IsPublic = request.IsPublic };
        db.Coupons.Add(coupon); await db.SaveChangesAsync(ct); return Ok(coupon);
    }
    [HttpPut("{id:guid}"), Authorize(Roles = "Admin"), RequirePermission(Permissions.Marketing)]
    public async Task<IActionResult> Update(Guid id, CouponRequest request, CancellationToken ct)
    {
        var coupon = await db.Coupons.FirstOrDefaultAsync(x => x.Id == id, ct); if (coupon is null) return NotFound(new { message = "الكوبون غير موجود." });
        var error = ValidateRequest(request); if (error is not null) return BadRequest(new { message = error });
        var code = CouponService.Normalize(request.Code);
        if (await db.Coupons.AnyAsync(x => x.Id != id && x.Code == code, ct)) return Conflict(new { message = "كود الكوبون مستخدم بالفعل." });
        if (request.RestaurantId.HasValue && !await db.Restaurants.AnyAsync(x => x.Id == request.RestaurantId, ct)) return BadRequest(new { message = "المطعم المحدد غير موجود." });
        coupon.Code = code; coupon.DiscountType = request.DiscountType; coupon.DiscountValue = request.DiscountValue; coupon.MinOrderAmount = request.MinOrderAmount; coupon.MaxDiscountAmount = request.MaxDiscountAmount; coupon.StartsAtUtc = DateTime.SpecifyKind(request.StartsAtUtc, DateTimeKind.Utc); coupon.ExpiresAtUtc = DateTime.SpecifyKind(request.ExpiresAtUtc, DateTimeKind.Utc); coupon.UsageLimit = request.UsageLimit; coupon.PerUserLimit = request.PerUserLimit; coupon.FirstOrderOnly = request.FirstOrderOnly; coupon.IsActive = request.IsActive; coupon.RestaurantId = request.RestaurantId; coupon.Description = (request.Description ?? "").Trim(); coupon.IsPublic = request.IsPublic;
        await db.SaveChangesAsync(ct); return Ok(coupon);
    }
    [HttpDelete("{id:guid}"), Authorize(Roles = "Admin"), RequirePermission(Permissions.Marketing)]
    public async Task<IActionResult> Deactivate(Guid id, CancellationToken ct)
    {
        var coupon = await db.Coupons.FirstOrDefaultAsync(x => x.Id == id, ct); if (coupon is null) return NotFound();
        coupon.IsActive = false; await db.SaveChangesAsync(ct); return NoContent();
    }
    private static string? ValidateRequest(CouponRequest r)
    {
        if (string.IsNullOrWhiteSpace(r.Code) || r.Code.Trim().Length > 40 || r.Code.Any(c => !char.IsLetterOrDigit(c) && c != '-')) return "الكود مطلوب ويسمح بالحروف والأرقام والشرطة فقط.";
        if (r.DiscountType is not ("Percentage" or "Fixed")) return "نوع الخصم غير صحيح.";
        if (r.DiscountValue <= 0 || (r.DiscountType == "Percentage" && r.DiscountValue > 100)) return "قيمة الخصم غير صحيحة.";
        if (r.MinOrderAmount < 0 || (r.MaxDiscountAmount.HasValue && r.MaxDiscountAmount.Value < 0)) return "قيمة الحد الأدنى أو أقصى خصم غير صحيحة.";
        if (r.DiscountType == "Percentage" && r.MaxDiscountAmount is null) return "حدد أقصى مبلغ للخصم النسبي.";
        if (r.ExpiresAtUtc <= r.StartsAtUtc) return "تاريخ الانتهاء يجب أن يكون بعد تاريخ البداية.";
        if (r.UsageLimit is <= 0 || r.PerUserLimit < 1 || r.PerUserLimit > 100) return "حدود الاستخدام غير صحيحة.";
        return null;
    }
}
