using Lamma.Api.Common;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Identity;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Lamma.Api.Modules.Management;

/// <summary>
/// Public catalog images (product photos, restaurant covers and logos).
/// Saved under wwwroot/media, which is served as static files. Private files (payment proofs) never go here.
/// </summary>
[ApiController]
[Authorize(Roles = $"{Roles.Admin},{Roles.Restaurant}")]
[Route("api/v1/uploads")]
[EnableRateLimiting(RateLimitPolicies.Uploads)]
[RequirePermission(Permissions.Catalog)]
public sealed class UploadsController(IFileStorage storage) : ControllerBase
{
    [HttpPost("images")]
    [RequestSizeLimit(5 * 1024 * 1024)]
    public async Task<IActionResult> Image(IFormFile file, CancellationToken ct)
    {
        var (bytes, ext) = await ImageFiles.ReadValidatedAsync(file, ct);
        var saved = await storage.SaveAsync(bytes, ext, "images", ct);
        var url = saved.StartsWith('/') ? $"{Request.Scheme}://{Request.Host}{saved}" : saved;
        return Ok(new { url, path = saved });
    }
}
