using Lamma.Api.Common;
using System.Linq.Expressions;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.OutputCaching;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Catalog;

public sealed class RestaurantCard
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string Description { get; set; } = "";
    public string ImageUrl { get; set; } = "";
    public string LogoUrl { get; set; } = "";
    public string Category { get; set; } = "";
    /// <summary>Restaurant | Pharmacy | Grocery | HomeKitchen.</summary>
    public string StoreType { get; set; } = "Restaurant";
    public string Address { get; set; } = "";
    public decimal Rating { get; set; }
    public int RatingCount { get; set; }
    public int DeliveryMinutes { get; set; }
    public decimal DeliveryFee { get; set; }
    public decimal MinOrderAmount { get; set; }
    /// <summary>Accepting orders right now: manual switch AND opening hours.</summary>
    public bool IsOpen { get; set; }
    public bool IsFeatured { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public string? Offer { get; set; }
    /// <summary>When closed because of opening hours, e.g. "يفتح بكرة الساعة 11:00 ص".</summary>
    public string? NextOpening { get; set; }
    /// <summary>Null when no area was requested.</summary>
    public bool? DeliversToArea { get; set; }
    public bool IsBusy { get; set; }
    public int BusyExtraMinutes { get; set; }
    public DateTime? BusyUntilUtc { get; set; }
}

[ApiController]
[Route("api/v1/catalog")]
public sealed class CatalogController(LammaDbContext db) : ControllerBase
{
    public static readonly Expression<Func<Restaurant, RestaurantCard>> ToCard = x => new RestaurantCard
    {
        Id = x.Id, Name = x.Name, NameEn = x.NameEn, Description = x.Description, ImageUrl = x.ImageUrl, LogoUrl = x.LogoUrl,
        Category = x.Category, StoreType = x.StoreType, Address = x.Address, Rating = x.Rating, RatingCount = x.RatingCount, DeliveryMinutes = x.DeliveryMinutes,
        DeliveryFee = x.DeliveryFee, MinOrderAmount = x.MinOrderAmount, IsOpen = x.IsOpen, IsFeatured = x.IsFeatured, CreatedAtUtc = x.CreatedAtUtc,
        BusyExtraMinutes = x.BusyExtraMinutes, BusyUntilUtc = x.BusyUntilUtc
    };

    /// <summary>Restaurant listing with search, cuisine/area filters and Talabat-style sorting.</summary>
    [HttpGet("restaurants")]
    public async Task<IActionResult> Restaurants([FromQuery] string? q, [FromQuery] string? cuisine, [FromQuery] string? sort, [FromQuery] Guid? areaId,
        [FromQuery] bool freeDelivery = false, [FromQuery] bool openOnly = false, [FromQuery] bool featured = false, [FromQuery] string? storeType = null, CancellationToken ct = default)
    {
        var query = db.Restaurants.AsNoTracking().Where(x => x.IsActive);
        if (areaId.HasValue) query = query.Where(x => !x.DeliveryZones.Any() || x.DeliveryZones.Any(z => z.AreaId == areaId));
        if (!string.IsNullOrWhiteSpace(cuisine)) query = query.Where(x => x.Category == cuisine.Trim());
        if (featured) query = query.Where(x => x.IsFeatured);
        var types = ParseStoreTypes(storeType);
        if (types.Length > 0) query = query.Where(x => types.Contains(x.StoreType));
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = Arabic.Normalize(q);
            query = query.Where(x => x.SearchText.Contains(term) || x.Products.Any(p => p.IsAvailable && p.SearchText.Contains(term)));
        }
        var rows = await query.Select(ToCard).Take(300).ToListAsync(ct);
        await DecorateAsync(rows, areaId, ct);

        // Fee and open-state depend on area and hours, so filter/sort in memory (the list is small).
        IEnumerable<RestaurantCard> result = rows;
        if (freeDelivery) result = result.Where(x => x.DeliveryFee == 0);
        if (openOnly) result = result.Where(x => x.IsOpen);
        result = sort switch
        {
            "rating" => result.OrderByDescending(x => x.IsOpen).ThenByDescending(x => x.Rating).ThenByDescending(x => x.RatingCount),
            "fastest" => result.OrderByDescending(x => x.IsOpen).ThenBy(x => x.DeliveryMinutes),
            "deliveryFee" => result.OrderByDescending(x => x.IsOpen).ThenBy(x => x.DeliveryFee),
            "newest" => result.OrderByDescending(x => x.IsOpen).ThenByDescending(x => x.CreatedAtUtc),
            _ => result.OrderByDescending(x => x.IsOpen).ThenByDescending(x => x.IsFeatured).ThenByDescending(x => x.Rating * x.RatingCount)
        };
        return Ok(result.Take(200));
    }

    [HttpGet("restaurants/{id:guid}")]
    public async Task<IActionResult> Restaurant(Guid id, [FromQuery] Guid? areaId, CancellationToken ct)
    {
        var restaurant = await db.Restaurants.AsNoTracking().Where(x => x.Id == id && x.IsActive).Select(ToCard).FirstOrDefaultAsync(ct);
        if (restaurant is null) return NotFound(new { message = "المطعم غير موجود." });
        await DecorateAsync([restaurant], areaId, ct);

        var categories = await db.MenuCategories.AsNoTracking().Where(x => x.RestaurantId == id)
            .OrderBy(x => x.SortOrder).ThenBy(x => x.Name).Select(x => new { x.Id, x.Name }).ToListAsync(ct);
        var today = Lamma.Api.Modules.HomeFood.HomeFoodRules.Today();
        var products = await db.Products.AsNoTracking().Where(x => x.RestaurantId == id && x.IsAvailable && (x.DailyDate == null || x.DailyDate >= today))
            .OrderBy(x => x.SortOrder).ThenBy(x => x.Name)
            .Select(x => new
            {
                x.Id, x.RestaurantId, x.MenuCategoryId, x.Name, x.NameEn, x.Description, x.ImageUrl, x.Price, x.IsPopular, x.DailyDate, x.DailyPortions,
                optionGroups = x.OptionGroups.OrderBy(g => g.SortOrder).Select(g => new
                {
                    g.Id, g.Name, g.MinSelect, g.MaxSelect,
                    options = g.Options.Where(o => o.IsAvailable).OrderBy(o => o.SortOrder).Select(o => new { o.Id, o.Name, o.PriceDelta }).ToList()
                }).ToList()
            })
            .ToListAsync(ct);
        var ratingBreakdown = await db.Reviews.AsNoTracking().Where(x => x.RestaurantId == id)
            .GroupBy(x => x.Rating).Select(g => new { rating = g.Key, count = g.Count() }).ToListAsync(ct);
        var offers = await ActiveOffers().Where(x => x.RestaurantId == id || x.RestaurantId == null)
            .Select(x => new { x.Code, x.Description, x.DiscountType, x.DiscountValue, x.MaxDiscountAmount, x.MinOrderAmount, x.FirstOrderOnly, x.ExpiresAtUtc })
            .ToListAsync(ct);
        var hours = await db.RestaurantOpeningHours.AsNoTracking().Where(x => x.RestaurantId == id).OrderBy(x => x.DayOfWeek).ThenBy(x => x.OpensAt)
            .Select(x => new { x.DayOfWeek, x.OpensAt, x.ClosesAt }).ToListAsync(ct);
        var zones = await db.RestaurantDeliveryZones.AsNoTracking().Where(x => x.RestaurantId == id)
            .OrderBy(x => x.Area!.Name).Select(x => new { x.AreaId, areaName = x.Area!.Name, x.Area.Latitude, x.Area.Longitude }).ToListAsync(ct);
        var origin = await db.Restaurants.AsNoTracking().Where(x => x.Id == id).Select(x => new { x.Latitude, x.Longitude, x.Story, x.SocialUrl }).FirstAsync(ct);
        return Ok(new
        {
            restaurant, categories, products, ratingBreakdown, offers, date = today, cook = new { origin.Story, origin.SocialUrl },
            hours = hours.Select(h => new { h.DayOfWeek, day = RestaurantRules.DayName(h.DayOfWeek), opensAt = RestaurantRules.FormatTime(h.OpensAt), closesAt = RestaurantRules.FormatTime(h.ClosesAt) }),
            today = (int)RestaurantRules.LocalNow().DayOfWeek,
            deliveryAreas = zones.Select(z => new { z.AreaId, z.areaName, deliveryFee = DeliveryPricing.Fee(DeliveryPricing.DistanceKm(origin.Latitude, origin.Longitude, z.Latitude, z.Longitude)) })
        });
    }

    /// <summary>Delivery terms for a restaurant and area, used by the cart before checkout.</summary>
    [HttpGet("restaurants/{id:guid}/delivery")]
    public async Task<IActionResult> Delivery(Guid id, [FromQuery] Guid? areaId, CancellationToken ct, [FromQuery] decimal? lat = null, [FromQuery] decimal? lng = null)
    {
        if (!Text.ValidCoordinates(lat, lng)) throw ApiException.BadRequest("الإحداثيات غير صحيحة.");
        var restaurant = await db.Restaurants.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.IsActive, ct);
        if (restaurant is null) return NotFound(new { message = "المطعم غير موجود." });
        var terms = await RestaurantRules.ResolveDeliveryAsync(db, restaurant, areaId, ct, lat, lng);
        var (openNow, nextOpening) = await RestaurantRules.OpenStatusAsync(db, restaurant, ct);
        return Ok(new { terms.Delivers, terms.DeliveryFee, terms.DistanceKm, terms.MinOrderAmount, terms.DeliveryMinutes, isOpen = openNow, nextOpening });
    }

    [HttpGet("restaurants/{id:guid}/reviews")]
    public async Task<IActionResult> Reviews(Guid id, [FromQuery] int take = 20, CancellationToken ct = default)
    {
        take = Math.Clamp(take, 1, 50);
        var rows = await db.Reviews.AsNoTracking().Where(x => x.RestaurantId == id).OrderByDescending(x => x.CreatedAtUtc).Take(take)
            .Select(x => new { x.Id, x.Rating, x.Comment, x.RestaurantReply, x.CreatedAtUtc, customer = x.Customer!.FullName })
            .ToListAsync(ct);
        // Only expose the customer's first name publicly.
        return Ok(rows.Select(x => new { x.Id, x.Rating, x.Comment, x.RestaurantReply, x.CreatedAtUtc, customer = x.customer.Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "عميل" }));
    }

    /// <summary>Active delivery areas customers can choose from.</summary>
    [HttpGet("areas")]
    [OutputCache(Duration = 60)]
    public async Task<IActionResult> Areas(CancellationToken ct) => Ok(await db.DeliveryAreas.AsNoTracking().Where(x => x.IsActive)
        .OrderBy(x => x.City).ThenBy(x => x.SortOrder).ThenBy(x => x.Name).Select(x => new { x.Id, x.Name, x.City, x.Latitude, x.Longitude }).ToListAsync(ct));

    /// <summary>Distinct cuisines with restaurant counts, used for the categories strip.</summary>
    [HttpGet("cuisines")]
    [OutputCache(Duration = 60, VaryByQueryKeys = ["storeType"])]
    public async Task<IActionResult> Cuisines([FromQuery] string? storeType, CancellationToken ct)
    {
        var types = ParseStoreTypes(storeType);
        var query = db.Restaurants.AsNoTracking().Where(x => x.IsActive && x.Category != "");
        if (types.Length > 0) query = query.Where(x => types.Contains(x.StoreType));
        return Ok(await query.GroupBy(x => x.Category).Select(g => new { name = g.Key, count = g.Count() })
            .OrderByDescending(x => x.count).ToListAsync(ct));
    }

    /// <summary>Home page store-type tabs: how many stores of each type are live.</summary>
    [HttpGet("store-types")]
    [OutputCache(Duration = 60)]
    public async Task<IActionResult> StoreTypeCounts(CancellationToken ct) => Ok(await db.Restaurants.AsNoTracking()
        .Where(x => x.IsActive).GroupBy(x => x.StoreType).Select(g => new { type = g.Key, count = g.Count() }).ToListAsync(ct));

    /// <summary>Comma-separated store types from the query string; unknown values are ignored.</summary>
    private static string[] ParseStoreTypes(string? value) => (value ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Where(StoreTypes.IsValid).Select(StoreTypes.Normalize).Distinct().ToArray();

    /// <summary>Public promo codes for the home page offers carousel.</summary>
    [HttpGet("offers")]
    public async Task<IActionResult> Offers(CancellationToken ct) => Ok(await ActiveOffers()
        .OrderByDescending(x => x.DiscountValue)
        .Select(x => new
        {
            x.Code, x.Description, x.DiscountType, x.DiscountValue, x.MaxDiscountAmount, x.MinOrderAmount, x.FirstOrderOnly, x.ExpiresAtUtc,
            restaurantId = x.RestaurantId, restaurantName = x.Restaurant != null ? x.Restaurant.Name : null,
            restaurantImage = x.Restaurant != null ? x.Restaurant.ImageUrl : null
        }).Take(12).ToListAsync(ct));

    /// <summary>Unified search across restaurants and dishes.</summary>
    [HttpGet("search")]
    public async Task<IActionResult> Search([FromQuery] string q, [FromQuery] Guid? areaId, CancellationToken ct)
    {
        var term = Arabic.Normalize(q);
        if (term.Length < 2) return Ok(new { restaurants = Array.Empty<object>(), dishes = Array.Empty<object>() });
        var baseQuery = db.Restaurants.AsNoTracking().Where(x => x.IsActive);
        if (areaId.HasValue) baseQuery = baseQuery.Where(x => !x.DeliveryZones.Any() || x.DeliveryZones.Any(z => z.AreaId == areaId));
        var restaurants = await baseQuery.Where(x => x.SearchText.Contains(term))
            .OrderByDescending(x => x.Rating).Select(ToCard).Take(12).ToListAsync(ct);
        await DecorateAsync(restaurants, areaId, ct);
        var searchDay = Lamma.Api.Modules.HomeFood.HomeFoodRules.Today();
        var dishes = await db.Products.AsNoTracking()
            .Where(x => x.IsAvailable && x.Restaurant!.IsActive && x.SearchText.Contains(term))
            .Where(x => x.DailyDate == null || x.DailyDate >= searchDay)
            .Where(x => !areaId.HasValue || !x.Restaurant!.DeliveryZones.Any() || x.Restaurant.DeliveryZones.Any(z => z.AreaId == areaId))
            .OrderByDescending(x => x.IsPopular).ThenBy(x => x.Price)
            .Select(x => new { x.Id, x.Name, x.Description, x.ImageUrl, x.Price, x.RestaurantId, restaurantName = x.Restaurant!.Name, restaurantIsOpen = x.Restaurant.IsOpen })
            .Take(24).ToListAsync(ct);
        return Ok(new { restaurants = restaurants.OrderByDescending(x => x.IsOpen), dishes });
    }

    private IQueryable<Coupon> ActiveOffers()
    {
        var now = DateTime.UtcNow;
        return db.Coupons.AsNoTracking().Where(x => x.IsActive && x.IsPublic && x.StartsAtUtc <= now && x.ExpiresAtUtc >= now
            && (x.UsageLimit == null || x.Redemptions.Count < x.UsageLimit));
    }

    /// <summary>Adds offers, open-now state from opening hours, and area-specific delivery terms.</summary>
    private async Task DecorateAsync(List<RestaurantCard> rows, Guid? areaId, CancellationToken ct)
    {
        if (rows.Count == 0) return;
        var ids = rows.Select(x => x.Id).ToList();

        var offers = await ActiveOffers().Where(x => x.RestaurantId != null && ids.Contains(x.RestaurantId!.Value))
            .Select(x => new { x.RestaurantId, x.Description, x.DiscountType, x.DiscountValue }).ToListAsync(ct);
        var hours = await RestaurantRules.LoadHoursAsync(db, ids, ct);
        var zones = await db.RestaurantDeliveryZones.AsNoTracking().Where(z => ids.Contains(z.RestaurantId))
            .Select(z => new { z.RestaurantId, z.AreaId, z.DeliveryFee, z.MinOrderAmount, z.DeliveryMinutes }).ToListAsync(ct);
        var local = RestaurantRules.LocalNow();
        var origins = await db.Restaurants.AsNoTracking().Where(x => ids.Contains(x.Id)).Select(x => new { x.Id, x.Latitude, x.Longitude }).ToDictionaryAsync(x => x.Id, ct);
        var target = areaId.HasValue ? await db.DeliveryAreas.AsNoTracking().Where(a => a.Id == areaId).Select(a => new { a.Latitude, a.Longitude }).FirstOrDefaultAsync(ct) : null;

        foreach (var row in rows)
        {
            var offer = offers.Where(x => x.RestaurantId == row.Id).OrderByDescending(x => x.DiscountValue).FirstOrDefault();
            if (offer is not null)
                row.Offer = !string.IsNullOrWhiteSpace(offer.Description) ? offer.Description
                    : offer.DiscountType == "Percentage" ? $"خصم {offer.DiscountValue:0.##}%" : $"خصم {offer.DiscountValue:0.##} ج";

            var slots = hours.GetValueOrDefault(row.Id) ?? [];
            var withinHours = RestaurantRules.IsWithinHours(slots, local);
            if (!withinHours) row.NextOpening = RestaurantRules.NextOpeningText(slots, local);
            row.IsOpen = row.IsOpen && withinHours;

            var busy = RestaurantRules.BusyMinutes(row.BusyExtraMinutes, row.BusyUntilUtc);
            row.IsBusy = busy > 0;
            row.DeliveryMinutes += busy;

            // Estimate to the centre of the chosen area; without an area this is the starting price.
            var origin = origins.GetValueOrDefault(row.Id);
            row.DeliveryFee = DeliveryPricing.Fee(DeliveryPricing.DistanceKm(origin?.Latitude, origin?.Longitude, target?.Latitude, target?.Longitude));
            var restaurantZones = zones.Where(z => z.RestaurantId == row.Id).ToList();
            if (areaId.HasValue)
            {
                var zone = restaurantZones.FirstOrDefault(z => z.AreaId == areaId);
                row.DeliversToArea = restaurantZones.Count == 0 || zone is not null;
                if (zone is not null)
                {
                    row.MinOrderAmount = zone.MinOrderAmount ?? row.MinOrderAmount;
                    row.DeliveryMinutes = (zone.DeliveryMinutes ?? row.DeliveryMinutes - busy) + busy;
                }
            }
        }
    }
}
