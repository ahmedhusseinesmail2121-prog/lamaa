namespace Lamma.Api.Domain;

public abstract class BaseEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public static class Roles
{
    public const string Customer = "Customer";
    public const string Restaurant = "Restaurant";
    public const string Courier = "Courier";
    public const string Admin = "Admin";
}

public static class OrderStatuses
{
    /// <summary>Online payment started but not confirmed yet; invisible to the restaurant.</summary>
    public const string AwaitingPayment = "AwaitingPayment";

    /// <summary>Orders a restaurant should see: everything except online payments that never completed.</summary>
    public static readonly System.Linq.Expressions.Expression<Func<Order, bool>> VisibleToRestaurant =
        x => !((x.PaymentMethod == "Card" || x.PaymentMethod == "MobileWallet") && (x.PaymentStatus == "Pending" || x.PaymentStatus == "Failed"));
    public const string Pending = "Pending";
    public const string Accepted = "Accepted";
    public const string Preparing = "Preparing";
    public const string ReadyForPickup = "ReadyForPickup";
    public const string OutForDelivery = "OutForDelivery";
    public const string Delivered = "Delivered";
    public const string Cancelled = "Cancelled";

    public static readonly string[] All = [AwaitingPayment, Pending, Accepted, Preparing, ReadyForPickup, OutForDelivery, Delivered, Cancelled];
    public static readonly string[] Open = [Pending, Accepted, Preparing, ReadyForPickup, OutForDelivery];

    public static bool IsClosed(string status) => status is Delivered or Cancelled;

    public static string ArabicLabel(string status) => status switch
    {
        AwaitingPayment => "مستني الدفع",
        Pending => "بانتظار قبول المحل",
        Accepted => "المحل قبل الطلب",
        Preparing => "جاري التحضير",
        ReadyForPickup => "جاهز للاستلام",
        OutForDelivery => "في الطريق إليك",
        Delivered => "تم التوصيل",
        Cancelled => "ملغي",
        _ => status
    };
}

public sealed class User : BaseEntity
{
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string PhoneNumber { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string Role { get; set; } = Roles.Customer;
    public bool IsActive { get; set; } = true;
    /// <summary>Couriers only: whether the courier is currently on shift and can receive orders.</summary>
    public bool IsOnShift { get; set; }
    public DateTime? LastLoginAtUtc { get; set; }
    /// <summary>SHA-256 hash of the one-time password reset token (the raw token is only emailed).</summary>
    public string? PasswordResetTokenHash { get; set; }
    public DateTime? PasswordResetExpiresAtUtc { get; set; }
    /// <summary>
    /// Admins only: comma separated permissions (orders, finance, catalog, users, marketing).
    /// Empty means a super admin with every permission.
    /// </summary>
    public string? AdminPermissions { get; set; }
    public bool PhoneVerified { get; set; }
    public int LoyaltyPoints { get; set; }
    public string? ReferralCode { get; set; }
    public Guid? ReferredByUserId { get; set; }
    public bool ReferralRewarded { get; set; }
    /// <summary>Courier rating from customers (couriers only).</summary>
    public decimal CourierRating { get; set; }
    public int CourierRatingCount { get; set; }
    public ICollection<Restaurant> OwnedRestaurants { get; set; } = new List<Restaurant>();
    public ICollection<Order> AssignedOrders { get; set; } = new List<Order>();
    public ICollection<CourierLocation> CourierLocations { get; set; } = new List<CourierLocation>();
}

public sealed class Restaurant : BaseEntity
{
    public ICollection<RestaurantMember> Members { get; set; } = new List<RestaurantMember>();
    public string SearchText { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string NameEn { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    /// <summary>Cover photo shown on cards and the restaurant page header.</summary>
    public string ImageUrl { get; set; } = string.Empty;
    public string LogoUrl { get; set; } = string.Empty;
    /// <summary>Cuisine, e.g. برجر، بيتزا، مشويات.</summary>
    public string Category { get; set; } = string.Empty;
    /// <summary>See <see cref="StoreTypes"/>: restaurant, pharmacy, grocery or home kitchen.</summary>
    public string StoreType { get; set; } = StoreTypes.Restaurant;
    public string Address { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    /// <summary>Home kitchens: the cook's own words, and a link to their social page.</summary>
    public string Story { get; set; } = string.Empty;
    public string SocialUrl { get; set; } = string.Empty;
    public decimal Rating { get; set; }
    public int RatingCount { get; set; }
    public int DeliveryMinutes { get; set; } = 30;
    public decimal DeliveryFee { get; set; } = 10m;
    public decimal MinOrderAmount { get; set; }
    /// <summary>Controlled by the restaurant (open / temporarily closed).</summary>
    public bool IsOpen { get; set; } = true;
    /// <summary>Controlled by platform admins (listed / suspended).</summary>
    public bool IsActive { get; set; } = true;
    public bool IsFeatured { get; set; }
    /// <summary>Platform commission on the discounted food subtotal (0.05 = 5%). Set per restaurant by admins.</summary>
    public decimal CommissionRate { get; set; } = 0.05m;
    /// <summary>"Busy mode": extra preparation minutes added to delivery estimates until BusyUntilUtc.</summary>
    public int BusyExtraMinutes { get; set; }
    public DateTime? BusyUntilUtc { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
    public Guid? OwnerUserId { get; set; }
    public User? OwnerUser { get; set; }
    public ICollection<Product> Products { get; set; } = new List<Product>();
    public ICollection<MenuCategory> MenuCategories { get; set; } = new List<MenuCategory>();
    public ICollection<RestaurantOpeningHour> OpeningHours { get; set; } = new List<RestaurantOpeningHour>();
    public ICollection<RestaurantDeliveryZone> DeliveryZones { get; set; } = new List<RestaurantDeliveryZone>();
}

/// <summary>
/// One opening slot for a day of week (0 = Sunday … 6 = Saturday), in the platform time zone.
/// ClosesAt earlier than OpensAt means the slot runs past midnight (e.g. 11:00 → 02:00).
/// OpensAt == ClosesAt means open all day. A restaurant with no slots at all is treated as always open.
/// </summary>
public sealed class RestaurantOpeningHour : BaseEntity
{
    public Guid RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    public int DayOfWeek { get; set; }
    public TimeOnly OpensAt { get; set; }
    public TimeOnly ClosesAt { get; set; }
}

/// <summary>Platform-wide list of neighbourhoods customers choose from (مدينة نصر، الدقي ...).</summary>
/// <summary>Kinds of store a partner can run. They all share the same ordering, delivery and settlement flow.</summary>
public static class StoreTypes
{
    public const string Restaurant = "Restaurant";
    public const string Pharmacy = "Pharmacy";
    public const string Grocery = "Grocery";
    /// <summary>Home cooks (e.g. selling through social media). Listed in their own section of the app.</summary>
    public const string HomeKitchen = "HomeKitchen";
    public static readonly string[] All = [Restaurant, Pharmacy, Grocery, HomeKitchen];

    public static bool IsValid(string? value) => All.Any(x => string.Equals(x, value?.Trim(), StringComparison.OrdinalIgnoreCase));
    public static string Normalize(string? value) => All.FirstOrDefault(x => string.Equals(x, value?.Trim(), StringComparison.OrdinalIgnoreCase)) ?? Restaurant;
}

public sealed class DeliveryArea : BaseEntity
{
    public string Name { get; set; } = string.Empty;
    public string City { get; set; } = "القاهرة";
    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }
    /// <summary>Approximate centre of the area. Lets the address map pick the nearest area from the pin.</summary>
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
}

/// <summary>
/// An area a restaurant delivers to, with area-specific terms. A restaurant with no zones delivers everywhere
/// using its default fee / minimum / time (keeps older data working).
/// </summary>
public sealed class RestaurantDeliveryZone : BaseEntity
{
    public Guid RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    public Guid AreaId { get; set; }
    public DeliveryArea? Area { get; set; }
    public decimal DeliveryFee { get; set; }
    public decimal? MinOrderAmount { get; set; }
    public int? DeliveryMinutes { get; set; }
}

public sealed class MenuCategory : BaseEntity
{
    public Guid RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    public string Name { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public ICollection<Product> Products { get; set; } = new List<Product>();
}

public sealed class Product : BaseEntity
{
    /// <summary>Normalized Arabic/English text used for search (kept in sync on save).</summary>
    public string SearchText { get; set; } = string.Empty;
    public Guid RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    public Guid? MenuCategoryId { get; set; }
    public MenuCategory? MenuCategory { get; set; }
    public string Name { get; set; } = string.Empty;
    public string NameEn { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string ImageUrl { get; set; } = string.Empty;
    public decimal Price { get; set; }
    public bool IsAvailable { get; set; } = true;
    public bool IsPopular { get; set; }
    public int SortOrder { get; set; }
    /// <summary>Set for a home kitchen's "dish of the day": orderable for that date only, while portions last.</summary>
    public DateOnly? DailyDate { get; set; }
    public int? DailyPortions { get; set; }
    public ICollection<ProductOptionGroup> OptionGroups { get; set; } = new List<ProductOptionGroup>();
}

/// <summary>
/// A choice group on a product, e.g. "الحجم" (MinSelect 1, MaxSelect 1 = required single choice)
/// or "إضافات" (MinSelect 0, MaxSelect 3 = optional multi choice).
/// </summary>
public sealed class ProductOptionGroup : BaseEntity
{
    public Guid ProductId { get; set; }
    public Product? Product { get; set; }
    public string Name { get; set; } = string.Empty;
    public int MinSelect { get; set; }
    public int MaxSelect { get; set; } = 1;
    public int SortOrder { get; set; }
    public ICollection<ProductOption> Options { get; set; } = new List<ProductOption>();
}

public sealed class ProductOption : BaseEntity
{
    public Guid GroupId { get; set; }
    public ProductOptionGroup? Group { get; set; }
    public string Name { get; set; } = string.Empty;
    /// <summary>Added to the product's base price when selected (0 for free choices).</summary>
    public decimal PriceDelta { get; set; }
    public bool IsAvailable { get; set; } = true;
    public int SortOrder { get; set; }
}

public sealed class Order : BaseEntity
{
    public string OrderNumber { get; set; } = $"LM-{DateTime.UtcNow:yyMMdd}-{Random.Shared.Next(100000, 999999)}";
    public Guid CustomerId { get; set; }
    public User? Customer { get; set; }
    public Guid RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    public string DeliveryAddress { get; set; } = string.Empty;
    public string CustomerPhone { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public decimal? DeliveryLatitude { get; set; }
    public decimal? DeliveryLongitude { get; set; }
    public Guid? DeliveryAreaId { get; set; }
    public DeliveryArea? DeliveryArea { get; set; }
    public string Status { get; set; } = OrderStatuses.Pending;
    public string PaymentMethod { get; set; } = "CashOnDelivery";
    public string PaymentStatus { get; set; } = "Pending";
    public decimal Subtotal { get; set; }
    public Guid? CouponId { get; set; }
    public Coupon? Coupon { get; set; }
    public string? CouponCode { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal DeliveryFee { get; set; }
    public decimal RestaurantCommissionRate { get; set; } = 0.05m;
    public decimal Total { get; set; }
    public decimal PlatformCommissionAmount { get; set; }
    public decimal RestaurantPayoutAmount { get; set; }
    public decimal DeliveryRevenue { get; set; }
    public int EstimatedDeliveryMinutes { get; set; }
    public Guid? AssignedCourierId { get; set; }
    public User? AssignedCourier { get; set; }
    public DateTime? AssignedAtUtc { get; set; }
    /// <summary>Pending (waiting for the courier to accept) | Accepted. Null when no courier is assigned.</summary>
    public string? CourierAssignmentStatus { get; set; }
    public DateTime? CourierAssignmentExpiresAtUtc { get; set; }
    /// <summary>4-digit code the customer gives the courier as proof of delivery.</summary>
    public string DeliveryCode { get; set; } = Random.Shared.Next(1000, 9999).ToString();
    /// <summary>What the platform owes the courier for this delivery (base + per km), set on delivery.</summary>
    public decimal CourierFee { get; set; }
    public decimal? DeliveryDistanceKm { get; set; }
    public decimal TipAmount { get; set; }
    public decimal ServiceFee { get; set; }
    /// <summary>When set, the customer asked for delivery at this time (scheduled order).</summary>
    public DateTime? ScheduledForUtc { get; set; }
    public int PointsUsed { get; set; }
    public decimal PointsDiscount { get; set; }
    public int PointsEarned { get; set; }
    /// <summary>Online payment provider reference (e.g. Paymob intention / transaction id).</summary>
    public string? PaymentReference { get; set; }
    public string? PaymentTransactionId { get; set; }
    public DateTime? AcceptedAtUtc { get; set; }
    public DateTime? DeliveredAtUtc { get; set; }
    public DateTime? CancelledAtUtc { get; set; }
    public string? CancellationReason { get; set; }
    public ICollection<OrderItem> Items { get; set; } = new List<OrderItem>();
    public ICollection<OrderStatusHistory> StatusHistory { get; set; } = new List<OrderStatusHistory>();
}

public sealed class OrderItem : BaseEntity
{
    public Guid OrderId { get; set; }
    public Order? Order { get; set; }
    public Guid ProductId { get; set; }
    public string ProductName { get; set; } = string.Empty;
    public string ImageUrl { get; set; } = string.Empty;
    /// <summary>Base price plus selected option deltas.</summary>
    public decimal UnitPrice { get; set; }
    public int Quantity { get; set; }
    /// <summary>Human readable snapshot, e.g. "الحجم: كبير، إضافات: جبنة + بيكون".</summary>
    public string? OptionsSummary { get; set; }
    /// <summary>Comma separated selected option ids (used for reorder).</summary>
    public string? OptionIds { get; set; }
    public string? Note { get; set; }
}

public sealed class OrderStatusHistory : BaseEntity
{
    public Guid OrderId { get; set; }
    public Order? Order { get; set; }
    public string Status { get; set; } = string.Empty;
    public Guid? ChangedByUserId { get; set; }
    public string? Note { get; set; }
}

public sealed class Review : BaseEntity
{
    public Guid OrderId { get; set; }
    public Order? Order { get; set; }
    public Guid RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    public Guid CustomerId { get; set; }
    public User? Customer { get; set; }
    public int Rating { get; set; }
    public string? Comment { get; set; }
    public string? RestaurantReply { get; set; }
    public Guid? CourierId { get; set; }
    public int? CourierRating { get; set; }
}

public sealed class FavoriteRestaurant : BaseEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public Guid RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
}

public sealed class CustomerAddress : BaseEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    /// <summary>البيت، الشغل ...</summary>
    public string Label { get; set; } = "البيت";
    public Guid? AreaId { get; set; }
    public DeliveryArea? DeliveryArea { get; set; }
    /// <summary>Area name snapshot (kept in sync with AreaId when one is chosen).</summary>
    public string Area { get; set; } = string.Empty;
    public string Street { get; set; } = string.Empty;
    public string Building { get; set; } = string.Empty;
    public string Floor { get; set; } = string.Empty;
    public string Apartment { get; set; } = string.Empty;
    public string Landmark { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
    public bool IsDefault { get; set; }

    public string ToSingleLine()
    {
        var parts = new List<string>();
        if (!string.IsNullOrWhiteSpace(Street)) parts.Add(Street.Trim());
        if (!string.IsNullOrWhiteSpace(Building)) parts.Add($"عمارة {Building.Trim()}");
        if (!string.IsNullOrWhiteSpace(Floor)) parts.Add($"الدور {Floor.Trim()}");
        if (!string.IsNullOrWhiteSpace(Apartment)) parts.Add($"شقة {Apartment.Trim()}");
        if (!string.IsNullOrWhiteSpace(Area)) parts.Add(Area.Trim());
        if (!string.IsNullOrWhiteSpace(Landmark)) parts.Add($"({Landmark.Trim()})");
        return string.Join("، ", parts);
    }
}

/// <summary>A courier declined (or let expire) an assignment, so dispatch won't offer the order to them again.</summary>
public sealed class OrderCourierRejection : BaseEntity
{
    public Guid OrderId { get; set; }
    public Order? Order { get; set; }
    public Guid CourierId { get; set; }
    public string Reason { get; set; } = "Declined"; // Declined | Timeout
}

/// <summary>Cash from cash-on-delivery orders that a courier handed to the platform or to a store.</summary>
public sealed class CashHandover : BaseEntity
{
    /// <summary>The store that received the cash; null means the platform.</summary>
    public Guid? RestaurantId { get; set; }
    /// <summary>Pending (courier asked) | Confirmed (receiver got the money) | Rejected. Only Confirmed moves balances.</summary>
    public string Status { get; set; } = "Confirmed";
    public DateTime? ConfirmedAtUtc { get; set; }
    public Guid CourierId { get; set; }
    public User? Courier { get; set; }
    public decimal Amount { get; set; }
    public Guid ReceivedByUserId { get; set; }
    public string? Notes { get; set; }
}

/// <summary>One-time login code sent to a phone (hash only).</summary>
public sealed class OtpCode : BaseEntity
{
    public string Phone { get; set; } = string.Empty;
    public string CodeHash { get; set; } = string.Empty;
    public DateTime ExpiresAtUtc { get; set; }
    public int Attempts { get; set; }
    public DateTime? ConsumedAtUtc { get; set; }
    public string Channel { get; set; } = "Dev";
}

/// <summary>Long-lived token used to get new short-lived access tokens. Rotated on every use.</summary>
public sealed class RefreshToken : BaseEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public string TokenHash { get; set; } = string.Empty;
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
    public string? CreatedByIp { get; set; }
}

/// <summary>Extra people who work a restaurant's dashboard. Manager: everything except team; Staff: orders only.</summary>
public sealed class RestaurantMember : BaseEntity
{
    public Guid RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public string Role { get; set; } = "Staff";
}

/// <summary>A restaurant asking to join the platform from the public "partner with us" form.</summary>
public sealed class RestaurantApplication : BaseEntity
{
    public string RestaurantName { get; set; } = string.Empty;
    public string OwnerName { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string Category { get; set; } = string.Empty;
    public string StoreType { get; set; } = StoreTypes.Restaurant;
    public Guid? AreaId { get; set; }
    public string Address { get; set; } = string.Empty;
    public int? BranchesCount { get; set; }
    public string? Notes { get; set; }
    public string Status { get; set; } = "Pending"; // Pending | Approved | Rejected
    public string? ReviewNote { get; set; }
    public Guid? RestaurantId { get; set; }
    public Guid? ReviewedByUserId { get; set; }
    public DateTime? ReviewedAtUtc { get; set; }
}

/// <summary>Promotional slide on the home page (managed by admins).</summary>
public sealed class HomeBanner : BaseEntity
{
    public string Title { get; set; } = string.Empty;
    public string? Subtitle { get; set; }
    public string ImageUrl { get; set; } = string.Empty;
    public string? LinkUrl { get; set; }
    public string? ButtonText { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime? StartsAtUtc { get; set; }
    public DateTime? EndsAtUtc { get; set; }
}

/// <summary>A notification sent by admins to a group of users.</summary>
public sealed class Broadcast : BaseEntity
{
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string? Link { get; set; }
    public string Audience { get; set; } = "Customers";
    public Guid? AreaId { get; set; }
    public int Recipients { get; set; }
    public Guid SentByUserId { get; set; }
}

/// <summary>Single-row platform configuration editable by admins (fees, loyalty, referral).</summary>
public sealed class PlatformSettings : BaseEntity
{
    public decimal ServiceFeeFixed { get; set; }
    public decimal ServiceFeePercent { get; set; }
    public decimal ServiceFeeMax { get; set; }
    /// <summary>Extra delivery fee during rush hours (local time), e.g. bad weather or Ramadan iftar.</summary>
    public bool SurgeEnabled { get; set; }
    public decimal SurgeFee { get; set; }
    public string? SurgeFrom { get; set; }
    public string? SurgeTo { get; set; }
    public decimal PointsPerPound { get; set; } = 1m;
    public decimal PointValue { get; set; } = 0.05m;
    public int MinPointsToRedeem { get; set; } = 200;
    public decimal ReferralBonus { get; set; } = 30m;
    public decimal ReferralMinOrder { get; set; } = 100m;
    public int MaxScheduleDays { get; set; } = 3;
}

public sealed class PointsTransaction : BaseEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public int Points { get; set; }
    public int BalanceAfter { get; set; }
    public string Reason { get; set; } = string.Empty;
    public Guid? OrderId { get; set; }
}

/// <summary>A customer complaint about an order (missing item, wrong item, late, quality...).</summary>
public sealed class OrderIssue : BaseEntity
{
    public Guid OrderId { get; set; }
    public Order? Order { get; set; }
    public Guid CustomerId { get; set; }
    public User? Customer { get; set; }
    public string Type { get; set; } = "Other";
    public string Description { get; set; } = string.Empty;
    public string? PhotoUrl { get; set; }
    public string Status { get; set; } = "Open";
    public decimal RefundAmount { get; set; }
    public string? ResolutionNote { get; set; }
    public Guid? ResolvedByUserId { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
}

/// <summary>A browser/device that agreed to receive Web Push notifications.</summary>
public sealed class PushSubscription : BaseEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public string Endpoint { get; set; } = string.Empty;
    public string P256dh { get; set; } = string.Empty;
    public string Auth { get; set; } = string.Empty;
    public string? UserAgent { get; set; }
    public DateTime? LastUsedAtUtc { get; set; }
}

/// <summary>Who changed what on the back office (written automatically for staff write requests).</summary>
public sealed class AuditLog : BaseEntity
{
    public Guid? UserId { get; set; }
    public string UserName { get; set; } = string.Empty;
    public string Role { get; set; } = string.Empty;
    public string Method { get; set; } = string.Empty;
    public string Path { get; set; } = string.Empty;
    public int StatusCode { get; set; }
    public string? Ip { get; set; }
}

public sealed class CourierLocation : BaseEntity
{
    public Guid CourierId { get; set; }
    public User? Courier { get; set; }
    public Guid OrderId { get; set; }
    public Order? Order { get; set; }
    public decimal Latitude { get; set; }
    public decimal Longitude { get; set; }
    public decimal? AccuracyMeters { get; set; }
}

public sealed class FinancialSettlement : BaseEntity
{
    public Guid OrderId { get; set; }
    public Order? Order { get; set; }
    public string SettlementType { get; set; } = "Restaurant"; // Restaurant | Courier
    public Guid? RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    public Guid? BeneficiaryUserId { get; set; }
    public User? BeneficiaryUser { get; set; }
    public decimal Amount { get; set; }
    public string Status { get; set; } = "Pending"; // Pending | Paid
    public DateTime? PaidAtUtc { get; set; }
    public string? PaymentReference { get; set; }
    public string? Notes { get; set; }
}

public sealed class WalletAccount : BaseEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public decimal Balance { get; set; }
    public string Currency { get; set; } = "EGP";
}

public sealed class WalletTransaction : BaseEntity
{
    public Guid WalletAccountId { get; set; }
    public WalletAccount? WalletAccount { get; set; }
    public string Type { get; set; } = "Credit"; // Credit | Debit
    public decimal Amount { get; set; }
    public decimal BalanceAfter { get; set; }
    public string Description { get; set; } = string.Empty;
    public Guid? TopUpRequestId { get; set; }
    /// <summary>Set for order payments (Debit) and order refunds (Credit).</summary>
    public Guid? OrderId { get; set; }
}

public sealed class WalletTopUpRequest : BaseEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public decimal Amount { get; set; }
    public string TransferReference { get; set; } = string.Empty;
    public string ProofFileName { get; set; } = string.Empty;
    public string Status { get; set; } = "Pending"; // Pending | Approved | Rejected
    public string? AdminNote { get; set; }
    public DateTime? ReviewedAtUtc { get; set; }
    public Guid? ReviewedByUserId { get; set; }
    public User? ReviewedByUser { get; set; }
}

public sealed class UserNotification : BaseEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Type { get; set; } = "General"; // Wallet | Order | Delivery | System
    public string? Link { get; set; }
    public Guid? RelatedEntityId { get; set; }
    public bool IsRead { get; set; }
    public DateTime? ReadAtUtc { get; set; }
}

public sealed class Coupon : BaseEntity
{
    public string Code { get; set; } = string.Empty;
    /// <summary>Short customer-facing text shown on the offers strip, e.g. "خصم 20% على أول طلب".</summary>
    public string Description { get; set; } = string.Empty;
    public string DiscountType { get; set; } = "Percentage"; // Percentage | Fixed
    public decimal DiscountValue { get; set; }
    public decimal MinOrderAmount { get; set; }
    public decimal? MaxDiscountAmount { get; set; }
    public DateTime StartsAtUtc { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
    public int? UsageLimit { get; set; }
    public int PerUserLimit { get; set; } = 1;
    public bool FirstOrderOnly { get; set; }
    public bool IsActive { get; set; } = true;
    /// <summary>Public coupons are advertised on the home page and restaurant pages.</summary>
    public bool IsPublic { get; set; }
    public Guid? RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    public ICollection<CouponRedemption> Redemptions { get; set; } = new List<CouponRedemption>();
}

public sealed class CouponRedemption : BaseEntity
{
    public Guid CouponId { get; set; }
    public Coupon? Coupon { get; set; }
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public Guid OrderId { get; set; }
    public Order? Order { get; set; }
    public decimal DiscountAmount { get; set; }
}

/// <summary>A shared basket for one home kitchen, filled by several people through its code.</summary>
public sealed class GroupOrder : BaseEntity
{
    public string Code { get; set; } = string.Empty;
    public Guid RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    public Guid HostUserId { get; set; }
    public User? HostUser { get; set; }
    public bool IsClosed { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
    public ICollection<GroupOrderItem> Items { get; set; } = new List<GroupOrderItem>();
}

public sealed class GroupOrderItem : BaseEntity
{
    public Guid GroupOrderId { get; set; }
    public GroupOrder? GroupOrder { get; set; }
    public Guid UserId { get; set; }
    public string MemberName { get; set; } = string.Empty;
    public Guid ProductId { get; set; }
    public int Quantity { get; set; }
    public string OptionIds { get; set; } = string.Empty;
    public string? Note { get; set; }
}

public static class BanquetStatuses
{
    public const string Open = "Open";
    public const string Accepted = "Accepted";
    public const string Cancelled = "Cancelled";
}

public static class QuoteStatuses
{
    public const string Pending = "Pending";
    public const string Accepted = "Accepted";
    public const string Rejected = "Rejected";
}

/// <summary>A customer's request to cater an event, offered to home kitchens that deliver to the area.</summary>
public sealed class BanquetRequest : BaseEntity
{
    public Guid CustomerId { get; set; }
    public User? Customer { get; set; }
    public Guid AreaId { get; set; }
    public DeliveryArea? Area { get; set; }
    public DateOnly EventDate { get; set; }
    public int People { get; set; }
    public decimal? Budget { get; set; }
    public string Details { get; set; } = string.Empty;
    public string ContactPhone { get; set; } = string.Empty;
    public string Status { get; set; } = BanquetStatuses.Open;
    public ICollection<BanquetQuote> Quotes { get; set; } = new List<BanquetQuote>();
}

public sealed class BanquetQuote : BaseEntity
{
    public Guid RequestId { get; set; }
    public BanquetRequest? Request { get; set; }
    public Guid RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    public decimal Price { get; set; }
    public string Note { get; set; } = string.Empty;
    public string Status { get; set; } = QuoteStatuses.Pending;
}
