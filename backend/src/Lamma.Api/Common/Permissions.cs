using System.Security.Claims;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace Lamma.Api.Common;

/// <summary>Back-office permissions for admin sub-roles. An admin with no permissions listed is a super admin.</summary>
public static class Permissions
{
    public const string Orders = "orders";       // orders, dispatch, couriers
    public const string Finance = "finance";     // settlements, wallet top-ups, courier cash
    public const string Catalog = "catalog";     // restaurants, menus, areas, applications
    public const string Users = "users";         // users, staff accounts, admins
    public const string Marketing = "marketing"; // coupons, banners, broadcasts

    public static readonly string[] All = [Orders, Finance, Catalog, Users, Marketing];
    public const string ClaimType = "perm";

    public static bool Has(ClaimsPrincipal user, string permission)
    {
        if (!user.IsInRole(Roles.Admin)) return false;
        var perms = user.FindAll(ClaimType).Select(c => c.Value).ToList();
        return perms.Count == 0 || perms.Contains("*") || perms.Contains(permission);
    }

    public static string[] Parse(string? value) =>
        string.IsNullOrWhiteSpace(value) ? [] : value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Where(All.Contains).Distinct().ToArray();
}

/// <summary>
/// Requires an admin permission. Non-admin roles that the action already allows (e.g. Restaurant owners) are not affected.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequirePermissionAttribute(string permission) : Attribute, IAuthorizationFilter
{
    public void OnAuthorization(AuthorizationFilterContext context)
    {
        var user = context.HttpContext.User;
        if (user.Identity?.IsAuthenticated != true || !user.IsInRole(Roles.Admin)) return;
        if (!Permissions.Has(user, permission))
            context.Result = new ObjectResult(new { message = "حسابك مش عنده صلاحية للجزء ده." }) { StatusCode = StatusCodes.Status403Forbidden };
    }
}

/// <summary>Writes an audit row for every successful back-office write (admins and restaurant staff).</summary>
public sealed class AuditMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, IServiceScopeFactory scopes)
    {
        await next(context);
        var method = context.Request.Method;
        if (method is "GET" or "HEAD" or "OPTIONS") return;
        var user = context.User;
        if (user.Identity?.IsAuthenticated != true || !(user.IsInRole(Roles.Admin) || user.IsInRole(Roles.Restaurant))) return;
        if (context.Response.StatusCode >= 400) return;
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<LammaDbContext>();
            db.AuditLogs.Add(new AuditLog
            {
                UserId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null,
                UserName = user.FindFirstValue(ClaimTypes.Name) ?? "",
                Role = user.FindFirstValue(ClaimTypes.Role) ?? "",
                Method = method,
                Path = context.Request.Path.Value?[..Math.Min(300, context.Request.Path.Value.Length)] ?? "",
                StatusCode = context.Response.StatusCode,
                Ip = context.Connection.RemoteIpAddress?.ToString()
            });
            await db.SaveChangesAsync();
        }
        catch { /* auditing must never break the request */ }
    }
}
