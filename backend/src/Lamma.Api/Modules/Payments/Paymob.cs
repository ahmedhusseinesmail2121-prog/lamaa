using System.Globalization;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Notifications;
using Lamma.Api.Modules.Orders;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Payments;

/// <summary>
/// Paymob (Accept, Egypt) online payments with the Intention API + Unified Checkout.
/// Free to integrate and test; Paymob charges fees only on real transactions.
/// Settings (Payments:Paymob): Enabled, ApiBase, SecretKey, PublicKey, HmacSecret, CardIntegrationId, WalletIntegrationId.
/// App:PublicApiUrl must be the API's public https address so Paymob can call the webhook.
/// </summary>
public sealed class PaymobService(IHttpClientFactory http, IConfiguration config, ILogger<PaymobService> logger)
{
    public const string Card = "Card";
    public const string MobileWallet = "MobileWallet";
    public static bool IsOnline(string method) => method is Card or MobileWallet;

    private string ApiBase => (config["Payments:Paymob:ApiBase"] ?? "https://accept.paymob.com").TrimEnd('/');
    public bool Enabled => config.GetValue("Payments:Paymob:Enabled", false) && !string.IsNullOrWhiteSpace(config["Payments:Paymob:SecretKey"]);
    public bool CardEnabled => Enabled && int.TryParse(config["Payments:Paymob:CardIntegrationId"], out _);
    public bool WalletEnabled => Enabled && int.TryParse(config["Payments:Paymob:WalletIntegrationId"], out _);

    /// <summary>Creates a payment intention and returns the hosted checkout URL.</summary>
    public async Task<(string CheckoutUrl, string Reference)> CreateCheckoutAsync(Order order, User customer, string restaurantName, CancellationToken ct)
    {
        var integration = order.PaymentMethod == Card ? config["Payments:Paymob:CardIntegrationId"] : config["Payments:Paymob:WalletIntegrationId"];
        if (!Enabled || !int.TryParse(integration, out var integrationId)) throw ApiException.Conflict("الدفع الأونلاين مش متاح دلوقتي. اختار كاش أو المحفظة.");
        var names = customer.FullName.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries);
        var frontend = (config["App:FrontendUrl"] ?? "http://localhost:5173").TrimEnd('/');
        var publicApi = (config["App:PublicApiUrl"] ?? "").TrimEnd('/');
        var amountCents = (long)Math.Round(order.Total * 100, MidpointRounding.AwayFromZero);
        var body = new Dictionary<string, object?>
        {
            ["amount"] = amountCents,
            ["currency"] = "EGP",
            ["payment_methods"] = new[] { integrationId },
            // One summary line keeps the item total exactly equal to the amount (discounts/fees included).
            ["items"] = new[] { new { name = $"طلب {order.OrderNumber}", amount = amountCents, description = restaurantName, quantity = 1 } },
            ["billing_data"] = new Dictionary<string, string>
            {
                ["first_name"] = names.ElementAtOrDefault(0) ?? "Customer", ["last_name"] = names.ElementAtOrDefault(1) ?? "LAMMA",
                ["email"] = customer.Email.EndsWith("@phone.lamma.invalid") ? "customer@lamma.app" : customer.Email,
                ["phone_number"] = "+" + Phones.ToInternational(Phones.Normalize(order.CustomerPhone) ?? "01000000000"),
                ["street"] = order.DeliveryAddress.Length > 0 ? order.DeliveryAddress[..Math.Min(100, order.DeliveryAddress.Length)] : "NA",
                ["building"] = "NA", ["floor"] = "NA", ["apartment"] = "NA", ["city"] = "Cairo", ["country"] = "EG"
            },
            ["special_reference"] = order.Id.ToString(),
            ["redirection_url"] = $"{frontend}/orders/{order.Id}?payment=return",
            ["expiration"] = 1800
        };
        if (publicApi.Length > 0) body["notification_url"] = $"{publicApi}/api/v1/payments/paymob/webhook";

        using var request = new HttpRequestMessage(HttpMethod.Post, $"{ApiBase}/v1/intention/") { Content = JsonContent.Create(body) };
        request.Headers.TryAddWithoutValidation("Authorization", $"Token {config["Payments:Paymob:SecretKey"]}");
        using var response = await http.CreateClient("paymob").SendAsync(request, ct);
        var text = await response.Content.ReadAsStringAsync(ct);
        if (!response.IsSuccessStatusCode)
        {
            logger.LogError("Paymob intention failed {Status}: {Body}", (int)response.StatusCode, text);
            throw new ApiException(StatusCodes.Status502BadGateway, "مقدرناش نفتح صفحة الدفع دلوقتي. جرّب تاني أو اختار كاش.");
        }
        using var json = JsonDocument.Parse(text);
        var clientSecret = json.RootElement.GetProperty("client_secret").GetString()!;
        var reference = json.RootElement.TryGetProperty("intention_order_id", out var oid) ? oid.ToString() : json.RootElement.GetProperty("id").GetString()!;
        var url = $"{ApiBase}/unifiedcheckout/?publicKey={Uri.EscapeDataString(config["Payments:Paymob:PublicKey"] ?? "")}&clientSecret={Uri.EscapeDataString(clientSecret)}";
        return (url, reference);
    }

    public async Task<bool> RefundAsync(string transactionId, decimal amount, CancellationToken ct)
    {
        if (!Enabled || !long.TryParse(transactionId, out var txn)) return false;
        using var request = new HttpRequestMessage(HttpMethod.Post, $"{ApiBase}/api/acceptance/void_refund/refund")
        {
            Content = JsonContent.Create(new { transaction_id = txn, amount_cents = (long)Math.Round(amount * 100, MidpointRounding.AwayFromZero) })
        };
        request.Headers.TryAddWithoutValidation("Authorization", $"Token {config["Payments:Paymob:SecretKey"]}");
        try
        {
            using var response = await http.CreateClient("paymob").SendAsync(request, ct);
            if (response.IsSuccessStatusCode) return true;
            logger.LogError("Paymob refund failed for {Txn}: {Status} {Body}", transactionId, (int)response.StatusCode, await response.Content.ReadAsStringAsync(ct));
        }
        catch (HttpRequestException ex) { logger.LogError(ex, "Paymob refund failed for {Txn}", transactionId); }
        return false;
    }

    /// <summary>HMAC-SHA512 over the 20 documented transaction fields, in order, compared in constant time.</summary>
    public bool VerifyHmac(JsonElement obj, string? hmac)
    {
        var secret = config["Payments:Paymob:HmacSecret"];
        if (string.IsNullOrEmpty(secret) || string.IsNullOrEmpty(hmac)) return false;
        static string V(JsonElement e) => e.ValueKind switch
        {
            JsonValueKind.True => "true", JsonValueKind.False => "false", JsonValueKind.Null or JsonValueKind.Undefined => "",
            JsonValueKind.Number => e.GetRawText(), _ => e.GetString() ?? ""
        };
        JsonElement P(JsonElement e, string path)
        {
            foreach (var part in path.Split('.'))
                if (e.ValueKind != JsonValueKind.Object || !e.TryGetProperty(part, out e)) return default;
            return e;
        }
        var fields = new[]
        {
            "amount_cents", "created_at", "currency", "error_occured", "has_parent_transaction", "id", "integration_id", "is_3d_secure", "is_auth", "is_capture",
            "is_refunded", "is_standalone_payment", "is_voided", "order.id", "owner", "pending", "source_data.pan", "source_data.sub_type", "source_data.type", "success"
        };
        var data = string.Concat(fields.Select(f => V(P(obj, f))));
        var computed = Convert.ToHexString(HMACSHA512.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(data))).ToLowerInvariant();
        return CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(computed), Encoding.ASCII.GetBytes(hmac.ToLowerInvariant()));
    }
}

[ApiController]
[Route("api/v1/payments")]
public sealed class PaymentsController(LammaDbContext db, PaymobService paymob, OrderWorkflow workflow, NotificationService notifications, ILogger<PaymentsController> logger) : ControllerBase
{
    [HttpGet("methods")]
    public IActionResult Methods() => Ok(new { card = paymob.CardEnabled, mobileWallet = paymob.WalletEnabled });

    /// <summary>Opens checkout again for an order still waiting for payment.</summary>
    [HttpPost("orders/{orderId:guid}/checkout")]
    [Authorize]
    public async Task<IActionResult> Retry(Guid orderId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        var order = await db.Orders.Include(x => x.Restaurant).Include(x => x.Customer).FirstOrDefaultAsync(x => x.Id == orderId && x.CustomerId == userId, ct)
            ?? throw ApiException.NotFound("الطلب غير موجود.");
        if (order.Status != OrderStatuses.AwaitingPayment) throw ApiException.Conflict("الطلب ده مش مستني دفع.");
        var (url, reference) = await paymob.CreateCheckoutAsync(order, order.Customer!, order.Restaurant!.Name, ct);
        order.PaymentReference = reference;
        await db.SaveChangesAsync(ct);
        return Ok(new { checkoutUrl = url });
    }

    /// <summary>Paymob "transaction processed" callback (server to server). Verified by HMAC; idempotent.</summary>
    [HttpPost("paymob/webhook")]
    [AllowAnonymous]
    [DisableRateLimiting]
    public async Task<IActionResult> Webhook([FromQuery] string? hmac, CancellationToken ct)
    {
        using var doc = await JsonDocument.ParseAsync(Request.Body, cancellationToken: ct);
        if (!doc.RootElement.TryGetProperty("obj", out var obj)) return Ok();
        if (!paymob.VerifyHmac(obj, hmac)) { logger.LogWarning("Rejected Paymob callback with invalid HMAC"); return Unauthorized(); }

        var reference = obj.TryGetProperty("order", out var po) && po.TryGetProperty("merchant_order_id", out var m) ? m.ToString() : null;
        if (!Guid.TryParse(reference, out var orderId)) { logger.LogWarning("Paymob callback without our order reference"); return Ok(); }
        var order = await db.Orders.Include(x => x.Restaurant).FirstOrDefaultAsync(x => x.Id == orderId, ct);
        if (order is null) return Ok();

        bool Flag(string name) => obj.TryGetProperty(name, out var v) && (v.ValueKind == JsonValueKind.True || (v.ValueKind == JsonValueKind.String && v.GetString() == "true"));
        var transactionId = obj.TryGetProperty("id", out var id) ? id.ToString() : null;
        var success = Flag("success") && !Flag("pending") && !Flag("is_refunded") && !Flag("is_voided") && !Flag("is_refund") && !Flag("is_void");

        if (success && order.Status == OrderStatuses.AwaitingPayment)
        {
            var paid = obj.TryGetProperty("amount_cents", out var a) && a.TryGetInt64(out var cents) ? cents : 0;
            if (paid < (long)Math.Round(order.Total * 100))
            {
                logger.LogError("Paymob paid amount {Paid} lower than order total for {Order}", paid, order.OrderNumber);
                return Ok();
            }
            order.PaymentStatus = "Paid";
            order.PaymentTransactionId = transactionId;
            await db.SaveChangesAsync(ct);
            await workflow.ChangeStatusAsync(order.Id, OrderStatuses.Pending, null, "تم الدفع أونلاين", ct);
            await notifications.NotifyRestaurantAsync(order.RestaurantId, "طلب جديد 🔔", $"طلب جديد {order.OrderNumber} بقيمة {order.Total:0.00} جنيه (مدفوع أونلاين).", "Order", "/restaurant/orders", order.Id, ct);
        }
        else if (!success && !Flag("pending") && order.Status == OrderStatuses.AwaitingPayment)
        {
            order.PaymentStatus = "Failed";
            await db.SaveChangesAsync(ct);
            await workflow.ChangeStatusAsync(order.Id, OrderStatuses.Cancelled, null, "الدفع مكتملش", ct);
        }
        return Ok();
    }
}
