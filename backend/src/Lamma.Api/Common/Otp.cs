using System.Net.Http.Json;
using System.Text;

namespace Lamma.Api.Common;

/// <summary>A way to deliver a one-time code to a phone number.</summary>
public interface IOtpChannel
{
    string Name { get; }
    bool IsConfigured { get; }
    Task SendAsync(string phone, string code, CancellationToken ct);
}

public static class Phones
{
    /// <summary>Normalizes Egyptian mobiles to 01XXXXXXXXX. Returns null when invalid.</summary>
    public static string? Normalize(string? phone)
    {
        var digits = new string((phone ?? "").Where(char.IsDigit).ToArray());
        if (digits.StartsWith("0020")) digits = "0" + digits[4..];
        else if (digits.StartsWith("20") && digits.Length == 12) digits = "0" + digits[2..];
        return digits.Length == 11 && digits.StartsWith("01") ? digits : null;
    }

    /// <summary>E.164 without '+', e.g. 201012345678 (format most gateways expect).</summary>
    public static string ToInternational(string normalized) => "2" + normalized;
}

/// <summary>
/// Generic HTTP SMS gateway (works with most Egyptian providers).
/// Settings: Otp:Sms:Url, Otp:Sms:Method (POST), Otp:Sms:Body (JSON with {phone} {code} {message} placeholders),
/// Otp:Sms:AuthHeader / Otp:Sms:AuthValue (optional), Otp:Sms:ContentType (application/json).
/// </summary>
public sealed class HttpSmsChannel(IHttpClientFactory http, IConfiguration config) : IOtpChannel
{
    public string Name => "Sms";
    public bool IsConfigured => !string.IsNullOrWhiteSpace(config["Otp:Sms:Url"]);

    public async Task SendAsync(string phone, string code, CancellationToken ct)
    {
        var message = $"كود الدخول لـ لَمّة: {code}. متشاركوش مع حد.";
        string Fill(string t) => t.Replace("{phone}", Phones.ToInternational(phone)).Replace("{localPhone}", phone).Replace("{code}", code).Replace("{message}", message);
        var url = Fill(config["Otp:Sms:Url"]!);
        var request = new HttpRequestMessage(new HttpMethod(config["Otp:Sms:Method"] ?? "POST"), url);
        var body = config["Otp:Sms:Body"];
        if (!string.IsNullOrWhiteSpace(body)) request.Content = new StringContent(Fill(body), Encoding.UTF8, config["Otp:Sms:ContentType"] ?? "application/json");
        if (!string.IsNullOrWhiteSpace(config["Otp:Sms:AuthHeader"])) request.Headers.TryAddWithoutValidation(config["Otp:Sms:AuthHeader"]!, config["Otp:Sms:AuthValue"]);
        using var response = await http.CreateClient("otp").SendAsync(request, ct);
        response.EnsureSuccessStatusCode();
    }
}

/// <summary>
/// WhatsApp Cloud API authentication template (official Meta API, billed per message by Meta).
/// Settings: Otp:WhatsApp:PhoneNumberId, Otp:WhatsApp:Token, Otp:WhatsApp:Template (e.g. "login_code"), Otp:WhatsApp:Language ("ar").
/// </summary>
public sealed class WhatsAppOtpChannel(IHttpClientFactory http, IConfiguration config) : IOtpChannel
{
    public string Name => "WhatsApp";
    public bool IsConfigured => !string.IsNullOrWhiteSpace(config["Otp:WhatsApp:PhoneNumberId"]) && !string.IsNullOrWhiteSpace(config["Otp:WhatsApp:Token"]);

    public async Task SendAsync(string phone, string code, CancellationToken ct)
    {
        var url = $"https://graph.facebook.com/v21.0/{config["Otp:WhatsApp:PhoneNumberId"]}/messages";
        var payload = new
        {
            messaging_product = "whatsapp",
            to = Phones.ToInternational(phone),
            type = "template",
            template = new
            {
                name = config["Otp:WhatsApp:Template"] ?? "login_code",
                language = new { code = config["Otp:WhatsApp:Language"] ?? "ar" },
                components = new object[]
                {
                    new { type = "body", parameters = new object[] { new { type = "text", text = code } } },
                    new { type = "button", sub_type = "url", index = "0", parameters = new object[] { new { type = "text", text = code } } }
                }
            }
        };
        var client = http.CreateClient("otp");
        using var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(payload) };
        request.Headers.Authorization = new("Bearer", config["Otp:WhatsApp:Token"]);
        using var response = await client.SendAsync(request, ct);
        response.EnsureSuccessStatusCode();
    }
}
