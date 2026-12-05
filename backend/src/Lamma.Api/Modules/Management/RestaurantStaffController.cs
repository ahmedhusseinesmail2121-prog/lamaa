using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Management;

public sealed record CreateRestaurantManagerRequest(string FullName, string Email, string Password);

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/management/restaurant-managers")]
[RequirePermission(Permissions.Users)]
public sealed class RestaurantStaffController(LammaDbContext db) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Create(CreateRestaurantManagerRequest request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.FullName) || string.IsNullOrWhiteSpace(request.Email) || request.Password is null || request.Password.Length < 10)
            return BadRequest(new { message = "الاسم والبريد وكلمة مرور لا تقل عن 10 أحرف مطلوبة" });
        var email = request.Email.Trim().ToLowerInvariant();
        if (await db.Users.AnyAsync(x => x.Email == email, ct)) return Conflict(new { message = "البريد الإلكتروني مستخدم بالفعل" });
        var user = new User { FullName = request.FullName.Trim(), Email = email, Role = "Restaurant" };
        user.PasswordHash = new PasswordHasher<User>().HashPassword(user, request.Password);
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        return Created("", new { user.Id, user.FullName, user.Email, user.Role });
    }
}
