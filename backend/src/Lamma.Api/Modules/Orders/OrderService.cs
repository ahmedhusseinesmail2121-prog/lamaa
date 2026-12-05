using System.Data;
using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Catalog;
using Lamma.Api.Modules.HomeFood;
using Lamma.Api.Modules.Notifications;
using Lamma.Api.Modules.Promotions;
using Lamma.Api.Modules.Payments;
using Lamma.Api.Modules.Platform;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Orders;

public sealed record CreateOrderItemRequest(Guid ProductId, int Quantity, List<Guid>? OptionIds = null, string? Note = null);
public sealed record CreateOrderRequest(
    Guid RestaurantId,
    List<CreateOrderItemRequest> Items,
    Guid? AddressId = null,
    string? DeliveryAddress = null,
    string? CustomerPhone = null,
    decimal? DeliveryLatitude = null,
    decimal? DeliveryLongitude = null,
    string PaymentMethod = "CashOnDelivery",
    string? CouponCode = null,
    string? Notes = null,
    Guid? DeliveryAreaId = null,
    decimal TipAmount = 0,
    DateTime? ScheduledForUtc = null,
    bool UsePoints = false);

public interface IOrderService
{
    Task<Order> CreateAsync(Guid customerId, CreateOrderRequest request, CancellationToken ct);
    /// <summary>Hosted checkout URL for the last created online-payment order (null for cash/wallet).</summary>
    string? CheckoutUrl { get; }
}

public sealed class OrderService(LammaDbContext db, NotificationService notifications, CouponService coupons, PaymobService paymob, PlatformService platform) : IOrderService
{
    public async Task<Order> CreateAsync(Guid customerId, CreateOrderRequest request, CancellationToken ct)
    {
        if (request.Items is null || request.Items.Count == 0) throw ApiException.BadRequest("السلة فارغة.");
        if (request.Items.Count > 50) throw ApiException.BadRequest("عدد الأصناف في الطلب كبير جدًا.");
        if (request.Items.Any(x => x.Quantity < 1 || x.Quantity > 50)) throw ApiException.BadRequest("كمية المنتج غير صحيحة.");
        var paymentMethod = request.PaymentMethod?.Trim();
        if (paymentMethod is not ("CashOnDelivery" or "Wallet" or PaymobService.Card or PaymobService.MobileWallet)) throw ApiException.BadRequest("طريقة الدفع غير مدعومة.");
        if (request.TipAmount is < 0 or > 500) throw ApiException.BadRequest("البقشيش لازم يكون بين 0 و 500 جنيه.");
        var settings = await platform.SettingsAsync(ct);
        DateTime? scheduledFor = null;
        if (request.ScheduledForUtc is DateTime wanted)
        {
            wanted = DateTime.SpecifyKind(wanted, DateTimeKind.Utc);
            if (settings.MaxScheduleDays <= 0) throw ApiException.BadRequest("جدولة الطلبات مش متاحة دلوقتي.");
            if (wanted < DateTime.UtcNow.AddMinutes(45)) throw ApiException.BadRequest("ميعاد الطلب المجدول لازم يكون بعد 45 دقيقة على الأقل.");
            if (wanted > DateTime.UtcNow.AddDays(settings.MaxScheduleDays)) throw ApiException.BadRequest($"تقدر تجدول لحد {settings.MaxScheduleDays} أيام قدام بس.");
            scheduledFor = wanted;
        }
        if (paymentMethod == PaymobService.Card && !paymob.CardEnabled || paymentMethod == PaymobService.MobileWallet && !paymob.WalletEnabled)
            throw ApiException.BadRequest("طريقة الدفع دي مش متاحة دلوقتي.");

        // Resolve delivery destination: saved address takes priority over free text.
        string address, phone; decimal? lat, lng; Guid? areaId;
        if (request.AddressId.HasValue)
        {
            var saved = await db.CustomerAddresses.AsNoTracking().FirstOrDefaultAsync(x => x.Id == request.AddressId && x.UserId == customerId, ct)
                ?? throw ApiException.BadRequest("العنوان المختار غير موجود.");
            address = saved.ToSingleLine();
            phone = string.IsNullOrWhiteSpace(request.CustomerPhone) ? saved.Phone : request.CustomerPhone.Trim();
            lat = saved.Latitude; lng = saved.Longitude; areaId = saved.AreaId;
        }
        else
        {
            address = Text.Clean(request.DeliveryAddress, 500);
            phone = Text.Clean(request.CustomerPhone, 30);
            lat = request.DeliveryLatitude; lng = request.DeliveryLongitude; areaId = request.DeliveryAreaId;
        }
        if (address.Length < 8) throw ApiException.BadRequest("عنوان التوصيل غير مكتمل.");
        if (!Text.LooksLikeEgyptianMobile(phone)) throw ApiException.BadRequest("رقم الموبايل غير صحيح. اكتب رقم مصري من 11 رقم يبدأ بـ 01.");
        if (!Text.ValidCoordinates(lat, lng)) throw ApiException.BadRequest("إحداثيات عنوان التوصيل غير صحيحة.");

        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var restaurant = await db.Restaurants.FirstOrDefaultAsync(x => x.Id == request.RestaurantId && x.IsActive, ct)
            ?? throw ApiException.NotFound("المحل غير متاح.");
        if (scheduledFor is DateTime at)
        {
            var hours = (await RestaurantRules.LoadHoursAsync(db, [restaurant.Id], ct)).GetValueOrDefault(restaurant.Id) ?? [];
            if (!RestaurantRules.IsWithinHours(hours, TimeZoneInfo.ConvertTimeFromUtc(at, RestaurantRules.PlatformTimeZone)))
                throw ApiException.BadRequest("المحل مقفول في الميعاد اللي اخترته. اختار ميعاد جوه مواعيد الشغل.");
        }
        var (openNow, nextOpening) = scheduledFor is null ? await RestaurantRules.OpenStatusAsync(db, restaurant, ct) : (true, null);
        if (!openNow) throw ApiException.Conflict(nextOpening is null
            ? "المحل مقفول دلوقتي. جرّب تطلب بعدين أو اختار محل تاني."
            : $"المحل مقفول دلوقتي، {nextOpening}.");

        var terms = await RestaurantRules.ResolveDeliveryAsync(db, restaurant, areaId, ct, lat, lng);
        if (!terms.Delivers) throw ApiException.BadRequest(areaId is null
            ? "اختار منطقتك في العنوان عشان نعرف المحل بيوصل لك ولا لأ."
            : $"{restaurant.Name} مش بيوصل لمنطقتك. اختار عنوان تاني أو محل تاني.");

        var ids = request.Items.Select(x => x.ProductId).Distinct().ToList();
        var products = await db.Products.Include(x => x.OptionGroups).ThenInclude(g => g.Options)
            .Where(x => ids.Contains(x.Id) && x.RestaurantId == restaurant.Id && x.IsAvailable).ToListAsync(ct);
        if (products.Count != ids.Count) throw ApiException.Conflict("بعض المنتجات لم تعد متاحة. راجع السلة وحاول مرة أخرى.");

        // Dishes of the day are sold for their own date only, and each order takes from the remaining portions.
        var orderDate = HomeFoodRules.LocalDate(scheduledFor ?? DateTime.UtcNow);
        foreach (var dish in products.Where(x => x.DailyDate != null))
        {
            if (dish.DailyDate != orderDate)
                throw ApiException.Conflict(dish.DailyDate > orderDate
                    ? $"«{dish.Name}» حجز ليوم {dish.DailyDate:dd/MM}. اختار «جدولة لميعاد» في نفس اليوم."
                    : $"«{dish.Name}» مش متاح في اليوم ده.");
            var requested = request.Items.Where(x => x.ProductId == dish.Id).Sum(x => x.Quantity);
            var left = dish.DailyPortions ?? 0;
            if (requested > left) throw ApiException.Conflict(left == 0 ? $"«{dish.Name}» خلص." : $"فاضل {left} بس من «{dish.Name}».");
            dish.DailyPortions = left - requested;
        }

        var order = new Order
        {
            CustomerId = customerId, RestaurantId = restaurant.Id, DeliveryAddress = address, CustomerPhone = phone, DeliveryAreaId = areaId,
            DeliveryFee = terms.DeliveryFee, DeliveryDistanceKm = terms.DistanceKm, DeliveryLatitude = lat, DeliveryLongitude = lng, PaymentMethod = paymentMethod,
            Notes = Text.CleanOrNull(request.Notes, 500), EstimatedDeliveryMinutes = terms.DeliveryMinutes,
            RestaurantCommissionRate = restaurant.CommissionRate, ScheduledForUtc = scheduledFor, TipAmount = decimal.Round(request.TipAmount, 2)
        };
        // Lines with the same product AND the same options are merged.
        foreach (var line in request.Items.Select(x => PriceLine(products.Single(p => p.Id == x.ProductId), x))
                     .GroupBy(x => x.Key))
        {
            var first = line.First();
            var quantity = line.Sum(x => x.Quantity);
            if (quantity > 50) throw ApiException.BadRequest("كمية المنتج غير صحيحة.");
            order.Items.Add(new OrderItem
            {
                ProductId = first.Product.Id, ProductName = first.Product.Name, ImageUrl = first.Product.ImageUrl, UnitPrice = first.UnitPrice,
                Quantity = quantity, OptionsSummary = first.Summary, OptionIds = first.OptionIds, Note = first.Note
            });
            order.Subtotal += first.UnitPrice * quantity;
        }
        if (order.Subtotal < terms.MinOrderAmount)
            throw ApiException.BadRequest($"الحد الأدنى للطلب من {restaurant.Name} هو {terms.MinOrderAmount:0.##} جنيه.");

        if (!string.IsNullOrWhiteSpace(request.CouponCode))
        {
            var (coupon, discount) = await coupons.ResolveForOrderAsync(customerId, request.CouponCode, restaurant.Id, order.Subtotal, ct);
            order.CouponId = coupon.Id; order.CouponCode = coupon.Code; order.DiscountAmount = discount;
            db.CouponRedemptions.Add(new CouponRedemption { CouponId = coupon.Id, UserId = customerId, OrderId = order.Id, DiscountAmount = discount });
        }
        var discountedSubtotal = order.Subtotal - order.DiscountAmount;
        order.DeliveryFee += PlatformService.SurgeFee(settings);
        order.ServiceFee = PlatformService.ServiceFee(settings, discountedSubtotal);
        if (request.UsePoints)
        {
            var customerRow = await db.Users.FirstAsync(x => x.Id == customerId, ct);
            var points = PlatformService.RedeemablePoints(settings, customerRow.LoyaltyPoints, discountedSubtotal);
            if (points > 0)
            {
                order.PointsUsed = points;
                order.PointsDiscount = decimal.Round(points * settings.PointValue, 2);
                platform.AddPoints(customerRow, -points, $"خصم نقاط على الطلب {order.OrderNumber}", order.Id);
            }
        }
        order.Total = discountedSubtotal - order.PointsDiscount + order.DeliveryFee + order.ServiceFee + order.TipAmount;
        order.PlatformCommissionAmount = decimal.Round(discountedSubtotal * order.RestaurantCommissionRate, 2, MidpointRounding.AwayFromZero);
        order.RestaurantPayoutAmount = discountedSubtotal - order.PlatformCommissionAmount;
        order.DeliveryRevenue = order.DeliveryFee;

        if (paymentMethod == "Wallet")
        {
            var wallet = await db.WalletAccounts.SingleOrDefaultAsync(x => x.UserId == customerId, ct)
                ?? throw ApiException.BadRequest("محفظتك فاضية. اشحن رصيدك الأول أو اختار الدفع عند الاستلام.");
            if (wallet.Balance < order.Total)
                throw ApiException.BadRequest($"رصيد المحفظة غير كافٍ. رصيدك {wallet.Balance:0.00} جنيه وإجمالي الطلب {order.Total:0.00} جنيه.");
            wallet.Balance -= order.Total;
            order.PaymentStatus = "Paid";
            db.WalletTransactions.Add(new WalletTransaction
            {
                WalletAccountId = wallet.Id, Type = "Debit", Amount = order.Total, BalanceAfter = wallet.Balance,
                Description = $"دفع الطلب {order.OrderNumber}", OrderId = order.Id
            });
        }
        else order.PaymentStatus = "Pending";

        var online = PaymobService.IsOnline(paymentMethod!);
        order.Status = online ? OrderStatuses.AwaitingPayment : OrderStatuses.Pending;
        order.StatusHistory.Add(new OrderStatusHistory { Status = order.Status, ChangedByUserId = customerId });
        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        if (online)
        {
            var customer = await db.Users.AsNoTracking().FirstAsync(x => x.Id == customerId, ct);
            var (url, reference) = await paymob.CreateCheckoutAsync(order, customer, restaurant.Name, ct);
            order.PaymentReference = reference;
            await db.SaveChangesAsync(ct);
            CheckoutUrl = url;
            return order; // The restaurant is notified by the payment webhook.
        }

        await notifications.CreateAsync(customerId, "تم استلام طلبك", $"طلبك رقم {order.OrderNumber} وصل لـ {restaurant.Name} وجاري مراجعته.", "Order", $"/orders/{order.Id}", order.Id, ct);
        await notifications.NotifyRestaurantAsync(restaurant.Id, "طلب جديد 🔔", $"طلب جديد {order.OrderNumber} بقيمة {order.Total:0.00} جنيه.", "Order", "/restaurant/orders", order.Id, ct);
        return order;
    }

    public string? CheckoutUrl { get; private set; }

    /// <summary>Unit price and options summary of one line, validated exactly as at checkout.</summary>
    public static (decimal UnitPrice, string? Summary) Quote(Product product, CreateOrderItemRequest item)
    {
        var line = PriceLine(product, item);
        return (line.UnitPrice, line.Summary);
    }

    private sealed record PricedLine(string Key, Product Product, int Quantity, decimal UnitPrice, string? Summary, string? OptionIds, string? Note);

    /// <summary>Validates selected options against the product's groups and returns the unit price including options.</summary>
    private static PricedLine PriceLine(Product product, CreateOrderItemRequest item)
    {
        var selected = (item.OptionIds ?? []).Distinct().ToList();
        var options = product.OptionGroups.SelectMany(g => g.Options).ToDictionary(o => o.Id);
        foreach (var id in selected)
            if (!options.TryGetValue(id, out var option) || !option.IsAvailable)
                throw ApiException.Conflict($"أحد الاختيارات في «{product.Name}» مبقاش متاح. افتح الصنف واختار تاني.");

        var parts = new List<string>();
        foreach (var group in product.OptionGroups.OrderBy(g => g.SortOrder))
        {
            var chosen = group.Options.Where(o => selected.Contains(o.Id)).OrderBy(o => o.SortOrder).ToList();
            if (chosen.Count < group.MinSelect)
                throw ApiException.BadRequest(group.MinSelect == 1 ? $"اختار {group.Name} لـ «{product.Name}»." : $"اختار على الأقل {group.MinSelect} من {group.Name} لـ «{product.Name}».");
            if (chosen.Count > group.MaxSelect)
                throw ApiException.BadRequest($"أقصى عدد في {group.Name} هو {group.MaxSelect}.");
            if (chosen.Count > 0) parts.Add($"{group.Name}: {string.Join(" + ", chosen.Select(o => o.Name))}");
        }
        var unitPrice = product.Price + selected.Sum(id => options[id].PriceDelta);
        var sortedIds = selected.OrderBy(x => x).ToList();
        var idsText = sortedIds.Count == 0 ? null : string.Join(",", sortedIds);
        var note = Text.CleanOrNull(item.Note, 200);
        return new PricedLine($"{product.Id}|{idsText}|{note}", product, item.Quantity, unitPrice, parts.Count == 0 ? null : string.Join("، ", parts), idsText, note);
    }
}
