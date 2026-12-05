using System.Security.Claims;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Common;

/// <summary>
/// Throw from anywhere in a request to return a JSON error with a user-facing Arabic message.
/// The global handler turns it into { message, status, traceId }.
/// </summary>
public class ApiException(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;

    public static ApiException BadRequest(string message) => new(StatusCodes.Status400BadRequest, message);
    public static ApiException NotFound(string message) => new(StatusCodes.Status404NotFound, message);
    public static ApiException Conflict(string message) => new(StatusCodes.Status409Conflict, message);
    public static ApiException Forbidden(string message) => new(StatusCodes.Status403Forbidden, message);
}

public sealed class ApiExceptionHandler(ILogger<ApiExceptionHandler> logger, IHostEnvironment environment) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        var (status, message) = exception switch
        {
            ApiException api => (api.StatusCode, api.Message),
            InvalidOperationException op => (StatusCodes.Status400BadRequest, op.Message),
            KeyNotFoundException nf => (StatusCodes.Status404NotFound, nf.Message),
            DbUpdateConcurrencyException => (StatusCodes.Status409Conflict, "تم تعديل البيانات من مستخدم آخر. حدّث الصفحة وحاول مرة أخرى."),
            DbUpdateException => (StatusCodes.Status409Conflict, "تعذر حفظ البيانات بسبب تعارض مع بيانات موجودة."),
            OperationCanceledException => (499, "تم إلغاء الطلب."),
            _ => (StatusCodes.Status500InternalServerError, "حدث خطأ غير متوقع. حاول مرة أخرى بعد قليل.")
        };

        if (status >= 500) logger.LogError(exception, "Unhandled exception for {Method} {Path}", context.Request.Method, context.Request.Path);
        else if (exception is DbUpdateException) logger.LogWarning(exception, "Database update conflict for {Path}", context.Request.Path);

        if (context.Response.HasStarted) return false;
        context.Response.StatusCode = status;
        await context.Response.WriteAsJsonAsync(new
        {
            message,
            status,
            traceId = context.TraceIdentifier,
            detail = environment.IsDevelopment() && status >= 500 ? exception.ToString() : null
        }, ct);
        return true;
    }
}

public static class ClaimsExtensions
{
    public static Guid GetUserId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
            ? id
            : throw new ApiException(StatusCodes.Status401Unauthorized, "سجّل الدخول أولًا.");
}

public static class Text
{
    public static string Clean(string? value, int maxLength = 500) =>
        string.IsNullOrWhiteSpace(value) ? string.Empty : value.Trim()[..Math.Min(value.Trim().Length, maxLength)];

    public static string? CleanOrNull(string? value, int maxLength = 500) =>
        string.IsNullOrWhiteSpace(value) ? null : Clean(value, maxLength);

    public static bool ValidCoordinates(decimal? latitude, decimal? longitude) =>
        latitude.HasValue == longitude.HasValue &&
        (!latitude.HasValue || (latitude is >= -90 and <= 90 && longitude is >= -180 and <= 180));

    public static bool LooksLikeEgyptianMobile(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone)) return false;
        var digits = new string(phone.Where(char.IsDigit).ToArray());
        if (digits.StartsWith("20")) digits = "0" + digits[2..];
        return digits.Length == 11 && digits.StartsWith("01");
    }
}
