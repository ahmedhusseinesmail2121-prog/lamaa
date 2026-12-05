using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace Lamma.Api.Modules.Notifications.Hubs;

[Authorize]
public sealed class NotificationHub : Hub
{
    public override async Task OnConnectedAsync()
    {
        var id = Context.User?.FindFirstValue(ClaimTypes.NameIdentifier);
        if (Guid.TryParse(id, out var userId)) await Groups.AddToGroupAsync(Context.ConnectionId, NotificationGroups.ForUser(userId));
        await base.OnConnectedAsync();
    }
}

public static class NotificationGroups
{
    public static string ForUser(Guid id) => $"user-notifications:{id:D}";
}
