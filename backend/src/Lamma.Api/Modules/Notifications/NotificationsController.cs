using System.Security.Claims;
using Lamma.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Notifications;

[ApiController, Authorize, Route("api/v1/notifications")]
public sealed class NotificationsController(LammaDbContext db) : ControllerBase
{
    private Guid UserId => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] int take = 30, CancellationToken ct = default)
    {
        take = Math.Clamp(take, 1, 100);
        var rows = await db.UserNotifications.AsNoTracking().Where(x => x.UserId == UserId).OrderByDescending(x => x.CreatedAtUtc).Take(take)
            .Select(x => new { x.Id, x.Title, x.Message, x.Type, x.Link, x.IsRead, x.CreatedAtUtc }).ToListAsync(ct);
        var unread = await db.UserNotifications.CountAsync(x => x.UserId == UserId && !x.IsRead, ct);
        return Ok(new { items = rows, unreadCount = unread });
    }
    [HttpPatch("{id:guid}/read")]
    public async Task<IActionResult> MarkRead(Guid id, CancellationToken ct)
    {
        var row = await db.UserNotifications.SingleOrDefaultAsync(x => x.Id == id && x.UserId == UserId, ct);
        if (row is null) return NotFound(); row.IsRead = true; row.ReadAtUtc = DateTime.UtcNow; await db.SaveChangesAsync(ct); return NoContent();
    }
    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllRead(CancellationToken ct)
    {
        await db.UserNotifications.Where(x => x.UserId == UserId && !x.IsRead).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsRead, true).SetProperty(x => x.ReadAtUtc, DateTime.UtcNow), ct);
        return NoContent();
    }
}
