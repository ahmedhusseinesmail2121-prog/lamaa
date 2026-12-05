using System.Data;
using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Delivery.Hubs;
using Lamma.Api.Modules.HomeFood;
using Lamma.Api.Modules.Notifications;
using Lamma.Api.Modules.Payments;
using Lamma.Api.Modules.Platform;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Orders;

/// <summary>
/// Single place that moves an order between statuses. Every transition:
/// validates the state machine, records history, refunds wallet payments on cancellation,
/// releases coupon redemptions, and pushes realtime + persisted notifications.
/// </summary>
public sealed class OrderWorkflow(LammaDbContext db, IHubContext<TrackingHub> trackingHub, NotificationService notifications, PaymobService paymob, PlatformService platform, ILogger<OrderWorkflow> logger)
{
    private static readonly Dictionary<string, string[]> Transitions = new()
    {
        [OrderStatuses.AwaitingPayment] = [OrderStatuses.Pending, OrderStatuses.Cancelled],
        [OrderStatuses.Pending] = [OrderStatuses.Accepted, OrderStatuses.Cancelled],
        [OrderStatuses.Accepted] = [OrderStatuses.Preparing, OrderStatuses.Cancelled],
        [OrderStatuses.Preparing] = [OrderStatuses.ReadyForPickup, OrderStatuses.Cancelled],
        [OrderStatuses.ReadyForPickup] = [OrderStatuses.OutForDelivery, OrderStatuses.Cancelled],
        [OrderStatuses.OutForDelivery] = [OrderStatuses.Delivered],
    };

    public static string[] NextStatuses(string current) => Transitions.TryGetValue(current, out var next) ? next : [];

    public static bool CanTransition(string from, string to) => NextStatuses(from).Contains(to);

    public static string? Normalize(string? status) =>
        OrderStatuses.All.FirstOrDefault(x => x.Equals(status?.Trim(), StringComparison.OrdinalIgnoreCase));

    public async Task ChangeStatusAsync(Guid orderId, string nextStatus, Guid? actorUserId, string? note, CancellationToken ct)
    {
        var ownsTransaction = db.Database.CurrentTransaction is null;
        await using var tx = ownsTransaction ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;

        var order = await db.Orders.FirstOrDefaultAsync(x => x.Id == orderId, ct)
            ?? throw ApiException.NotFound("الطلب غير موجود.");
        if (OrderStatuses.IsClosed(order.Status)) throw ApiException.Conflict("لا يمكن تعديل طلب مغلق.");
        if (!CanTransition(order.Status, nextStatus))
            throw ApiException.Conflict($"لا يمكن نقل الطلب من «{OrderStatuses.ArabicLabel(order.Status)}» إلى «{OrderStatuses.ArabicLabel(nextStatus)}».");

        var now = DateTime.UtcNow;
        order.Status = nextStatus;
        switch (nextStatus)
        {
            case OrderStatuses.Accepted:
                order.AcceptedAtUtc = now;
                break;
            case OrderStatuses.Delivered:
                order.DeliveredAtUtc = now;
                if (order.PaymentMethod == "CashOnDelivery") order.PaymentStatus = "Paid";
                await platform.OnDeliveredAsync(order, ct);
                break;
            case OrderStatuses.Cancelled:
                order.CancelledAtUtc = now;
                order.CancellationReason = Text.CleanOrNull(note, 300);
                await RefundIfPaidAsync(order, ct);
                await platform.OnCancelledAsync(order, ct);
                await ReturnDailyPortionsAsync(order, ct);
                var redemptions = await db.CouponRedemptions.Where(x => x.OrderId == order.Id).ToListAsync(ct);
                db.CouponRedemptions.RemoveRange(redemptions);
                break;
        }

        db.OrderStatusHistory.Add(new OrderStatusHistory
        {
            OrderId = order.Id, Status = nextStatus, ChangedByUserId = actorUserId, Note = Text.CleanOrNull(note, 300), CreatedAtUtc = now
        });
        await db.SaveChangesAsync(ct);
        if (tx is not null) await tx.CommitAsync(ct);

        // Online payments are refunded through the gateway after the cancellation is committed.
        if (nextStatus == OrderStatuses.Cancelled && order.PaymentStatus == "RefundPending" && order.PaymentTransactionId is not null)
        {
            var refunded = await paymob.RefundAsync(order.PaymentTransactionId, order.Total, ct);
            order.PaymentStatus = refunded ? "Refunded" : "RefundFailed";
            await db.SaveChangesAsync(ct);
            if (!refunded) logger.LogError("Refund needs manual handling for order {OrderNumber}", order.OrderNumber);
        }

        await trackingHub.Clients.Group(TrackingGroups.ForOrder(order.Id)).SendAsync("OrderStatusChanged", new
        {
            order.Id, order.OrderNumber, order.Status, order.DeliveredAtUtc, order.CancellationReason, changedAtUtc = now
        }, ct);

        var message = nextStatus switch
        {
            OrderStatuses.Accepted => "المحل قبل طلبك وهيبدأ يحضّره.",
            OrderStatuses.Preparing => "طلبك بيتحضّر دلوقتي.",
            OrderStatuses.ReadyForPickup => "طلبك جاهز ومستني المندوب.",
            OrderStatuses.OutForDelivery => "المندوب استلم طلبك وفي الطريق إليك.",
            OrderStatuses.Delivered => "تم توصيل طلبك. بالهنا والشفا! قيّم تجربتك.",
            OrderStatuses.Pending => "الدفع تم، وطلبك وصل للمحل.",
            OrderStatuses.Cancelled => order.PaymentStatus switch
            {
                "Refunded" when order.PaymentMethod == "Wallet" => "تم إلغاء طلبك واسترجاع المبلغ إلى محفظتك.",
                "Refunded" => "تم إلغاء طلبك واسترجاع المبلغ لوسيلة الدفع. ممكن ياخد كام يوم يظهر عندك.",
                "RefundFailed" => "تم إلغاء طلبك، وفريقنا هيرجّعلك المبلغ في أقرب وقت.",
                _ => "تم إلغاء طلبك."
            },
            _ => "تم تحديث حالة طلبك."
        };
        await notifications.CreateAsync(order.CustomerId, $"طلب {order.OrderNumber}", message, "Order", $"/orders/{order.Id}", order.Id, ct);
    }

    /// <summary>Puts a cancelled order's dishes of the day back on sale.</summary>
    private async Task ReturnDailyPortionsAsync(Order order, CancellationToken ct)
    {
        var date = HomeFoodRules.LocalDate(order.ScheduledForUtc ?? order.CreatedAtUtc);
        var items = await db.OrderItems.AsNoTracking().Where(x => x.OrderId == order.Id).Select(x => new { x.ProductId, x.Quantity }).ToListAsync(ct);
        var ids = items.Select(x => x.ProductId).ToList();
        var dishes = await db.Products.Where(x => ids.Contains(x.Id) && x.DailyDate == date).ToListAsync(ct);
        foreach (var dish in dishes) dish.DailyPortions = (dish.DailyPortions ?? 0) + items.Where(x => x.ProductId == dish.Id).Sum(x => x.Quantity);
    }

    private async Task RefundIfPaidAsync(Order order, CancellationToken ct)
    {
        if (PaymobService.IsOnline(order.PaymentMethod) && order.PaymentStatus == "Paid") { order.PaymentStatus = "RefundPending"; return; }
        if (order.PaymentMethod != "Wallet" || order.PaymentStatus != "Paid") return;
        var alreadyRefunded = await db.WalletTransactions.AnyAsync(x => x.OrderId == order.Id && x.Type == "Credit", ct);
        if (alreadyRefunded) { order.PaymentStatus = "Refunded"; return; }

        var wallet = await db.WalletAccounts.SingleOrDefaultAsync(x => x.UserId == order.CustomerId, ct);
        if (wallet is null) { wallet = new WalletAccount { UserId = order.CustomerId }; db.WalletAccounts.Add(wallet); }
        wallet.Balance += order.Total;
        db.WalletTransactions.Add(new WalletTransaction
        {
            WalletAccount = wallet, Type = "Credit", Amount = order.Total, BalanceAfter = wallet.Balance,
            Description = $"استرجاع قيمة الطلب الملغي {order.OrderNumber}", OrderId = order.Id
        });
        order.PaymentStatus = "Refunded";
    }
}
