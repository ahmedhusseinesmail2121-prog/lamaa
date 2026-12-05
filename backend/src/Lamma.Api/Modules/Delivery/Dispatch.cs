using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Delivery.Hubs;
using Lamma.Api.Modules.Notifications;
using Lamma.Api.Modules.Orders;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Lamma.Api.Modules.Delivery;

/// <summary>Operations settings (section "Operations" in appsettings).</summary>
public sealed class OperationsOptions
{
    /// <summary>Cancel orders the restaurant hasn't accepted after this many minutes (0 = never).</summary>
    public int AutoCancelPendingAfterMinutes { get; set; } = 10;
    /// <summary>Automatically offer orders to on-shift couriers once the restaurant starts preparing.</summary>
    public bool AutoDispatch { get; set; } = true;
    /// <summary>Minutes a courier has to accept an auto-dispatched order before it moves to the next courier.</summary>
    public int AssignmentAcceptMinutes { get; set; } = 2;
    /// <summary>Courier must enter the customer's 4-digit code to complete delivery.</summary>
    public bool RequireDeliveryCode { get; set; } = true;
    /// <summary>Customer delivery price = base + perKm × straight-line distance (store → customer).</summary>
    public decimal DeliveryBaseFee { get; set; } = 10;
    public decimal DeliveryPerKm { get; set; } = 3;
    /// <summary>Courier earns this share of the delivery price (the platform keeps the rest), with a minimum per delivery.</summary>
    public decimal CourierShare { get; set; } = 0.8m;
    public decimal CourierMinFee { get; set; } = 10;
    /// <summary>How often the background worker runs.</summary>
    public int WorkerIntervalSeconds { get; set; } = 30;
}

public static class Geo
{
    public static double DistanceKm(double lat1, double lon1, double lat2, double lon2)
    {
        const double r = 6371;
        var dLat = (lat2 - lat1) * Math.PI / 180;
        var dLon = (lon2 - lon1) * Math.PI / 180;
        var a = Math.Pow(Math.Sin(dLat / 2), 2) + Math.Cos(lat1 * Math.PI / 180) * Math.Cos(lat2 * Math.PI / 180) * Math.Pow(Math.Sin(dLon / 2), 2);
        return r * 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
    }
}

/// <summary>Chooses and assigns couriers. Used by the admin endpoints and the background worker.</summary>
public sealed class DispatchService(LammaDbContext db, IHubContext<TrackingHub> trackingHub, NotificationService notifications, IOptions<OperationsOptions> options)
{
    public static readonly string[] AssignableStatuses = [OrderStatuses.Accepted, OrderStatuses.Preparing, OrderStatuses.ReadyForPickup];

    public sealed record Pick(User Courier, int ActiveAssignments, double? DistanceKm);

    /// <summary>Least busy on-shift courier, then nearest to the restaurant by last recent location. Skips couriers who declined this order.</summary>
    public async Task<Pick?> ChooseCourierAsync(Order order, CancellationToken ct)
    {
        var declined = await db.OrderCourierRejections.Where(x => x.OrderId == order.Id).Select(x => x.CourierId).ToListAsync(ct);
        var candidates = await db.Users.Where(x => x.Role == Roles.Courier && x.IsActive && x.IsOnShift && !declined.Contains(x.Id))
            .Select(x => new
            {
                User = x,
                Active = db.Orders.Count(o => o.AssignedCourierId == x.Id && o.Status != OrderStatuses.Delivered && o.Status != OrderStatuses.Cancelled)
            }).ToListAsync(ct);
        if (candidates.Count == 0) return null;

        var restaurant = order.Restaurant ?? await db.Restaurants.AsNoTracking().FirstAsync(x => x.Id == order.RestaurantId, ct);
        var ids = candidates.Select(x => x.User.Id).ToList();
        var recent = DateTime.UtcNow.AddMinutes(-5);
        var locations = (await db.CourierLocations.AsNoTracking().Where(x => ids.Contains(x.CourierId) && x.CreatedAtUtc >= recent)
            .GroupBy(x => x.CourierId).Select(g => g.OrderByDescending(x => x.CreatedAtUtc).First()).ToListAsync(ct)).ToDictionary(x => x.CourierId);
        var min = candidates.Min(x => x.Active);
        return candidates.Where(x => x.Active == min).Select(x => new Pick(x.User, x.Active,
                restaurant is { Latitude: not null, Longitude: not null } && locations.TryGetValue(x.User.Id, out var l)
                    ? Geo.DistanceKm((double)restaurant.Latitude!.Value, (double)restaurant.Longitude!.Value, (double)l.Latitude, (double)l.Longitude)
                    : null))
            .OrderBy(x => x.DistanceKm ?? double.MaxValue).ThenBy(x => x.Courier.CreatedAtUtc).First();
    }

    /// <summary>
    /// Assigns a courier. Auto assignments wait for the courier to accept (with a timeout);
    /// manual admin assignments are accepted immediately.
    /// </summary>
    public async Task AssignAsync(Order order, User courier, bool requireAcceptance, Guid? actorId, CancellationToken ct)
    {
        if (!AssignableStatuses.Contains(order.Status)) throw ApiException.Conflict("يمكن تعيين مندوب للطلب بعد قبوله وقبل خروجه للتوصيل.");
        var previous = order.AssignedCourierId;
        order.AssignedCourierId = courier.Id;
        order.AssignedAtUtc = DateTime.UtcNow;
        order.CourierAssignmentStatus = requireAcceptance ? "Pending" : "Accepted";
        order.CourierAssignmentExpiresAtUtc = requireAcceptance ? DateTime.UtcNow.AddMinutes(Math.Max(1, options.Value.AssignmentAcceptMinutes)) : null;
        db.OrderStatusHistory.Add(new OrderStatusHistory { OrderId = order.Id, Status = order.Status, ChangedByUserId = actorId, Note = $"تم تعيين المندوب {courier.FullName}" });
        await db.SaveChangesAsync(ct);

        await trackingHub.Clients.Group(TrackingGroups.ForOrder(order.Id)).SendAsync("OrderAssigned", new
        {
            order.Id, order.OrderNumber, order.AssignedCourierId, order.AssignedAtUtc, courier = new { courier.FullName, courier.PhoneNumber }
        }, ct);
        if (previous != courier.Id)
            await notifications.CreateAsync(courier.Id, requireAcceptance ? "طلب جديد مستنيك 🛵" : "طلب جديد ليك 🛵",
                requireAcceptance ? $"الطلب {order.OrderNumber} مستني موافقتك خلال {options.Value.AssignmentAcceptMinutes} دقيقة." : $"تم إسناد الطلب {order.OrderNumber} إليك.",
                "Delivery", "/courier", order.Id, ct);
        if (!requireAcceptance)
            await notifications.CreateAsync(order.CustomerId, "تم تعيين مندوب لطلبك", $"المندوب {courier.FullName} هيوصل طلبك {order.OrderNumber}.", "Delivery", $"/orders/{order.Id}", order.Id, ct);
    }

    /// <summary>Removes the courier from the order and remembers not to offer it to them again.</summary>
    public async Task ReleaseAsync(Order order, string reason, CancellationToken ct)
    {
        if (order.AssignedCourierId is null) return;
        db.OrderCourierRejections.Add(new OrderCourierRejection { OrderId = order.Id, CourierId = order.AssignedCourierId.Value, Reason = reason });
        db.OrderStatusHistory.Add(new OrderStatusHistory { OrderId = order.Id, Status = order.Status, Note = reason == "Timeout" ? "المندوب مردش على الطلب" : "المندوب اعتذر عن الطلب" });
        order.AssignedCourierId = null;
        order.AssignedAtUtc = null;
        order.CourierAssignmentStatus = null;
        order.CourierAssignmentExpiresAtUtc = null;
        await db.SaveChangesAsync(ct);
    }
}

/// <summary>
/// Background automation (no external job library needed):
/// cancels orders restaurants ignore, expires unanswered courier offers, and auto-dispatches couriers.
/// </summary>
public sealed class OperationsWorker(IServiceScopeFactory scopes, IOptions<OperationsOptions> options, ILogger<OperationsWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Give the app time to finish migrations/seeding on startup.
        try { await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken); } catch (OperationCanceledException) { return; }
        while (!stoppingToken.IsCancellationRequested)
        {
            try { await RunOnceAsync(stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex) { logger.LogError(ex, "Operations worker iteration failed"); }
            try { await Task.Delay(TimeSpan.FromSeconds(Math.Max(10, options.Value.WorkerIntervalSeconds)), stoppingToken); } catch (OperationCanceledException) { break; }
        }
    }

    public async Task RunOnceAsync(CancellationToken ct)
    {
        var o = options.Value;
        var now = DateTime.UtcNow;

        // 1) Auto-cancel orders the restaurant didn't accept in time (scheduled orders count from their prep window).
        if (o.AutoCancelPendingAfterMinutes > 0)
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<LammaDbContext>();
            var cutoff = now.AddMinutes(-o.AutoCancelPendingAfterMinutes);
            var stale = await db.Orders.AsNoTracking()
                .Where(x => x.Status == OrderStatuses.Pending && (x.ScheduledForUtc == null ? x.CreatedAtUtc < cutoff : x.ScheduledForUtc < now.AddMinutes(-o.AutoCancelPendingAfterMinutes)))
                .Select(x => new { x.Id, x.OrderNumber, OwnerId = x.Restaurant!.OwnerUserId }).Take(50).ToListAsync(ct);
            foreach (var order in stale)
            {
                await using var inner = scopes.CreateAsyncScope();
                var workflow = inner.ServiceProvider.GetRequiredService<OrderWorkflow>();
                var notifications = inner.ServiceProvider.GetRequiredService<NotificationService>();
                try
                {
                    await workflow.ChangeStatusAsync(order.Id, OrderStatuses.Cancelled, null, "المطعم مردش على الطلب في الوقت المحدد", ct);
                    if (order.OwnerId.HasValue)
                        await notifications.CreateAsync(order.OwnerId.Value, "طلب اتلغى تلقائيًا", $"الطلب {order.OrderNumber} اتلغى لأنه متقبلش خلال {o.AutoCancelPendingAfterMinutes} دقايق.", "Order", "/restaurant/orders", order.Id, ct);
                    logger.LogInformation("Auto-cancelled order {OrderNumber}", order.OrderNumber);
                }
                catch (ApiException) { /* status changed meanwhile */ }
            }
        }

        // 1b) Cancel online payments that were never completed (30 minutes).
        await using (var scope = scopes.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<LammaDbContext>();
            var cutoff = now.AddMinutes(-30);
            var unpaid = await db.Orders.AsNoTracking().Where(x => x.Status == OrderStatuses.AwaitingPayment && x.CreatedAtUtc < cutoff).Select(x => x.Id).Take(50).ToListAsync(ct);
            foreach (var id in unpaid)
            {
                await using var inner = scopes.CreateAsyncScope();
                try { await inner.ServiceProvider.GetRequiredService<OrderWorkflow>().ChangeStatusAsync(id, OrderStatuses.Cancelled, null, "الدفع مكتملش في الوقت المحدد", ct); }
                catch (ApiException) { }
            }
        }

        // 2) Expire courier offers nobody answered, 3) offer unassigned orders to couriers.
        await using (var scope = scopes.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<LammaDbContext>();
            var dispatch = scope.ServiceProvider.GetRequiredService<DispatchService>();

            var expired = await db.Orders.Where(x => x.CourierAssignmentStatus == "Pending" && x.CourierAssignmentExpiresAtUtc < now).Take(50).ToListAsync(ct);
            foreach (var order in expired) await dispatch.ReleaseAsync(order, "Timeout", ct);

            if (o.AutoDispatch)
            {
                var waiting = await db.Orders.Include(x => x.Restaurant)
                    .Where(x => x.AssignedCourierId == null && (x.Status == OrderStatuses.Preparing || x.Status == OrderStatuses.ReadyForPickup))
                    .OrderBy(x => x.CreatedAtUtc).Take(30).ToListAsync(ct);
                foreach (var order in waiting)
                {
                    var pick = await dispatch.ChooseCourierAsync(order, ct);
                    if (pick is null) continue; // nobody available for this order right now
                    await dispatch.AssignAsync(order, pick.Courier, requireAcceptance: true, actorId: null, ct);
                }
            }
        }
    }
}
