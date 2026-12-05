using Lamma.Api.Common;
using Lamma.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Data;

public sealed class LammaDbContext(DbContextOptions<LammaDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Restaurant> Restaurants => Set<Restaurant>();
    public DbSet<MenuCategory> MenuCategories => Set<MenuCategory>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductOptionGroup> ProductOptionGroups => Set<ProductOptionGroup>();
    public DbSet<ProductOption> ProductOptions => Set<ProductOption>();
    public DbSet<RestaurantOpeningHour> RestaurantOpeningHours => Set<RestaurantOpeningHour>();
    public DbSet<DeliveryArea> DeliveryAreas => Set<DeliveryArea>();
    public DbSet<RestaurantDeliveryZone> RestaurantDeliveryZones => Set<RestaurantDeliveryZone>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<OrderStatusHistory> OrderStatusHistory => Set<OrderStatusHistory>();
    public DbSet<Review> Reviews => Set<Review>();
    public DbSet<FavoriteRestaurant> FavoriteRestaurants => Set<FavoriteRestaurant>();
    public DbSet<CustomerAddress> CustomerAddresses => Set<CustomerAddress>();
    public DbSet<CourierLocation> CourierLocations => Set<CourierLocation>();
    public DbSet<OrderCourierRejection> OrderCourierRejections => Set<OrderCourierRejection>();
    public DbSet<CashHandover> CashHandovers => Set<CashHandover>();
    public DbSet<OtpCode> OtpCodes => Set<OtpCode>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<PushSubscription> PushSubscriptions => Set<PushSubscription>();
    public DbSet<PlatformSettings> PlatformSettings => Set<PlatformSettings>();
    public DbSet<PointsTransaction> PointsTransactions => Set<PointsTransaction>();
    public DbSet<OrderIssue> OrderIssues => Set<OrderIssue>();
    public DbSet<RestaurantMember> RestaurantMembers => Set<RestaurantMember>();
    public DbSet<HomeBanner> HomeBanners => Set<HomeBanner>();
    public DbSet<Broadcast> Broadcasts => Set<Broadcast>();
    public DbSet<RestaurantApplication> RestaurantApplications => Set<RestaurantApplication>();
    public DbSet<FinancialSettlement> FinancialSettlements => Set<FinancialSettlement>();
    public DbSet<WalletAccount> WalletAccounts => Set<WalletAccount>();
    public DbSet<WalletTransaction> WalletTransactions => Set<WalletTransaction>();
    public DbSet<WalletTopUpRequest> WalletTopUpRequests => Set<WalletTopUpRequest>();
    public DbSet<UserNotification> UserNotifications => Set<UserNotification>();
    public DbSet<Coupon> Coupons => Set<Coupon>();
    public DbSet<GroupOrder> GroupOrders => Set<GroupOrder>();
    public DbSet<GroupOrderItem> GroupOrderItems => Set<GroupOrderItem>();
    public DbSet<BanquetRequest> BanquetRequests => Set<BanquetRequest>();
    public DbSet<BanquetQuote> BanquetQuotes => Set<BanquetQuote>();
    public DbSet<CouponRedemption> CouponRedemptions => Set<CouponRedemption>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);

        // Users
        b.Entity<User>(e =>
        {
            e.HasIndex(x => x.Email).IsUnique();
            e.HasIndex(x => x.Role);
            e.Property(x => x.FullName).HasMaxLength(120);
            e.Property(x => x.Email).HasMaxLength(256);
            e.Property(x => x.PhoneNumber).HasMaxLength(30);
            e.Property(x => x.Role).HasMaxLength(20);
            e.Property(x => x.PasswordResetTokenHash).HasMaxLength(64);
            e.Property(x => x.AdminPermissions).HasMaxLength(200);
            e.Property(x => x.ReferralCode).HasMaxLength(12);
            e.HasIndex(x => x.ReferralCode).IsUnique().HasFilter("[ReferralCode] IS NOT NULL");
            e.Property(x => x.CourierRating).HasPrecision(3, 2);
            e.HasIndex(x => x.PhoneNumber);
            e.HasMany(x => x.AssignedOrders).WithOne(x => x.AssignedCourier).HasForeignKey(x => x.AssignedCourierId).OnDelete(DeleteBehavior.SetNull);
            e.HasMany(x => x.CourierLocations).WithOne(x => x.Courier).HasForeignKey(x => x.CourierId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.OwnedRestaurants).WithOne(x => x.OwnerUser).HasForeignKey(x => x.OwnerUserId).OnDelete(DeleteBehavior.SetNull);
        });

        // Catalog
        b.Entity<Restaurant>(e =>
        {
            e.Property(x => x.SearchText).HasMaxLength(1000);
            e.Property(x => x.Name).HasMaxLength(120);
            e.Property(x => x.NameEn).HasMaxLength(120);
            e.Property(x => x.Category).HasMaxLength(60);
            e.Property(x => x.StoreType).HasMaxLength(20);
            e.Property(x => x.Story).HasMaxLength(1000);
            e.Property(x => x.SocialUrl).HasMaxLength(300);
            e.Property(x => x.Phone).HasMaxLength(30);
            e.Property(x => x.Address).HasMaxLength(300);
            e.Property(x => x.Rating).HasPrecision(3, 2);
            e.Property(x => x.DeliveryFee).HasPrecision(10, 2);
            e.Property(x => x.MinOrderAmount).HasPrecision(10, 2);
            e.Property(x => x.CommissionRate).HasPrecision(5, 4);
            e.Property(x => x.Latitude).HasPrecision(9, 6);
            e.Property(x => x.Longitude).HasPrecision(9, 6);
            e.HasIndex(x => x.Category);
            e.HasIndex(x => new { x.IsActive, x.IsOpen });
            e.HasMany(x => x.Products).WithOne(x => x.Restaurant).HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.MenuCategories).WithOne(x => x.Restaurant).HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<MenuCategory>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(80);
            e.HasIndex(x => new { x.RestaurantId, x.SortOrder });
            e.HasMany(x => x.Products).WithOne(x => x.MenuCategory).HasForeignKey(x => x.MenuCategoryId).OnDelete(DeleteBehavior.NoAction);
        });
        b.Entity<Product>(e =>
        {
            e.Property(x => x.SearchText).HasMaxLength(1000);
            e.Property(x => x.Name).HasMaxLength(120);
            e.Property(x => x.NameEn).HasMaxLength(120);
            e.Property(x => x.Description).HasMaxLength(500);
            e.Property(x => x.Price).HasPrecision(10, 2);
            e.HasIndex(x => new { x.RestaurantId, x.IsAvailable });
        });

        b.Entity<ProductOptionGroup>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(80);
            e.HasIndex(x => new { x.ProductId, x.SortOrder });
            e.HasOne(x => x.Product).WithMany(x => x.OptionGroups).HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Options).WithOne(x => x.Group).HasForeignKey(x => x.GroupId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<ProductOption>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(80);
            e.Property(x => x.PriceDelta).HasPrecision(10, 2);
        });
        b.Entity<RestaurantOpeningHour>(e =>
        {
            e.HasIndex(x => new { x.RestaurantId, x.DayOfWeek });
            e.HasOne(x => x.Restaurant).WithMany(x => x.OpeningHours).HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<DeliveryArea>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(80);
            e.Property(x => x.City).HasMaxLength(60);
            e.HasIndex(x => new { x.City, x.Name }).IsUnique();
        });
        b.Entity<RestaurantDeliveryZone>(e =>
        {
            e.Property(x => x.DeliveryFee).HasPrecision(10, 2);
            e.Property(x => x.MinOrderAmount).HasPrecision(10, 2);
            e.HasIndex(x => new { x.RestaurantId, x.AreaId }).IsUnique();
            e.HasIndex(x => x.AreaId);
            e.HasOne(x => x.Restaurant).WithMany(x => x.DeliveryZones).HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Area).WithMany().HasForeignKey(x => x.AreaId).OnDelete(DeleteBehavior.Restrict);
        });

        // Orders
        b.Entity<Order>(e =>
        {
            e.Property(x => x.PointsDiscount).HasPrecision(18, 2);
            e.HasOne(x => x.DeliveryArea).WithMany().HasForeignKey(x => x.DeliveryAreaId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.OrderNumber).IsUnique();
            e.HasIndex(x => new { x.CustomerId, x.CreatedAtUtc });
            e.HasIndex(x => new { x.RestaurantId, x.Status });
            e.HasIndex(x => new { x.AssignedCourierId, x.Status });
            e.HasIndex(x => new { x.Status, x.DeliveredAtUtc });
            e.Property(x => x.OrderNumber).HasMaxLength(30);
            e.Property(x => x.Status).HasMaxLength(30);
            e.Property(x => x.CustomerPhone).HasMaxLength(30);
            e.Property(x => x.DeliveryAddress).HasMaxLength(500);
            e.Property(x => x.Notes).HasMaxLength(500);
            e.Property(x => x.CancellationReason).HasMaxLength(300);
            e.Property(x => x.CouponCode).HasMaxLength(40);
            e.Property(x => x.PaymentMethod).HasMaxLength(30);
            e.Property(x => x.PaymentStatus).HasMaxLength(30);
            e.Property(x => x.DeliveryLatitude).HasPrecision(9, 6);
            e.Property(x => x.DeliveryLongitude).HasPrecision(9, 6);
            e.Property(x => x.Subtotal).HasPrecision(10, 2);
            e.Property(x => x.DiscountAmount).HasPrecision(10, 2);
            e.Property(x => x.DeliveryFee).HasPrecision(10, 2);
            e.Property(x => x.Total).HasPrecision(10, 2);
            e.Property(x => x.PlatformCommissionAmount).HasPrecision(10, 2);
            e.Property(x => x.RestaurantPayoutAmount).HasPrecision(10, 2);
            e.Property(x => x.DeliveryRevenue).HasPrecision(10, 2);
            e.Property(x => x.RestaurantCommissionRate).HasPrecision(5, 4);
            e.Property(x => x.CourierFee).HasPrecision(10, 2);
            e.Property(x => x.DeliveryDistanceKm).HasPrecision(8, 2);
            e.Property(x => x.TipAmount).HasPrecision(10, 2);
            e.Property(x => x.ServiceFee).HasPrecision(10, 2);
            e.Property(x => x.DeliveryCode).HasMaxLength(6);
            e.Property(x => x.CourierAssignmentStatus).HasMaxLength(20);
            e.Property(x => x.PaymentReference).HasMaxLength(120);
            e.Property(x => x.PaymentTransactionId).HasMaxLength(60);
            e.HasIndex(x => new { x.Status, x.CreatedAtUtc });
            e.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Coupon).WithMany().HasForeignKey(x => x.CouponId).OnDelete(DeleteBehavior.SetNull);
            e.HasMany(x => x.Items).WithOne(x => x.Order).HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.StatusHistory).WithOne(x => x.Order).HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany<CourierLocation>().WithOne(x => x.Order).HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<OrderItem>(e =>
        {
            e.Property(x => x.ProductName).HasMaxLength(120);
            e.Property(x => x.OptionsSummary).HasMaxLength(500);
            e.Property(x => x.Note).HasMaxLength(200);
            e.Property(x => x.OptionIds).HasMaxLength(1000);
            e.Property(x => x.UnitPrice).HasPrecision(10, 2);
        });
        b.Entity<OrderStatusHistory>(e =>
        {
            e.Property(x => x.Status).HasMaxLength(30);
            e.Property(x => x.Note).HasMaxLength(300);
            e.HasIndex(x => new { x.OrderId, x.CreatedAtUtc });
        });

        // Reviews, favorites, addresses
        b.Entity<Review>(e =>
        {
            e.HasIndex(x => x.OrderId).IsUnique();
            e.HasIndex(x => new { x.RestaurantId, x.CreatedAtUtc });
            e.Property(x => x.Comment).HasMaxLength(1000);
            e.Property(x => x.RestaurantReply).HasMaxLength(1000);
            e.HasOne(x => x.Order).WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<FavoriteRestaurant>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.RestaurantId }).IsUnique();
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            // Restrict (not cascade) to avoid multiple cascade paths User -> Restaurant -> Favorites on SQL Server.
            e.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<CustomerAddress>(e =>
        {
            e.HasIndex(x => x.UserId);
            e.Property(x => x.Label).HasMaxLength(40);
            e.Property(x => x.Area).HasMaxLength(120);
            e.Property(x => x.Street).HasMaxLength(200);
            e.Property(x => x.Building).HasMaxLength(40);
            e.Property(x => x.Floor).HasMaxLength(20);
            e.Property(x => x.Apartment).HasMaxLength(20);
            e.Property(x => x.Landmark).HasMaxLength(200);
            e.Property(x => x.Phone).HasMaxLength(30);
            e.Property(x => x.Latitude).HasPrecision(9, 6);
            e.Property(x => x.Longitude).HasPrecision(9, 6);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.DeliveryArea).WithMany().HasForeignKey(x => x.AreaId).OnDelete(DeleteBehavior.Restrict);
        });

        // Delivery
        b.Entity<CourierLocation>(e =>
        {
            e.Property(x => x.Latitude).HasPrecision(9, 6);
            e.Property(x => x.Longitude).HasPrecision(9, 6);
            e.Property(x => x.AccuracyMeters).HasPrecision(8, 2);
            e.HasIndex(x => new { x.OrderId, x.CreatedAtUtc });
            e.HasIndex(x => new { x.CourierId, x.CreatedAtUtc });
        });

        b.Entity<OrderCourierRejection>(e =>
        {
            e.Property(x => x.Reason).HasMaxLength(20);
            e.HasIndex(x => new { x.OrderId, x.CourierId });
            e.HasOne(x => x.Order).WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<CashHandover>(e =>
        {
            e.Property(x => x.Amount).HasPrecision(12, 2);
            e.Property(x => x.Notes).HasMaxLength(300);
            e.Property(x => x.Status).HasMaxLength(20);
            e.HasIndex(x => new { x.CourierId, x.CreatedAtUtc });
            e.HasIndex(x => new { x.RestaurantId, x.Status });
            e.HasOne(x => x.Courier).WithMany().HasForeignKey(x => x.CourierId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<OtpCode>(e =>
        {
            e.Property(x => x.Phone).HasMaxLength(20);
            e.Property(x => x.CodeHash).HasMaxLength(64);
            e.Property(x => x.Channel).HasMaxLength(20);
            e.HasIndex(x => new { x.Phone, x.CreatedAtUtc });
        });
        b.Entity<HomeBanner>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(120);
            e.Property(x => x.Subtitle).HasMaxLength(200);
            e.Property(x => x.ImageUrl).HasMaxLength(500);
            e.Property(x => x.LinkUrl).HasMaxLength(300);
            e.Property(x => x.ButtonText).HasMaxLength(40);
            e.HasIndex(x => new { x.IsActive, x.SortOrder });
        });
        b.Entity<Broadcast>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(120);
            e.Property(x => x.Message).HasMaxLength(500);
            e.Property(x => x.Link).HasMaxLength(300);
            e.Property(x => x.Audience).HasMaxLength(20);
        });
        b.Entity<RestaurantMember>(e =>
        {
            e.Property(x => x.Role).HasMaxLength(20);
            e.HasIndex(x => new { x.RestaurantId, x.UserId }).IsUnique();
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.Restaurant).WithMany(x => x.Members).HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<RestaurantApplication>(e =>
        {
            e.Property(x => x.RestaurantName).HasMaxLength(120);
            e.Property(x => x.OwnerName).HasMaxLength(120);
            e.Property(x => x.Phone).HasMaxLength(30);
            e.Property(x => x.Email).HasMaxLength(256);
            e.Property(x => x.Category).HasMaxLength(60);
            e.Property(x => x.StoreType).HasMaxLength(20);
            e.Property(x => x.Address).HasMaxLength(300);
            e.Property(x => x.Notes).HasMaxLength(1000);
            e.Property(x => x.Status).HasMaxLength(20);
            e.Property(x => x.ReviewNote).HasMaxLength(500);
            e.HasIndex(x => new { x.Status, x.CreatedAtUtc });
        });
        b.Entity<PlatformSettings>(e =>
        {
            foreach (var p in new[] { nameof(Domain.PlatformSettings.ServiceFeeFixed), nameof(Domain.PlatformSettings.ServiceFeeMax), nameof(Domain.PlatformSettings.SurgeFee),
                         nameof(Domain.PlatformSettings.ReferralBonus), nameof(Domain.PlatformSettings.ReferralMinOrder) })
                e.Property<decimal>(p).HasPrecision(18, 2);
            e.Property(x => x.ServiceFeePercent).HasPrecision(5, 4);
            e.Property(x => x.PointsPerPound).HasPrecision(9, 4);
            e.Property(x => x.PointValue).HasPrecision(9, 4);
            e.Property(x => x.SurgeFrom).HasMaxLength(5);
            e.Property(x => x.SurgeTo).HasMaxLength(5);
        });
        b.Entity<PointsTransaction>(e =>
        {
            e.Property(x => x.Reason).HasMaxLength(200);
            e.HasIndex(x => new { x.UserId, x.CreatedAtUtc });
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<OrderIssue>(e =>
        {
            e.Property(x => x.Type).HasMaxLength(30);
            e.Property(x => x.Status).HasMaxLength(20);
            e.Property(x => x.Description).HasMaxLength(1000);
            e.Property(x => x.PhotoUrl).HasMaxLength(500);
            e.Property(x => x.ResolutionNote).HasMaxLength(500);
            e.Property(x => x.RefundAmount).HasPrecision(18, 2);
            e.HasIndex(x => new { x.Status, x.CreatedAtUtc });
            e.HasOne(x => x.Order).WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PushSubscription>(e =>
        {
            e.Property(x => x.Endpoint).HasMaxLength(800);
            e.Property(x => x.P256dh).HasMaxLength(120);
            e.Property(x => x.Auth).HasMaxLength(40);
            e.Property(x => x.UserAgent).HasMaxLength(200);
            e.HasIndex(x => x.Endpoint).IsUnique();
            e.HasIndex(x => x.UserId);
        });
        b.Entity<RefreshToken>(e =>
        {
            e.Property(x => x.TokenHash).HasMaxLength(64);
            e.Property(x => x.CreatedByIp).HasMaxLength(64);
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasIndex(x => new { x.UserId, x.ExpiresAtUtc });
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<AuditLog>(e =>
        {
            e.Property(x => x.UserName).HasMaxLength(120);
            e.Property(x => x.Role).HasMaxLength(20);
            e.Property(x => x.Method).HasMaxLength(10);
            e.Property(x => x.Path).HasMaxLength(300);
            e.Property(x => x.Ip).HasMaxLength(64);
            e.HasIndex(x => x.CreatedAtUtc);
            e.HasIndex(x => new { x.UserId, x.CreatedAtUtc });
        });

        // Finance
        b.Entity<FinancialSettlement>(e =>
        {
            e.Property(x => x.Amount).HasPrecision(10, 2);
            e.HasIndex(x => new { x.OrderId, x.SettlementType }).IsUnique();
            e.HasOne(x => x.Order).WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.BeneficiaryUser).WithMany().HasForeignKey(x => x.BeneficiaryUserId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<WalletAccount>(e =>
        {
            e.Property(x => x.Balance).HasPrecision(12, 2);
            e.Property(x => x.Currency).HasMaxLength(3);
            e.HasIndex(x => x.UserId).IsUnique();
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<WalletTransaction>(e =>
        {
            e.Property(x => x.Amount).HasPrecision(12, 2);
            e.Property(x => x.BalanceAfter).HasPrecision(12, 2);
            e.Property(x => x.Type).HasMaxLength(10);
            e.HasOne(x => x.WalletAccount).WithMany().HasForeignKey(x => x.WalletAccountId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.TopUpRequestId).IsUnique().HasFilter("[TopUpRequestId] IS NOT NULL");
            e.HasIndex(x => new { x.WalletAccountId, x.CreatedAtUtc });
            e.HasIndex(x => new { x.OrderId, x.Type });
        });
        b.Entity<WalletTopUpRequest>(e =>
        {
            e.Property(x => x.Amount).HasPrecision(12, 2);
            e.Property(x => x.TransferReference).HasMaxLength(100);
            e.Property(x => x.Status).HasMaxLength(20);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.ReviewedByUser).WithMany().HasForeignKey(x => x.ReviewedByUserId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.UserId, x.CreatedAtUtc });
            e.HasIndex(x => x.TransferReference);
        });

        // Home food: shared baskets and banquets
        b.Entity<GroupOrder>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(12);
            e.HasIndex(x => x.Code).IsUnique();
            e.HasIndex(x => new { x.HostUserId, x.RestaurantId });
            e.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.HostUser).WithMany().HasForeignKey(x => x.HostUserId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Items).WithOne(x => x.GroupOrder).HasForeignKey(x => x.GroupOrderId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<GroupOrderItem>(e =>
        {
            e.Property(x => x.MemberName).HasMaxLength(60);
            e.Property(x => x.OptionIds).HasMaxLength(1000);
            e.Property(x => x.Note).HasMaxLength(200);
        });
        b.Entity<BanquetRequest>(e =>
        {
            e.Property(x => x.Budget).HasPrecision(12, 2);
            e.Property(x => x.Details).HasMaxLength(1000);
            e.Property(x => x.ContactPhone).HasMaxLength(30);
            e.Property(x => x.Status).HasMaxLength(20);
            e.HasIndex(x => new { x.Status, x.EventDate });
            e.HasIndex(x => new { x.CustomerId, x.CreatedAtUtc });
            e.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Area).WithMany().HasForeignKey(x => x.AreaId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Quotes).WithOne(x => x.Request).HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<BanquetQuote>(e =>
        {
            e.Property(x => x.Price).HasPrecision(12, 2);
            e.Property(x => x.Note).HasMaxLength(500);
            e.Property(x => x.Status).HasMaxLength(20);
            e.HasIndex(x => new { x.RequestId, x.RestaurantId }).IsUnique();
            e.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Restrict);
        });

        // Notifications
        b.Entity<UserNotification>(e =>
        {
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => new { x.UserId, x.IsRead, x.CreatedAtUtc });
            e.Property(x => x.Title).HasMaxLength(160);
            e.Property(x => x.Type).HasMaxLength(30);
        });

        // Promotions
        b.Entity<Coupon>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Code).HasMaxLength(40);
            e.Property(x => x.Description).HasMaxLength(160);
            e.Property(x => x.DiscountType).HasMaxLength(20);
            e.Property(x => x.DiscountValue).HasPrecision(10, 2);
            e.Property(x => x.MinOrderAmount).HasPrecision(10, 2);
            e.Property(x => x.MaxDiscountAmount).HasPrecision(10, 2);
            e.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<CouponRedemption>(e =>
        {
            e.Property(x => x.DiscountAmount).HasPrecision(10, 2);
            e.HasIndex(x => new { x.CouponId, x.UserId, x.CreatedAtUtc });
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Order).WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Coupon).WithMany(x => x.Redemptions).HasForeignKey(x => x.CouponId).OnDelete(DeleteBehavior.Restrict);
        });
    }
    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) { SyncSearchText(); return base.SaveChangesAsync(cancellationToken); }
    public override int SaveChanges() { SyncSearchText(); return base.SaveChanges(); }

    private void SyncSearchText()
    {
        foreach (var e in ChangeTracker.Entries<Restaurant>().Where(x => x.State is EntityState.Added or EntityState.Modified))
            e.Entity.SearchText = Clip(Arabic.Normalize($"{e.Entity.Name} {e.Entity.NameEn} {e.Entity.Category} {e.Entity.Description}"));
        foreach (var e in ChangeTracker.Entries<Product>().Where(x => x.State is EntityState.Added or EntityState.Modified))
            e.Entity.SearchText = Clip(Arabic.Normalize($"{e.Entity.Name} {e.Entity.NameEn} {e.Entity.Description}"));
    }
    private static string Clip(string s) => s.Length > 1000 ? s[..1000] : s;
}
