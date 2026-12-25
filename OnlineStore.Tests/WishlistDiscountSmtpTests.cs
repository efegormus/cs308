using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.Extensions.Configuration;
using OnlineStore.Invoicing;
using OnlineStore.Pricing;

namespace OnlineStore.Tests;

// SCRUM-233 evidence: the real SmtpDiscountEmailSender talks to a disposable SMTP server that lives inside the test
// (127.0.0.1, random port, no credentials, no real mailbox). The first mail is refused with a transient 451, the
// retry of the same message is accepted. Nothing leaves the machine and the test needs no database.
public class WishlistDiscountSmtpTests
{
    internal sealed class DisposableSmtpServer : IDisposable
    {
        private readonly TcpListener listener = new(IPAddress.Loopback, 0);
        private readonly Queue<string> dataReplies;
        private readonly Task loop;
        public List<string> Messages { get; } = [];
        public int Port => ((IPEndPoint)listener.LocalEndpoint).Port;

        public DisposableSmtpServer(params string[] replyToEachMessage)
        {
            dataReplies = new Queue<string>(replyToEachMessage);
            listener.Start();
            loop = Task.Run(async () =>
            {
                try { while (true) await Serve(await listener.AcceptTcpClientAsync()); }
                catch (Exception e) when (e is ObjectDisposedException or SocketException or InvalidOperationException) { }
            });
        }

        private async Task Serve(TcpClient client)
        {
            using var _ = client;
            using var stream = client.GetStream();
            using var reader = new StreamReader(stream, Encoding.ASCII);
            using var writer = new StreamWriter(stream, new ASCIIEncoding()) { NewLine = "\r\n", AutoFlush = true };
            await writer.WriteLineAsync("220 disposable.test ESMTP");
            while (await reader.ReadLineAsync() is { } line)
            {
                var verb = line.Length >= 4 ? line[..4].ToUpperInvariant() : line.ToUpperInvariant();
                switch (verb)
                {
                    case "EHLO": case "HELO": await writer.WriteLineAsync("250 disposable.test"); break;
                    case "MAIL": case "RCPT": case "RSET": await writer.WriteLineAsync("250 OK"); break;
                    case "DATA":
                        await writer.WriteLineAsync("354 End data with <CR><LF>.<CR><LF>");
                        var body = new StringBuilder();
                        while (await reader.ReadLineAsync() is { } l && l != ".") body.AppendLine(l);
                        var reply = dataReplies.Count > 0 ? dataReplies.Dequeue() : "250 OK";
                        if (reply.StartsWith("250")) lock (Messages) Messages.Add(body.ToString());
                        await writer.WriteLineAsync(reply);
                        break;
                    case "QUIT": await writer.WriteLineAsync("221 Bye"); return;
                    default: await writer.WriteLineAsync("250 OK"); break;
                }
            }
        }

        public void Dispose() { listener.Stop(); try { loop.Wait(1000); } catch (AggregateException) { } }
    }

    private static SmtpDiscountEmailSender Sender(int port) => new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["Email:From"] = "shop@onlinestore.invalid", ["Email:Smtp:Host"] = "127.0.0.1",
        ["Email:Smtp:Port"] = port.ToString(), ["Email:Smtp:EnableSsl"] = "false"
    }).Build());

    [Fact]
    public async Task ATransient451IsClassifiedAsRetryable_AndTheSameMessageIsAcceptedOnTheRetry()
    {
        using var server = new DisposableSmtpServer("451 4.3.0 Try again later");
        var sender = Sender(server.Port);
        var message = new DiscountEmailMessage("wisher@example.test", WishlistDiscountNotifier.Title, "Wished phone is 20% off",
            "<wishlist-discount-7-3@onlinestore.invalid>");

        var error = await Assert.ThrowsAnyAsync<Exception>(() => sender.SendAsync(message, default));
        var failure = InvoiceEmailFailure.Classify(error);
        Assert.True(failure.Retryable);
        Assert.Equal("smtp_transient", failure.Code);
        Assert.Empty(server.Messages);

        await sender.SendAsync(message, default);

        var delivered = Assert.Single(server.Messages);
        Assert.Contains("Message-ID: <wishlist-discount-7-3@onlinestore.invalid>", delivered, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("20% off", delivered);
    }

    [Fact]
    public async Task APermanent550IsNotRetried()
    {
        using var server = new DisposableSmtpServer("550 5.1.1 Mailbox unavailable");
        var message = new DiscountEmailMessage("gone@example.test", "s", "b", "<x@onlinestore.invalid>");

        var error = await Assert.ThrowsAnyAsync<Exception>(() => Sender(server.Port).SendAsync(message, default));

        Assert.False(InvoiceEmailFailure.Classify(error).Retryable);
    }
}
