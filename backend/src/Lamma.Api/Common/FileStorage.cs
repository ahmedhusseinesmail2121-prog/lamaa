using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Lamma.Api.Common;

/// <summary>
/// Where public images (menu photos, covers, banners) are stored.
/// Storage:Provider = "Local" (default, wwwroot/media) or "S3" for any S3-compatible bucket:
/// Cloudflare R2 (10 GB free, no egress fees), Backblaze B2, MinIO, AWS S3.
/// </summary>
public interface IFileStorage
{
    /// <summary>Saves the file and returns its public URL (absolute for S3, site-relative "/media/..." for local).</summary>
    Task<string> SaveAsync(byte[] bytes, string extension, string folder, CancellationToken ct);
}

public sealed class LocalFileStorage(IWebHostEnvironment env) : IFileStorage
{
    public async Task<string> SaveAsync(byte[] bytes, string extension, string folder, CancellationToken ct)
    {
        var webRoot = env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot");
        var relative = Path.Combine("media", folder, DateTime.UtcNow.ToString("yyyy"), DateTime.UtcNow.ToString("MM"));
        Directory.CreateDirectory(Path.Combine(webRoot, relative));
        var name = $"{Guid.NewGuid():N}{extension}";
        await File.WriteAllBytesAsync(Path.Combine(webRoot, relative, name), bytes, ct);
        return "/" + Path.Combine(relative, name).Replace('\\', '/');
    }
}

/// <summary>Minimal S3 PUT with AWS Signature V4 (path-style), no SDK needed.</summary>
public sealed class S3FileStorage(IHttpClientFactory http, IConfiguration config) : IFileStorage
{
    private string Setting(string key) => config[$"Storage:S3:{key}"] ?? throw new InvalidOperationException($"Storage:S3:{key} is not configured.");

    public async Task<string> SaveAsync(byte[] bytes, string extension, string folder, CancellationToken ct)
    {
        var key = $"{folder}/{DateTime.UtcNow:yyyy/MM}/{Guid.NewGuid():N}{extension}";
        var endpoint = new Uri(Setting("ServiceUrl").TrimEnd('/'));
        var bucket = Setting("Bucket");
        var path = $"/{bucket}/{key}";
        using var request = new HttpRequestMessage(HttpMethod.Put, new Uri(endpoint, path)) { Content = new ByteArrayContent(bytes) };
        request.Content.Headers.ContentType = new(ContentType(extension));
        Sign(request, endpoint.Authority, path, bytes, DateTime.UtcNow, Setting("AccessKey"), Setting("SecretKey"), config["Storage:S3:Region"] ?? "auto");
        using var response = await http.CreateClient("storage").SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
            throw new ApiException(StatusCodes.Status502BadGateway, "مقدرناش نرفع الصورة دلوقتي. جرّب تاني.");
        var publicBase = (config["Storage:S3:PublicBaseUrl"] ?? $"{endpoint}{bucket}").TrimEnd('/');
        return $"{publicBase}/{key}";
    }

    public static void Sign(HttpRequestMessage request, string host, string canonicalPath, byte[] body, DateTime now, string accessKey, string secretKey, string region)
    {
        var amzDate = now.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        var dateStamp = now.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        var payloadHash = Hex(SHA256.HashData(body));
        request.Headers.TryAddWithoutValidation("x-amz-date", amzDate);
        request.Headers.TryAddWithoutValidation("x-amz-content-sha256", payloadHash);
        const string signedHeaders = "host;x-amz-content-sha256;x-amz-date";
        var canonical = $"{request.Method.Method}\n{canonicalPath}\n\nhost:{host}\nx-amz-content-sha256:{payloadHash}\nx-amz-date:{amzDate}\n\n{signedHeaders}\n{payloadHash}";
        var scope = $"{dateStamp}/{region}/s3/aws4_request";
        var toSign = $"AWS4-HMAC-SHA256\n{amzDate}\n{scope}\n{Hex(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)))}";
        var key = HMACSHA256.HashData(Encoding.UTF8.GetBytes("AWS4" + secretKey), Encoding.UTF8.GetBytes(dateStamp));
        foreach (var part in new[] { region, "s3", "aws4_request" }) key = HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(part));
        var signature = Hex(HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(toSign)));
        request.Headers.TryAddWithoutValidation("Authorization", $"AWS4-HMAC-SHA256 Credential={accessKey}/{scope}, SignedHeaders={signedHeaders}, Signature={signature}");
    }

    private static string Hex(byte[] b) => Convert.ToHexString(b).ToLowerInvariant();
    private static string ContentType(string ext) => ext switch { ".png" => "image/png", ".webp" => "image/webp", _ => "image/jpeg" };
}

/// <summary>Readiness probe: can we reach SQL Server?</summary>
public sealed class DatabaseHealthCheck(Lamma.Api.Data.LammaDbContext db) : Microsoft.Extensions.Diagnostics.HealthChecks.IHealthCheck
{
    public async Task<Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult> CheckHealthAsync(Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckContext context, CancellationToken ct = default) =>
        await db.Database.CanConnectAsync(ct)
            ? Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult.Healthy()
            : Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult.Unhealthy("Database unreachable");
}
