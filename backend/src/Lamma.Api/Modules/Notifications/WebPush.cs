using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;
using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Modules.Notifications;

/// <summary>
/// Standard Web Push (RFC 8030) with VAPID (RFC 8292) and aes128gcm payload encryption (RFC 8291),
/// implemented with the .NET crypto APIs only — no Firebase or paid push service needed.
/// Works on Chrome, Edge, Firefox, Android and installed iOS 16.4+ web apps.
/// Keys: WebPush:PublicKey / WebPush:PrivateKey (base64url). If missing, a pair is generated once
/// and stored in App_Data/vapid.json so development works out of the box.
/// </summary>
public sealed class VapidKeys
{
    public string PublicKey { get; }
    public string Subject { get; }
    private readonly ECParameters parameters;

    public VapidKeys(IConfiguration config, IWebHostEnvironment env, ILogger<VapidKeys> logger)
    {
        Subject = config["WebPush:Subject"] ?? "mailto:support@lamma.app";
        string? pub = config["WebPush:PublicKey"], priv = config["WebPush:PrivateKey"];
        if (string.IsNullOrWhiteSpace(pub) || string.IsNullOrWhiteSpace(priv))
        {
            var file = Path.Combine(env.ContentRootPath, "App_Data", "vapid.json");
            if (File.Exists(file))
            {
                var saved = JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(file))!;
                (pub, priv) = (saved["publicKey"], saved["privateKey"]);
            }
            else
            {
                using var generated = ECDsa.Create(ECCurve.NamedCurves.nistP256);
                var p = generated.ExportParameters(true);
                pub = B64.Encode([0x04, .. p.Q.X!, .. p.Q.Y!]);
                priv = B64.Encode(p.D!);
                Directory.CreateDirectory(Path.GetDirectoryName(file)!);
                File.WriteAllText(file, JsonSerializer.Serialize(new { publicKey = pub, privateKey = priv }));
                logger.LogWarning("Generated VAPID keys in {File}. Copy them to WebPush:PublicKey/PrivateKey for production.", file);
            }
        }
        var q = B64.Decode(pub);
        parameters = new ECParameters { Curve = ECCurve.NamedCurves.nistP256, D = B64.Decode(priv), Q = new ECPoint { X = q[1..33], Y = q[33..65] } };
        PublicKey = pub;
    }

    public string AuthorizationHeader(string endpoint)
    {
        var uri = new Uri(endpoint);
        var header = B64.Encode("{\"typ\":\"JWT\",\"alg\":\"ES256\"}"u8.ToArray());
        var claims = B64.Encode(JsonSerializer.SerializeToUtf8Bytes(new
        {
            aud = $"{uri.Scheme}://{uri.Authority}",
            exp = DateTimeOffset.UtcNow.AddHours(12).ToUnixTimeSeconds(),
            sub = Subject
        }));
        using var key = ECDsa.Create(parameters);
        var signature = key.SignData(Encoding.ASCII.GetBytes($"{header}.{claims}"), HashAlgorithmName.SHA256, DSASignatureFormat.IeeeP1363FixedFieldConcatenation);
        return $"vapid t={header}.{claims}.{B64.Encode(signature)}, k={PublicKey}";
    }
}

public static class B64
{
    public static string Encode(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    public static byte[] Decode(string s)
    {
        s = s.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(s.PadRight(s.Length + (4 - s.Length % 4) % 4, '='));
    }
}

public static class WebPushCrypto
{
    /// <summary>Encrypts a payload for one subscription (single aes128gcm record).</summary>
    public static byte[] Encrypt(byte[] payload, string p256dh, string auth)
    {
        var uaPublic = B64.Decode(p256dh);
        var authSecret = B64.Decode(auth);
        using var server = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        var sp = server.ExportParameters(false);
        byte[] asPublic = [0x04, .. sp.Q.X!, .. sp.Q.Y!];
        using var ua = ECDiffieHellman.Create(new ECParameters { Curve = ECCurve.NamedCurves.nistP256, Q = new ECPoint { X = uaPublic[1..33], Y = uaPublic[33..65] } });
        var ecdhSecret = server.DeriveRawSecretAgreement(ua.PublicKey);

        byte[] keyInfo = [.. "WebPush: info\0"u8, .. uaPublic, .. asPublic];
        var ikm = HKDF.DeriveKey(HashAlgorithmName.SHA256, ecdhSecret, 32, authSecret, keyInfo);
        var salt = RandomNumberGenerator.GetBytes(16);
        var prk = HKDF.Extract(HashAlgorithmName.SHA256, ikm, salt);
        var cek = HKDF.Expand(HashAlgorithmName.SHA256, prk, 16, "Content-Encoding: aes128gcm\0"u8.ToArray());
        var nonce = HKDF.Expand(HashAlgorithmName.SHA256, prk, 12, "Content-Encoding: nonce\0"u8.ToArray());

        byte[] plain = [.. payload, 0x02]; // 0x02 = last record delimiter
        var cipher = new byte[plain.Length];
        var tag = new byte[16];
        using (var gcm = new AesGcm(cek, 16)) gcm.Encrypt(nonce, plain, cipher, tag);

        var body = new byte[16 + 4 + 1 + asPublic.Length + cipher.Length + tag.Length];
        salt.CopyTo(body, 0);
        BinaryPrimitives.WriteUInt32BigEndian(body.AsSpan(16), 4096);
        body[20] = (byte)asPublic.Length;
        asPublic.CopyTo(body, 21);
        cipher.CopyTo(body, 21 + asPublic.Length);
        tag.CopyTo(body, 21 + asPublic.Length + cipher.Length);
        return body;
    }
}

public sealed record PushMessage(Guid UserId, string Title, string Body, string? Link, string? Tag);

/// <summary>Queue so requests never wait on push services.</summary>
public sealed class PushQueue
{
    private readonly Channel<PushMessage> channel = Channel.CreateBounded<PushMessage>(new BoundedChannelOptions(5000) { FullMode = BoundedChannelFullMode.DropOldest });
    public void Enqueue(PushMessage message) => channel.Writer.TryWrite(message);
    public IAsyncEnumerable<PushMessage> ReadAllAsync(CancellationToken ct) => channel.Reader.ReadAllAsync(ct);
}

public sealed class PushWorker(PushQueue queue, VapidKeys vapid, IHttpClientFactory http, IServiceScopeFactory scopes, ILogger<PushWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var message in queue.ReadAllAsync(stoppingToken))
        {
            try { await SendAsync(message, stoppingToken); }
            catch (Exception ex) when (ex is not OperationCanceledException) { logger.LogWarning(ex, "Push delivery failed for {User}", message.UserId); }
        }
    }

    private async Task SendAsync(PushMessage message, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<LammaDbContext>();
        var subscriptions = await db.PushSubscriptions.Where(x => x.UserId == message.UserId).ToListAsync(ct);
        if (subscriptions.Count == 0) return;
        var payload = JsonSerializer.SerializeToUtf8Bytes(new { title = message.Title, body = message.Body, url = message.Link ?? "/", tag = message.Tag });
        var client = http.CreateClient("push");
        foreach (var sub in subscriptions)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, sub.Endpoint) { Content = new ByteArrayContent(WebPushCrypto.Encrypt(payload, sub.P256dh, sub.Auth)) };
            request.Content.Headers.ContentType = new("application/octet-stream");
            request.Content.Headers.ContentEncoding.Add("aes128gcm");
            request.Headers.TryAddWithoutValidation("TTL", "86400");
            request.Headers.TryAddWithoutValidation("Urgency", "high");
            request.Headers.TryAddWithoutValidation("Authorization", vapid.AuthorizationHeader(sub.Endpoint));
            using var response = await client.SendAsync(request, ct);
            if ((int)response.StatusCode is 404 or 410) db.PushSubscriptions.Remove(sub); // Browser unsubscribed.
            else if (!response.IsSuccessStatusCode) logger.LogWarning("Push service returned {Status} for {Host}", (int)response.StatusCode, new Uri(sub.Endpoint).Host);
            else sub.LastUsedAtUtc = DateTime.UtcNow;
        }
        await db.SaveChangesAsync(ct);
    }
}

public sealed record PushSubscribeRequest(string Endpoint, PushKeys Keys);
public sealed record PushKeys(string P256dh, string Auth);

[ApiController]
[Route("api/v1/push")]
public sealed class PushController(LammaDbContext db, VapidKeys vapid, PushQueue queue) : ControllerBase
{
    [HttpGet("public-key")]
    public IActionResult PublicKey() => Ok(new { publicKey = vapid.PublicKey });

    [HttpPost("subscribe")]
    [Authorize]
    public async Task<IActionResult> Subscribe(PushSubscribeRequest request, CancellationToken ct)
    {
        if (!Uri.TryCreate(request.Endpoint, UriKind.Absolute, out var uri) || uri.Scheme != "https" || request.Endpoint.Length > 800)
            throw ApiException.BadRequest("اشتراك الإشعارات غير صالح.");
        try { if (B64.Decode(request.Keys.P256dh).Length != 65 || B64.Decode(request.Keys.Auth).Length != 16) throw new FormatException(); }
        catch (FormatException) { throw ApiException.BadRequest("اشتراك الإشعارات غير صالح."); }
        var userId = User.GetUserId();
        var existing = await db.PushSubscriptions.FirstOrDefaultAsync(x => x.Endpoint == request.Endpoint, ct);
        if (existing is null)
        {
            if (await db.PushSubscriptions.CountAsync(x => x.UserId == userId, ct) >= 10)
                db.PushSubscriptions.Remove(await db.PushSubscriptions.Where(x => x.UserId == userId).OrderBy(x => x.CreatedAtUtc).FirstAsync(ct));
            db.PushSubscriptions.Add(new PushSubscription { UserId = userId, Endpoint = request.Endpoint, P256dh = request.Keys.P256dh, Auth = request.Keys.Auth, UserAgent = Text.CleanOrNull(Request.Headers.UserAgent.ToString(), 200) });
        }
        else { existing.UserId = userId; existing.P256dh = request.Keys.P256dh; existing.Auth = request.Keys.Auth; }
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPost("unsubscribe")]
    [Authorize]
    public async Task<IActionResult> Unsubscribe([FromBody] PushSubscribeRequest request, CancellationToken ct)
    {
        await db.PushSubscriptions.Where(x => x.Endpoint == request.Endpoint).ExecuteDeleteAsync(ct);
        return NoContent();
    }

    [HttpPost("test")]
    [Authorize]
    public IActionResult Test()
    {
        queue.Enqueue(new PushMessage(User.GetUserId(), "إشعارات لَمّة شغالة", "هنبلغك هنا بحالة طلباتك حتى لو الموقع مقفول.", "/", "test"));
        return Accepted();
    }
}
