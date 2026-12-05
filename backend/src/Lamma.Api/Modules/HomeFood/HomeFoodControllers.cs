using System.Data;
using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Catalog;
using Lamma.Api.Modules.Notifications;
using Lamma.Api.Modules.Orders;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.HomeFood;

public sealed record DailyDishRequest(DateOnly? Date, int? Portions);
public sealed record CookProfileRequest(string? Story, string? SocialUrl);
public sealed record CreateGroupOrderRequest(Guid RestaurantId);
public sealed record GroupItemRequest(Guid ProductId, int Quantity, List<Guid>? OptionIds = null, string? Note = null);
public sealed record GroupStatusRequest(bool Closed);
public sealed record CreateBanquetRequest(Guid AreaId, DateOnly EventDate, int People, decimal? Budget, string Details, string Phone);
public sealed record BanquetQuoteRequest(decimal Price, string? Note);

public static class HomeFoodRules
{
    public static DateOnly Today() => DateOnly.FromDateTime(RestaurantRules.LocalNow());

    public static DateOnly LocalDate(DateTime utc) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), RestaurantRules.PlatformTimeZone));

    private static readonly string[] SocialHosts = ["tiktok.com", "facebook.com", "instagram.com", "youtube.com", "youtu.be"];

    /// <summary>Only https links to known social networks, so a cook page can't send customers anywhere else.</summary>
    public static string CleanSocialUrl(string? value)
    {
        var text = (value ?? "").Trim();
        if (text.Length == 0) return "";
        if (text.Length > 300 || !Uri.TryCreate(text, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps || uri.UserInfo.Length > 0
            || !SocialHosts.Any(h => uri.Host.Equals(h, StringComparison.OrdinalIgnoreCase) || uri.Host.EndsWith("." + h, StringComparison.OrdinalIgnoreCase)))
            throw ApiException.BadRequest("الرابط لازم يبدأ بـ https ويكون من تيك توك أو فيسبوك أو إنستجرام أو يوتيوب.");
        return uri.AbsoluteUri;
    }
}

/// <summary>Public "dish of the day" feed.</summary>
[ApiController]
[Route("api/v1/home-food")]
public sealed class HomeFoodController(LammaDbContext db) : ControllerBase
{
    [HttpGet("daily")]
    public async Task<IActionResult> Daily([FromQuery] Guid? areaId, CancellationToken ct)
    {
        var today = HomeFoodRules.Today();
        var tomorrow = today.AddDays(1);
        var rows = await db.Products.AsNoTracking()
            .Where(x => x.IsAvailable && x.DailyDate != null && x.DailyDate >= today && x.DailyDate <= tomorrow
                && x.Restaurant!.IsActive && x.Restaurant.StoreType == StoreTypes.HomeKitchen)
            .Where(x => !areaId.HasValue || !x.Restaurant!.DeliveryZones.Any() || x.Restaurant.DeliveryZones.Any(z => z.AreaId == areaId))
            .OrderBy(x => x.DailyDate).ThenByDescending(x => x.DailyPortions)
            .Select(x => new
            {
                x.Id, x.Name, x.Description, x.ImageUrl, x.Price, x.DailyDate, x.DailyPortions, x.RestaurantId,
                kitchenName = x.Restaurant!.Name, kitchenLogo = x.Restaurant.LogoUrl
            })
            .Take(60).ToListAsync(ct);
        return Ok(rows.Select(x => new
        {
            x.Id, x.Name, x.Description, x.ImageUrl, x.Price, x.DailyDate, portionsLeft = x.DailyPortions ?? 0, isTomorrow = x.DailyDate == tomorrow,
            x.RestaurantId, x.kitchenName, x.kitchenLogo
        }));
    }
}

/// <summary>What a home cook manages: dishes of the day, their story, and offers on banquet requests.</summary>
[ApiController]
[Authorize(Roles = $"{Roles.Admin},{Roles.Restaurant}")]
[Route("api/v1/management/home-kitchens/{restaurantId:guid}")]
[RequirePermission(Permissions.Catalog)]
public sealed class HomeKitchenManagementController(LammaDbContext db, NotificationService notifications) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(Guid restaurantId, CancellationToken ct)
    {
        var kitchen = await RequireKitchen(restaurantId, ct);
        var dishes = await db.Products.AsNoTracking().Where(x => x.RestaurantId == restaurantId && x.IsAvailable).OrderBy(x => x.Name)
            .Select(x => new { x.Id, x.Name, x.ImageUrl, x.Price, x.DailyDate, x.DailyPortions }).ToListAsync(ct);
        return Ok(new { kitchen.Story, kitchen.SocialUrl, today = HomeFoodRules.Today(), dishes });
    }

    [HttpPut("profile")]
    public async Task<IActionResult> Profile(Guid restaurantId, CookProfileRequest request, CancellationToken ct)
    {
        var kitchen = await RequireKitchen(restaurantId, ct);
        kitchen.Story = Text.Clean(request.Story, 1000);
        kitchen.SocialUrl = HomeFoodRules.CleanSocialUrl(request.SocialUrl);
        await db.SaveChangesAsync(ct);
        return Ok(new { kitchen.Story, kitchen.SocialUrl });
    }

    /// <summary>Publishes a menu item as the dish of a given day with limited portions; a null date makes it a regular item again.</summary>
    [HttpPut("dishes/{productId:guid}")]
    public async Task<IActionResult> SetDaily(Guid restaurantId, Guid productId, DailyDishRequest request, CancellationToken ct)
    {
        await RequireKitchen(restaurantId, ct);
        var product = await db.Products.FirstOrDefaultAsync(x => x.Id == productId && x.RestaurantId == restaurantId, ct)
            ?? throw ApiException.NotFound("الصنف غير موجود.");
        if (request.Date is DateOnly date)
        {
            var today = HomeFoodRules.Today();
            if (date < today || date > today.AddDays(7)) throw ApiException.BadRequest("اختار يوم من النهارده لحد أسبوع قدام.");
            if (request.Portions is not int portions || portions < 0 || portions > 500) throw ApiException.BadRequest("اكتب عدد الأطباق من 0 لـ 500.");
            product.DailyDate = date;
            product.DailyPortions = portions;
        }
        else
        {
            product.DailyDate = null;
            product.DailyPortions = null;
        }
        await db.SaveChangesAsync(ct);
        return Ok(new { product.Id, product.DailyDate, product.DailyPortions });
    }

    /// <summary>Open banquet requests this kitchen can deliver to, plus the ones it already offered on.</summary>
    [HttpGet("banquets")]
    public async Task<IActionResult> Banquets(Guid restaurantId, CancellationToken ct)
    {
        await RequireKitchen(restaurantId, ct);
        var today = HomeFoodRules.Today();
        var zones = await db.RestaurantDeliveryZones.AsNoTracking().Where(x => x.RestaurantId == restaurantId).Select(x => x.AreaId).ToListAsync(ct);
        var anywhere = zones.Count == 0;
        var rows = await db.BanquetRequests.AsNoTracking()
            .Where(x => x.Quotes.Any(q => q.RestaurantId == restaurantId)
                || (x.Status == BanquetStatuses.Open && x.EventDate >= today && (anywhere || zones.Contains(x.AreaId))))
            .OrderBy(x => x.EventDate)
            .Select(x => new
            {
                x.Id, x.EventDate, x.People, x.Budget, x.Details, x.Status, areaName = x.Area!.Name, customer = x.Customer!.FullName, x.ContactPhone,
                mine = x.Quotes.Where(q => q.RestaurantId == restaurantId).Select(q => new { q.Price, q.Note, q.Status }).FirstOrDefault()
            })
            .Take(100).ToListAsync(ct);
        // Name and phone are shared only with the kitchen whose offer the customer accepted.
        return Ok(rows.Select(x => new
        {
            x.Id, x.EventDate, x.People, x.Budget, x.Details, x.Status, x.areaName, x.mine,
            customer = x.mine?.Status == QuoteStatuses.Accepted ? x.customer : null,
            phone = x.mine?.Status == QuoteStatuses.Accepted ? x.ContactPhone : null
        }));
    }

    [HttpPost("banquets/{requestId:guid}/quote")]
    public async Task<IActionResult> Quote(Guid restaurantId, Guid requestId, BanquetQuoteRequest request, CancellationToken ct)
    {
        var kitchen = await RequireKitchen(restaurantId, ct);
        if (request.Price <= 0 || request.Price > 1_000_000) throw ApiException.BadRequest("اكتب سعر صحيح.");
        var today = HomeFoodRules.Today();
        var banquet = await db.BanquetRequests.Include(x => x.Quotes).FirstOrDefaultAsync(x => x.Id == requestId, ct)
            ?? throw ApiException.NotFound("الطلب غير موجود.");
        if (banquet.Status != BanquetStatuses.Open || banquet.EventDate < today) throw ApiException.Conflict("الطلب ده مبقاش بيستقبل عروض.");
        var zones = await db.RestaurantDeliveryZones.AsNoTracking().Where(x => x.RestaurantId == restaurantId).Select(x => x.AreaId).ToListAsync(ct);
        if (zones.Count > 0 && !zones.Contains(banquet.AreaId)) throw ApiException.BadRequest("مطبخك مش بيوصل للمنطقة دي.");
        var quote = banquet.Quotes.FirstOrDefault(x => x.RestaurantId == restaurantId);
        var isNew = quote is null;
        if (quote is null)
        {
            quote = new BanquetQuote { RequestId = banquet.Id, RestaurantId = restaurantId };
            db.BanquetQuotes.Add(quote);
        }
        quote.Price = decimal.Round(request.Price, 2);
        quote.Note = Text.Clean(request.Note, 500);
        await db.SaveChangesAsync(ct);
        await notifications.CreateAsync(banquet.CustomerId, isNew ? "وصلك عرض لعزومتك" : "عرض اتعدّل", $"{kitchen.Name}: {quote.Price:0.##} جنيه.", "Banquet", "/banquets", banquet.Id, ct);
        return Ok(new { quote.Price, quote.Note, quote.Status });
    }

    private async Task<Restaurant> RequireKitchen(Guid id, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var isAdmin = User.IsInRole(Roles.Admin);
        var kitchen = await db.Restaurants.FirstOrDefaultAsync(x => x.Id == id && (isAdmin || x.OwnerUserId == userId || x.Members.Any(m => m.UserId == userId && m.Role == "Manager")), ct)
            ?? throw ApiException.NotFound("المطبخ غير موجود أو لا تملك صلاحية إدارته.");
        if (kitchen.StoreType != StoreTypes.HomeKitchen) throw ApiException.BadRequest("الميزة دي لمطابخ أكل بيتي بس.");
        return kitchen;
    }
}

/// <summary>
/// "لَمّة": one basket several people fill from their own phones through a shared link. The host then places it as a normal
/// order, so pricing, stock and delivery rules are the ones in <see cref="OrderService"/>.
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/group-orders")]
public sealed class GroupOrdersController(LammaDbContext db) : ControllerBase
{
    private const int MaxLines = 50;
    private const string CodeAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

    [HttpPost]
    public async Task<IActionResult> Create(CreateGroupOrderRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var kitchen = await db.Restaurants.AsNoTracking().FirstOrDefaultAsync(x => x.Id == request.RestaurantId && x.IsActive, ct)
            ?? throw ApiException.NotFound("المطبخ غير متاح.");
        if (kitchen.StoreType != StoreTypes.HomeKitchen) throw ApiException.BadRequest("طلب اللَمّة متاح في أكل بيتي بس.");
        var now = DateTime.UtcNow;
        var existing = await db.GroupOrders.AsNoTracking().Where(x => x.HostUserId == userId && x.RestaurantId == kitchen.Id && x.ExpiresAtUtc > now)
            .OrderByDescending(x => x.CreatedAtUtc).FirstOrDefaultAsync(ct);
        if (existing is not null) return Ok(new { existing.Code });
        var group = new GroupOrder
        {
            RestaurantId = kitchen.Id, HostUserId = userId, ExpiresAtUtc = now.AddHours(48),
            Code = System.Security.Cryptography.RandomNumberGenerator.GetString(CodeAlphabet, 8)
        };
        db.GroupOrders.Add(group);
        await db.SaveChangesAsync(ct);
        return Ok(new { group.Code });
    }

    [HttpGet("{code}")]
    public async Task<IActionResult> Get(string code, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var group = await Load(code, ct);
        var ids = group.Items.Select(x => x.ProductId).Distinct().ToList();
        var products = await db.Products.AsNoTracking().Include(x => x.OptionGroups).ThenInclude(g => g.Options)
            .Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
        var today = HomeFoodRules.Today();
        var lines = group.Items.OrderBy(x => x.CreatedAtUtc).Select(item =>
        {
            var product = products.GetValueOrDefault(item.ProductId);
            var optionIds = ParseIds(item.OptionIds);
            decimal unitPrice = 0;
            string? summary = null;
            var available = product is not null && product.IsAvailable && (product.DailyDate is null || product.DailyDate >= today);
            if (available)
            {
                try { (unitPrice, summary) = OrderService.Quote(product!, new CreateOrderItemRequest(product!.Id, item.Quantity, optionIds, item.Note)); }
                catch (ApiException) { available = false; }
            }
            return new
            {
                item.Id, item.ProductId, name = product?.Name ?? "صنف اتشال", imageUrl = product?.ImageUrl ?? "", item.Quantity, optionIds,
                optionsSummary = summary, item.Note, unitPrice, available, item.MemberName, memberId = item.UserId,
                canRemove = group.HostUserId == userId || (item.UserId == userId && !group.IsClosed)
            };
        }).ToList();
        var restaurant = await db.Restaurants.AsNoTracking().Where(x => x.Id == group.RestaurantId).Select(CatalogController.ToCard).FirstAsync(ct);
        return Ok(new
        {
            group.Code, group.IsClosed, group.ExpiresAtUtc, isHost = group.HostUserId == userId, restaurant, items = lines,
            members = lines.Where(x => x.available).GroupBy(x => new { x.memberId, x.MemberName })
                .Select(g => new { id = g.Key.memberId, name = g.Key.MemberName, total = g.Sum(x => x.unitPrice * x.Quantity), isMe = g.Key.memberId == userId }),
            subtotal = lines.Where(x => x.available).Sum(x => x.unitPrice * x.Quantity)
        });
    }

    [HttpPost("{code}/items")]
    public async Task<IActionResult> Add(string code, GroupItemRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (request.Quantity < 1 || request.Quantity > 50) throw ApiException.BadRequest("كمية المنتج غير صحيحة.");
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var group = await Load(code, ct);
        if (group.IsClosed) throw ApiException.Conflict("صاحب اللَمّة قفل الإضافة.");
        if (group.Items.Count >= MaxLines) throw ApiException.Conflict("اللَمّة وصلت لأقصى عدد أصناف.");
        var product = await db.Products.AsNoTracking().Include(x => x.OptionGroups).ThenInclude(g => g.Options)
            .FirstOrDefaultAsync(x => x.Id == request.ProductId && x.RestaurantId == group.RestaurantId && x.IsAvailable, ct)
            ?? throw ApiException.Conflict("الصنف مبقاش متاح.");
        OrderService.Quote(product, new CreateOrderItemRequest(product.Id, request.Quantity, request.OptionIds, request.Note)); // validates options
        var fullName = await db.Users.Where(x => x.Id == userId).Select(x => x.FullName).FirstAsync(ct);
        var firstName = fullName.Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "ضيف";
        db.GroupOrderItems.Add(new GroupOrderItem
        {
            GroupOrderId = group.Id, UserId = userId, MemberName = Text.Clean(firstName, 60), ProductId = product.Id, Quantity = request.Quantity,
            OptionIds = string.Join(",", (request.OptionIds ?? []).Distinct()), Note = Text.CleanOrNull(request.Note, 200)
        });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { added = true });
    }

    [HttpDelete("{code}/items/{itemId:guid}")]
    public async Task<IActionResult> Remove(string code, Guid itemId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var group = await Load(code, ct);
        var item = group.Items.FirstOrDefault(x => x.Id == itemId) ?? throw ApiException.NotFound("الصنف غير موجود.");
        if (group.HostUserId != userId && (item.UserId != userId || group.IsClosed)) throw ApiException.Forbidden("مينفعش تشيل الصنف ده.");
        db.GroupOrderItems.Remove(item);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPatch("{code}/status")]
    public async Task<IActionResult> Status(string code, GroupStatusRequest request, CancellationToken ct)
    {
        var group = await Load(code, ct);
        if (group.HostUserId != User.GetUserId()) throw ApiException.Forbidden("صاحب اللَمّة بس اللي يقدر يقفلها.");
        group.IsClosed = request.Closed;
        await db.SaveChangesAsync(ct);
        return Ok(new { group.IsClosed });
    }

    private async Task<GroupOrder> Load(string code, CancellationToken ct)
    {
        var key = (code ?? "").Trim().ToUpperInvariant();
        var now = DateTime.UtcNow;
        return await db.GroupOrders.Include(x => x.Items).FirstOrDefaultAsync(x => x.Code == key && x.ExpiresAtUtc > now, ct)
            ?? throw ApiException.NotFound("اللينك ده غير صحيح أو انتهت مدته.");
    }

    private static List<Guid> ParseIds(string? value) => (value ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries)
        .Select(x => Guid.TryParse(x, out var id) ? id : Guid.Empty).Where(x => x != Guid.Empty).ToList();
}

/// <summary>Customer side of banquets ("عزومة"): describe the event, receive offers from home kitchens, accept one.</summary>
[ApiController]
[Authorize]
[Route("api/v1/banquets")]
public sealed class BanquetsController(LammaDbContext db, NotificationService notifications) : ControllerBase
{
    [HttpGet("mine")]
    public async Task<IActionResult> Mine(CancellationToken ct)
    {
        var userId = User.GetUserId();
        return Ok(await db.BanquetRequests.AsNoTracking().Where(x => x.CustomerId == userId).OrderByDescending(x => x.CreatedAtUtc).Take(50)
            .Select(x => new
            {
                x.Id, x.EventDate, x.People, x.Budget, x.Details, x.Status, areaName = x.Area!.Name, x.CreatedAtUtc,
                quotes = x.Quotes.OrderBy(q => q.Price).Select(q => new
                {
                    q.Id, q.Price, q.Note, q.Status, q.RestaurantId, kitchenName = q.Restaurant!.Name, q.Restaurant.Rating, q.Restaurant.RatingCount,
                    phone = q.Status == QuoteStatuses.Accepted ? q.Restaurant.Phone : null
                }).ToList()
            }).ToListAsync(ct));
    }

    [HttpPost]
    public async Task<IActionResult> Create(CreateBanquetRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var today = HomeFoodRules.Today();
        if (request.EventDate <= today || request.EventDate > today.AddDays(60)) throw ApiException.BadRequest("ميعاد العزومة من بكرة لحد شهرين قدام.");
        if (request.People is < 5 or > 500) throw ApiException.BadRequest("عدد الأفراد من 5 لـ 500.");
        if (request.Budget is < 0 or > 1_000_000) throw ApiException.BadRequest("الميزانية غير صحيحة.");
        var details = Text.Clean(request.Details, 1000);
        if (details.Length < 10) throw ApiException.BadRequest("اكتب عايز إيه بالتفصيل شوية.");
        var phone = Text.Clean(request.Phone, 30);
        if (!Text.LooksLikeEgyptianMobile(phone)) throw ApiException.BadRequest("رقم الموبايل غير صحيح. اكتب رقم مصري من 11 رقم يبدأ بـ 01.");
        if (!await db.DeliveryAreas.AnyAsync(x => x.Id == request.AreaId && x.IsActive, ct)) throw ApiException.BadRequest("اختار المنطقة.");
        if (await db.BanquetRequests.CountAsync(x => x.CustomerId == userId && x.Status == BanquetStatuses.Open && x.EventDate >= today, ct) >= 3)
            throw ApiException.Conflict("عندك 3 عزومات مفتوحة. اقفل واحدة الأول.");
        var banquet = new BanquetRequest
        {
            CustomerId = userId, AreaId = request.AreaId, EventDate = request.EventDate, People = request.People,
            Budget = request.Budget, Details = details, ContactPhone = phone
        };
        db.BanquetRequests.Add(banquet);
        await db.SaveChangesAsync(ct);
        var kitchens = await db.Restaurants.AsNoTracking()
            .Where(x => x.IsActive && x.StoreType == StoreTypes.HomeKitchen && (!x.DeliveryZones.Any() || x.DeliveryZones.Any(z => z.AreaId == request.AreaId)))
            .Select(x => x.Id).Take(50).ToListAsync(ct);
        foreach (var id in kitchens)
            await notifications.NotifyRestaurantAsync(id, "طلب عزومة جديد", $"عزومة {banquet.People} فرد يوم {banquet.EventDate:dd/MM}. ابعت عرضك.", "Banquet", "/restaurant/home-food", banquet.Id, ct);
        return Ok(new { banquet.Id, notifiedKitchens = kitchens.Count });
    }

    [HttpPost("{id:guid}/quotes/{quoteId:guid}/accept")]
    public async Task<IActionResult> Accept(Guid id, Guid quoteId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var today = HomeFoodRules.Today();
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var banquet = await db.BanquetRequests.Include(x => x.Quotes).FirstOrDefaultAsync(x => x.Id == id && x.CustomerId == userId, ct)
            ?? throw ApiException.NotFound("الطلب غير موجود.");
        if (banquet.Status != BanquetStatuses.Open || banquet.EventDate < today) throw ApiException.Conflict("العزومة دي مبقتش مفتوحة.");
        var chosen = banquet.Quotes.FirstOrDefault(x => x.Id == quoteId) ?? throw ApiException.NotFound("العرض غير موجود.");
        banquet.Status = BanquetStatuses.Accepted;
        foreach (var q in banquet.Quotes) q.Status = q.Id == quoteId ? QuoteStatuses.Accepted : QuoteStatuses.Rejected;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        await notifications.NotifyRestaurantAsync(chosen.RestaurantId, "عرضك اتقبل", $"العميل قبل عرضك لعزومة يوم {banquet.EventDate:dd/MM}. افتح الطلب وكلّمه.", "Banquet", "/restaurant/home-food", banquet.Id, ct);
        return Ok(new { banquet.Status });
    }

    [HttpPost("{id:guid}/cancel")]
    public async Task<IActionResult> Cancel(Guid id, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var banquet = await db.BanquetRequests.FirstOrDefaultAsync(x => x.Id == id && x.CustomerId == userId, ct)
            ?? throw ApiException.NotFound("الطلب غير موجود.");
        if (banquet.Status != BanquetStatuses.Open) throw ApiException.Conflict("العزومة دي مبقتش مفتوحة.");
        banquet.Status = BanquetStatuses.Cancelled;
        await db.SaveChangesAsync(ct);
        return Ok(new { banquet.Status });
    }
}
