using Lamma.Api.Data;
using Microsoft.EntityFrameworkCore;
using Lamma.Api.Domain;
using Microsoft.AspNetCore.SignalR;
using Lamma.Api.Modules.Notifications.Hubs;

namespace Lamma.Api.Modules.Notifications;

public sealed class NotificationService(LammaDbContext db, IHubContext<NotificationHub> hub, PushQueue push)
{
    /// <summary>Notifies the restaurant owner and every team member.</summary>
    public async Task NotifyRestaurantAsync(Guid restaurantId, string title, string message, string type, string? link = null, Guid? relatedId = null, CancellationToken ct = default)
    {
        var owner = await db.Restaurants.Where(x => x.Id == restaurantId).Select(x => x.OwnerUserId).FirstOrDefaultAsync(ct);
        var members = await db.RestaurantMembers.Where(x => x.RestaurantId == restaurantId).Select(x => x.UserId).ToListAsync(ct);
        foreach (var userId in members.Append(owner ?? Guid.Empty).Where(x => x != Guid.Empty).Distinct())
            await CreateAsync(userId, title, message, type, link, relatedId, ct);
    }

    public async Task CreateAsync(Guid userId, string title, string message, string type, string? link = null, Guid? relatedId = null, CancellationToken ct = default)
    {
        var item = new UserNotification { UserId = userId, Title = title, Message = message, Type = type, Link = link, RelatedEntityId = relatedId };
        db.UserNotifications.Add(item);
        await db.SaveChangesAsync(ct);
        push.Enqueue(new PushMessage(userId, title, message, link, relatedId?.ToString()));
        await hub.Clients.Group(NotificationGroups.ForUser(userId)).SendAsync("NotificationReceived", new { item.Id, item.Title, item.Message, item.Type, item.Link, item.IsRead, item.CreatedAtUtc }, ct);
    }
}
