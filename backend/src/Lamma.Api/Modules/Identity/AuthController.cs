using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Lamma.Api.Common;
using Lamma.Api.Data;
using Lamma.Api.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace Lamma.Api.Modules.Identity;

public sealed record RegisterRequest(string FullName, string Email, string Password, string? PhoneNumber = null, string? ReferralCode = null);
/// <summary>Login accepts an email or an Egyptian mobile number in the Email field.</summary>
public sealed record LoginRequest(string Email, string Password);
public sealed record ForgotPasswordRequest(string Email);
public sealed record ResetPasswordRequest(string Email, string Token, string NewPassword);
public sealed record OtpRequest(string Phone);
public sealed record OtpVerifyRequest(string Phone, string Code, string? FullName = null, string? ReferralCode = null);
public sealed record RefreshRequest(string RefreshToken);

[ApiController]
[Route("api/v1/auth")]
[EnableRateLimiting(RateLimitPolicies.Auth)]
public sealed class AuthController(
    LammaDbContext db, IConfiguration configuration, IEmailSender email, IWebHostEnvironment environment,
    IEnumerable<IOtpChannel> otpChannels, ILogger<AuthController> logger, Lamma.Api.Modules.Platform.PlatformService platform) : ControllerBase
{
    private readonly PasswordHasher<User> _hasher = new();

    [HttpPost("register")]
    public async Task<IActionResult> Register(RegisterRequest request, CancellationToken ct)
    {
        var name = Text.Clean(request.FullName, 120);
        var mail = Text.Clean(request.Email, 256).ToLowerInvariant();
        if (name.Length < 2) throw ApiException.BadRequest("اكتب اسمك بالكامل.");
        if (!mail.Contains('@') || mail.StartsWith('@') || mail.EndsWith('@')) throw ApiException.BadRequest("البريد الإلكتروني غير صحيح.");
        if (string.IsNullOrEmpty(request.Password) || request.Password.Length < 8) throw ApiException.BadRequest("كلمة المرور لازم تكون 8 حروف على الأقل.");
        var phone = Text.Clean(request.PhoneNumber, 30);
        if (phone.Length > 0) phone = Phones.Normalize(phone) ?? throw ApiException.BadRequest("رقم الموبايل غير صحيح.");
        if (await db.Users.AnyAsync(x => x.Email == mail, ct)) throw ApiException.Conflict("البريد الإلكتروني مستخدم بالفعل. جرّب تسجّل دخول.");
        if (phone.Length > 0 && await db.Users.AnyAsync(x => x.PhoneNumber == phone, ct)) throw ApiException.Conflict("رقم الموبايل مستخدم بالفعل. ادخل بالكود على الموبايل.");

        var user = new User { FullName = name, Email = mail, PhoneNumber = phone, LastLoginAtUtc = DateTime.UtcNow };
        user.PasswordHash = _hasher.HashPassword(user, request.Password);
        await platform.ApplyReferralAsync(user, request.ReferralCode, ct);
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        return Ok(await IssueTokensAsync(user, ct));
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginRequest request, CancellationToken ct)
    {
        const string invalid = "البيانات غير صحيحة. راجع البريد أو الموبايل وكلمة المرور.";
        if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrEmpty(request.Password)) return Unauthorized(new { message = invalid });
        var identifier = request.Email.Trim().ToLowerInvariant();
        var phone = identifier.Contains('@') ? null : Phones.Normalize(identifier);
        var user = phone is null
            ? await db.Users.SingleOrDefaultAsync(x => x.Email == identifier, ct)
            : await db.Users.Where(x => x.PhoneNumber == phone).OrderByDescending(x => x.IsActive).FirstOrDefaultAsync(ct);
        if (user is null || string.IsNullOrEmpty(user.PasswordHash) || _hasher.VerifyHashedPassword(user, user.PasswordHash, request.Password) == PasswordVerificationResult.Failed)
            return Unauthorized(new { message = invalid });
        if (!user.IsActive) return Unauthorized(new { message = "الحساب موقوف. تواصل مع الدعم." });
        user.LastLoginAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(await IssueTokensAsync(user, ct));
    }

    // ---------------- Phone login with one-time code ----------------

    /// <summary>
    /// Sends a 6-digit code using the first configured channel: SMS → WhatsApp → email (free, for existing accounts with email).
    /// In Development with nothing configured the code is returned in the response.
    /// </summary>
    [HttpPost("otp/request")]
    public async Task<IActionResult> RequestOtp(OtpRequest request, CancellationToken ct)
    {
        var phone = Phones.Normalize(request.Phone) ?? throw ApiException.BadRequest("اكتب رقم موبايل مصري صحيح (11 رقم يبدأ بـ 01).");
        var since = DateTime.UtcNow.AddMinutes(-10);
        if (await db.OtpCodes.CountAsync(x => x.Phone == phone && x.CreatedAtUtc >= since, ct) >= 3)
            throw new ApiException(StatusCodes.Status429TooManyRequests, "طلبت كود كتير. استنى 10 دقايق وجرّب تاني.");

        var code = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
        var existing = await db.Users.AsNoTracking().Where(x => x.PhoneNumber == phone && x.IsActive).FirstOrDefaultAsync(ct);
        string channel = "Dev";
        var sender = otpChannels.FirstOrDefault(c => c.IsConfigured);
        try
        {
            if (sender is not null) { await sender.SendAsync(phone, code, ct); channel = sender.Name; }
            else if (existing is not null && email.IsConfigured && !existing.Email.EndsWith("@phone.lamma.invalid"))
            {
                await email.SendAsync(existing.Email, "كود الدخول لـ لَمّة", $"<div dir='rtl' style='font-family:Tahoma'><p>كود الدخول بتاعك:</p><h2 style='letter-spacing:6px'>{code}</h2><p>الكود صالح 5 دقايق. متشاركوش مع حد.</p></div>", ct);
                channel = "Email";
            }
            else if (!environment.IsDevelopment())
                throw ApiException.Conflict("الدخول بالموبايل مش متاح دلوقتي. ادخل بالبريد وكلمة المرور.");
            else logger.LogWarning("OTP for {Phone}: {Code} (no channel configured, development only)", phone, code);
        }
        catch (HttpRequestException ex)
        {
            logger.LogError(ex, "OTP delivery failed via {Channel}", sender?.Name);
            throw new ApiException(StatusCodes.Status502BadGateway, "مقدرناش نبعت الكود دلوقتي. جرّب تاني بعد شوية.");
        }

        db.OtpCodes.Add(new OtpCode { Phone = phone, CodeHash = Hash(phone + ":" + code), ExpiresAtUtc = DateTime.UtcNow.AddMinutes(5), Channel = channel });
        await db.SaveChangesAsync(ct);
        return Ok(new
        {
            channel,
            isNewUser = existing is null,
            message = channel switch { "Sms" => "بعتنالك رسالة فيها الكود.", "WhatsApp" => "بعتنالك الكود على واتساب.", "Email" => "بعتنالك الكود على بريدك الإلكتروني.", _ => "الكود اتولّد (بيئة التطوير)." },
            devCode = channel == "Dev" ? code : null
        });
    }

    [HttpPost("otp/verify")]
    public async Task<IActionResult> VerifyOtp(OtpVerifyRequest request, CancellationToken ct)
    {
        var phone = Phones.Normalize(request.Phone) ?? throw ApiException.BadRequest("رقم الموبايل غير صحيح.");
        var otp = await db.OtpCodes.Where(x => x.Phone == phone && x.ConsumedAtUtc == null).OrderByDescending(x => x.CreatedAtUtc).FirstOrDefaultAsync(ct);
        if (otp is null || otp.ExpiresAtUtc < DateTime.UtcNow) throw ApiException.BadRequest("الكود انتهى. اطلب كود جديد.");
        if (otp.Attempts >= 5) throw ApiException.BadRequest("محاولات كتير غلط. اطلب كود جديد.");
        otp.Attempts++;
        var ok = CryptographicOperations.FixedTimeEquals(Convert.FromHexString(otp.CodeHash), Convert.FromHexString(Hash(phone + ":" + (request.Code ?? "").Trim())));
        if (!ok) { await db.SaveChangesAsync(ct); throw ApiException.BadRequest("الكود غلط."); }

        var user = await db.Users.Where(x => x.PhoneNumber == phone).OrderByDescending(x => x.IsActive).FirstOrDefaultAsync(ct);
        if (user is null)
        {
            var name = Text.Clean(request.FullName, 120);
            if (name.Length < 2) { await db.SaveChangesAsync(ct); return Ok(new { needsName = true }); }
            user = new User { FullName = name, PhoneNumber = phone, Email = $"{phone}@phone.lamma.invalid", PasswordHash = "" };
            await platform.ApplyReferralAsync(user, request.ReferralCode, ct);
            db.Users.Add(user);
        }
        if (!user.IsActive) throw new ApiException(StatusCodes.Status401Unauthorized, "الحساب موقوف. تواصل مع الدعم.");
        otp.ConsumedAtUtc = DateTime.UtcNow;
        user.PhoneVerified = true;
        user.LastLoginAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(await IssueTokensAsync(user, ct));
    }

    // ---------------- Refresh tokens ----------------

    [HttpPost("refresh")]
    [DisableRateLimiting]
    public async Task<IActionResult> Refresh(RefreshRequest request, CancellationToken ct)
    {
        var hash = Hash(request.RefreshToken ?? "");
        var token = await db.RefreshTokens.Include(x => x.User).FirstOrDefaultAsync(x => x.TokenHash == hash, ct);
        if (token is null || token.RevokedAtUtc != null || token.ExpiresAtUtc < DateTime.UtcNow || token.User is null || !token.User.IsActive)
        {
            // Reuse of a revoked token means it was probably stolen: revoke every session of that user.
            if (token is { RevokedAtUtc: not null })
                await db.RefreshTokens.Where(x => x.UserId == token.UserId && x.RevokedAtUtc == null).ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAtUtc, DateTime.UtcNow), ct);
            return Unauthorized(new { message = "انتهت الجلسة. سجّل دخولك تاني." });
        }
        token.RevokedAtUtc = DateTime.UtcNow;
        return Ok(await IssueTokensAsync(token.User, ct));
    }

    [HttpPost("logout")]
    [DisableRateLimiting]
    public async Task<IActionResult> Logout(RefreshRequest request, CancellationToken ct)
    {
        var hash = Hash(request.RefreshToken ?? "");
        await db.RefreshTokens.Where(x => x.TokenHash == hash && x.RevokedAtUtc == null).ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAtUtc, DateTime.UtcNow), ct);
        return NoContent();
    }

    // ---------------- Password reset ----------------

    /// <summary>
    /// Emails a one-time reset link valid for 30 minutes. Always answers the same way so it can't be used to find registered emails.
    /// In Development without SMTP the link is also returned in the response to make local testing possible.
    /// </summary>
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword(ForgotPasswordRequest request, CancellationToken ct)
    {
        const string generic = "لو البريد ده متسجل عندنا، هيوصلك لينك تغيير كلمة المرور خلال دقايق.";
        var mail = Text.Clean(request.Email, 256).ToLowerInvariant();
        var user = await db.Users.SingleOrDefaultAsync(x => x.Email == mail && x.IsActive, ct);
        if (user is null) return Ok(new { message = generic });

        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
        user.PasswordResetTokenHash = Hash(token);
        user.PasswordResetExpiresAtUtc = DateTime.UtcNow.AddMinutes(30);
        await db.SaveChangesAsync(ct);

        var frontend = (configuration["App:FrontendUrl"] ?? "http://localhost:5173").TrimEnd('/');
        var link = $"{frontend}/reset-password?email={Uri.EscapeDataString(user.Email)}&token={token}";
        await email.SendAsync(user.Email, "تغيير كلمة المرور في لَمّة",
            $"<div dir='rtl' style='font-family:Tahoma,Arial'><p>أهلًا {System.Net.WebUtility.HtmlEncode(user.FullName)}،</p><p>اضغط على اللينك ده عشان تختار كلمة مرور جديدة. اللينك شغال 30 دقيقة بس:</p><p><a href='{link}'>{link}</a></p><p>لو مطلبتش تغيير كلمة المرور تجاهل الرسالة دي.</p></div>", ct);
        return Ok(new { message = generic, devResetLink = environment.IsDevelopment() && !email.IsConfigured ? link : null });
    }

    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword(ResetPasswordRequest request, CancellationToken ct)
    {
        const string invalid = "اللينك ده مش صالح أو انتهت صلاحيته. اطلب لينك جديد.";
        if (string.IsNullOrEmpty(request.NewPassword) || request.NewPassword.Length < 8) throw ApiException.BadRequest("كلمة المرور الجديدة لازم تكون 8 حروف على الأقل.");
        var mail = Text.Clean(request.Email, 256).ToLowerInvariant();
        var user = await db.Users.SingleOrDefaultAsync(x => x.Email == mail && x.IsActive, ct);
        if (user?.PasswordResetTokenHash is null || user.PasswordResetExpiresAtUtc < DateTime.UtcNow || string.IsNullOrEmpty(request.Token)
            || !CryptographicOperations.FixedTimeEquals(Convert.FromHexString(user.PasswordResetTokenHash), Convert.FromHexString(Hash(request.Token))))
            throw ApiException.BadRequest(invalid);
        user.PasswordHash = _hasher.HashPassword(user, request.NewPassword);
        user.PasswordResetTokenHash = null;
        user.PasswordResetExpiresAtUtc = null;
        user.LastLoginAtUtc = DateTime.UtcNow;
        // A password reset signs out every other session.
        await db.RefreshTokens.Where(x => x.UserId == user.Id && x.RevokedAtUtc == null).ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAtUtc, DateTime.UtcNow), ct);
        await db.SaveChangesAsync(ct);
        return Ok(await IssueTokensAsync(user, ct));
    }

    public static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    /// <summary>Short-lived access token (JWT) + rotating refresh token (30 days).</summary>
    private async Task<object> IssueTokensAsync(User user, CancellationToken ct)
    {
        var issuer = configuration["Jwt:Issuer"] ?? "Lamma.Api";
        var audience = configuration["Jwt:Audience"] ?? "Lamma.Client";
        var key = configuration["Jwt:Key"]!; // Program.cs refuses to start without a strong key.
        var expiry = DateTime.UtcNow.AddMinutes(configuration.GetValue("Jwt:ExpiryMinutes", 60));
        var permissions = user.Role == Roles.Admin ? Permissions.Parse(user.AdminPermissions) : [];
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()), new(ClaimTypes.Name, user.FullName),
            new(ClaimTypes.Email, user.Email), new(ClaimTypes.Role, user.Role)
        };
        claims.AddRange(permissions.Select(p => new Claim(Permissions.ClaimType, p)));
        var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key));
        var jwt = new JwtSecurityToken(issuer, audience, claims, expires: expiry, signingCredentials: new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256));

        var refresh = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id, TokenHash = Hash(refresh), ExpiresAtUtc = DateTime.UtcNow.AddDays(configuration.GetValue("Jwt:RefreshDays", 30)),
            CreatedByIp = HttpContext.Connection.RemoteIpAddress?.ToString()
        });
        await db.SaveChangesAsync(ct);
        return new
        {
            accessToken = new JwtSecurityTokenHandler().WriteToken(jwt),
            refreshToken = refresh,
            expiresAtUtc = expiry,
            user = new
            {
                user.Id, user.FullName, Email = user.Email.EndsWith("@phone.lamma.invalid") ? "" : user.Email, user.PhoneNumber, user.Role,
                permissions = user.Role == Roles.Admin ? (permissions.Length == 0 ? Permissions.All : permissions) : [],
                isSuperAdmin = user.Role == Roles.Admin && permissions.Length == 0
            }
        };
    }
}

public static class RateLimitPolicies
{
    public const string Auth = "auth";
    public const string Uploads = "uploads";
}
