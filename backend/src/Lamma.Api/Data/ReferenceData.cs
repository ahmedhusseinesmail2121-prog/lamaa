using Lamma.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Data;

/// <summary>Reference data every environment needs (not demo data). Idempotent.</summary>
public static class ReferenceData
{
    /// <summary>The service area: Menoufia governorate.</summary>
    private static readonly (string City, string[] Areas)[] DefaultAreas =
    [
        ("المنوفية", ["شبين الكوم", "مليج", "بركة السبع", "قويسنا", "الباجور", "تلا", "الشهداء", "أشمون", "منوف", "سرس الليان", "مدينة السادات"]),
    ];

    /// <summary>Cairo/Giza areas used only by the development demo data (see DemoDataSeeder).</summary>
    private static readonly (string City, string[] Areas)[] DemoAreas =
    [
        ("القاهرة", ["مدينة نصر", "مصر الجديدة", "التجمع الخامس", "الرحاب", "مدينتي", "الشروق", "المعادي", "وسط البلد", "الزمالك", "جاردن سيتي", "شبرا", "العباسية", "المقطم", "حلوان"]),
        ("الجيزة", ["الدقي", "المهندسين", "العجوزة", "الهرم", "فيصل", "6 أكتوبر", "الشيخ زايد"]),
    ];

    /// <summary>Approximate centres of the default areas (admins can adjust them from the dashboard).</summary>
    private static readonly Dictionary<string, (double Lat, double Lng)> Centers = new()
    {
        ["مدينة نصر"] = (30.0561, 31.3301), ["مصر الجديدة"] = (30.0875, 31.3241), ["التجمع الخامس"] = (30.0074, 31.4913),
        ["الرحاب"] = (30.0620, 31.4900), ["مدينتي"] = (30.0980, 31.6350), ["الشروق"] = (30.1190, 31.6020),
        ["المعادي"] = (29.9602, 31.2569), ["وسط البلد"] = (30.0459, 31.2357), ["الزمالك"] = (30.0609, 31.2197),
        ["جاردن سيتي"] = (30.0370, 31.2307), ["شبرا"] = (30.1130, 31.2450), ["العباسية"] = (30.0720, 31.2830),
        ["المقطم"] = (30.0130, 31.3000), ["حلوان"] = (29.8414, 31.3340),
        ["الدقي"] = (30.0380, 31.2120), ["المهندسين"] = (30.0560, 31.2000), ["العجوزة"] = (30.0560, 31.2090),
        ["الهرم"] = (29.9870, 31.1420), ["فيصل"] = (29.9930, 31.1650), ["6 أكتوبر"] = (29.9285, 30.9188), ["الشيخ زايد"] = (30.0131, 30.9810),
        // Menoufia (approximate centres)
        ["شبين الكوم"] = (30.5876, 31.0105), ["مليج"] = (30.5254, 31.0373), ["بركة السبع"] = (30.6331, 31.0909), ["قويسنا"] = (30.5660, 31.1500),
        ["الباجور"] = (30.4330, 31.0390), ["تلا"] = (30.6980, 30.9420), ["الشهداء"] = (30.6780, 30.8890), ["أشمون"] = (30.2979, 30.9765),
        ["منوف"] = (30.4660, 30.9340), ["سرس الليان"] = (30.4390, 30.9780), ["مدينة السادات"] = (30.3650, 30.5300),
    };

    public static async Task SeedAsync(LammaDbContext db, bool includeDemoAreas = false, CancellationToken ct = default)
    {
        // Adds whatever is missing, so existing databases get the Menoufia areas too (nothing is removed or deactivated).
        var existing = await db.DeliveryAreas.Select(x => new { x.City, x.Name }).ToListAsync(ct);
        foreach (var (city, areas) in includeDemoAreas ? DefaultAreas.Concat(DemoAreas) : DefaultAreas)
            for (var i = 0; i < areas.Length; i++)
                if (!existing.Any(x => x.City == city && x.Name == areas[i]))
                    db.DeliveryAreas.Add(new DeliveryArea { City = city, Name = areas[i], SortOrder = i });
        if (db.ChangeTracker.HasChanges()) await db.SaveChangesAsync(ct);
        // Give existing default areas a centre so the address map can pick them (never overwrites a stored value).
        var missing = await db.DeliveryAreas.Where(x => x.Latitude == null || x.Longitude == null).ToListAsync(ct);
        foreach (var area in missing)
            if (Centers.TryGetValue(area.Name, out var c)) { area.Latitude = c.Lat; area.Longitude = c.Lng; }
        if (db.ChangeTracker.HasChanges()) await db.SaveChangesAsync(ct);
    }
}
