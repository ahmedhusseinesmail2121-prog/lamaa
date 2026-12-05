using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Orders;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Management;

public sealed record ChangeOrderStatusRequest(string Status, string? Note = null);

[ApiController]
[Authorize(Roles = $"{Roles.Admin},{Roles.Restaurant}")]
[Route("api/v1/management/orders")]
[RequirePermission(Permissions.Orders)]
public sealed class OrderManagementController(LammaDbContext db, OrderWorkflow workflow) : ControllerBase
{
    private static readonly string[] RestaurantAllowed = [OrderStatuses.Accepted, OrderStatuses.Preparing, OrderStatuses.ReadyForPickup, OrderStatuses.Cancelled];

    [HttpGet]
    public async Task<IActionResult> GetOrders([FromQuery] string? status, [FromQuery] Guid? restaurantId, [FromQuery] string? q,
        [FromQuery] string? scope, [FromQuery] int take = 200, [FromQuery] int skip = 0, CancellationToken ct = default)
    {
        var userId = User.GetUserId();
        var query = db.Orders.AsNoTracking().AsQueryable();
        if (!User.IsInRole(Roles.Admin)) query = query.Where(x => x.Restaurant!.OwnerUserId == userId || x.Restaurant.Members.Any(m => m.UserId == userId)).Where(OrderStatuses.VisibleToRestaurant);
        if (restaurantId.HasValue) query = query.Where(x => x.RestaurantId == restaurantId);
        if (!string.IsNullOrWhiteSpace(status)) query = query.Where(x => x.Status == status);
        if (scope == "open") query = query.Where(x => x.Status != OrderStatuses.Delivered && x.Status != OrderStatuses.Cancelled);
        if (scope == "today") { var today = DateTime.UtcNow.Date; query = query.Where(x => x.CreatedAtUtc >= today); }
        if (!string.IsNullOrWhiteSpace(q)) { var term = q.Trim(); query = query.Where(x => x.OrderNumber.Contains(term) || x.CustomerPhone.Contains(term) || x.Customer!.FullName.Contains(term)); }
        take = Math.Clamp(take, 1, 500);
        Response.Headers["X-Total-Count"] = (await query.CountAsync(ct)).ToString();

        var rows = await query.OrderByDescending(x => x.CreatedAtUtc).Skip(Math.Max(0, skip)).Take(take).Select(x => new
        {
            x.Id, x.OrderNumber, x.Status, x.CreatedAtUtc, x.AcceptedAtUtc, x.DeliveredAtUtc, x.CancellationReason,
            x.DeliveryAddress, x.CustomerPhone, x.Notes, x.PaymentMethod, x.PaymentStatus,
            x.Subtotal, x.DiscountAmount, x.CouponCode, x.DeliveryFee, x.Total, x.RestaurantPayoutAmount, x.PlatformCommissionAmount,
            x.EstimatedDeliveryMinutes, x.AssignedCourierId, x.AssignedAtUtc, x.RestaurantId,
            customerName = x.Customer!.FullName,
            restaurant = new { x.Restaurant!.Id, x.Restaurant.Name },
            courier = x.AssignedCourier == null ? null : new { x.AssignedCourier.Id, x.AssignedCourier.FullName, x.AssignedCourier.PhoneNumber },
            items = x.Items.Select(i => new { i.ProductName, i.Quantity, i.UnitPrice, i.OptionsSummary, i.Note }).ToList(), x.ScheduledForUtc, x.TipAmount, x.ServiceFee
        }).ToListAsync(ct);
        return Ok(rows);
    }

    [HttpPatch("{orderId:guid}/status")]
    public async Task<IActionResult> ChangeStatus(Guid orderId, ChangeOrderStatusRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var isAdmin = User.IsInRole(Roles.Admin);
        var next = OrderWorkflow.Normalize(request.Status) ?? throw ApiException.BadRequest("حالة الطلب غير معروفة.");
        if (!isAdmin && !RestaurantAllowed.Contains(next))
            throw ApiException.Forbidden("خروج الطلب للتوصيل وتأكيد التسليم يتمان من خلال المندوب.");

        var order = await db.Orders.AsNoTracking().Where(x => x.Id == orderId && (isAdmin || (x.Restaurant!.OwnerUserId == userId || x.Restaurant.Members.Any(m => m.UserId == userId)) && x.Status != OrderStatuses.AwaitingPayment))
            .Select(x => new { x.Id, x.Status }).FirstOrDefaultAsync(ct)
            ?? throw ApiException.NotFound("الطلب غير موجود أو لا تملك صلاحية إدارته.");
        if (!isAdmin && next == OrderStatuses.Cancelled && order.Status == OrderStatuses.ReadyForPickup)
            throw ApiException.Conflict("الطلب جاهز للاستلام. تواصل مع إدارة لَمّة لإلغائه.");
        if (next == OrderStatuses.Cancelled && string.IsNullOrWhiteSpace(request.Note))
            throw ApiException.BadRequest("اكتب سبب الإلغاء عشان يوصل للعميل.");

        await workflow.ChangeStatusAsync(orderId, next, userId, request.Note, ct);
        return Ok(new { id = orderId, status = next });
    }
}
