using System.Security.Claims;
using Lamma.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Delivery.Hubs;

[Authorize]
public sealed class TrackingHub(LammaDbContext db) : Hub
{
    public async Task JoinOrderTracking(Guid orderId)
    {
        var userIdText = Context.User?.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(userIdText, out var userId))
            throw new HubException("تعذر التحقق من الحساب.");

        var isAdmin = Context.User?.IsInRole("Admin") == true;
        var canTrack = await db.Orders.AsNoTracking().AnyAsync(order => order.Id == orderId &&
            (isAdmin || order.CustomerId == userId || order.AssignedCourierId == userId));
        if (!canTrack)
            throw new HubException("ليس لديك صلاحية متابعة هذا الطلب.");

        await Groups.AddToGroupAsync(Context.ConnectionId, TrackingGroups.ForOrder(orderId));
    }

    public Task LeaveOrderTracking(Guid orderId) =>
        Groups.RemoveFromGroupAsync(Context.ConnectionId, TrackingGroups.ForOrder(orderId));
}

public static class TrackingGroups
{
    public static string ForOrder(Guid orderId) => $"order:{orderId:D}";
}
