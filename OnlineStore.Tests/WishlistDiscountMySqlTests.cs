using Microsoft.EntityFrameworkCore;
using OnlineStore.Models;
using OnlineStore.Pricing;

namespace OnlineStore.Tests;

// SCRUM-233 on real MySQL: the wishlist discount email is an outbox task that survives SMTP failures and restarts,
// is sent once even with two workers, and is never sent for a cancelled or ended campaign.
[Collection("MySql")]
public class WishlistDiscountMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>
{
    private sealed class ManualClock(DateTime start) : TimeProvider
    {
        private DateTime now = start;
        public override DateTimeOffset GetUtcNow() => new(DateTime.SpecifyKind(now, DateTimeKind.Utc));
        public void Advance(TimeSpan by) => now = now.Add(by);
    }

    private sealed class FlakySender(int failures) : IDiscountEmailSender
    {
        private int left = failures;
        public List<DiscountEmailMessage> Sent { get; } = [];
        public Task SendAsync(DiscountEmailMessage message, CancellationToken ct)
        {
            if (left-- > 0) throw new TimeoutException("smtp down for someone@example.test");
            lock (Sent) Sent.Add(message);
            return Task.CompletedTask;
        }
    }

    private sealed class SlowSender : IDiscountEmailSender
    {
        public int Calls;
        public async Task SendAsync(DiscountEmailMessage message, CancellationToken ct)
        {
            Interlocked.Increment(ref Calls);
            await Task.Delay(300, ct);
        }
    }

    private sealed record Seed(long DiscountId, User Wisher, User Bystander);

    private async Task<Seed> SeedAsync(ManualClock clock, int customers = 1)
    {
        await fixture.ResetAsync();
        await using var db = fixture.Create();
        var manager = new User { Name = "Sales", Email = "sales@example.test", PasswordHash = "hash", TaxId = "-", HomeAddress = "-", Role = UserRole.SalesManager };
        var wisher = new User { Name = "Wisher", Email = "wisher@example.test", PasswordHash = "hash", TaxId = "-", HomeAddress = "-", Role = UserRole.Customer };
        var bystander = new User { Name = "Bystander", Email = "bystander@example.test", PasswordHash = "hash", TaxId = "-", HomeAddress = "-", Role = UserRole.Customer };
        db.Users.AddRange(manager, wisher, bystander);
        var category = new Category { Name = "Wish " + Guid.NewGuid().ToString("N") };
        var product = new Product { Sku = "WSH-" + Guid.NewGuid().ToString("N"), Name = "Wished phone", Price = 100, StockQuantity = 5, IsActive = true, Category = category };
        CatalogFixture.CompleteDetails(product);
        db.Products.Add(product);
        await db.SaveChangesAsync();
        db.WishlistItems.Add(new WishlistItem { UserId = wisher.Id, ProductId = product.Id });
        await db.SaveChangesAsync();
        var now = clock.GetUtcNow().UtcDateTime;
        var discount = new Discount { Name = "Black Friday", Rate = .2m, StartsAt = now, EndsAt = now.AddDays(3), CreatedByUserId = manager.Id, CreatedAt = now,
            Products = [new DiscountProduct { ProductId = product.Id }] };
        db.Discounts.Add(discount);
        await db.SaveChangesAsync();
        await new WishlistDiscountNotifier(db, clock).NotifyAsync(discount.Id, default);
        return new Seed(discount.Id, wisher, bystander);
    }

    private async Task<bool> DispatchAsync(IDiscountEmailSender sender, TimeProvider clock)
    {
        await using var db = fixture.Create(); // a fresh context per call, like a restarted worker
        return await new WishlistDiscountDispatcher(db, sender, clock).DispatchOneAsync(default);
    }

    private async Task<InvoiceEmailDelivery> RowAsync()
    {
        await using var db = fixture.Create();
        return await db.InvoiceEmailDeliveries.AsNoTracking().SingleAsync(x => x.Kind == WishlistDiscountNotifier.Kind);
    }

    [MySqlFact]
    public async Task MySql_FirstSendFailsThenASecondWorkerDeliversTheSameEmailOnce()
    {
        var clock = new ManualClock(new DateTime(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc));
        var seed = await SeedAsync(clock);
        var sender = new FlakySender(failures: 1);

        Assert.True(await DispatchAsync(sender, clock));
        var failed = await RowAsync();
        Assert.Equal("Pending", failed.Status);
        Assert.Equal(1, failed.AttemptCount);
        Assert.Equal("send_timeout", failed.LastErrorCode); // a TimeoutException is classified as a retryable send_timeout
        Assert.DoesNotContain("example.test", failed.LastErrorCode); // never the address or exception text
        Assert.Empty(sender.Sent);

        Assert.False(await DispatchAsync(sender, clock)); // not due yet, so a restart does not hammer SMTP
        clock.Advance(TimeSpan.FromMinutes(5));
        Assert.True(await DispatchAsync(sender, clock));
        Assert.False(await DispatchAsync(sender, clock));

        var mail = Assert.Single(sender.Sent);
        Assert.Equal(seed.Wisher.Email, mail.Recipient);
        Assert.Contains("20% off", mail.Body);
        Assert.Contains("Wished phone", mail.Body);
        var sent = await RowAsync();
        Assert.Equal("Sent", sent.Status);
        Assert.NotNull(sent.SentAt);
        Assert.Null(sent.LastErrorCode);
    }

    [MySqlFact]
    public async Task MySql_ReplayingTheNotifierAfterAFailureCreatesNothingNewAndKeepsTheTask()
    {
        var clock = new ManualClock(new DateTime(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc));
        var seed = await SeedAsync(clock);
        await DispatchAsync(new FlakySender(failures: 1), clock);

        await using (var db = fixture.Create())
            Assert.Equal(0, await new WishlistDiscountNotifier(db, clock).NotifyAsync(seed.DiscountId, default));

        await using var check = fixture.Create();
        Assert.Equal(1, await check.InvoiceEmailDeliveries.CountAsync(x => x.Kind == WishlistDiscountNotifier.Kind));
        Assert.Equal(1, await check.Notifications.CountAsync());
        Assert.Equal(1, (await RowAsync()).AttemptCount);
    }

    [MySqlFact]
    public async Task MySql_TwoWorkersAtTheSameTimeSendOneEmail()
    {
        var clock = new ManualClock(new DateTime(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc));
        await SeedAsync(clock);
        var sender = new SlowSender();

        await Task.WhenAll(DispatchAsync(sender, clock), DispatchAsync(sender, clock));

        Assert.Equal(1, sender.Calls);
        Assert.Equal("Sent", (await RowAsync()).Status);
    }

    [MySqlFact]
    public async Task MySql_OnlyTheWishlistingCustomerGetsAnEmail()
    {
        var clock = new ManualClock(new DateTime(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc));
        var seed = await SeedAsync(clock);
        var sender = new FlakySender(failures: 0);

        while (await DispatchAsync(sender, clock)) { }

        Assert.Equal([seed.Wisher.Email], sender.Sent.Select(m => m.Recipient));
        await using var db = fixture.Create();
        Assert.False(await db.InvoiceEmailDeliveries.AnyAsync(x => x.RecipientUserId == seed.Bystander.Id));
    }

    [MySqlFact]
    public async Task MySql_RetriesStopAfterTheLimitAndStayFailed()
    {
        var clock = new ManualClock(new DateTime(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc));
        await SeedAsync(clock);
        var sender = new FlakySender(failures: int.MaxValue);

        for (var i = 0; i < WishlistDiscountDispatcher.MaxAttempts + 2; i++)
        {
            await DispatchAsync(sender, clock);
            clock.Advance(TimeSpan.FromHours(2));
        }

        var row = await RowAsync();
        Assert.Equal("Failed", row.Status);
        Assert.Equal(WishlistDiscountDispatcher.MaxAttempts, row.AttemptCount);
        Assert.Equal("retries_exhausted", row.LastErrorCode);
        Assert.Empty(sender.Sent);
    }

    [MySqlFact]
    public async Task MySql_ACancelledCampaignIsNeverAnnounced()
    {
        var clock = new ManualClock(new DateTime(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc));
        var seed = await SeedAsync(clock);
        await using (var db = fixture.Create())
            await db.Discounts.Where(d => d.Id == seed.DiscountId).ExecuteUpdateAsync(s => s.SetProperty(d => d.CancelledAt, clock.GetUtcNow().UtcDateTime));
        var sender = new FlakySender(failures: 0);

        await DispatchAsync(sender, clock);

        Assert.Empty(sender.Sent);
        var row = await RowAsync();
        Assert.Equal("Failed", row.Status);
        Assert.Equal("campaign_cancelled", row.LastErrorCode);
    }

    [MySqlFact]
    public async Task MySql_AnEndedCampaignIsNeverAnnounced()
    {
        var clock = new ManualClock(new DateTime(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc));
        await SeedAsync(clock);
        clock.Advance(TimeSpan.FromDays(4));
        var sender = new FlakySender(failures: 0);

        await DispatchAsync(sender, clock);

        Assert.Empty(sender.Sent);
        Assert.Equal("campaign_ended", (await RowAsync()).LastErrorCode);
    }
}
