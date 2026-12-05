using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Notifications;
using Lamma.Api.Modules.Platform;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Orders;

public sealed record ReportIssueRequest(string Type, string Description, string? PhotoUrl = null);
public sealed record ResolveIssueRequest(string Decision, decimal RefundAmount, string? Note);

public static class IssueTypes
{
    public static readonly Dictionary<string, string> Labels = new()
    {
        ["MissingItem"] = "صنف ناقص", ["WrongItem"] = "صنف غلط", ["Quality"] = "جودة الأكل", ["Late"] = "تأخير", ["Courier"] = "المندوب", ["Payment"] = "الدفع", ["Other"] = "حاجة تانية"
    };
}

[ApiController]
[Authorize]
public sealed class IssuesController(LammaDbContext db, PlatformService platform, NotificationService notifications) : ControllerBase
{
    [HttpPost("api/v1/orders/{orderId:guid}/issues")]
    public async Task<IActionResult> Report(Guid orderId, ReportIssueRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var order = await db.Orders.AsNoTracking().FirstOrDefaultAsync(x => x.Id == orderId && x.CustomerId == userId, ct) ?? throw ApiException.NotFound("الطلب غير موجود.");
        if (order.Status != OrderStatuses.Delivered || order.DeliveredAtUtc < DateTime.UtcNow.AddHours(-48))
            throw ApiException.Conflict("تقدر تبلغ عن مشكلة خلال 48 ساعة من توصيل الطلب. للمساعدة كلم الدعم.");
        if (!IssueTypes.Labels.ContainsKey(request.Type)) throw ApiException.BadRequest("اختار نوع المشكلة.");
        var description = Text.Clean(request.Description, 1000);
        if (description.Length < 5) throw ApiException.BadRequest("اكتب تفاصيل المشكلة.");
        if (await db.OrderIssues.AnyAsync(x => x.OrderId == orderId && x.Status == "Open", ct)) throw ApiException.Conflict("فيه بلاغ مفتوح على الطلب ده، فريقنا بيراجعه.");
        var photo = Text.CleanOrNull(request.PhotoUrl, 500);
        if (photo is not null && !photo.StartsWith("/media/")) photo = null;
        var issue = new OrderIssue { OrderId = orderId, CustomerId = userId, Type = request.Type, Description = description, PhotoUrl = photo };
        db.OrderIssues.Add(issue);
        await db.SaveChangesAsync(ct);
        return Ok(new { issue.Id, message = "وصلنا بلاغك. هنرد عليك في أقرب وقت." });
    }

    [HttpGet("api/v1/admin/issues")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Orders)]
    public async Task<IActionResult> List([FromQuery] string status = "Open", CancellationToken ct = default)
    {
        var rows = await db.OrderIssues.AsNoTracking().Where(x => status == "all" || x.Status == status).OrderByDescending(x => x.CreatedAtUtc).Take(200)
            .Select(x => new
            {
                x.Id, x.Type, x.Description, x.PhotoUrl, x.Status, x.RefundAmount, x.ResolutionNote, x.CreatedAtUtc, x.ResolvedAtUtc,
                order = new { x.Order!.Id, x.Order.OrderNumber, x.Order.Total, x.Order.Subtotal, x.Order.PaymentMethod, restaurant = x.Order.Restaurant!.Name },
                customer = new { x.Customer!.FullName, x.Customer.PhoneNumber },
                items = x.Order.Items.Select(i => new { i.ProductName, i.Quantity, i.UnitPrice }).ToList()
            }).ToListAsync(ct);
        return Ok(rows);
    }

    /// <summary>Resolve: refund part/all of the order to the customer's wallet, or reject with a note.</summary>
    [HttpPost("api/v1/admin/issues/{id:guid}/resolve")]
    [Authorize(Roles = Roles.Admin)]
    [RequirePermission(Permissions.Orders)]
    public async Task<IActionResult> Resolve(Guid id, ResolveIssueRequest request, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var issue = await db.OrderIssues.Include(x => x.Order).FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw ApiException.NotFound("البلاغ غير موجود.");
        if (issue.Status != "Open") throw ApiException.Conflict("البلاغ اتقفل قبل كده.");
        var order = issue.Order!;
        if (request.Decision == "Refund")
        {
            var refunded = await db.OrderIssues.Where(x => x.OrderId == order.Id && x.Status == "Resolved").SumAsync(x => (decimal?)x.RefundAmount, ct) ?? 0;
            var amount = decimal.Round(request.RefundAmount, 2);
            if (amount <= 0 || amount + refunded > order.Total) throw ApiException.BadRequest($"مبلغ الاسترجاع لازم يكون بين 1 و {order.Total - refunded:0.00} جنيه.");
            await platform.CreditWalletAsync(issue.CustomerId, amount, $"تعويض عن مشكلة في الطلب {order.OrderNumber}", order.Id, ct);
            issue.RefundAmount = amount;
            issue.Status = "Resolved";
        }
        else if (request.Decision == "Reject") issue.Status = "Rejected";
        else throw ApiException.BadRequest("القرار غير معروف.");
        issue.ResolutionNote = Text.CleanOrNull(request.Note, 500);
        issue.ResolvedAtUtc = DateTime.UtcNow;
        issue.ResolvedByUserId = User.GetUserId();
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        var message = issue.Status == "Resolved"
            ? $"راجعنا بلاغك على الطلب {order.OrderNumber} ورجّعنا {issue.RefundAmount:0.00} جنيه لمحفظتك."
            : $"راجعنا بلاغك على الطلب {order.OrderNumber}. {issue.ResolutionNote ?? "مقدرناش نعوّض المرة دي."}";
        await notifications.CreateAsync(issue.CustomerId, "رد على بلاغك", message, "Order", $"/orders/{order.Id}", order.Id, ct);
        return Ok(new { issue.Id, issue.Status, issue.RefundAmount });
    }
}
