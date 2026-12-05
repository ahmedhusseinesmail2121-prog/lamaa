using System.Security.Cryptography;
using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Catalog;
using Lamma.Api.Modules.Notifications;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace Lamma.Api.Modules.Platform;

/// <summary>Platform-wide money rules: service fee, rush-hour surcharge, loyalty points, referral bonus and wallet credits.</summary>
public sealed class PlatformService(LammaDbContext db, IMemoryCache cache, NotificationService notifications)
{
    private const string CacheKey = "platform-settings";

    public async Task<PlatformSettings> SettingsAsync(CancellationToken ct)
    {
        if (cache.TryGetValue(CacheKey, out PlatformSettings? cached) && cached is not null) return cached;
        var settings = await db.PlatformSettings.AsNoTracking().FirstOrDefaultAsync(ct);
        if (settings is null)
        {
            settings = new PlatformSettings();
            db.PlatformSettings.Add(settings);
            await db.SaveChangesAsync(ct);
            db.Entry(settings).State = EntityState.Detached;
        }
        cache.Set(CacheKey, settings, TimeSpan.FromSeconds(30));
        return settings;
    }

    public void Invalidate() => cache.Remove(CacheKey);

    public static decimal ServiceFee(PlatformSettings s, decimal subtotal)
    {
        var fee = s.ServiceFeeFixed + decimal.Round(subtotal * s.ServiceFeePercent, 2, MidpointRounding.AwayFromZero);
        if (s.ServiceFeeMax > 0) fee = Math.Min(fee, s.ServiceFeeMax);
        return Math.Max(0, fee);
    }

    public static decimal SurgeFee(PlatformSettings s)
    {
        if (!s.SurgeEnabled || s.SurgeFee <= 0) return 0;
        if (!RestaurantRules.TryParseTime(s.SurgeFrom, out var from) || !RestaurantRules.TryParseTime(s.SurgeTo, out var to)) return s.SurgeFee;
        var now = TimeOnly.FromDateTime(RestaurantRules.LocalNow());
        var inside = from <= to ? now >= from && now < to : now >= from || now < to;
        return inside ? s.SurgeFee : 0;
    }

    /// <summary>Maximum points a customer can spend on an order: up to 50% of the food subtotal.</summary>
    public static int RedeemablePoints(PlatformSettings s, int balance, decimal subtotal)
    {
        if (s.PointValue <= 0 || balance < s.MinPointsToRedeem) return 0;
        var cap = (int)Math.Floor(subtotal * 0.5m / s.PointValue);
        return Math.Max(0, Math.Min(balance, cap));
    }

    public void AddPoints(User user, int points, string reason, Guid? orderId)
    {
        if (points == 0) return;
        user.LoyaltyPoints = Math.Max(0, user.LoyaltyPoints + points);
        db.PointsTransactions.Add(new PointsTransaction { UserId = user.Id, Points = points, BalanceAfter = user.LoyaltyPoints, Reason = reason, OrderId = orderId });
    }

    public async Task CreditWalletAsync(Guid userId, decimal amount, string description, Guid? orderId, CancellationToken ct)
    {
        if (amount <= 0) return;
        var wallet = await db.WalletAccounts.SingleOrDefaultAsync(x => x.UserId == userId, ct);
        if (wallet is null) { wallet = new WalletAccount { UserId = userId }; db.WalletAccounts.Add(wallet); }
        wallet.Balance += amount;
        db.WalletTransactions.Add(new WalletTransaction { WalletAccount = wallet, Type = "Credit", Amount = amount, BalanceAfter = wallet.Balance, Description = description, OrderId = orderId });
    }

    /// <summary>Runs inside the "Delivered" transition: earns points and pays the referral bonus on a first qualifying order.</summary>
    public async Task OnDeliveredAsync(Order order, CancellationToken ct)
    {
        var s = await SettingsAsync(ct);
        var customer = await db.Users.FirstAsync(x => x.Id == order.CustomerId, ct);
        var earned = (int)Math.Floor((order.Subtotal - order.DiscountAmount - order.PointsDiscount) * s.PointsPerPound);
        if (earned > 0 && order.PointsEarned == 0)
        {
            order.PointsEarned = earned;
            AddPoints(customer, earned, $"نقاط الطلب {order.OrderNumber}", order.Id);
        }
        if (customer.ReferredByUserId is Guid referrer && !customer.ReferralRewarded && s.ReferralBonus > 0 && order.Subtotal >= s.ReferralMinOrder)
        {
            customer.ReferralRewarded = true;
            await CreditWalletAsync(customer.Id, s.ReferralBonus, "هدية الدعوة: أول طلب ليك", null, ct);
            await CreditWalletAsync(referrer, s.ReferralBonus, $"هدية دعوة {customer.FullName}", null, ct);
            await notifications.CreateAsync(referrer, "صاحبك طلب أول طلب", $"اتضاف {s.ReferralBonus:0.##} جنيه لمحفظتك عشان دعيت {customer.FullName}.", "Wallet", "/wallet", null, ct);
        }
    }

    /// <summary>Runs inside the "Cancelled" transition: gives back spent points and removes earned ones.</summary>
    public async Task OnCancelledAsync(Order order, CancellationToken ct)
    {
        if (order.PointsUsed <= 0) return;
        var customer = await db.Users.FirstAsync(x => x.Id == order.CustomerId, ct);
        AddPoints(customer, order.PointsUsed, $"رجوع نقاط الطلب الملغي {order.OrderNumber}", order.Id);
    }

    public async Task<string> EnsureReferralCodeAsync(User user, CancellationToken ct)
    {
        if (!string.IsNullOrEmpty(user.ReferralCode)) return user.ReferralCode;
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        for (var i = 0; i < 10; i++)
        {
            var code = string.Concat(Enumerable.Range(0, 6).Select(_ => alphabet[RandomNumberGenerator.GetInt32(alphabet.Length)]));
            if (await db.Users.AnyAsync(x => x.ReferralCode == code, ct)) continue;
            user.ReferralCode = code;
            await db.SaveChangesAsync(ct);
            return code;
        }
        throw new InvalidOperationException("Could not allocate a referral code.");
    }

    /// <summary>Links a new account to whoever invited it (silently ignores unknown codes).</summary>
    public async Task ApplyReferralAsync(User newUser, string? code, CancellationToken ct)
    {
        code = code?.Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(code) || newUser.ReferredByUserId is not null) return;
        var referrer = await db.Users.AsNoTracking().Where(x => x.ReferralCode == code && x.Id != newUser.Id).Select(x => (Guid?)x.Id).FirstOrDefaultAsync(ct);
        if (referrer is not null) newUser.ReferredByUserId = referrer;
    }

    /// <summary>Fills SearchText for rows created before search normalization existed.</summary>
    public static async Task BackfillSearchAsync(LammaDbContext db, CancellationToken ct)
    {
        var restaurants = await db.Restaurants.Where(x => x.SearchText == "").ToListAsync(ct);
        var products = await db.Products.Where(x => x.SearchText == "").Take(5000).ToListAsync(ct);
        foreach (var r in restaurants) db.Entry(r).State = EntityState.Modified;
        foreach (var p in products) db.Entry(p).State = EntityState.Modified;
        if (restaurants.Count + products.Count > 0) await db.SaveChangesAsync(ct);
    }
}

public sealed record PlatformSettingsRequest(
    decimal ServiceFeeFixed, decimal ServiceFeePercent, decimal ServiceFeeMax,
    bool SurgeEnabled, decimal SurgeFee, string? SurgeFrom, string? SurgeTo,
    decimal PointsPerPound, decimal PointValue, int MinPointsToRedeem,
    decimal ReferralBonus, decimal ReferralMinOrder, int MaxScheduleDays);

[ApiController]
[Route("api/v1")]
public sealed class PlatformController(LammaDbContext db, PlatformService platform) : ControllerBase
{
    /// <summary>Public fee rules so the checkout can show the exact total before ordering.</summary>
    [HttpGet("platform/checkout-rules")]
    public async Task<IActionResult> CheckoutRules(CancellationToken ct)
    {
        var s = await platform.SettingsAsync(ct);
        return Ok(new
        {
            s.ServiceFeeFixed, s.ServiceFeePercent, s.ServiceFeeMax, surgeFee = PlatformService.SurgeFee(s),
            s.PointValue, s.MinPointsToRedeem, s.MaxScheduleDays, s.ReferralBonus, s.ReferralMinOrder
        });
    }

    [HttpGet("me/rewards")]
    [Authorize]
    public async Task<IActionResult> Rewards(CancellationToken ct)
    {
        var userId = User.GetUserId();
        var user = await db.Users.FirstAsync(x => x.Id == userId, ct);
        var s = await platform.SettingsAsync(ct);
        var code = await platform.EnsureReferralCodeAsync(user, ct);
        var history = await db.PointsTransactions.AsNoTracking().Where(x => x.UserId == userId).OrderByDescending(x => x.CreatedAtUtc).Take(30)
            .Select(x => new { x.Id, x.Points, x.BalanceAfter, x.Reason, x.CreatedAtUtc }).ToListAsync(ct);
        var invited = await db.Users.CountAsync(x => x.ReferredByUserId == userId, ct);
        var rewarded = await db.Users.CountAsync(x => x.ReferredByUserId == userId && x.ReferralRewarded, ct);
        return Ok(new
        {
            points = user.LoyaltyPoints, pointsValue = decimal.Round(user.LoyaltyPoints * s.PointValue, 2), s.PointValue, s.PointsPerPound, s.MinPointsToRedeem,
            referralCode = code, s.ReferralBonus, s.ReferralMinOrder, invited, rewarded, history
        });
    }

    [HttpGet("admin/platform-settings")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Finance)]
    public async Task<IActionResult> Get(CancellationToken ct) => Ok(await platform.SettingsAsync(ct));

    [HttpPut("admin/platform-settings")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Finance)]
    public async Task<IActionResult> Update(PlatformSettingsRequest r, CancellationToken ct)
    {
        if (r.ServiceFeeFixed < 0 || r.ServiceFeeMax < 0 || r.SurgeFee < 0 || r.ReferralBonus < 0 || r.ReferralMinOrder < 0)
            throw ApiException.BadRequest("القيم لازم تكون صفر أو أكبر.");
        if (r.ServiceFeePercent is < 0 or > 0.2m) throw ApiException.BadRequest("نسبة رسوم الخدمة لازم تكون بين 0% و 20%.");
        if (r.PointsPerPound is < 0 or > 10 || r.PointValue is < 0 or > 1 || r.MinPointsToRedeem < 0) throw ApiException.BadRequest("إعدادات النقاط غير منطقية.");
        if (r.MaxScheduleDays is < 0 or > 14) throw ApiException.BadRequest("الجدولة من 0 لـ 14 يوم.");
        if (r.SurgeEnabled && (!string.IsNullOrWhiteSpace(r.SurgeFrom) && !RestaurantRules.TryParseTime(r.SurgeFrom, out _) || !string.IsNullOrWhiteSpace(r.SurgeTo) && !RestaurantRules.TryParseTime(r.SurgeTo, out _)))
            throw ApiException.BadRequest("وقت الذروة غير صحيح.");
        await platform.SettingsAsync(ct);
        var s = await db.PlatformSettings.FirstAsync(ct);
        s.ServiceFeeFixed = r.ServiceFeeFixed; s.ServiceFeePercent = r.ServiceFeePercent; s.ServiceFeeMax = r.ServiceFeeMax;
        s.SurgeEnabled = r.SurgeEnabled; s.SurgeFee = r.SurgeFee; s.SurgeFrom = Text.CleanOrNull(r.SurgeFrom, 5); s.SurgeTo = Text.CleanOrNull(r.SurgeTo, 5);
        s.PointsPerPound = r.PointsPerPound; s.PointValue = r.PointValue; s.MinPointsToRedeem = r.MinPointsToRedeem;
        s.ReferralBonus = r.ReferralBonus; s.ReferralMinOrder = r.ReferralMinOrder; s.MaxScheduleDays = r.MaxScheduleDays;
        await db.SaveChangesAsync(ct);
        platform.Invalidate();
        return Ok(s);
    }
}
