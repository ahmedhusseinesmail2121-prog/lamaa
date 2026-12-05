using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Delivery.Hubs;
using Lamma.Api.Modules.Notifications;
using Lamma.Api.Modules.Orders;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Lamma.Api.Modules.Delivery;

public sealed record CreateCourierRequest(string FullName, string Email, string Password, string? Phone);
public sealed record AssignCourierRequest(Guid CourierId);
public sealed record CourierStatusRequest(string Status, string? DeliveryCode = null);
public sealed record CashHandoverRequest(decimal Amount, string? Notes);
public sealed record CourierLocationRequest(Guid OrderId, decimal Latitude, decimal Longitude, decimal? AccuracyMeters);
public sealed record ShiftRequest(bool IsOnShift);

[ApiController]
[Route("api/v1/delivery")]
public sealed class DeliveryController(LammaDbContext db, IHubContext<TrackingHub> trackingHub, NotificationService notifications, OrderWorkflow workflow, DispatchService dispatch, IOptions<OperationsOptions> operations) : ControllerBase
{
    // ---------------- Admin: couriers & dispatch ----------------

    [HttpPost("couriers")]
    [Authorize(Roles = Roles.Admin), RequirePermission(Permissions.Users)]
    public async Task<IActionResult> CreateCourier(CreateCourierRequest request, CancellationToken ct)
    {
        var name = Text.Clean(request.FullName, 120);
        var email = Text.Clean(request.Email, 256).ToLowerInvariant();
        if (name.Length < 2 || !email.Contains('@')) throw ApiException.BadRequest("الاسم والبريد الإلكتروني مطلوبان.");
        if (string.IsNullOrEmpty(request.Password) || request.Password.Length < 10) throw ApiException.BadRequest("كلمة المرور 10 أحرف على الأقل.");
        var phone = Text.Clean(request.Phone, 30);
        if (phone.Length > 0 && !Text.LooksLikeEgyptianMobile(phone)) throw ApiException.BadRequest("رقم الموبايل غير صحيح.");
        if (await db.Users.AnyAsync(x => x.Email == email, ct)) throw ApiException.Conflict("البريد الإلكتروني مستخدم بالفعل.");
        var courier = new User { FullName = name, Email = email, PhoneNumber = phone, Role = Roles.Courier };
        courier.PasswordHash = new PasswordHasher<User>().HashPassword(courier, request.Password);
        db.Users.Add(courier);
        await db.SaveChangesAsync(ct);
        return Created($"/api/v1/delivery/couriers/{courier.Id}", new { courier.Id, courier.FullName, courier.Email, courier.Role });
    }

    [HttpGet("couriers")]
    [Authorize(Roles = Roles.Admin), RequirePermission(Permissions.Orders)]
    public async Task<IActionResult> Couriers(CancellationToken ct)
    {
        var today = DateTime.UtcNow.Date;
        var rows = await db.Users.AsNoTracking().Where(x => x.Role == Roles.Courier && x.IsActive)
            .OrderByDescending(x => x.IsOnShift).ThenBy(x => x.FullName)
            .Select(x => new
            {
                x.Id, x.FullName, x.Email, x.PhoneNumber, x.IsOnShift,
                activeOrders = db.Orders.Count(o => o.AssignedCourierId == x.Id && o.Status != OrderStatuses.Delivered && o.Status != OrderStatuses.Cancelled),
                deliveredToday = db.Orders.Count(o => o.AssignedCourierId == x.Id && o.Status == OrderStatuses.Delivered && o.DeliveredAtUtc >= today),
                lastLocationAtUtc = db.CourierLocations.Where(l => l.CourierId == x.Id).Max(l => (DateTime?)l.CreatedAtUtc)
            }).ToListAsync(ct);
        return Ok(rows);
    }

    [HttpPost("orders/{orderId:guid}/assign")]
    [Authorize(Roles = Roles.Admin), RequirePermission(Permissions.Orders)]
    public async Task<IActionResult> Assign(Guid orderId, AssignCourierRequest request, CancellationToken ct)
    {
        var courier = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == request.CourierId && x.Role == Roles.Courier && x.IsActive, ct)
            ?? throw ApiException.BadRequest("حساب المندوب غير موجود أو غير نشط.");
        var order = await db.Orders.FirstOrDefaultAsync(x => x.Id == orderId, ct) ?? throw ApiException.NotFound("الطلب غير موجود.");
        await dispatch.AssignAsync(order, courier, requireAcceptance: false, User.GetUserId(), ct);
        return Ok(new { order.Id, order.OrderNumber, order.AssignedCourierId, order.AssignedAtUtc, courierName = courier.FullName });
    }

    /// <summary>Least busy on-shift courier, then nearest to the restaurant by last recent location.</summary>
    [HttpPost("orders/{orderId:guid}/auto-assign")]
    [Authorize(Roles = Roles.Admin), RequirePermission(Permissions.Orders)]
    public async Task<IActionResult> AutoAssign(Guid orderId, CancellationToken ct)
    {
        var order = await db.Orders.Include(x => x.Restaurant).FirstOrDefaultAsync(x => x.Id == orderId, ct) ?? throw ApiException.NotFound("الطلب غير موجود.");
        if (!DispatchService.AssignableStatuses.Contains(order.Status)) throw ApiException.Conflict("يمكن تعيين مندوب للطلب بعد قبوله وقبل خروجه للتوصيل.");
        var pick = await dispatch.ChooseCourierAsync(order, ct) ?? throw ApiException.Conflict("مفيش مندوبين متاحين في الوردية دلوقتي.");
        await dispatch.AssignAsync(order, pick.Courier, requireAcceptance: false, User.GetUserId(), ct);
        return Ok(new
        {
            order.Id, order.OrderNumber, order.AssignedCourierId, courierName = pick.Courier.FullName, activeAssignments = pick.ActiveAssignments,
            distanceKm = pick.DistanceKm, strategy = pick.DistanceKm.HasValue ? "LeastBusyThenNearestRecentLocation" : "LeastActiveOrders"
        });
    }

    // ---------------- Admin: courier cash ----------------

    /// <summary>Cash each courier collected from cash-on-delivery orders vs. what they handed over.</summary>
    [HttpGet("cash")]
    [Authorize(Roles = Roles.Admin), RequirePermission(Permissions.Finance)]
    public async Task<IActionResult> Cash(CancellationToken ct)
    {
        var rows = await db.Users.AsNoTracking().Where(x => x.Role == Roles.Courier).OrderBy(x => x.FullName).Select(x => new
        {
            x.Id, x.FullName, x.PhoneNumber, x.IsActive,
            collected = db.Orders.Where(o => o.AssignedCourierId == x.Id && o.Status == OrderStatuses.Delivered && o.PaymentMethod == "CashOnDelivery").Sum(o => (decimal?)o.Total) ?? 0,
            handedOver = db.CashHandovers.Where(h => h.CourierId == x.Id && h.Status == "Confirmed").Sum(h => (decimal?)h.Amount) ?? 0,
            earned = db.Orders.Where(o => o.AssignedCourierId == x.Id && o.Status == OrderStatuses.Delivered).Sum(o => (decimal?)(o.CourierFee + o.TipAmount)) ?? 0,
            lastHandoverAtUtc = db.CashHandovers.Where(h => h.CourierId == x.Id && h.Status == "Confirmed").Max(h => (DateTime?)h.CreatedAtUtc)
        }).ToListAsync(ct);
        return Ok(rows.Select(r => new { r.Id, r.FullName, r.PhoneNumber, r.IsActive, r.collected, r.handedOver, balance = r.collected - r.handedOver, r.earned, r.lastHandoverAtUtc }));
    }

    [HttpPost("couriers/{courierId:guid}/cash-handovers")]
    [Authorize(Roles = Roles.Admin), RequirePermission(Permissions.Finance)]
    public async Task<IActionResult> RecordHandover(Guid courierId, CashHandoverRequest request, CancellationToken ct)
    {
        if (request.Amount <= 0 || request.Amount > 1_000_000) throw ApiException.BadRequest("المبلغ غير صحيح.");
        if (!await db.Users.AnyAsync(x => x.Id == courierId && x.Role == Roles.Courier, ct)) throw ApiException.NotFound("المندوب غير موجود.");
        db.CashHandovers.Add(new CashHandover { CourierId = courierId, Amount = decimal.Round(request.Amount, 2), ReceivedByUserId = User.GetUserId(), ConfirmedAtUtc = DateTime.UtcNow, Notes = Text.CleanOrNull(request.Notes, 300) });
        await db.SaveChangesAsync(ct);
        await notifications.CreateAsync(courierId, "اتسجّل تسليم كاش", $"الإدارة استلمت منك {request.Amount:0.00} جنيه.", "Delivery", "/courier", null, ct);
        return Ok(new { message = "اتسجل التسليم." });
    }

    [HttpGet("couriers/{courierId:guid}/cash-handovers")]
    [Authorize(Roles = Roles.Admin), RequirePermission(Permissions.Finance)]
    public async Task<IActionResult> Handovers(Guid courierId, CancellationToken ct) => Ok(await db.CashHandovers.AsNoTracking()
        .Where(x => x.CourierId == courierId).OrderByDescending(x => x.CreatedAtUtc).Take(100)
        .Select(x => new { x.Id, x.Amount, x.Notes, x.Status, x.RestaurantId, x.CreatedAtUtc }).ToListAsync(ct));

    // ---------------- Courier app ----------------

    [HttpGet("me")]
    [Authorize(Roles = Roles.Courier)]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        var id = User.GetUserId();
        var today = DateTime.UtcNow.Date;
        var me = await db.Users.AsNoTracking().Where(x => x.Id == id).Select(x => new
        {
            x.FullName, x.IsOnShift,
            activeOrders = db.Orders.Count(o => o.AssignedCourierId == x.Id && o.Status != OrderStatuses.Delivered && o.Status != OrderStatuses.Cancelled),
            deliveredToday = db.Orders.Count(o => o.AssignedCourierId == x.Id && o.Status == OrderStatuses.Delivered && o.DeliveredAtUtc >= today),
            deliveredTotal = db.Orders.Count(o => o.AssignedCourierId == x.Id && o.Status == OrderStatuses.Delivered),
            cashToCollectToday = db.Orders.Where(o => o.AssignedCourierId == x.Id && o.Status == OrderStatuses.Delivered && o.DeliveredAtUtc >= today && o.PaymentMethod == "CashOnDelivery").Sum(o => (decimal?)o.Total) ?? 0,
            earnedToday = db.Orders.Where(o => o.AssignedCourierId == x.Id && o.Status == OrderStatuses.Delivered && o.DeliveredAtUtc >= today).Sum(o => (decimal?)(o.CourierFee + o.TipAmount)) ?? 0,
            earnedTotal = db.Orders.Where(o => o.AssignedCourierId == x.Id && o.Status == OrderStatuses.Delivered).Sum(o => (decimal?)(o.CourierFee + o.TipAmount)) ?? 0,
            cashCollected = db.Orders.Where(o => o.AssignedCourierId == x.Id && o.Status == OrderStatuses.Delivered && o.PaymentMethod == "CashOnDelivery").Sum(o => (decimal?)o.Total) ?? 0,
            cashHandedOver = db.CashHandovers.Where(h => h.CourierId == x.Id && h.Status == "Confirmed").Sum(h => (decimal?)h.Amount) ?? 0
        }).FirstAsync(ct);
        return Ok(new
        {
            me.FullName, me.IsOnShift, me.activeOrders, me.deliveredToday, me.deliveredTotal, me.cashToCollectToday, me.earnedToday, me.earnedTotal,
            cashBalance = me.cashCollected - me.cashHandedOver, requireDeliveryCode = operations.Value.RequireDeliveryCode
        });
    }

    [HttpPatch("me/shift")]
    [Authorize(Roles = Roles.Courier)]
    public async Task<IActionResult> Shift(ShiftRequest request, CancellationToken ct)
    {
        var user = await db.Users.FirstAsync(x => x.Id == User.GetUserId(), ct);
        user.IsOnShift = request.IsOnShift;
        await db.SaveChangesAsync(ct);
        return Ok(new { user.IsOnShift });
    }

    [HttpGet("my-orders")]
    [Authorize(Roles = Roles.Courier)]
    public async Task<IActionResult> MyOrders([FromQuery] string? scope, CancellationToken ct)
    {
        var courierId = User.GetUserId();
        var query = db.Orders.AsNoTracking().Where(x => x.AssignedCourierId == courierId);
        if (scope == "active") query = query.Where(x => x.Status != OrderStatuses.Delivered && x.Status != OrderStatuses.Cancelled);
        if (scope == "history") query = query.Where(x => x.Status == OrderStatuses.Delivered || x.Status == OrderStatuses.Cancelled);
        var orders = await query.OrderByDescending(x => x.CreatedAtUtc).Take(100).Select(x => new
        {
            x.Id, x.OrderNumber, x.Status, x.CreatedAtUtc, x.AssignedAtUtc, x.DeliveredAtUtc, x.DeliveryAddress, x.CustomerPhone, x.Notes,
            x.DeliveryLatitude, x.DeliveryLongitude, x.PaymentMethod, x.PaymentStatus, x.Total, x.TipAmount, x.CourierFee,
            x.CourierAssignmentStatus, x.CourierAssignmentExpiresAtUtc,
            customerName = x.Customer!.FullName,
            restaurant = new { x.Restaurant!.Id, x.Restaurant.Name, x.Restaurant.Address, x.Restaurant.Phone, x.Restaurant.Latitude, x.Restaurant.Longitude },
            items = x.Items.Select(i => new { i.ProductName, i.Quantity, i.OptionsSummary, i.Note }).ToList()
        }).ToListAsync(ct);
        return Ok(orders);
    }

    [HttpPost("orders/{orderId:guid}/accept")]
    [Authorize(Roles = Roles.Courier)]
    public async Task<IActionResult> AcceptAssignment(Guid orderId, CancellationToken ct)
    {
        var courierId = User.GetUserId();
        var order = await db.Orders.FirstOrDefaultAsync(x => x.Id == orderId && x.AssignedCourierId == courierId, ct) ?? throw ApiException.NotFound("الطلب ده مش مُسند ليك.");
        if (order.CourierAssignmentStatus != "Pending") return Ok(new { order.Id, order.CourierAssignmentStatus });
        order.CourierAssignmentStatus = "Accepted";
        order.CourierAssignmentExpiresAtUtc = null;
        await db.SaveChangesAsync(ct);
        var courier = await db.Users.AsNoTracking().FirstAsync(x => x.Id == courierId, ct);
        await notifications.CreateAsync(order.CustomerId, "تم تعيين مندوب لطلبك", $"المندوب {courier.FullName} هيوصل طلبك {order.OrderNumber}.", "Delivery", $"/orders/{order.Id}", order.Id, ct);
        return Ok(new { order.Id, order.CourierAssignmentStatus });
    }

    [HttpPost("orders/{orderId:guid}/decline")]
    [Authorize(Roles = Roles.Courier)]
    public async Task<IActionResult> DeclineAssignment(Guid orderId, CancellationToken ct)
    {
        var courierId = User.GetUserId();
        var order = await db.Orders.FirstOrDefaultAsync(x => x.Id == orderId && x.AssignedCourierId == courierId, ct) ?? throw ApiException.NotFound("الطلب ده مش مُسند ليك.");
        if (order.Status == OrderStatuses.OutForDelivery) throw ApiException.Conflict("مينفعش تعتذر بعد ما استلمت الطلب. كلّم الإدارة.");
        await dispatch.ReleaseAsync(order, "Declined", ct);
        return Ok(new { message = "اعتذرت عن الطلب، وهيتعرض على مندوب تاني." });
    }

    [HttpPatch("orders/{orderId:guid}/status")]
    [Authorize(Roles = Roles.Courier)]
    public async Task<IActionResult> UpdateDeliveryStatus(Guid orderId, CourierStatusRequest request, CancellationToken ct)
    {
        var courierId = User.GetUserId();
        var order = await db.Orders.Include(x => x.Restaurant).FirstOrDefaultAsync(x => x.Id == orderId && x.AssignedCourierId == courierId, ct)
            ?? throw ApiException.NotFound("الطلب غير موجود ضمن طلباتك.");
        if (order.CourierAssignmentStatus == "Pending") throw ApiException.Conflict("اقبل الطلب الأول.");
        var next = OrderWorkflow.Normalize(request.Status);
        var allowed = (order.Status, next) is (OrderStatuses.ReadyForPickup, OrderStatuses.OutForDelivery) or (OrderStatuses.OutForDelivery, OrderStatuses.Delivered);
        if (!allowed)
            throw ApiException.Conflict(order.Status is OrderStatuses.Accepted or OrderStatuses.Preparing
                ? "الطلب لسه بيتحضّر. استنى لحد ما المطعم يعلّمه جاهز."
                : "لا يمكن تنفيذ انتقال الحالة المطلوب.");
        if (next == OrderStatuses.Delivered)
        {
            if (operations.Value.RequireDeliveryCode && (request.DeliveryCode ?? "").Trim() != order.DeliveryCode)
                throw ApiException.BadRequest("كود التسليم غلط. اطلب من العميل الكود اللي ظاهر في صفحة الطلب عنده.");
            order.DeliveryDistanceKm ??= Lamma.Api.Modules.Catalog.DeliveryPricing.DistanceKm(
                order.Restaurant?.Latitude, order.Restaurant?.Longitude, (double?)order.DeliveryLatitude, (double?)order.DeliveryLongitude);
            order.CourierFee = Lamma.Api.Modules.Catalog.DeliveryPricing.CourierPay(order.DeliveryFee);
        }
        await workflow.ChangeStatusAsync(orderId, next!, courierId, null, ct);
        return Ok(new { id = orderId, status = next, courierFee = order.CourierFee });
    }

    [HttpPost("locations")]
    [Authorize(Roles = Roles.Courier)]
    public async Task<IActionResult> UpdateLocation(CourierLocationRequest request, CancellationToken ct)
    {
        if (request.Latitude is < -90 or > 90 || request.Longitude is < -180 or > 180 || request.AccuracyMeters is < 0)
            throw ApiException.BadRequest("إحداثيات الموقع غير صحيحة.");
        var courierId = User.GetUserId();
        var order = await db.Orders.FirstOrDefaultAsync(x => x.Id == request.OrderId && x.AssignedCourierId == courierId && x.Status == OrderStatuses.OutForDelivery, ct)
            ?? throw ApiException.Conflict("يمكن مشاركة الموقع فقط لطلب خرج للتوصيل ومُسند إليك.");
        var recordedAtUtc = DateTime.UtcNow;
        // Keep only the latest point per order to limit stored location history.
        var currentLocation = await db.CourierLocations.FirstOrDefaultAsync(x => x.OrderId == order.Id, ct);
        if (currentLocation is null)
            db.CourierLocations.Add(new CourierLocation { CourierId = courierId, OrderId = order.Id, Latitude = request.Latitude, Longitude = request.Longitude, AccuracyMeters = request.AccuracyMeters, CreatedAtUtc = recordedAtUtc });
        else
        {
            currentLocation.CourierId = courierId; currentLocation.Latitude = request.Latitude; currentLocation.Longitude = request.Longitude;
            currentLocation.AccuracyMeters = request.AccuracyMeters; currentLocation.CreatedAtUtc = recordedAtUtc;
        }
        await db.SaveChangesAsync(ct);
        await trackingHub.Clients.Group(TrackingGroups.ForOrder(order.Id)).SendAsync("CourierLocationUpdated", new
        {
            orderId = order.Id, latitude = request.Latitude, longitude = request.Longitude, accuracyMeters = request.AccuracyMeters, createdAtUtc = recordedAtUtc
        }, ct);
        return Ok(new { message = "تم تحديث موقع المندوب", recordedAtUtc });
    }

    [HttpGet("orders/{orderId:guid}/tracking")]
    [Authorize]
    public async Task<IActionResult> Track(Guid orderId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var isAdmin = User.IsInRole(Roles.Admin);
        var order = await db.Orders.AsNoTracking().Include(x => x.AssignedCourier).Include(x => x.Restaurant)
            .FirstOrDefaultAsync(x => x.Id == orderId && (isAdmin || x.CustomerId == userId || (x.AssignedCourierId == userId && x.CourierAssignmentStatus != "Pending")), ct)
            ?? throw ApiException.NotFound("الطلب غير موجود.");
        var location = await db.CourierLocations.AsNoTracking().Where(x => x.OrderId == orderId)
            .OrderByDescending(x => x.CreatedAtUtc).Select(x => new { x.Latitude, x.Longitude, x.AccuracyMeters, x.CreatedAtUtc }).FirstOrDefaultAsync(ct);
        return Ok(new
        {
            order.Id, order.OrderNumber, order.Status, order.AssignedAtUtc,
            destination = new { latitude = order.DeliveryLatitude, longitude = order.DeliveryLongitude, address = order.DeliveryAddress },
            restaurant = order.Restaurant == null ? null : new { latitude = order.Restaurant.Latitude, longitude = order.Restaurant.Longitude, name = order.Restaurant.Name },
            courier = order.AssignedCourier == null ? null : new { order.AssignedCourier.FullName, order.AssignedCourier.PhoneNumber },
            latestLocation = location,
            locationIsLive = location != null && location.CreatedAtUtc >= DateTime.UtcNow.AddMinutes(-2)
        });
    }
}
