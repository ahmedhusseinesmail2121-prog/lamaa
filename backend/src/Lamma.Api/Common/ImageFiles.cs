using System.Text;

namespace Lamma.Api.Common;

public static class ImageFiles
{
    public const long MaxBytes = 4 * 1024 * 1024;
    private static readonly string[] AllowedExtensions = [".jpg", ".jpeg", ".png", ".webp"];

    /// <summary>Reads an uploaded image, validates extension, size and magic bytes. Throws ApiException on invalid input.</summary>
    public static async Task<(byte[] Bytes, string Extension)> ReadValidatedAsync(IFormFile? file, CancellationToken ct)
    {
        if (file is null || file.Length == 0) throw ApiException.BadRequest("اختر صورة للرفع.");
        if (file.Length > MaxBytes) throw ApiException.BadRequest("حجم الصورة يجب ألا يتجاوز 4 ميجابايت.");
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (!AllowedExtensions.Contains(ext)) throw ApiException.BadRequest("الصيغ المسموحة JPG وPNG وWEBP فقط.");
        await using var stream = new MemoryStream();
        await file.CopyToAsync(stream, ct);
        var bytes = stream.ToArray();
        if (!MatchesSignature(bytes, ext)) throw ApiException.BadRequest("محتوى الملف لا يطابق صيغة الصورة.");
        return (bytes, ext == ".jpeg" ? ".jpg" : ext);
    }

    public static bool MatchesSignature(byte[] b, string ext) => ext switch
    {
        ".jpg" or ".jpeg" => b.Length > 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF,
        ".png" => b.Length > 8 && b.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }),
        ".webp" => b.Length > 12 && Encoding.ASCII.GetString(b, 0, 4) == "RIFF" && Encoding.ASCII.GetString(b, 8, 4) == "WEBP",
        _ => false
    };

    public static string ContentType(string ext) => ext switch
    {
        ".png" => "image/png",
        ".webp" => "image/webp",
        _ => "image/jpeg"
    };
}
