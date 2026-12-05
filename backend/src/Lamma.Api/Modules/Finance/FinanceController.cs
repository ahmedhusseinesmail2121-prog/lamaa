using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Finance;

public sealed record CreateSettlementRequest(Guid OrderId, string SettlementType, decimal Amount, string? Notes);
public sealed record MarkSettlementPaidRequest(string? PaymentReference, string? Notes);

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/finance")]
[RequirePermission(Permissions.Finance)]
public sealed class FinanceController(LammaDbContext db) : ControllerBase
{
    [HttpGet("overview")]
    public async Task<IActionResult> Overview(DateTime? fromUtc, DateTime? toUtc, CancellationToken ct)
    {
        var from = fromUtc ?? DateTime.UtcNow.Date.AddDays(-29);
        var to = toUtc ?? DateTime.UtcNow;
        if (from > to) return BadRequest(new { message = "تاريخ البداية يجب أن يسبق تاريخ النهاية" });

        var delivered = db.Orders.AsNoTracking().Where(x => x.Status == "Delivered" && x.DeliveredAtUtc >= from && x.DeliveredAtUtc <= to);
        var orderCount = await delivered.CountAsync(ct);
        var subtotal = await delivered.SumAsync(x => (decimal?)x.Subtotal, ct) ?? 0m;
        var deliveryRevenue = await delivered.SumAsync(x => (decimal?)x.DeliveryRevenue, ct) ?? 0m;
        var commission = await delivered.SumAsync(x => (decimal?)x.PlatformCommissionAmount, ct) ?? 0m;
        var restaurantPayouts = await delivered.SumAsync(x => (decimal?)x.RestaurantPayoutAmount, ct) ?? 0m;
        var pendingRestaurant = await db.FinancialSettlements.AsNoTracking()
            .Where(x => x.SettlementType == "Restaurant" && x.Status == "Pending" && x.Order!.DeliveredAtUtc >= from && x.Order.DeliveredAtUtc <= to)
            .SumAsync(x => (decimal?)x.Amount, ct) ?? 0m;
        var paidSettlements = await db.FinancialSettlements.AsNoTracking()
            .Where(x => x.Status == "Paid" && x.PaidAtUtc >= from && x.PaidAtUtc <= to)
            .SumAsync(x => (decimal?)x.Amount, ct) ?? 0m;

        return Ok(new
        {
            period = new { fromUtc = from, toUtc = to }, orderCount,
            grossProductSales = subtotal,
            platformCommission = commission,
            deliveryRevenue,
            platformGrossRevenue = commission + deliveryRevenue,
            restaurantPayouts,
            pendingRestaurantSettlements = pendingRestaurant,
            paidSettlements
        });
    }

    [HttpGet("settlements")]
    public async Task<IActionResult> Settlements(string? status, string? type, CancellationToken ct)
    {
        var query = db.FinancialSettlements.AsNoTracking()
            .Include(x => x.Order)
            .Include(x => x.Restaurant)
            .Include(x => x.BeneficiaryUser)
            .AsQueryable();
        if (!string.IsNullOrWhiteSpace(status)) query = query.Where(x => x.Status == status);
        if (!string.IsNullOrWhiteSpace(type)) query = query.Where(x => x.SettlementType == type);
        var rows = await query.OrderByDescending(x => x.CreatedAtUtc).Take(500)
            .Select(x => new
            {
                x.Id, x.OrderId, orderNumber = x.Order!.OrderNumber,
                x.SettlementType, beneficiary = x.Restaurant != null ? x.Restaurant.Name : x.BeneficiaryUser!.FullName,
                x.Amount, x.Status, x.PaidAtUtc, x.PaymentReference, x.Notes, x.CreatedAtUtc
            }).ToListAsync(ct);
        return Ok(rows);
    }

    [HttpPost("settlements")]
    public async Task<IActionResult> CreateSettlement(CreateSettlementRequest request, CancellationToken ct)
    {
        var type = request.SettlementType?.Trim();
        if (type is not ("Restaurant" or "Courier")) return BadRequest(new { message = "نوع التسوية يجب أن يكون Restaurant أو Courier" });
        if (request.Amount <= 0) return BadRequest(new { message = "قيمة التسوية يجب أن تكون أكبر من صفر" });
        var order = await db.Orders.Include(x => x.Restaurant).FirstOrDefaultAsync(x => x.Id == request.OrderId, ct);
        if (order is null) return NotFound(new { message = "الطلب غير موجود" });
        if (order.Status != "Delivered") return Conflict(new { message = "لا يمكن إنشاء مستحقات قبل تسليم الطلب" });
        if (await db.FinancialSettlements.AnyAsync(x => x.OrderId == order.Id && x.SettlementType == type, ct))
            return Conflict(new { message = "تم إنشاء تسوية من هذا النوع لهذا الطلب من قبل" });

        var roundedAmount = decimal.Round(request.Amount, 2);
        if (type == "Restaurant" && roundedAmount != order.RestaurantPayoutAmount)
            return BadRequest(new { message = $"مستحق المطعم لهذا الطلب هو {order.RestaurantPayoutAmount:0.00} جنيه حسب حساب الطلب" });

        // Cash the store already took from couriers counts as paid: never owe it twice.
        if (type == "Restaurant")
        {
            var due = await CashLedger.RestaurantDueAsync(db, order.RestaurantId, ct);
            var queued = await db.FinancialSettlements.Where(x => x.RestaurantId == order.RestaurantId && x.SettlementType == "Restaurant" && x.Status == "Pending").SumAsync(x => (decimal?)x.Amount, ct) ?? 0;
            if (roundedAmount > due - queued) return Conflict(new { message = $"المتبقي للمطعم {Math.Max(0, due - queued):0.00} جنيه بس (الباقي اتحوّل أو استلمه كاش من المندوبين)." });
        }

        var settlement = new FinancialSettlement
        {
            OrderId = order.Id, SettlementType = type, Amount = roundedAmount,
            RestaurantId = type == "Restaurant" ? order.RestaurantId : null,
            BeneficiaryUserId = type == "Courier" ? order.AssignedCourierId : null,
            Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim()
        };
        if (type == "Courier" && settlement.BeneficiaryUserId is null)
            return Conflict(new { message = "الطلب ليس مسندًا إلى مندوب" });
        db.FinancialSettlements.Add(settlement);
        await db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(Settlements), new { }, new { settlement.Id, settlement.OrderId, settlement.SettlementType, settlement.Amount, settlement.Status });
    }

    [HttpPatch("settlements/{id:guid}/pay")]
    public async Task<IActionResult> MarkPaid(Guid id, MarkSettlementPaidRequest request, CancellationToken ct)
    {
        var settlement = await db.FinancialSettlements.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (settlement is null) return NotFound(new { message = "التسوية غير موجودة" });
        if (settlement.Status == "Paid") return Conflict(new { message = "تم تسجيل هذه التسوية كمدفوعة بالفعل" });
        settlement.Status = "Paid";
        settlement.PaidAtUtc = DateTime.UtcNow;
        settlement.PaymentReference = string.IsNullOrWhiteSpace(request.PaymentReference) ? null : request.PaymentReference.Trim();
        if (!string.IsNullOrWhiteSpace(request.Notes)) settlement.Notes = request.Notes.Trim();
        await db.SaveChangesAsync(ct);
        return Ok(new { settlement.Id, settlement.Status, settlement.PaidAtUtc, settlement.PaymentReference });
    }
}
