using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using OnlineStore.Data;
using OnlineStore.Invoicing;
using OnlineStore.Models;
using OnlineStore.Pricing;
using OnlineStore.Returns;
using static OnlineStore.Tests.ReturnRequestMySqlTests;
using SmtpServer = OnlineStore.Tests.WishlistDiscountSmtpTests.DisposableSmtpServer;

namespace OnlineStore.Tests;

// SCRUM-251: the three customer emails (invoice PDF, wishlist discount, approved return) on real MySQL, sent by the
// real SMTP senders to a disposable server inside the test. The server refuses the first attempt; a new dispatcher
// with a new database context (a restart) then delivers the same committed task. No real mailbox is involved.
[Collection("MySql")]
public class CustomerEmailSmtpMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>, IDisposable
{
    private const string Refuse = "451 4.3.0 Try again later";
    private readonly string root = Path.Combine(Path.GetTempPath(), $"customer-mail-{Guid.NewGuid():N}");
    private readonly TestClock clock = new();
    public void Dispose() { if (Directory.Exists(root)) Directory.Delete(root, true); }

    private sealed class TestClock : TimeProvider
    {
        public DateTime Now { get; set; } = DateTime.UtcNow;
        public override DateTimeOffset GetUtcNow() => new(Now);
    }

    private static IConfiguration Smtp(int port) => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["Email:From"] = "shop@onlinestore.invalid", ["Email:Smtp:Host"] = "127.0.0.1",
        ["Email:Smtp:Port"] = port.ToString(), ["Email:Smtp:EnableSsl"] = "false"
    }).Build();

    private InvoiceService Invoices(StoreDbContext db) => new(db, new FileInvoiceStorage(root), clock);

    private async Task<bool> SendInvoiceAsync(int port)
    {
        await using var db = fixture.Create();
        return await new InvoiceEmailDispatcher(db, Invoices(db), new SmtpInvoiceEmailSender(Smtp(port)), clock,
            NullLogger<InvoiceEmailDispatcher>.Instance).DispatchOneAsync(default);
    }

    private async Task<bool> SendRefundAsync(int port)
    {
        await using var db = fixture.Create();
        return await new RefundNoticeDispatcher(db, new SmtpDiscountEmailSender(Smtp(port)), clock).DispatchOneAsync(default);
    }

    private async Task<bool> SendWishlistAsync(int port)
    {
        await using var db = fixture.Create();
        return await new WishlistDiscountDispatcher(db, new SmtpDiscountEmailSender(Smtp(port)), clock).DispatchOneAsync(default);
    }

    private async Task<InvoiceEmailDelivery> TaskAsync(string kind)
    {
        await using var db = fixture.Create();
        return await db.InvoiceEmailDeliveries.AsNoTracking().SingleAsync(mail => mail.Kind == kind);
    }

    private async Task EnqueueInvoiceAsync(long orderId)
    {
        await using var db = fixture.Create();
        await new InvoiceEmailOutbox(db, clock, invoices: Invoices(db)).EnqueueAsync(orderId, default);
    }

    private async Task ApproveReturnAsync(Purchase p)
    {
        await using var db = fixture.Create();
        var returns = new ReturnService(db, TimeProvider.System);
        var id = (await returns.RequestAsync(p.Buyer.Id, p.OrderId, new ReturnRequestInput(p.Product.Id, 1, "Broken"), default)).Id;
        var service = new ReturnDecisionService(db, TimeProvider.System, returns);
        await service.ApproveAsync(p.Manager.Id, id, default);
        await service.ApproveAsync(p.Manager.Id, id, default); // a repeated request adds no second task
    }

    private static string Decoded(string raw) => raw.Replace("=\r\n", "").Replace("=\n", "");

    [MySqlFact]
    public async Task MySql_Invoice_SurvivesARefusalAndDeliversThePdfOnce()
    {
        var p = await PurchaseAsync(fixture);
        await EnqueueInvoiceAsync(p.OrderId);
        await EnqueueInvoiceAsync(p.OrderId);
        using var server = new SmtpServer(Refuse);
        clock.Now = DateTime.UtcNow.AddSeconds(1);

        Assert.True(await SendInvoiceAsync(server.Port));
        var waiting = await TaskAsync("InvoiceEmail");
        Assert.Equal(("Pending", "smtp_transient", 1), (waiting.Status, waiting.LastErrorCode, waiting.AttemptCount));
        Assert.False(await SendInvoiceAsync(server.Port)); // the delay has not passed
        clock.Now = clock.Now.AddMinutes(1);
        Assert.True(await SendInvoiceAsync(server.Port));
        Assert.False(await SendInvoiceAsync(server.Port));

        var mail = Assert.Single(server.Messages);
        Assert.Contains("return-buyer@example.com", mail);
        Assert.Contains("application/pdf", mail);
        Assert.Equal("Sent", (await TaskAsync("InvoiceEmail")).Status);
    }

    [MySqlFact]
    public async Task MySql_Refund_SurvivesARefusalAndStatesTheDiscountedPaidAmount()
    {
        var p = await PurchaseAsync(fixture, discounted: true);
        await ApproveReturnAsync(p);
        using var server = new SmtpServer(Refuse);
        clock.Now = DateTime.UtcNow.AddSeconds(1);

        Assert.True(await SendRefundAsync(server.Port));
        Assert.Equal("Pending", (await TaskAsync(RefundNoticeDispatcher.Kind)).Status);
        clock.Now = clock.Now.AddMinutes(1);
        Assert.True(await SendRefundAsync(server.Port));
        Assert.False(await SendRefundAsync(server.Port));

        var mail = Decoded(Assert.Single(server.Messages));
        Assert.Contains("85.00 TRY", mail);
        Assert.DoesNotContain("100.00", mail);
    }

    [MySqlFact]
    public async Task MySql_Wishlist_ReachesOnlyEligibleOwnersAfterARefusal()
    {
        var p = await PurchaseAsync(fixture);
        long discountId;
        await using (var db = fixture.Create())
        {
            var inactive = new User { Name = "Gone", Email = "gone@example.com", TaxId = "TAX-3", HomeAddress = "x",
                PasswordHash = "x", IsActive = false };
            db.Users.Add(inactive);
            await db.SaveChangesAsync();
            db.WishlistItems.AddRange(new WishlistItem { UserId = p.Buyer.Id, ProductId = p.Product.Id },
                new WishlistItem { UserId = inactive.Id, ProductId = p.Product.Id });
            var discount = new Discount { Name = "Sale", Rate = .2m, StartsAt = DateTime.UtcNow.AddHours(-1),
                EndsAt = DateTime.UtcNow.AddDays(1), CreatedByUserId = p.Manager.Id };
            db.DiscountProducts.Add(new DiscountProduct { ProductId = p.Product.Id, Discount = discount });
            await db.SaveChangesAsync();
            discountId = discount.Id;
        }
        foreach (var run in new[] { 1, 2 })
        {
            await using var db = fixture.Create();
            Assert.Equal(run == 1 ? 1 : 0, await new WishlistDiscountNotifier(db).NotifyAsync(discountId, default));
        }
        using var server = new SmtpServer(Refuse);
        clock.Now = DateTime.UtcNow.AddSeconds(1);

        Assert.True(await SendWishlistAsync(server.Port));
        clock.Now = clock.Now.AddMinutes(1);
        Assert.True(await SendWishlistAsync(server.Port));
        Assert.False(await SendWishlistAsync(server.Port));

        var mail = Assert.Single(server.Messages);
        Assert.Contains("return-buyer@example.com", mail);
        Assert.DoesNotContain("gone@example.com", mail);
    }

    [MySqlTheory]
    [InlineData("InvoiceEmail")]
    [InlineData(RefundNoticeDispatcher.Kind)]
    public async Task MySql_AServerThatAlwaysRefuses_StopsAfterTheLastAttempt(string kind)
    {
        var p = await PurchaseAsync(fixture);
        if (kind == "InvoiceEmail") await EnqueueInvoiceAsync(p.OrderId);
        else await ApproveReturnAsync(p);
        using var server = new SmtpServer(Enumerable.Repeat(Refuse, InvoiceEmailDispatcher.MaxAttempts).ToArray());
        Func<Task<bool>> send = kind == "InvoiceEmail" ? () => SendInvoiceAsync(server.Port) : () => SendRefundAsync(server.Port);
        clock.Now = DateTime.UtcNow.AddSeconds(1);

        for (var attempt = 1; attempt <= InvoiceEmailDispatcher.MaxAttempts; attempt++)
        {
            Assert.True(await send());
            clock.Now = clock.Now.AddHours(1);
        }

        Assert.False(await send());
        var stopped = await TaskAsync(kind);
        Assert.Equal(("Failed", "retries_exhausted", InvoiceEmailDispatcher.MaxAttempts),
            (stopped.Status, stopped.LastErrorCode, stopped.AttemptCount));
        Assert.Empty(server.Messages);
    }
}
