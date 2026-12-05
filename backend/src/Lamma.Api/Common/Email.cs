using System.Net;
using System.Net.Mail;

namespace Lamma.Api.Common;

public interface IEmailSender
{
    Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default);
    /// <summary>False when no SMTP server is configured (emails are only written to the log).</summary>
    bool IsConfigured { get; }
}

/// <summary>
/// Sends email through SMTP when Email:Smtp:Host is configured; otherwise writes the message to the log
/// so development works without a mail server.
/// Settings: Email:From, Email:Smtp:Host, Email:Smtp:Port (587), Email:Smtp:User, Email:Smtp:Password, Email:Smtp:EnableSsl (true).
/// </summary>
public sealed class SmtpEmailSender(IConfiguration config, ILogger<SmtpEmailSender> logger) : IEmailSender
{
    public bool IsConfigured => !string.IsNullOrWhiteSpace(config["Email:Smtp:Host"]);

    public async Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default)
    {
        if (!IsConfigured)
        {
            logger.LogWarning("SMTP not configured. Email to {To} with subject {Subject}:\n{Body}", to, subject, htmlBody);
            return;
        }
        using var message = new MailMessage(config["Email:From"] ?? "no-reply@lamma.app", to, subject, htmlBody) { IsBodyHtml = true };
        using var client = new SmtpClient(config["Email:Smtp:Host"], config.GetValue("Email:Smtp:Port", 587))
        {
            EnableSsl = config.GetValue("Email:Smtp:EnableSsl", true),
            Credentials = string.IsNullOrWhiteSpace(config["Email:Smtp:User"]) ? null : new NetworkCredential(config["Email:Smtp:User"], config["Email:Smtp:Password"])
        };
        await client.SendMailAsync(message, ct);
    }
}
