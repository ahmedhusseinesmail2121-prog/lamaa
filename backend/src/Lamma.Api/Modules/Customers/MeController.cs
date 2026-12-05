using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Catalog;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Customers;

public sealed record UpdateProfileRequest(string FullName, string? PhoneNumber, string? Email = null);
public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);
public sealed record AddressRequest(string Label, string? Area, string Street, string? Building, string? Floor, string? Apartment, string? Landmark, string Phone, decimal? Latitude, decimal? Longitude, bool IsDefault, Guid? AreaId = null);

[ApiController]
[Authorize]
[Route("api/v1/me")]
public sealed class MeController(LammaDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        var id = User.GetUserId();
        var user = await db.Users.AsNoTracking().Where(x => x.Id == id).Select(x => new
        {
            x.Id, x.FullName, Email = x.Email.EndsWith("@phone.lamma.invalid") ? "" : x.Email, x.PhoneNumber, x.PhoneVerified, x.Role, x.CreatedAtUtc,
            hasPassword = x.PasswordHash != "",
            ordersCount = db.Orders.Count(o => o.CustomerId == x.Id),
            deliveredCount = db.Orders.Count(o => o.CustomerId == x.Id && o.Status == OrderStatuses.Delivered),
            walletBalance = db.WalletAccounts.Where(w => w.UserId == x.Id).Select(w => (decimal?)w.Balance).FirstOrDefault() ?? 0,
            x.LoyaltyPoints
        }).FirstOrDefaultAsync(ct);
        return user is null ? NotFound() : Ok(user);
    }

    [HttpPut]
    public async Task<IActionResult> Update(UpdateProfileRequest request, CancellationToken ct)
    {
        var name = Text.Clean(request.FullName, 120);
        if (name.Length < 2) throw ApiException.BadRequest("اكتب اسمك بالكامل.");
        var phone = Text.Clean(request.PhoneNumber, 30);
        if (phone.Length > 0 && !Text.LooksLikeEgyptianMobile(phone)) throw ApiException.BadRequest("رقم الموبايل غير صحيح.");
        var user = await db.Users.FirstAsync(x => x.Id == User.GetUserId(), ct);
        if (phone.Length > 0) phone = Phones.Normalize(phone)!;
        if (phone.Length > 0 && phone != user.PhoneNumber && await db.Users.AnyAsync(x => x.PhoneNumber == phone && x.Id != user.Id, ct))
            throw ApiException.Conflict("رقم الموبايل ده مستخدم في حساب تاني.");
        if (phone != user.PhoneNumber) user.PhoneVerified = false;
        var mail = Text.Clean(request.Email, 256).ToLowerInvariant();
        if (mail.Length > 0 && mail != user.Email)
        {
            if (!mail.Contains('@')) throw ApiException.BadRequest("البريد الإلكتروني غير صحيح.");
            if (await db.Users.AnyAsync(x => x.Email == mail, ct)) throw ApiException.Conflict("البريد مستخدم في حساب تاني.");
            user.Email = mail;
        }
        user.FullName = name; user.PhoneNumber = phone;
        await db.SaveChangesAsync(ct);
        return Ok(new { user.Id, user.FullName, Email = user.Email.EndsWith("@phone.lamma.invalid") ? "" : user.Email, user.PhoneNumber, user.Role });
    }

    [HttpPost("password")]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(request.NewPassword) || request.NewPassword.Length < 8) throw ApiException.BadRequest("كلمة المرور الجديدة لازم تكون 8 حروف على الأقل.");
        var user = await db.Users.FirstAsync(x => x.Id == User.GetUserId(), ct);
        var hasher = new PasswordHasher<User>();
        if (user.PasswordHash != "" && hasher.VerifyHashedPassword(user, user.PasswordHash, request.CurrentPassword ?? "") == PasswordVerificationResult.Failed)
            throw ApiException.BadRequest("كلمة المرور الحالية غير صحيحة.");
        user.PasswordHash = hasher.HashPassword(user, request.NewPassword);
        await db.SaveChangesAsync(ct);
        return Ok(new { message = "تم تغيير كلمة المرور." });
    }

    // ---------------- Addresses ----------------

    [HttpGet("addresses")]
    public async Task<IActionResult> Addresses(CancellationToken ct)
    {
        var id = User.GetUserId();
        var rows = await db.CustomerAddresses.AsNoTracking().Where(x => x.UserId == id)
            .OrderByDescending(x => x.IsDefault).ThenByDescending(x => x.CreatedAtUtc).ToListAsync(ct);
        return Ok(rows.Select(ToDto));
    }

    [HttpPost("addresses")]
    public async Task<IActionResult> AddAddress(AddressRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (await db.CustomerAddresses.CountAsync(x => x.UserId == userId, ct) >= 10) throw ApiException.BadRequest("وصلت للحد الأقصى من العناوين المحفوظة (10).");
        var address = new CustomerAddress { UserId = userId };
        await ApplyAreaAsync(address, request, ct);
        Apply(address, request);
        var isFirst = !await db.CustomerAddresses.AnyAsync(x => x.UserId == userId, ct);
        if (request.IsDefault || isFirst) await ClearDefaultAsync(userId, ct);
        address.IsDefault = request.IsDefault || isFirst;
        db.CustomerAddresses.Add(address);
        await db.SaveChangesAsync(ct);
        return Ok(ToDto(address));
    }

    [HttpPut("addresses/{id:guid}")]
    public async Task<IActionResult> UpdateAddress(Guid id, AddressRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var address = await db.CustomerAddresses.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct) ?? throw ApiException.NotFound("العنوان غير موجود.");
        await ApplyAreaAsync(address, request, ct);
        Apply(address, request);
        if (request.IsDefault && !address.IsDefault) { await ClearDefaultAsync(userId, ct); address.IsDefault = true; }
        await db.SaveChangesAsync(ct);
        return Ok(ToDto(address));
    }

    [HttpDelete("addresses/{id:guid}")]
    public async Task<IActionResult> DeleteAddress(Guid id, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var address = await db.CustomerAddresses.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct) ?? throw ApiException.NotFound("العنوان غير موجود.");
        db.CustomerAddresses.Remove(address);
        await db.SaveChangesAsync(ct);
        if (address.IsDefault)
        {
            var next = await db.CustomerAddresses.Where(x => x.UserId == userId).OrderByDescending(x => x.CreatedAtUtc).FirstOrDefaultAsync(ct);
            if (next is not null) { next.IsDefault = true; await db.SaveChangesAsync(ct); }
        }
        return NoContent();
    }

    private async Task ClearDefaultAsync(Guid userId, CancellationToken ct) =>
        await db.CustomerAddresses.Where(x => x.UserId == userId && x.IsDefault).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsDefault, false), ct);

    /// <summary>Picks the area from the platform list; the free-text Area is kept for older clients.</summary>
    private async Task ApplyAreaAsync(CustomerAddress a, AddressRequest r, CancellationToken ct)
    {
        if (r.AreaId is null) { a.AreaId = null; a.Area = Text.Clean(r.Area, 120); return; }
        var area = await db.DeliveryAreas.AsNoTracking().FirstOrDefaultAsync(x => x.Id == r.AreaId && x.IsActive, ct)
            ?? throw ApiException.BadRequest("المنطقة المختارة غير متاحة.");
        a.AreaId = area.Id; a.Area = area.Name;
    }

    private static void Apply(CustomerAddress a, AddressRequest r)
    {
        a.Label = Text.Clean(r.Label, 40); if (a.Label.Length == 0) a.Label = "البيت";
        a.Street = Text.Clean(r.Street, 200);
        a.Building = Text.Clean(r.Building, 40); a.Floor = Text.Clean(r.Floor, 20); a.Apartment = Text.Clean(r.Apartment, 20);
        a.Landmark = Text.Clean(r.Landmark, 200); a.Phone = Text.Clean(r.Phone, 30);
        if (a.Area.Length < 2 || a.Street.Length < 3) throw ApiException.BadRequest("اكتب المنطقة واسم الشارع.");
        if (!Text.LooksLikeEgyptianMobile(a.Phone)) throw ApiException.BadRequest("رقم الموبايل غير صحيح.");
        if (!Text.ValidCoordinates(r.Latitude, r.Longitude)) throw ApiException.BadRequest("إحداثيات العنوان غير صحيحة.");
        a.Latitude = r.Latitude; a.Longitude = r.Longitude;
    }

    private static object ToDto(CustomerAddress x) => new
    {
        x.Id, x.Label, x.AreaId, x.Area, x.Street, x.Building, x.Floor, x.Apartment, x.Landmark, x.Phone, x.Latitude, x.Longitude, x.IsDefault,
        fullAddress = x.ToSingleLine()
    };

    // ---------------- Favorites ----------------

    [HttpGet("favorites")]
    public async Task<IActionResult> Favorites(CancellationToken ct)
    {
        var userId = User.GetUserId();
        var rows = await db.FavoriteRestaurants.AsNoTracking().Where(x => x.UserId == userId && x.Restaurant!.IsActive)
            .OrderByDescending(x => x.CreatedAtUtc).Select(x => x.Restaurant!).Select(CatalogController.ToCard).ToListAsync(ct);
        return Ok(rows);
    }

    [HttpGet("favorites/ids")]
    public async Task<IActionResult> FavoriteIds(CancellationToken ct)
    {
        var userId = User.GetUserId();
        return Ok(await db.FavoriteRestaurants.AsNoTracking().Where(x => x.UserId == userId).Select(x => x.RestaurantId).ToListAsync(ct));
    }

    [HttpPut("favorites/{restaurantId:guid}")]
    public async Task<IActionResult> AddFavorite(Guid restaurantId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!await db.Restaurants.AnyAsync(x => x.Id == restaurantId && x.IsActive, ct)) throw ApiException.NotFound("المطعم غير موجود.");
        if (!await db.FavoriteRestaurants.AnyAsync(x => x.UserId == userId && x.RestaurantId == restaurantId, ct))
        {
            db.FavoriteRestaurants.Add(new FavoriteRestaurant { UserId = userId, RestaurantId = restaurantId });
            await db.SaveChangesAsync(ct);
        }
        return NoContent();
    }

    [HttpDelete("favorites/{restaurantId:guid}")]
    public async Task<IActionResult> RemoveFavorite(Guid restaurantId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        await db.FavoriteRestaurants.Where(x => x.UserId == userId && x.RestaurantId == restaurantId).ExecuteDeleteAsync(ct);
        return NoContent();
    }
}
