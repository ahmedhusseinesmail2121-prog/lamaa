using System.Data;
using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Notifications;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Finance;

public sealed record HandoverAsk(decimal Amount, Guid? RestaurantId = null);

/// <summary>Balances behind cash handovers.</summary>
public static class CashLedger
{
    public const string Pending = "Pending";
    public const string Confirmed = "Confirmed";
    public const string Rejected = "Rejected";

    /// <summary>Cash the courier still holds: collected on delivery minus confirmed handovers.</summary>
    public static async Task<decimal> CourierBalanceAsync(LammaDbContext db, Guid courierId, CancellationToken ct)
    {
        var collected = await db.Orders.Where(o => o.AssignedCourierId == courierId && o.Status == OrderStatuses.Delivered && o.PaymentMethod == "CashOnDelivery").SumAsync(o => (decimal?)o.Total, ct) ?? 0;
        var handed = await db.CashHandovers.Where(h => h.CourierId == courierId && h.Status == Confirmed).SumAsync(h => (decimal?)h.Amount, ct) ?? 0;
        return collected - handed;
    }

    public static async Task<decimal> RestaurantCashAsync(LammaDbContext db, Guid restaurantId, CancellationToken ct) =>
        await db.CashHandovers.Where(h => h.RestaurantId == restaurantId && h.Status == Confirmed).SumAsync(h => (decimal?)h.Amount, ct) ?? 0;

    /// <summary>What the platform still owes the store: payouts minus transfers minus cash taken from couriers.</summary>
    public static async Task<decimal> RestaurantDueAsync(LammaDbContext db, Guid restaurantId, CancellationToken ct)
    {
        var payout = await db.Orders.Where(x => x.RestaurantId == restaurantId && x.Status == OrderStatuses.Delivered).SumAsync(x => (decimal?)x.RestaurantPayoutAmount, ct) ?? 0;
        var paid = await db.FinancialSettlements.Where(x => x.RestaurantId == restaurantId && x.SettlementType == "Restaurant" && x.Status == "Paid").SumAsync(x => (decimal?)x.Amount, ct) ?? 0;
        return payout - paid - await RestaurantCashAsync(db, restaurantId, ct);
    }
}

/// <summary>
/// Two-step cash handover: the courier says "I'm handing over X" to the platform or to a store, and the receiver confirms with one tap.
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1")]
public sealed class CashController(LammaDbContext db, NotificationService notifications) : ControllerBase
{
    // ---------------- Courier ----------------

    [HttpGet("delivery/me/cash")]
    [Authorize(Roles = Roles.Courier)]
    public async Task<IActionResult> Mine(CancellationToken ct)
    {
        var courierId = User.GetUserId();
        var balance = await CashLedger.CourierBalanceAsync(db, courierId, ct);
        var mine = db.CashHandovers.AsNoTracking().Where(h => h.CourierId == courierId);
        var pending = await mine.Where(h => h.Status == CashLedger.Pending).SumAsync(h => (decimal?)h.Amount, ct) ?? 0;
        var available = Math.Max(0, balance - pending);
        var recipients = new List<object> { new { restaurantId = (Guid?)null, name = "إدارة لَمّة", max = available } };
        var stores = await db.Orders.AsNoTracking()
            .Where(o => o.AssignedCourierId == courierId && o.Status == OrderStatuses.Delivered && o.PaymentMethod == "CashOnDelivery")
            .Select(o => new { o.RestaurantId, o.Restaurant!.Name }).Distinct().Take(50).ToListAsync(ct);
        foreach (var s in stores)
        {
            var room = await CashLedger.RestaurantDueAsync(db, s.RestaurantId, ct) - await PendingToStoreAsync(s.RestaurantId, ct);
            var max = Math.Min(available, room);
            if (max > 0) recipients.Add(new { restaurantId = (Guid?)s.RestaurantId, name = s.Name, max });
        }
        var history = await mine.OrderByDescending(h => h.CreatedAtUtc).Take(20)
            .Select(h => new { h.Id, h.Amount, h.Status, h.CreatedAtUtc, h.ConfirmedAtUtc, recipient = db.Restaurants.Where(r => r.Id == h.RestaurantId).Select(r => r.Name).FirstOrDefault() ?? "إدارة لَمّة" })
            .ToListAsync(ct);
        return Ok(new { balance, pending, available, recipients, history });
    }

    [HttpPost("delivery/me/cash-handovers")]
    [Authorize(Roles = Roles.Courier)]
    public async Task<IActionResult> Ask(HandoverAsk request, CancellationToken ct)
    {
        var courierId = User.GetUserId();
        var amount = decimal.Round(request.Amount, 2);
        if (amount <= 0) throw ApiException.BadRequest("المبلغ غير صحيح.");
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var pending = await db.CashHandovers.Where(h => h.CourierId == courierId && h.Status == CashLedger.Pending).SumAsync(h => (decimal?)h.Amount, ct) ?? 0;
        var available = await CashLedger.CourierBalanceAsync(db, courierId, ct) - pending;
        if (amount > available) throw ApiException.BadRequest($"المتاح للتسليم {Math.Max(0, available):0.00} جنيه بس.");
        if (request.RestaurantId is Guid rid)
        {
            if (!await db.Orders.AnyAsync(o => o.AssignedCourierId == courierId && o.RestaurantId == rid && o.Status == OrderStatuses.Delivered && o.PaymentMethod == "CashOnDelivery", ct))
                throw ApiException.BadRequest("مفيش طلبات كاش منك للمطعم ده.");
            var room = await CashLedger.RestaurantDueAsync(db, rid, ct) - await PendingToStoreAsync(rid, ct);
            if (amount > room) throw ApiException.BadRequest($"المطعم ليه {Math.Max(0, room):0.00} جنيه بس. سلّم الباقي للإدارة.");
        }
        var handover = new CashHandover { CourierId = courierId, RestaurantId = request.RestaurantId, Amount = amount, Status = CashLedger.Pending };
        db.CashHandovers.Add(handover);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        var name = await db.Users.Where(u => u.Id == courierId).Select(u => u.FullName).FirstAsync(ct);
        var receivers = request.RestaurantId is Guid store
            ? await db.Restaurants.Where(r => r.Id == store && r.OwnerUserId != null).Select(r => r.OwnerUserId!.Value).ToListAsync(ct)
            : await db.Users.Where(u => u.Role == Roles.Admin && u.IsActive && (u.AdminPermissions == null || u.AdminPermissions == "" || u.AdminPermissions.Contains(Permissions.Finance))).Select(u => u.Id).ToListAsync(ct);
        foreach (var receiver in receivers)
            await notifications.CreateAsync(receiver, "مندوب بيسلّم كاش", $"{name} بيسلّم {amount:0.00} جنيه. أكّد لما تستلم.", "Delivery", request.RestaurantId is null ? "/admin/cash" : "/restaurant/finance", handover.Id, ct);
        return Ok(new { handover.Id, handover.Status });
    }

    [HttpDelete("delivery/me/cash-handovers/{id:guid}")]
    [Authorize(Roles = Roles.Courier)]
    public async Task<IActionResult> Cancel(Guid id, CancellationToken ct)
    {
        var courierId = User.GetUserId();
        var deleted = await db.CashHandovers.Where(h => h.Id == id && h.CourierId == courierId && h.Status == CashLedger.Pending).ExecuteDeleteAsync(ct);
        return deleted == 0 ? throw ApiException.Conflict("الطلب ده اتأكد أو اترفض خلاص.") : NoContent();
    }

    // ---------------- Platform ----------------

    [HttpGet("delivery/cash-handovers/pending")]
    [Authorize(Roles = Roles.Admin), RequirePermission(Permissions.Finance)]
    public async Task<IActionResult> PlatformPending(CancellationToken ct) => Ok(await PendingList(null, ct));

    [HttpPost("delivery/cash-handovers/{id:guid}/confirm")]
    [Authorize(Roles = Roles.Admin), RequirePermission(Permissions.Finance)]
    public Task<IActionResult> PlatformConfirm(Guid id, CancellationToken ct) => Decide(id, null, true, ct);

    [HttpPost("delivery/cash-handovers/{id:guid}/reject")]
    [Authorize(Roles = Roles.Admin), RequirePermission(Permissions.Finance)]
    public Task<IActionResult> PlatformReject(Guid id, CancellationToken ct) => Decide(id, null, false, ct);

    // ---------------- Store owner ----------------

    [HttpGet("management/restaurants/{restaurantId:guid}/cash-handovers")]
    [Authorize(Roles = $"{Roles.Restaurant},{Roles.Admin}"), RequirePermission(Permissions.Finance)]
    public async Task<IActionResult> StorePending(Guid restaurantId, CancellationToken ct)
    {
        await RequireOwner(restaurantId, ct);
        return Ok(await PendingList(restaurantId, ct));
    }

    [HttpPost("management/restaurants/{restaurantId:guid}/cash-handovers/{id:guid}/confirm")]
    [Authorize(Roles = $"{Roles.Restaurant},{Roles.Admin}"), RequirePermission(Permissions.Finance)]
    public async Task<IActionResult> StoreConfirm(Guid restaurantId, Guid id, CancellationToken ct)
    {
        await RequireOwner(restaurantId, ct);
        return await Decide(id, restaurantId, true, ct);
    }

    [HttpPost("management/restaurants/{restaurantId:guid}/cash-handovers/{id:guid}/reject")]
    [Authorize(Roles = $"{Roles.Restaurant},{Roles.Admin}"), RequirePermission(Permissions.Finance)]
    public async Task<IActionResult> StoreReject(Guid restaurantId, Guid id, CancellationToken ct)
    {
        await RequireOwner(restaurantId, ct);
        return await Decide(id, restaurantId, false, ct);
    }

    // ---------------- Shared ----------------

    private async Task RequireOwner(Guid restaurantId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var isAdmin = User.IsInRole(Roles.Admin);
        if (!await db.Restaurants.AnyAsync(r => r.Id == restaurantId && (isAdmin || r.OwnerUserId == userId), ct))
            throw ApiException.Forbidden("الصفحة دي لصاحب المطعم بس.");
    }

    private async Task<decimal> PendingToStoreAsync(Guid restaurantId, CancellationToken ct) =>
        await db.CashHandovers.Where(h => h.RestaurantId == restaurantId && h.Status == CashLedger.Pending).SumAsync(h => (decimal?)h.Amount, ct) ?? 0;

    private async Task<object> PendingList(Guid? restaurantId, CancellationToken ct) => await db.CashHandovers.AsNoTracking()
        .Where(h => h.RestaurantId == restaurantId && h.Status == CashLedger.Pending).OrderBy(h => h.CreatedAtUtc).Take(100)
        .Select(h => new { h.Id, h.Amount, h.CreatedAtUtc, courier = h.Courier!.FullName, phone = h.Courier.PhoneNumber })
        .ToListAsync(ct);

    private async Task<IActionResult> Decide(Guid id, Guid? restaurantId, bool accept, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var handover = await db.CashHandovers.FirstOrDefaultAsync(h => h.Id == id && h.RestaurantId == restaurantId, ct)
            ?? throw ApiException.NotFound("طلب التسليم غير موجود.");
        if (handover.Status != CashLedger.Pending) throw ApiException.Conflict("الطلب ده اتأكد أو اترفض خلاص.");
        if (accept)
        {
            if (handover.Amount > await CashLedger.CourierBalanceAsync(db, handover.CourierId, ct))
                throw ApiException.Conflict("المبلغ أكبر من اللي مع المندوب دلوقتي. ارفضه وخليه يبعت طلب جديد.");
            if (restaurantId is Guid rid && handover.Amount > await CashLedger.RestaurantDueAsync(db, rid, ct))
                throw ApiException.Conflict("المبلغ أكبر من المستحق للمطعم. ارفضه وخليه يبعت طلب جديد.");
        }
        handover.Status = accept ? CashLedger.Confirmed : CashLedger.Rejected;
        handover.ReceivedByUserId = User.GetUserId();
        handover.ConfirmedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        await notifications.CreateAsync(handover.CourierId, accept ? "اتأكد تسليم الكاش" : "اترفض تسليم الكاش",
            accept ? $"تم استلام {handover.Amount:0.00} جنيه منك." : $"طلب تسليم {handover.Amount:0.00} جنيه اترفض. راجع المبلغ.", "Delivery", "/courier", handover.Id, ct);
        return Ok(new { handover.Id, handover.Status });
    }
}
