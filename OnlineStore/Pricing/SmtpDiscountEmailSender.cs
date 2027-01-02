using System.Net;
using System.Net.Mail;
using OnlineStore.Invoicing;

namespace OnlineStore.Pricing;

// Same Email:From and Email:Smtp:* settings as SmtpInvoiceEmailSender.
public sealed class SmtpDiscountEmailSender(IConfiguration config) : IDiscountEmailSender
{
    public async Task SendAsync(DiscountEmailMessage message, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        if (!MailAddress.TryCreate(message.Recipient, out var recipient)
            || !string.Equals(recipient.Address, message.Recipient, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("The recipient is not a valid email address.");
        if (!MailAddress.TryCreate(config["Email:From"], out var from))
            throw new InvoiceEmailConfigurationException();
        var host = config["Email:Smtp:Host"];
        var port = config.GetValue("Email:Smtp:Port", 587);
        if (string.IsNullOrWhiteSpace(host) || port is < 1 or > 65535)
            throw new InvoiceEmailConfigurationException();
        var username = config["Email:Smtp:Username"];
        using var client = new SmtpClient(host, port)
        {
            EnableSsl = config.GetValue("Email:Smtp:EnableSsl", true), UseDefaultCredentials = false,
            Credentials = string.IsNullOrEmpty(username) ? null : new NetworkCredential(username, config["Email:Smtp:Password"])
        };
        using var mail = new MailMessage(new MailAddress(from.Address, "Siesta"), recipient) { Subject = message.Subject, Body = message.Body };
        mail.Headers.Add("Message-ID", message.MessageId);
        await client.SendMailAsync(mail, ct);
    }
}
