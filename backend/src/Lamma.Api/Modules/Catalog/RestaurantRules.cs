using System.Globalization;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Catalog;

public sealed record HourSlot(int DayOfWeek, TimeOnly OpensAt, TimeOnly ClosesAt);
public sealed record DeliveryTerms(bool Delivers, decimal DeliveryFee, decimal MinOrderAmount, int DeliveryMinutes, bool UsesZones, decimal? DistanceKm = null);

/// <summary>Distance-based delivery price and the courier's share of it. Values come from the "Operations" settings.</summary>
public static class DeliveryPricing
{
    public static Lamma.Api.Modules.Delivery.OperationsOptions Settings { get; set; } = new();

    /// <summary>Straight-line distance from the store to the customer; null when either point is unknown.</summary>
    public static decimal? DistanceKm(decimal? fromLat, decimal? fromLng, double? toLat, double? toLng) =>
        fromLat is null || fromLng is null || toLat is null || toLng is null ? null
            : decimal.Round((decimal)Lamma.Api.Modules.Delivery.Geo.DistanceKm((double)fromLat.Value, (double)fromLng.Value, toLat.Value, toLng.Value), 2);

    /// <summary>What the customer pays: base + per km, rounded to a whole pound. An unknown distance costs the base fee.</summary>
    public static decimal Fee(decimal? km) =>
        decimal.Round(Settings.DeliveryBaseFee + Settings.DeliveryPerKm * (km ?? 0), 0, MidpointRounding.AwayFromZero);

    /// <summary>What the courier earns from a delivery fee (never below the minimum).</summary>
    public static decimal CourierPay(decimal deliveryFee) =>
        decimal.Round(Math.Max(Settings.CourierMinFee, deliveryFee * Settings.CourierShare), 2, MidpointRounding.AwayFromZero);
}

/// <summary>Opening-hours and delivery-zone rules shared by the catalog, checkout and order creation.</summary>
public static class RestaurantRules
{
    public static readonly TimeZoneInfo PlatformTimeZone = ResolveTimeZone();
    private static readonly string[] DayNames = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];

    private static TimeZoneInfo ResolveTimeZone()
    {
        foreach (var id in new[] { "Africa/Cairo", "Egypt Standard Time" })
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(id); } catch (TimeZoneNotFoundException) { } catch (InvalidTimeZoneException) { }
        }
        return TimeZoneInfo.Utc;
    }

    public static DateTime LocalNow() => TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, PlatformTimeZone);

    public static string DayName(int day) => DayNames[((day % 7) + 7) % 7];

    /// <summary>True when the local time falls inside any slot. No slots at all means "always open".</summary>
    public static bool IsWithinHours(IReadOnlyCollection<HourSlot> slots, DateTime local)
    {
        if (slots.Count == 0) return true;
        var time = TimeOnly.FromDateTime(local);
        var today = (int)local.DayOfWeek;
        var yesterday = (today + 6) % 7;
        foreach (var s in slots)
        {
            if (s.OpensAt == s.ClosesAt) { if (s.DayOfWeek == today) return true; continue; }
            var overnight = s.ClosesAt < s.OpensAt;
            if (s.DayOfWeek == today && (overnight ? time >= s.OpensAt : time >= s.OpensAt && time < s.ClosesAt)) return true;
            if (overnight && s.DayOfWeek == yesterday && time < s.ClosesAt) return true;
        }
        return false;
    }

    /// <summary>Customer-facing text for the next opening, e.g. "يفتح بكرة الساعة 11:00 ص". Null when unknown.</summary>
    public static string? NextOpeningText(IReadOnlyCollection<HourSlot> slots, DateTime local)
    {
        if (slots.Count == 0) return null;
        for (var i = 0; i < 8; i++)
        {
            var date = local.Date.AddDays(i);
            var start = slots.Where(s => s.DayOfWeek == (int)date.DayOfWeek)
                .Select(s => date + s.OpensAt.ToTimeSpan()).Where(t => t > local).OrderBy(t => t).FirstOrDefault();
            if (start == default) continue;
            var when = i == 0 ? "النهارده" : i == 1 ? "بكرة" : $"يوم {DayName((int)date.DayOfWeek)}";
            return $"يفتح {when} الساعة {FormatTime(TimeOnly.FromDateTime(start))}";
        }
        return null;
    }

    public static string FormatTime(TimeOnly t)
    {
        var hour = t.Hour % 12 == 0 ? 12 : t.Hour % 12;
        return $"{hour}:{t.Minute:00} {(t.Hour < 12 ? "ص" : "م")}";
    }

    public static bool TryParseTime(string? value, out TimeOnly time) =>
        TimeOnly.TryParseExact((value ?? "").Trim(), ["HH:mm", "H:mm", "HH:mm:ss"], CultureInfo.InvariantCulture, DateTimeStyles.None, out time);

    public static async Task<Dictionary<Guid, List<HourSlot>>> LoadHoursAsync(LammaDbContext db, IEnumerable<Guid> restaurantIds, CancellationToken ct)
    {
        var ids = restaurantIds.Distinct().ToList();
        var rows = await db.RestaurantOpeningHours.AsNoTracking().Where(x => ids.Contains(x.RestaurantId))
            .Select(x => new { x.RestaurantId, x.DayOfWeek, x.OpensAt, x.ClosesAt }).ToListAsync(ct);
        return rows.GroupBy(x => x.RestaurantId).ToDictionary(g => g.Key, g => g.Select(x => new HourSlot(x.DayOfWeek, x.OpensAt, x.ClosesAt)).ToList());
    }

    /// <summary>Is the restaurant accepting orders right now (manual switch AND opening hours)?</summary>
    public static async Task<(bool OpenNow, string? NextOpening)> OpenStatusAsync(LammaDbContext db, Restaurant restaurant, CancellationToken ct)
    {
        var hours = (await LoadHoursAsync(db, [restaurant.Id], ct)).GetValueOrDefault(restaurant.Id) ?? [];
        var local = LocalNow();
        var withinHours = IsWithinHours(hours, local);
        return (restaurant.IsOpen && withinHours, withinHours ? null : NextOpeningText(hours, local));
    }

    /// <summary>Extra minutes while the restaurant is in busy mode.</summary>
    public static int BusyMinutes(int extra, DateTime? until) => until.HasValue && until > DateTime.UtcNow ? Math.Max(0, extra) : 0;

    /// <summary>Delivery terms for a restaurant and a customer area (busy-mode minutes included).</summary>
    public static async Task<DeliveryTerms> ResolveDeliveryAsync(LammaDbContext db, Restaurant r, Guid? areaId, CancellationToken ct, decimal? lat = null, decimal? lng = null)
    {
        // The customer's map pin when we have it, otherwise the centre of their area.
        double? toLat = (double?)lat, toLng = (double?)lng;
        if ((toLat is null || toLng is null) && areaId.HasValue)
        {
            var area = await db.DeliveryAreas.AsNoTracking().Where(a => a.Id == areaId).Select(a => new { a.Latitude, a.Longitude }).FirstOrDefaultAsync(ct);
            toLat = area?.Latitude; toLng = area?.Longitude;
        }
        var km = DeliveryPricing.DistanceKm(r.Latitude, r.Longitude, toLat, toLng);
        var fee = DeliveryPricing.Fee(km);
        var busy = BusyMinutes(r.BusyExtraMinutes, r.BusyUntilUtc);
        var zones = await db.RestaurantDeliveryZones.AsNoTracking().Where(z => z.RestaurantId == r.Id).ToListAsync(ct);
        if (zones.Count == 0) return new DeliveryTerms(true, fee, r.MinOrderAmount, r.DeliveryMinutes + busy, false, km);
        var zone = areaId.HasValue ? zones.FirstOrDefault(z => z.AreaId == areaId) : null;
        return zone is null
            ? new DeliveryTerms(false, fee, r.MinOrderAmount, r.DeliveryMinutes + busy, true, km)
            : new DeliveryTerms(true, fee, zone.MinOrderAmount ?? r.MinOrderAmount, (zone.DeliveryMinutes ?? r.DeliveryMinutes) + busy, true, km);
    }
}
