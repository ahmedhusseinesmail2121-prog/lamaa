using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Catalog;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Management;

public sealed record RestaurantRequest(
    string Name, string? NameEn, string? Description, string? Category, string? ImageUrl, string? LogoUrl, string? Address, string? Phone,
    decimal DeliveryFee, int DeliveryMinutes, decimal MinOrderAmount, bool IsOpen = true, decimal? Latitude = null, decimal? Longitude = null);
public sealed record CreateRestaurantRequest(
    string Name, string? NameEn, string? Description, string? Category, string? ImageUrl, string? LogoUrl, string? Address, string? Phone,
    decimal DeliveryFee, int DeliveryMinutes, decimal MinOrderAmount, Guid? OwnerUserId,
    string? OwnerFullName = null, string? OwnerEmail = null, string? OwnerPassword = null, bool IsFeatured = false,
    decimal? Latitude = null, decimal? Longitude = null, string? StoreType = null);
public sealed record AvailabilityRequest(bool IsOpen);
public sealed record BusyRequest(int ExtraMinutes, int DurationMinutes);
public sealed record MenuCategoryRequest(string Name, int SortOrder);
public sealed record OptionRequest(Guid? Id, string Name, decimal PriceDelta, bool IsAvailable = true);
public sealed record OptionGroupRequest(Guid? Id, string Name, int MinSelect, int MaxSelect, List<OptionRequest> Options);
public sealed record ProductRequest(string Name, string? NameEn, string? Description, string? ImageUrl, decimal Price, Guid? MenuCategoryId, bool IsAvailable = true, bool IsPopular = false, int SortOrder = 0, List<OptionGroupRequest>? OptionGroups = null);
public sealed record HourRequest(int DayOfWeek, string OpensAt, string ClosesAt);
public sealed record HoursRequest(List<HourRequest> Hours);
public sealed record ZoneRequest(Guid AreaId, decimal DeliveryFee, decimal? MinOrderAmount, int? DeliveryMinutes);
public sealed record ZonesRequest(List<ZoneRequest> Zones);
public sealed record ProductAvailabilityRequest(bool IsAvailable);
public sealed record ReviewReplyRequest(string Reply);

[ApiController]
[Authorize(Roles = $"{Roles.Admin},{Roles.Restaurant}")]
[Route("api/v1/management/restaurants")]
[RequirePermission(Permissions.Catalog)]
public sealed class RestaurantManagementController(LammaDbContext db) : ControllerBase
{
    private bool IsAdmin => User.IsInRole(Roles.Admin);

    [HttpGet("mine")]
    public async Task<IActionResult> Mine(CancellationToken ct)
    {
        var userId = User.GetUserId();
        var query = db.Restaurants.AsNoTracking().AsQueryable();
        if (!IsAdmin) query = query.Where(x => x.OwnerUserId == userId || x.Members.Any(m => m.UserId == userId));
        var rows = await query.OrderBy(x => x.Name).Select(x => new
        {
            x.Id, x.Name, x.NameEn, x.Description, x.Category, x.StoreType, x.ImageUrl, x.LogoUrl, x.Address, x.Phone, x.Rating, x.RatingCount,
            x.DeliveryFee, x.DeliveryMinutes, x.MinOrderAmount, x.IsOpen, x.IsActive, x.IsFeatured, x.Latitude, x.Longitude, x.OwnerUserId,
            x.CommissionRate, x.BusyExtraMinutes, x.BusyUntilUtc,
            owner = x.OwnerUser == null ? null : new { x.OwnerUser.FullName, x.OwnerUser.Email },
            myRole = IsAdmin || x.OwnerUserId == userId ? "Owner" : x.Members.Where(m => m.UserId == userId).Select(m => m.Role).FirstOrDefault(),
            productsCount = x.Products.Count,
            openOrders = db.Orders.Count(o => o.RestaurantId == x.Id && o.Status != OrderStatuses.Delivered && o.Status != OrderStatuses.Cancelled && o.Status != OrderStatuses.AwaitingPayment)
        }).ToListAsync(ct);
        return Ok(rows);
    }

    [HttpGet("{id:guid}/menu")]
    public async Task<IActionResult> Menu(Guid id, CancellationToken ct)
    {
        await RequireManaged(id, ct);
        var categories = await db.MenuCategories.AsNoTracking().Where(x => x.RestaurantId == id).OrderBy(x => x.SortOrder).ThenBy(x => x.Name)
            .Select(x => new { x.Id, x.Name, x.SortOrder, productsCount = x.Products.Count }).ToListAsync(ct);
        var products = await db.Products.AsNoTracking().Where(x => x.RestaurantId == id).OrderBy(x => x.SortOrder).ThenBy(x => x.Name)
            .Select(x => new
            {
                x.Id, x.MenuCategoryId, x.Name, x.NameEn, x.Description, x.ImageUrl, x.Price, x.IsAvailable, x.IsPopular, x.SortOrder,
                optionGroups = x.OptionGroups.OrderBy(g => g.SortOrder).Select(g => new
                {
                    g.Id, g.Name, g.MinSelect, g.MaxSelect,
                    options = g.Options.OrderBy(o => o.SortOrder).Select(o => new { o.Id, o.Name, o.PriceDelta, o.IsAvailable }).ToList()
                }).ToList()
            })
            .ToListAsync(ct);
        return Ok(new { categories, products });
    }

    [HttpPost]
    [Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> Create(CreateRestaurantRequest request, CancellationToken ct)
    {
        Guid? ownerId = request.OwnerUserId;
        if (ownerId.HasValue && !await db.Users.AnyAsync(x => x.Id == ownerId && x.Role == Roles.Restaurant, ct))
            throw ApiException.BadRequest("حساب مدير المطعم غير موجود أو دوره غير صحيح.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (!ownerId.HasValue && !string.IsNullOrWhiteSpace(request.OwnerEmail))
        {
            var email = request.OwnerEmail.Trim().ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(request.OwnerFullName) || request.OwnerPassword is null || request.OwnerPassword.Length < 10)
                throw ApiException.BadRequest("لإنشاء حساب مدير المطعم: الاسم مطلوب وكلمة المرور 10 أحرف على الأقل.");
            if (await db.Users.AnyAsync(x => x.Email == email, ct)) throw ApiException.Conflict("بريد مدير المطعم مستخدم بالفعل.");
            var owner = new User { FullName = request.OwnerFullName.Trim(), Email = email, Role = Roles.Restaurant, PhoneNumber = Text.Clean(request.Phone, 30) };
            owner.PasswordHash = new PasswordHasher<User>().HashPassword(owner, request.OwnerPassword);
            db.Users.Add(owner);
            ownerId = owner.Id;
        }

        var restaurant = new Restaurant { OwnerUserId = ownerId, IsFeatured = request.IsFeatured, StoreType = StoreTypes.Normalize(request.StoreType) };
        Apply(restaurant, new RestaurantRequest(request.Name, request.NameEn, request.Description, request.Category, request.ImageUrl, request.LogoUrl,
            request.Address, request.Phone, request.DeliveryFee, request.DeliveryMinutes, request.MinOrderAmount, true, request.Latitude, request.Longitude));
        db.Restaurants.Add(restaurant);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Created($"/api/v1/catalog/restaurants/{restaurant.Id}", new { restaurant.Id, restaurant.Name, restaurant.OwnerUserId });
    }

    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, RestaurantRequest request, CancellationToken ct)
    {
        var restaurant = await RequireManaged(id, ct);
        Apply(restaurant, request);
        await db.SaveChangesAsync(ct);
        return Ok(new { restaurant.Id, restaurant.Name, restaurant.IsOpen });
    }

    [HttpPatch("{id:guid}/availability")]
    public async Task<IActionResult> Availability(Guid id, AvailabilityRequest request, CancellationToken ct)
    {
        var restaurant = await RequireManaged(id, ct);
        restaurant.IsOpen = request.IsOpen;
        await db.SaveChangesAsync(ct);
        return Ok(new { restaurant.Id, restaurant.IsOpen });
    }

    /// <summary>Busy mode: adds preparation minutes to delivery estimates for a while instead of closing.</summary>
    [HttpPatch("{id:guid}/busy")]
    public async Task<IActionResult> Busy(Guid id, BusyRequest request, CancellationToken ct)
    {
        var restaurant = await RequireManaged(id, ct);
        if (request.ExtraMinutes is < 0 or > 120 || request.DurationMinutes is < 0 or > 480) throw ApiException.BadRequest("القيم غير صحيحة.");
        restaurant.BusyExtraMinutes = request.ExtraMinutes;
        restaurant.BusyUntilUtc = request.ExtraMinutes == 0 || request.DurationMinutes == 0 ? null : DateTime.UtcNow.AddMinutes(request.DurationMinutes);
        await db.SaveChangesAsync(ct);
        return Ok(new { restaurant.BusyExtraMinutes, restaurant.BusyUntilUtc });
    }

    // ---------------- Menu categories ----------------

    [HttpPost("{id:guid}/categories")]
    public async Task<IActionResult> AddCategory(Guid id, MenuCategoryRequest request, CancellationToken ct)
    {
        await RequireManaged(id, ct);
        var name = Text.Clean(request.Name, 80);
        if (name.Length < 2) throw ApiException.BadRequest("اكتب اسم القسم.");
        if (await db.MenuCategories.AnyAsync(x => x.RestaurantId == id && x.Name == name, ct)) throw ApiException.Conflict("القسم ده موجود بالفعل.");
        var category = new MenuCategory { RestaurantId = id, Name = name, SortOrder = request.SortOrder };
        db.MenuCategories.Add(category);
        await db.SaveChangesAsync(ct);
        return Ok(new { category.Id, category.Name, category.SortOrder });
    }

    [HttpPut("{id:guid}/categories/{categoryId:guid}")]
    public async Task<IActionResult> UpdateCategory(Guid id, Guid categoryId, MenuCategoryRequest request, CancellationToken ct)
    {
        await RequireManaged(id, ct);
        var category = await db.MenuCategories.FirstOrDefaultAsync(x => x.Id == categoryId && x.RestaurantId == id, ct) ?? throw ApiException.NotFound("القسم غير موجود.");
        var name = Text.Clean(request.Name, 80);
        if (name.Length < 2) throw ApiException.BadRequest("اكتب اسم القسم.");
        category.Name = name; category.SortOrder = request.SortOrder;
        await db.SaveChangesAsync(ct);
        return Ok(new { category.Id, category.Name, category.SortOrder });
    }

    [HttpDelete("{id:guid}/categories/{categoryId:guid}")]
    public async Task<IActionResult> DeleteCategory(Guid id, Guid categoryId, CancellationToken ct)
    {
        await RequireManaged(id, ct);
        var category = await db.MenuCategories.FirstOrDefaultAsync(x => x.Id == categoryId && x.RestaurantId == id, ct) ?? throw ApiException.NotFound("القسم غير موجود.");
        await db.Products.Where(x => x.MenuCategoryId == categoryId).ExecuteUpdateAsync(s => s.SetProperty(x => x.MenuCategoryId, (Guid?)null), ct);
        db.MenuCategories.Remove(category);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    // ---------------- Products ----------------

    [HttpPost("{restaurantId:guid}/products")]
    public async Task<IActionResult> AddProduct(Guid restaurantId, ProductRequest request, CancellationToken ct)
    {
        await RequireManaged(restaurantId, ct);
        var product = new Product { RestaurantId = restaurantId };
        await ApplyAsync(product, restaurantId, request, ct);
        ApplyOptionGroups(product, request.OptionGroups);
        db.Products.Add(product);
        await db.SaveChangesAsync(ct);
        return Ok(new { product.Id, product.Name });
    }

    [HttpPut("{restaurantId:guid}/products/{productId:guid}")]
    public async Task<IActionResult> UpdateProduct(Guid restaurantId, Guid productId, ProductRequest request, CancellationToken ct)
    {
        await RequireManaged(restaurantId, ct);
        var product = await db.Products.Include(x => x.OptionGroups).ThenInclude(g => g.Options)
            .FirstOrDefaultAsync(x => x.Id == productId && x.RestaurantId == restaurantId, ct) ?? throw ApiException.NotFound("المنتج غير موجود.");
        await ApplyAsync(product, restaurantId, request, ct);
        if (request.OptionGroups is not null) ApplyOptionGroups(product, request.OptionGroups);
        await db.SaveChangesAsync(ct);
        return Ok(new { product.Id, product.Name });
    }

    [HttpPatch("{restaurantId:guid}/products/{productId:guid}/availability")]
    public async Task<IActionResult> ProductAvailability(Guid restaurantId, Guid productId, ProductAvailabilityRequest request, CancellationToken ct)
    {
        await RequireManaged(restaurantId, ct);
        var product = await db.Products.FirstOrDefaultAsync(x => x.Id == productId && x.RestaurantId == restaurantId, ct) ?? throw ApiException.NotFound("المنتج غير موجود.");
        product.IsAvailable = request.IsAvailable;
        await db.SaveChangesAsync(ct);
        return Ok(new { product.Id, product.IsAvailable });
    }

    /// <summary>Soft delete: hides the product so historical orders keep their references.</summary>
    [HttpDelete("{restaurantId:guid}/products/{productId:guid}")]
    public async Task<IActionResult> DeleteProduct(Guid restaurantId, Guid productId, CancellationToken ct)
    {
        await RequireManaged(restaurantId, ct);
        var product = await db.Products.FirstOrDefaultAsync(x => x.Id == productId && x.RestaurantId == restaurantId, ct) ?? throw ApiException.NotFound("المنتج غير موجود.");
        product.IsAvailable = false;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    // ---------------- Opening hours ----------------

    [HttpGet("{id:guid}/hours")]
    public async Task<IActionResult> Hours(Guid id, CancellationToken ct)
    {
        await RequireManaged(id, ct);
        var rows = await db.RestaurantOpeningHours.AsNoTracking().Where(x => x.RestaurantId == id).OrderBy(x => x.DayOfWeek).ThenBy(x => x.OpensAt).ToListAsync(ct);
        return Ok(rows.Select(x => new { x.DayOfWeek, opensAt = x.OpensAt.ToString("HH:mm"), closesAt = x.ClosesAt.ToString("HH:mm") }));
    }

    /// <summary>Replaces the weekly schedule. An empty list means "always open" (only the manual switch applies).</summary>
    [HttpPut("{id:guid}/hours")]
    public async Task<IActionResult> SetHours(Guid id, HoursRequest request, CancellationToken ct)
    {
        await RequireManaged(id, ct);
        var slots = new List<RestaurantOpeningHour>();
        foreach (var h in request.Hours ?? [])
        {
            if (h.DayOfWeek is < 0 or > 6) throw ApiException.BadRequest("اليوم غير صحيح.");
            if (!RestaurantRules.TryParseTime(h.OpensAt, out var opens) || !RestaurantRules.TryParseTime(h.ClosesAt, out var closes))
                throw ApiException.BadRequest($"اكتب المواعيد بصيغة 24 ساعة زي 11:00 و 23:30 (يوم {RestaurantRules.DayName(h.DayOfWeek)}).");
            slots.Add(new RestaurantOpeningHour { RestaurantId = id, DayOfWeek = h.DayOfWeek, OpensAt = opens, ClosesAt = closes });
        }
        if (slots.GroupBy(x => x.DayOfWeek).Any(g => g.Count() > 3)) throw ApiException.BadRequest("أقصى حاجة 3 فترات في اليوم.");
        await db.RestaurantOpeningHours.Where(x => x.RestaurantId == id).ExecuteDeleteAsync(ct);
        db.RestaurantOpeningHours.AddRange(slots);
        await db.SaveChangesAsync(ct);
        var restaurant = await db.Restaurants.AsNoTracking().FirstAsync(x => x.Id == id, ct);
        var (openNow, nextOpening) = await RestaurantRules.OpenStatusAsync(db, restaurant, ct);
        return Ok(new { saved = slots.Count, isOpenNow = openNow, nextOpening });
    }

    // ---------------- Delivery zones ----------------

    [HttpGet("{id:guid}/zones")]
    public async Task<IActionResult> Zones(Guid id, CancellationToken ct)
    {
        await RequireManaged(id, ct);
        return Ok(await db.RestaurantDeliveryZones.AsNoTracking().Where(x => x.RestaurantId == id).OrderBy(x => x.Area!.Name)
            .Select(x => new { x.AreaId, areaName = x.Area!.Name, city = x.Area.City, x.DeliveryFee, x.MinOrderAmount, x.DeliveryMinutes }).ToListAsync(ct));
    }

    /// <summary>Replaces the delivery zones. An empty list means the restaurant delivers everywhere with its default terms.</summary>
    [HttpPut("{id:guid}/zones")]
    public async Task<IActionResult> SetZones(Guid id, ZonesRequest request, CancellationToken ct)
    {
        await RequireManaged(id, ct);
        var zones = request.Zones ?? [];
        if (zones.Select(x => x.AreaId).Distinct().Count() != zones.Count) throw ApiException.BadRequest("فيه منطقة متكررة.");
        var areaIds = zones.Select(x => x.AreaId).ToList();
        if (await db.DeliveryAreas.CountAsync(x => areaIds.Contains(x.Id), ct) != areaIds.Count) throw ApiException.BadRequest("فيه منطقة غير موجودة.");
        foreach (var z in zones)
        {
            if (z.DeliveryFee is < 0 or > 500) throw ApiException.BadRequest("رسوم التوصيل غير صحيحة.");
            if (z.MinOrderAmount is < 0 or > 10000) throw ApiException.BadRequest("الحد الأدنى للطلب غير صحيح.");
            if (z.DeliveryMinutes is < 5 or > 240) throw ApiException.BadRequest("وقت التوصيل يجب أن يكون بين 5 و240 دقيقة.");
        }
        await db.RestaurantDeliveryZones.Where(x => x.RestaurantId == id).ExecuteDeleteAsync(ct);
        db.RestaurantDeliveryZones.AddRange(zones.Select(z => new RestaurantDeliveryZone
        {
            RestaurantId = id, AreaId = z.AreaId, DeliveryFee = z.DeliveryFee, MinOrderAmount = z.MinOrderAmount, DeliveryMinutes = z.DeliveryMinutes
        }));
        await db.SaveChangesAsync(ct);
        return Ok(new { saved = zones.Count });
    }

    // ---------------- Insights ----------------

    [HttpGet("{id:guid}/stats")]
    public async Task<IActionResult> Stats(Guid id, [FromQuery] int days = 7, CancellationToken ct = default)
    {
        var restaurant = await RequireManaged(id, ct);
        days = Math.Clamp(days, 1, 90);
        var since = DateTime.UtcNow.Date.AddDays(-(days - 1));
        var todayStart = DateTime.UtcNow.Date;
        var orders = db.Orders.AsNoTracking().Where(x => x.RestaurantId == id).Where(OrderStatuses.VisibleToRestaurant);

        var period = await orders.Where(x => x.CreatedAtUtc >= since)
            .Select(x => new { x.CreatedAtUtc, x.Status, x.RestaurantPayoutAmount, x.Subtotal, x.DiscountAmount }).ToListAsync(ct);
        var delivered = period.Where(x => x.Status == OrderStatuses.Delivered).ToList();
        var series = Enumerable.Range(0, days).Select(i => since.AddDays(i)).Select(day => new
        {
            date = day,
            orders = period.Count(x => x.CreatedAtUtc.Date == day && x.Status != OrderStatuses.Cancelled),
            revenue = delivered.Where(x => x.CreatedAtUtc.Date == day).Sum(x => x.Subtotal - x.DiscountAmount)
        }).ToList();
        var topProducts = await db.OrderItems.AsNoTracking()
            .Where(x => x.Order!.RestaurantId == id && x.Order.CreatedAtUtc >= since && x.Order.Status != OrderStatuses.Cancelled)
            .GroupBy(x => new { x.ProductId, x.ProductName })
            .Select(g => new { g.Key.ProductId, name = g.Key.ProductName, quantity = g.Sum(x => x.Quantity), revenue = g.Sum(x => x.UnitPrice * x.Quantity) })
            .OrderByDescending(x => x.quantity).Take(5).ToListAsync(ct);
        var todayOrders = period.Where(x => x.CreatedAtUtc >= todayStart).ToList();

        return Ok(new
        {
            restaurant = new { restaurant.Id, restaurant.Name, restaurant.IsOpen, restaurant.Rating, restaurant.RatingCount },
            today = new
            {
                orders = todayOrders.Count(x => x.Status != OrderStatuses.Cancelled),
                revenue = todayOrders.Where(x => x.Status == OrderStatuses.Delivered).Sum(x => x.Subtotal - x.DiscountAmount),
                cancelled = todayOrders.Count(x => x.Status == OrderStatuses.Cancelled)
            },
            period = new
            {
                days,
                orders = period.Count(x => x.Status != OrderStatuses.Cancelled),
                delivered = delivered.Count,
                cancelled = period.Count(x => x.Status == OrderStatuses.Cancelled),
                grossSales = delivered.Sum(x => x.Subtotal - x.DiscountAmount),
                netPayout = delivered.Sum(x => x.RestaurantPayoutAmount),
                averageBasket = delivered.Count == 0 ? 0 : decimal.Round(delivered.Average(x => x.Subtotal - x.DiscountAmount), 2)
            },
            openOrders = await orders.CountAsync(x => x.Status != OrderStatuses.Delivered && x.Status != OrderStatuses.Cancelled, ct),
            pendingOrders = await orders.CountAsync(x => x.Status == OrderStatuses.Pending, ct),
            series,
            topProducts
        });
    }

    [HttpGet("{id:guid}/reviews")]
    public async Task<IActionResult> Reviews(Guid id, CancellationToken ct)
    {
        await RequireManaged(id, ct);
        return Ok(await db.Reviews.AsNoTracking().Where(x => x.RestaurantId == id).OrderByDescending(x => x.CreatedAtUtc).Take(100)
            .Select(x => new { x.Id, x.Rating, x.Comment, x.RestaurantReply, x.CreatedAtUtc, customer = x.Customer!.FullName, orderNumber = x.Order!.OrderNumber })
            .ToListAsync(ct));
    }

    [HttpPost("{id:guid}/reviews/{reviewId:guid}/reply")]
    public async Task<IActionResult> Reply(Guid id, Guid reviewId, ReviewReplyRequest request, CancellationToken ct)
    {
        await RequireManaged(id, ct);
        var review = await db.Reviews.FirstOrDefaultAsync(x => x.Id == reviewId && x.RestaurantId == id, ct) ?? throw ApiException.NotFound("التقييم غير موجود.");
        review.RestaurantReply = Text.CleanOrNull(request.Reply, 1000);
        await db.SaveChangesAsync(ct);
        return Ok(new { review.Id, review.RestaurantReply });
    }

    // ---------------- helpers ----------------

    private static void Apply(Restaurant r, RestaurantRequest request)
    {
        var name = Text.Clean(request.Name, 120);
        if (name.Length < 2) throw ApiException.BadRequest("اسم المطعم مطلوب.");
        if (request.DeliveryFee < 0 || request.DeliveryFee > 500) throw ApiException.BadRequest("رسوم التوصيل غير صحيحة.");
        if (request.DeliveryMinutes is < 5 or > 240) throw ApiException.BadRequest("وقت التوصيل يجب أن يكون بين 5 و240 دقيقة.");
        if (request.MinOrderAmount < 0 || request.MinOrderAmount > 10000) throw ApiException.BadRequest("الحد الأدنى للطلب غير صحيح.");
        if (!Text.ValidCoordinates(request.Latitude, request.Longitude)) throw ApiException.BadRequest("إحداثيات المطعم غير صحيحة.");
        r.Name = name; r.NameEn = Text.Clean(request.NameEn, 120); r.Description = Text.Clean(request.Description, 500);
        r.Category = Text.Clean(request.Category, 60); r.ImageUrl = Text.Clean(request.ImageUrl, 1000); r.LogoUrl = Text.Clean(request.LogoUrl, 1000);
        r.Address = Text.Clean(request.Address, 300); r.Phone = Text.Clean(request.Phone, 30);
        r.DeliveryFee = request.DeliveryFee; r.DeliveryMinutes = request.DeliveryMinutes; r.MinOrderAmount = request.MinOrderAmount;
        r.IsOpen = request.IsOpen; r.Latitude = request.Latitude; r.Longitude = request.Longitude;
    }

    private async Task ApplyAsync(Product p, Guid restaurantId, ProductRequest request, CancellationToken ct)
    {
        var name = Text.Clean(request.Name, 120);
        if (name.Length < 2) throw ApiException.BadRequest("اسم المنتج مطلوب.");
        if (request.Price <= 0 || request.Price > 100000) throw ApiException.BadRequest("سعر المنتج غير صحيح.");
        if (request.MenuCategoryId.HasValue && !await db.MenuCategories.AnyAsync(x => x.Id == request.MenuCategoryId && x.RestaurantId == restaurantId, ct))
            throw ApiException.BadRequest("قسم المنيو غير موجود.");
        p.Name = name; p.NameEn = Text.Clean(request.NameEn, 120); p.Description = Text.Clean(request.Description, 500);
        p.ImageUrl = Text.Clean(request.ImageUrl, 1000); p.Price = decimal.Round(request.Price, 2); p.MenuCategoryId = request.MenuCategoryId;
        p.IsAvailable = request.IsAvailable; p.IsPopular = request.IsPopular; p.SortOrder = request.SortOrder;
    }

    /// <summary>
    /// New entities are added to the context explicitly: their Guid keys are set client-side, so EF would otherwise
    /// treat them as existing rows when discovered through navigation.
    /// Upserts option groups by id so existing option ids stay stable (carts and reorders keep working);
    /// groups/options missing from the request are removed.
    /// </summary>
    private void ApplyOptionGroups(Product product, List<OptionGroupRequest>? groups)
    {
        groups ??= [];
        if (groups.Count > 10) throw ApiException.BadRequest("أقصى عدد 10 مجموعات إضافات للصنف.");
        var keepGroupIds = new HashSet<Guid>();
        var groupSort = 0;
        foreach (var g in groups)
        {
            var name = Text.Clean(g.Name, 80);
            if (name.Length < 2) throw ApiException.BadRequest("اكتب اسم مجموعة الإضافات (مثلًا: الحجم).");
            var options = (g.Options ?? []).Where(o => !string.IsNullOrWhiteSpace(o.Name)).ToList();
            if (options.Count == 0) throw ApiException.BadRequest($"ضيف اختيار واحد على الأقل في «{name}».");
            if (options.Count > 30) throw ApiException.BadRequest($"أقصى عدد 30 اختيار في «{name}».");
            if (g.MinSelect < 0 || g.MaxSelect < 1 || g.MinSelect > g.MaxSelect || g.MaxSelect > options.Count)
                throw ApiException.BadRequest($"عدد الاختيارات في «{name}» غير منطقي: الأقل {g.MinSelect} والأقصى {g.MaxSelect} من {options.Count}.");
            if (options.Any(o => o.PriceDelta is < 0 or > 10000)) throw ApiException.BadRequest($"سعر إضافة في «{name}» غير صحيح.");

            var group = g.Id.HasValue ? product.OptionGroups.FirstOrDefault(x => x.Id == g.Id) : null;
            if (group is null) { group = new ProductOptionGroup { ProductId = product.Id }; product.OptionGroups.Add(group); db.ProductOptionGroups.Add(group); }
            group.Name = name; group.MinSelect = g.MinSelect; group.MaxSelect = g.MaxSelect; group.SortOrder = groupSort++;
            keepGroupIds.Add(group.Id);

            var keepOptionIds = new HashSet<Guid>();
            var optionSort = 0;
            foreach (var o in options)
            {
                var option = o.Id.HasValue ? group.Options.FirstOrDefault(x => x.Id == o.Id) : null;
                if (option is null) { option = new ProductOption { GroupId = group.Id }; group.Options.Add(option); db.ProductOptions.Add(option); }
                option.Name = Text.Clean(o.Name, 80); option.PriceDelta = decimal.Round(o.PriceDelta, 2); option.IsAvailable = o.IsAvailable; option.SortOrder = optionSort++;
                keepOptionIds.Add(option.Id);
            }
            foreach (var removed in group.Options.Where(x => !keepOptionIds.Contains(x.Id)).ToList()) { group.Options.Remove(removed); db.ProductOptions.Remove(removed); }
        }
        foreach (var removed in product.OptionGroups.Where(x => !keepGroupIds.Contains(x.Id)).ToList()) { product.OptionGroups.Remove(removed); db.ProductOptionGroups.Remove(removed); }
    }

    private async Task<Restaurant> RequireManaged(Guid id, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var isAdmin = IsAdmin;
        return await db.Restaurants.FirstOrDefaultAsync(x => x.Id == id && (isAdmin || x.OwnerUserId == userId || x.Members.Any(m => m.UserId == userId && m.Role == "Manager")), ct)
            ?? throw ApiException.NotFound("المطعم غير موجود أو لا تملك صلاحية إدارته.");
    }
}
