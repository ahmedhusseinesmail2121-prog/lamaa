using Lamma.Api.Common;
using System.Security.Claims;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Lamma.Api.Modules.Notifications;

namespace Lamma.Api.Modules.Finance;

[ApiController]
[Authorize]
[Route("api/v1/wallet")]
public sealed class WalletController(LammaDbContext db, IConfiguration config, IWebHostEnvironment environment, NotificationService notifications) : ControllerBase
{
    private Guid CurrentUserId => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

    [HttpGet]
    public async Task<IActionResult> GetWallet(CancellationToken ct)
    {
        var account = await GetOrCreateAccount(ct);
        var transactions = await db.WalletTransactions.AsNoTracking()
            .Where(x => x.WalletAccountId == account.Id).OrderByDescending(x => x.CreatedAtUtc).Take(100)
            .Select(x => new { x.Id, x.Type, x.Amount, x.BalanceAfter, x.Description, x.OrderId, x.CreatedAtUtc }).ToListAsync(ct);
        var requests = await db.WalletTopUpRequests.AsNoTracking().Where(x => x.UserId == CurrentUserId)
            .OrderByDescending(x => x.CreatedAtUtc).Take(30)
            .Select(x => new { x.Id, x.Amount, x.TransferReference, x.Status, x.AdminNote, x.CreatedAtUtc }).ToListAsync(ct);
        return Ok(new { balance = account.Balance, currency = account.Currency, transactions, topUpRequests = requests });
    }

    [HttpGet("payment-options")]
    public IActionResult PaymentOptions() => Ok(new
    {
        manualInstapay = new { enabled = true, accountPhone = config["Payments:Instapay:AccountPhone"] ?? "01141028987", instructions = "حوّل المبلغ عبر InstaPay ثم ارفع صورة التحويل ورقم العملية لمراجعتها يدويًا." },
        gateways = new[]
        {
            new { code = "Paymob", name = "Paymob", enabled = false, message = "سيتم تفعيلها لاحقًا" },
            new { code = "Fawry", name = "Fawry", enabled = false, message = "سيتم تفعيلها لاحقًا" },
            new { code = "Stripe", name = "Stripe", enabled = false, message = "غير مفعلة حاليًا" }
        }
    });

    [HttpPost("top-up-requests")]
    [RequestSizeLimit(5 * 1024 * 1024)]
    public async Task<IActionResult> SubmitTopUp([FromForm] decimal amount, [FromForm] string transferReference, [FromForm] IFormFile proof, CancellationToken ct)
    {
        if (amount < 10 || amount > 50000) return BadRequest(new { message = "قيمة الشحن يجب أن تكون بين 10 و50,000 جنيه" });
        if (string.IsNullOrWhiteSpace(transferReference) || transferReference.Trim().Length > 100)
            return BadRequest(new { message = "أدخل رقم مرجع التحويل بشكل صحيح" });
        var reference = transferReference.Trim();
        var userId = CurrentUserId;
        if (await db.WalletTopUpRequests.AnyAsync(x => x.TransferReference == reference && x.Status != "Rejected", ct))
            return Conflict(new { message = "رقم مرجع التحويل ده اتسجّل قبل كده. لو في مشكلة تواصل مع الدعم." });
        if (await db.WalletTopUpRequests.CountAsync(x => x.UserId == userId && x.Status == "Pending", ct) >= 3)
            return BadRequest(new { message = "عندك 3 طلبات شحن قيد المراجعة. استنى لحد ما تتراجع الأول." });
        var (bytes, ext) = await Lamma.Api.Common.ImageFiles.ReadValidatedAsync(proof, ct);

        var folder = Path.Combine(environment.ContentRootPath, "PrivateUploads", "PaymentProofs");
        Directory.CreateDirectory(folder);
        var fileName = $"{Guid.NewGuid():N}{ext}";
        await System.IO.File.WriteAllBytesAsync(Path.Combine(folder, fileName), bytes, ct);
        var request = new WalletTopUpRequest { UserId = CurrentUserId, Amount = decimal.Round(amount, 2), TransferReference = reference, ProofFileName = fileName };
        db.WalletTopUpRequests.Add(request);
        await db.SaveChangesAsync(ct);
        await notifications.CreateAsync(CurrentUserId, "تم استلام طلب شحن المحفظة", $"طلب شحن بقيمة {request.Amount:0.00} جنيه قيد المراجعة.", "Wallet", "/wallet", request.Id, ct);
        return CreatedAtAction(nameof(GetWallet), new { }, new { request.Id, request.Amount, request.Status, request.CreatedAtUtc, message = "تم استلام طلب الشحن وسيُضاف الرصيد بعد المراجعة" });
    }

    private async Task<WalletAccount> GetOrCreateAccount(CancellationToken ct)
    {
        var id = CurrentUserId;
        var account = await db.WalletAccounts.SingleOrDefaultAsync(x => x.UserId == id, ct);
        if (account is not null) return account;
        account = new WalletAccount { UserId = id };
        db.WalletAccounts.Add(account);
        await db.SaveChangesAsync(ct);
        return account;
    }

}

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/wallet")]
[RequirePermission(Permissions.Finance)]
public sealed class WalletAdminController(LammaDbContext db, IWebHostEnvironment environment, NotificationService notifications) : ControllerBase
{
    [HttpGet("top-up-requests")]
    public async Task<IActionResult> Requests(string? status, CancellationToken ct)
    {
        var query = db.WalletTopUpRequests.AsNoTracking().Include(x => x.User).AsQueryable();
        if (!string.IsNullOrWhiteSpace(status)) query = query.Where(x => x.Status == status);
        var rows = await query.OrderByDescending(x => x.CreatedAtUtc).Take(300).Select(x => new
        {
            x.Id, x.UserId, customer = x.User!.FullName, email = x.User.Email, phone = x.User.PhoneNumber,
            x.Amount, x.TransferReference, x.Status, x.AdminNote, x.CreatedAtUtc
        }).ToListAsync(ct);
        return Ok(rows);
    }

    [HttpGet("top-up-requests/{id:guid}/proof")]
    public async Task<IActionResult> Proof(Guid id, CancellationToken ct)
    {
        var request = await db.WalletTopUpRequests.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);
        if (request is null) return NotFound();
        var path = Path.Combine(environment.ContentRootPath, "PrivateUploads", "PaymentProofs", request.ProofFileName);
        if (!System.IO.File.Exists(path)) return NotFound(new { message = "ملف الإثبات غير موجود على الخادم" });
        var ext = Path.GetExtension(path).ToLowerInvariant();
        var contentType = ext == ".png" ? "image/png" : ext == ".webp" ? "image/webp" : "image/jpeg";
        return PhysicalFile(path, contentType);
    }

    [HttpPost("top-up-requests/{id:guid}/review")]
    public async Task<IActionResult> Review(Guid id, ReviewTopUpRequest body, CancellationToken ct)
    {
        if (body.Decision is not ("Approve" or "Reject")) return BadRequest(new { message = "القرار يجب أن يكون Approve أو Reject" });
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var request = await db.WalletTopUpRequests.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (request is null) return NotFound(new { message = "طلب الشحن غير موجود" });
        if (request.Status != "Pending") return Conflict(new { message = "تمت مراجعة طلب الشحن من قبل" });
        request.ReviewedAtUtc = DateTime.UtcNow;
        request.ReviewedByUserId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        request.AdminNote = string.IsNullOrWhiteSpace(body.AdminNote) ? null : body.AdminNote.Trim();
        if (body.Decision == "Reject") request.Status = "Rejected";
        else
        {
            var account = await db.WalletAccounts.SingleOrDefaultAsync(x => x.UserId == request.UserId, ct);
            if (account is null) { account = new WalletAccount { UserId = request.UserId }; db.WalletAccounts.Add(account); }
            account.Balance += request.Amount;
            request.Status = "Approved";
            db.WalletTransactions.Add(new WalletTransaction
            {
                WalletAccount = account, Type = "Credit", Amount = request.Amount, BalanceAfter = account.Balance,
                Description = $"شحن محفظة عبر InstaPay – مرجع {request.TransferReference}", TopUpRequestId = request.Id
            });
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        await notifications.CreateAsync(request.UserId, body.Decision == "Approve" ? "تم شحن محفظتك" : "تعذر قبول طلب الشحن", body.Decision == "Approve" ? $"تم إضافة {request.Amount:0.00} جنيه إلى محفظتك." : (request.AdminNote ?? "تم رفض طلب الشحن بعد المراجعة."), "Wallet", "/wallet", request.Id, ct);
        return Ok(new { request.Id, request.Status, request.Amount, request.AdminNote, balanceCredited = body.Decision == "Approve" });
    }
}

public sealed record ReviewTopUpRequest(string Decision, string? AdminNote);
