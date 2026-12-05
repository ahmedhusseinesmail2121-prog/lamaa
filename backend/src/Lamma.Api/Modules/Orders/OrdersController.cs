using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Orders;

public sealed record CancelOrderRequest(string? Reason);
public sealed record CreateReviewRequest(int Rating, string? Comment, int? CourierRating = null);

[ApiController]
[Authorize]
[Route("api/v1/orders")]
public sealed class OrdersController(IOrderService orders, OrderWorkflow workflow, LammaDbContext db) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Create(CreateOrderRequest request, CancellationToken ct)
    {
        var order = await orders.CreateAsync(User.GetUserId(), request, ct);
        return Created($"/api/v1/orders/{order.Id}", new { order.Id, order.OrderNumber, order.Status, order.Total, order.PaymentStatus, checkoutUrl = orders.CheckoutUrl });
    }

    [HttpGet("mine")]
    public async Task<IActionResult> Mine([FromQuery] string? scope, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var query = db.Orders.AsNoTracking().Where(x => x.CustomerId == userId);
        if (scope == "active") query = query.Where(x => x.Status != OrderStatuses.Delivered && x.Status != OrderStatuses.Cancelled);
        else if (scope == "past") query = query.Where(x => x.Status == OrderStatuses.Delivered || x.Status == OrderStatuses.Cancelled);
        var rows = await query.OrderByDescending(x => x.CreatedAtUtc).Take(100).Select(x => new
        {
            x.Id, x.OrderNumber, x.Status, x.CreatedAtUtc, x.DeliveredAtUtc, x.Total, x.PaymentMethod, x.PaymentStatus,
            x.EstimatedDeliveryMinutes,
            restaurant = new { x.Restaurant!.Id, x.Restaurant.Name, x.Restaurant.LogoUrl, x.Restaurant.ImageUrl },
            items = x.Items.Select(i => new { i.Id, i.ProductId, i.ProductName, i.Quantity, i.UnitPrice, i.ImageUrl, i.OptionsSummary, i.OptionIds, i.Note }).ToList(), x.ScheduledForUtc,
            hasReview = db.Reviews.Any(r => r.OrderId == x.Id)
        }).ToListAsync(ct);
        return Ok(rows);
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var isAdmin = User.IsInRole(Roles.Admin);
        var order = await db.Orders.AsNoTracking().Where(x => x.Id == id && (isAdmin || x.CustomerId == userId)).Select(x => new
        {
            x.Id, x.OrderNumber, x.Status, x.CreatedAtUtc, x.AcceptedAtUtc, x.DeliveredAtUtc, x.CancelledAtUtc, x.CancellationReason,
            x.DeliveryAddress, x.CustomerPhone, x.Notes, x.DeliveryLatitude, x.DeliveryLongitude,
            x.PaymentMethod, x.PaymentStatus, x.Subtotal, x.DiscountAmount, x.CouponCode, x.DeliveryFee, x.Total,
            x.EstimatedDeliveryMinutes, x.AssignedAtUtc, x.DeliveryCode, x.TipAmount, x.ServiceFee, x.ScheduledForUtc,
            restaurant = new { x.Restaurant!.Id, x.Restaurant.Name, x.Restaurant.LogoUrl, x.Restaurant.ImageUrl, x.Restaurant.Phone, x.Restaurant.Latitude, x.Restaurant.Longitude },
            courier = x.AssignedCourier == null || x.CourierAssignmentStatus == "Pending" ? null : new { x.AssignedCourier.FullName, x.AssignedCourier.PhoneNumber },
            x.PointsUsed, x.PointsDiscount, x.PointsEarned, hasCourier = x.AssignedCourierId != null,
            items = x.Items.Select(i => new { i.Id, i.ProductId, i.ProductName, i.ImageUrl, i.UnitPrice, i.Quantity, i.OptionsSummary, i.OptionIds, i.Note }).ToList(),
            issues = db.OrderIssues.Where(o => o.OrderId == x.Id).OrderByDescending(o => o.CreatedAtUtc)
                .Select(o => new { o.Id, o.Type, o.Description, o.Status, o.RefundAmount, o.ResolutionNote, o.CreatedAtUtc }).ToList(),
            history = x.StatusHistory.OrderBy(h => h.CreatedAtUtc).Select(h => new { h.Status, h.Note, h.CreatedAtUtc }).ToList(),
            review = db.Reviews.Where(r => r.OrderId == x.Id).Select(r => new { r.Rating, r.Comment, r.RestaurantReply, r.CourierRating, r.CreatedAtUtc }).FirstOrDefault()
        }).FirstOrDefaultAsync(ct);
        if (order is null) return NotFound(new { message = "الطلب غير موجود." });
        return Ok(new { order, canCancel = order.Status is OrderStatuses.Pending or OrderStatuses.AwaitingPayment, canReview = order.Status == OrderStatuses.Delivered && order.review is null,
            canReport = order.Status == OrderStatuses.Delivered && order.DeliveredAtUtc > DateTime.UtcNow.AddHours(-48) && order.issues.All(i => i.Status != "Open") });
    }

    [HttpPost("{id:guid}/cancel")]
    public async Task<IActionResult> Cancel(Guid id, CancelOrderRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var order = await db.Orders.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.CustomerId == userId, ct)
            ?? throw ApiException.NotFound("الطلب غير موجود.");
        if (order.Status is not (OrderStatuses.Pending or OrderStatuses.AwaitingPayment))
            throw ApiException.Conflict("المحل بدأ في طلبك بالفعل، ومينفعش يتلغي دلوقتي. تواصل مع الدعم لو محتاج مساعدة.");
        await workflow.ChangeStatusAsync(id, OrderStatuses.Cancelled, userId, Text.CleanOrNull(request.Reason) ?? "ألغاه العميل", ct);
        return Ok(new { id, status = OrderStatuses.Cancelled });
    }

    [HttpPost("{id:guid}/review")]
    public async Task<IActionResult> Review(Guid id, CreateReviewRequest request, CancellationToken ct)
    {
        if (request.Rating is < 1 or > 5) throw ApiException.BadRequest("التقييم يجب أن يكون من 1 إلى 5 نجوم.");
        var userId = User.GetUserId();
        var order = await db.Orders.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.CustomerId == userId, ct)
            ?? throw ApiException.NotFound("الطلب غير موجود.");
        if (order.Status != OrderStatuses.Delivered) throw ApiException.Conflict("تقدر تقيّم الطلب بعد توصيله.");
        if (await db.Reviews.AnyAsync(x => x.OrderId == id, ct)) throw ApiException.Conflict("قيّمت الطلب ده قبل كده.");

        if (request.CourierRating is < 1 or > 5) throw ApiException.BadRequest("تقييم المندوب من 1 لـ 5.");
        var courierRating = order.AssignedCourierId.HasValue ? request.CourierRating : null;
        db.Reviews.Add(new Review
        {
            OrderId = id, RestaurantId = order.RestaurantId, CustomerId = userId, Rating = request.Rating, Comment = Text.CleanOrNull(request.Comment, 1000),
            CourierId = courierRating.HasValue ? order.AssignedCourierId : null, CourierRating = courierRating
        });
        await db.SaveChangesAsync(ct);
        if (courierRating.HasValue)
        {
            var courierId = order.AssignedCourierId!.Value;
            var cs = await db.Reviews.Where(x => x.CourierId == courierId && x.CourierRating != null)
                .GroupBy(_ => 1).Select(g => new { Avg = g.Average(x => (decimal)x.CourierRating!.Value), Count = g.Count() }).FirstAsync(ct);
            await db.Users.Where(x => x.Id == courierId).ExecuteUpdateAsync(s => s
                .SetProperty(x => x.CourierRating, decimal.Round(cs.Avg, 2)).SetProperty(x => x.CourierRatingCount, cs.Count), ct);
        }

        var stats = await db.Reviews.Where(x => x.RestaurantId == order.RestaurantId)
            .GroupBy(_ => 1).Select(g => new { Avg = g.Average(x => (decimal)x.Rating), Count = g.Count() }).FirstAsync(ct);
        await db.Restaurants.Where(x => x.Id == order.RestaurantId).ExecuteUpdateAsync(s => s
            .SetProperty(x => x.Rating, decimal.Round(stats.Avg, 2))
            .SetProperty(x => x.RatingCount, stats.Count), ct);
        return Ok(new { message = "شكرًا على تقييمك!" });
    }
}
