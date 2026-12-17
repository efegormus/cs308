using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Models;
using OnlineStore.Pricing;

namespace OnlineStore.Tests;

// SCRUM-85 / SCRUM-233: wishlist customers are notified when the sales manager discounts a product (in-memory database).
// The notifier stores the in-app notifications and one email task (outbox row) per customer; sending is the dispatcher's job.
public class WishlistDiscountNotifierTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 20, 12, 0, 0, TimeSpan.Zero);

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private static StoreDbContext NewDb() => new(new DbContextOptionsBuilder<StoreDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static async Task<User> AddUserAsync(StoreDbContext db, UserRole role = UserRole.Customer, bool active = true)
    {
        var user = new User { Name = "User", Email = $"{Guid.NewGuid():N}@example.com", PasswordHash = "hash",
            TaxId = "-", HomeAddress = "-", Role = role, IsActive = active };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user;
    }

    private static async Task<List<Product>> AddProductsAsync(StoreDbContext db, int count)
    {
        var category = new Category { Name = "Wish " + Guid.NewGuid().ToString("N") };
        var products = new List<Product>();
        for (var i = 0; i < count; i++)
        {
            var product = new Product { Sku = "WSH-" + Guid.NewGuid().ToString("N"), Name = $"Phone {i}", Price = 100,
                StockQuantity = 5, IsActive = true, Category = category };
            CatalogFixture.CompleteDetails(product);
            products.Add(product);
        }
        db.Products.AddRange(products);
        await db.SaveChangesAsync();
        return products;
    }

    private static async Task WishAsync(StoreDbContext db, User user, params Product[] products)
    {
        db.WishlistItems.AddRange(products.Select(p => new WishlistItem { UserId = user.Id, ProductId = p.Id }));
        await db.SaveChangesAsync();
    }

    private static (PricingService Service, WishlistDiscountNotifier Notifier) Build(StoreDbContext db)
    {
        var notifier = new WishlistDiscountNotifier(db, new FixedClock(Now));
        return (new PricingService(db, new FixedClock(Now), notifier), notifier);
    }

    private static DiscountRequest Request(IEnumerable<long> ids, decimal rate = .2m) =>
        new("Black Friday", rate, null, Now.AddDays(3), ids.ToArray());

    [Fact]
    public async Task CreatingADiscount_QueuesOneEmailTaskForEachCustomerWhoWishlistedTheProduct()
    {
        await using var db = NewDb();
        var manager = await AddUserAsync(db, UserRole.SalesManager);
        var a = await AddUserAsync(db);
        var b = await AddUserAsync(db);
        var products = await AddProductsAsync(db, 1);
        await WishAsync(db, a, products[0]);
        await WishAsync(db, b, products[0]);

        var discount = await Build(db).Service.CreateDiscountAsync(manager.Id, Request([products[0].Id]), default);

        var tasks = await db.InvoiceEmailDeliveries.OrderBy(t => t.RecipientUserId).ToListAsync();
        Assert.Equal(2, tasks.Count);
        Assert.All(tasks, t =>
        {
            Assert.Equal(WishlistDiscountNotifier.Kind, t.Kind);
            Assert.Equal(discount.Id, t.DiscountId);
            Assert.Equal("Pending", t.Status);
            Assert.Equal(0, t.AttemptCount);
            Assert.Null(t.SentAt);
        });
        Assert.Equal([a.Id, b.Id], tasks.Select(t => t.RecipientUserId));
        Assert.Equal(a.Email, tasks[0].RecipientSnapshot);
        Assert.Equal(WishlistDiscountNotifier.EmailKey(discount.Id, a.Id), tasks[0].DedupKey);
    }

    [Fact]
    public async Task CreatingADiscount_QueuesNothingForCustomersWhoDidNotWishlistIt()
    {
        await using var db = NewDb();
        var manager = await AddUserAsync(db, UserRole.SalesManager);
        var bystander = await AddUserAsync(db);
        var products = await AddProductsAsync(db, 2);
        await WishAsync(db, bystander, products[1]);

        await Build(db).Service.CreateDiscountAsync(manager.Id, Request([products[0].Id]), default);

        Assert.Empty(await db.InvoiceEmailDeliveries.ToListAsync());
        Assert.Empty(await db.Notifications.ToListAsync());
    }

    [Fact]
    public async Task OneCustomerWithSeveralDiscountedProducts_GetsOneEmailTaskAndOneNotificationPerProduct()
    {
        await using var db = NewDb();
        var manager = await AddUserAsync(db, UserRole.SalesManager);
        var customer = await AddUserAsync(db);
        var products = await AddProductsAsync(db, 3);
        await WishAsync(db, customer, products.ToArray());

        await Build(db).Service.CreateDiscountAsync(manager.Id, Request(products.Select(p => p.Id)), default);

        Assert.Single(await db.InvoiceEmailDeliveries.ToListAsync());
        Assert.Equal(3, await db.Notifications.CountAsync(n => n.UserId == customer.Id));
    }

    [Fact]
    public async Task StoresAWishlistDiscountNotificationWithTheDiscountAndProduct()
    {
        await using var db = NewDb();
        var manager = await AddUserAsync(db, UserRole.SalesManager);
        var customer = await AddUserAsync(db);
        var product = (await AddProductsAsync(db, 1))[0];
        await WishAsync(db, customer, product);

        var discount = await Build(db).Service.CreateDiscountAsync(manager.Id, Request([product.Id]), default);

        var n = await db.Notifications.SingleAsync();
        Assert.Equal(NotificationKind.WishlistDiscount, n.Kind);
        Assert.Equal(customer.Id, n.UserId);
        Assert.Equal(product.Id, n.ProductId);
        Assert.Equal(discount.Id, n.DiscountId);
        Assert.Equal(WishlistDiscountNotifier.Key(discount.Id, product.Id, customer.Id), n.DeduplicationKey);
    }

    [Fact]
    public async Task RunningTheNotifierTwice_StoresNothingTheSecondTime()
    {
        await using var db = NewDb();
        var manager = await AddUserAsync(db, UserRole.SalesManager);
        var customer = await AddUserAsync(db);
        var product = (await AddProductsAsync(db, 1))[0];
        await WishAsync(db, customer, product);
        var (service, notifier) = Build(db);
        var discount = await service.CreateDiscountAsync(manager.Id, Request([product.Id]), default);

        var second = await notifier.NotifyAsync(discount.Id, default);

        Assert.Equal(0, second);
        Assert.Equal(1, await db.Notifications.CountAsync());
        Assert.Equal(1, await db.InvoiceEmailDeliveries.CountAsync());
    }

    [Fact]
    public async Task ARerunAfterANewWish_AddsTheNotificationButNeverASecondEmailTask()
    {
        await using var db = NewDb();
        var manager = await AddUserAsync(db, UserRole.SalesManager);
        var customer = await AddUserAsync(db);
        var products = await AddProductsAsync(db, 2);
        await WishAsync(db, customer, products[0]);
        var (service, notifier) = Build(db);
        var discount = await service.CreateDiscountAsync(manager.Id, Request(products.Select(p => p.Id)), default);
        await WishAsync(db, customer, products[1]);

        var again = await notifier.NotifyAsync(discount.Id, default);

        Assert.Equal(0, again);
        Assert.Equal(2, await db.Notifications.CountAsync());
        Assert.Equal(1, await db.InvoiceEmailDeliveries.CountAsync());
    }

    [Fact]
    public async Task InactiveCustomers_AreSkipped()
    {
        await using var db = NewDb();
        var manager = await AddUserAsync(db, UserRole.SalesManager);
        var gone = await AddUserAsync(db, active: false);
        var product = (await AddProductsAsync(db, 1))[0];
        await WishAsync(db, gone, product);

        await Build(db).Service.CreateDiscountAsync(manager.Id, Request([product.Id]), default);

        Assert.Empty(await db.InvoiceEmailDeliveries.ToListAsync());
        Assert.Empty(await db.Notifications.ToListAsync());
    }

    [Fact]
    public async Task TheEmailTaskIsStoredWithoutAnySender_SoAnSmtpOutageCannotLoseIt()
    {
        await using var db = NewDb();
        var manager = await AddUserAsync(db, UserRole.SalesManager);
        var customer = await AddUserAsync(db);
        var product = (await AddProductsAsync(db, 1))[0];
        await WishAsync(db, customer, product);

        var discount = await Build(db).Service.CreateDiscountAsync(manager.Id, Request([product.Id]), default);

        Assert.True(discount.Id > 0);
        Assert.Equal(1, await db.Discounts.CountAsync());
        Assert.Equal(1, await db.Notifications.CountAsync());
        Assert.Equal("Pending", (await db.InvoiceEmailDeliveries.SingleAsync()).Status);
    }

    [Fact]
    public async Task ACancelledDiscount_QueuesNothing()
    {
        await using var db = NewDb();
        var manager = await AddUserAsync(db, UserRole.SalesManager);
        var customer = await AddUserAsync(db);
        var product = (await AddProductsAsync(db, 1))[0];
        var (service, notifier) = Build(db);
        var discount = await service.CreateDiscountAsync(manager.Id, Request([product.Id]), default);
        await WishAsync(db, customer, product);
        await service.CancelDiscountAsync(manager.Id, discount.Id, default);

        var queued = await notifier.NotifyAsync(discount.Id, default);

        Assert.Equal(0, queued);
        Assert.Empty(await db.InvoiceEmailDeliveries.ToListAsync());
    }

    [Fact]
    public async Task APricingServiceWithoutANotifier_StillCreatesTheDiscount()
    {
        await using var db = NewDb();
        var manager = await AddUserAsync(db, UserRole.SalesManager);
        var product = (await AddProductsAsync(db, 1))[0];

        var discount = await new PricingService(db, new FixedClock(Now)).CreateDiscountAsync(manager.Id, Request([product.Id]), default);

        Assert.True(discount.Id > 0);
    }

    [Fact]
    public async Task AnInvalidDiscount_QueuesNothing()
    {
        await using var db = NewDb();
        var manager = await AddUserAsync(db, UserRole.SalesManager);
        var customer = await AddUserAsync(db);
        var product = (await AddProductsAsync(db, 1))[0];
        await WishAsync(db, customer, product);

        await Assert.ThrowsAsync<OnlineStore.Purchasing.PurchaseException>(() =>
            Build(db).Service.CreateDiscountAsync(manager.Id, Request([product.Id], rate: 1.5m), default));

        Assert.Empty(await db.InvoiceEmailDeliveries.ToListAsync());
    }

    [Fact]
    public void LongProductLists_AreCappedInTheEmailBody()
    {
        var discount = new Discount { Rate = .2m, StartsAt = Now.UtcDateTime, EndsAt = Now.UtcDateTime.AddDays(3) };
        var names = Enumerable.Range(1, 12).Select(i => $"Phone {i}").ToList();

        var body = WishlistDiscountNotifier.EmailBody(discount, names);

        Assert.Contains("and 2 more", body);
        Assert.Contains("20% off", body);
        Assert.DoesNotContain("Phone 11", body);
    }

    // The retry rules of WishlistDiscountDispatcher that do not need a database.
    [Theory]
    [InlineData(1, "Pending")]
    [InlineData(WishlistDiscountDispatcher.MaxAttempts - 1, "Pending")]
    [InlineData(WishlistDiscountDispatcher.MaxAttempts, "Failed")]
    [InlineData(WishlistDiscountDispatcher.MaxAttempts + 3, "Failed")]
    public void ATransientFailureIsRetriedOnlyUpToTheLimit(int attempts, string expected)
    {
        var (status, next) = WishlistDiscountDispatcher.AfterFailure(new OnlineStore.Invoicing.InvoiceEmailFailure("smtp_transient", true), attempts, Now.UtcDateTime);

        Assert.Equal(expected, status);
        if (expected == "Pending") Assert.Equal(Now.UtcDateTime.Add(OnlineStore.Invoicing.InvoiceEmailDispatcher.RetryDelay(attempts)), next);
    }

    [Fact]
    public void APermanentFailureStopsAtTheFirstAttempt()
    {
        var (status, _) = WishlistDiscountDispatcher.AfterFailure(new OnlineStore.Invoicing.InvoiceEmailFailure("recipient_rejected", false), 1, Now.UtcDateTime);

        Assert.Equal("Failed", status);
    }

    [Fact]
    public void CampaignRules_DecideWhetherTheMailGoesOut()
    {
        var now = Now.UtcDateTime;
        Discount Campaign(DateTime start, DateTime end, DateTime? cancelled = null) =>
            new() { Rate = .2m, StartsAt = start, EndsAt = end, CancelledAt = cancelled };

        Assert.Null(WishlistDiscountDispatcher.SkipReason(Campaign(now.AddHours(-1), now.AddDays(1)), true, 2, now));
        Assert.Null(WishlistDiscountDispatcher.SkipReason(Campaign(now.AddDays(2), now.AddDays(5)), true, 2, now)); // future: still announced
        Assert.Equal("campaign_cancelled", WishlistDiscountDispatcher.SkipReason(Campaign(now.AddHours(-1), now.AddDays(1), now), true, 2, now));
        Assert.Equal("campaign_cancelled", WishlistDiscountDispatcher.SkipReason(null, true, 2, now));
        Assert.Equal("campaign_ended", WishlistDiscountDispatcher.SkipReason(Campaign(now.AddDays(-5), now), true, 2, now));
        Assert.Equal("recipient_inactive", WishlistDiscountDispatcher.SkipReason(Campaign(now.AddHours(-1), now.AddDays(1)), false, 2, now));
        Assert.Equal("nothing_to_announce", WishlistDiscountDispatcher.SkipReason(Campaign(now.AddHours(-1), now.AddDays(1)), true, 0, now));
    }

    [Fact]
    public async Task TheLocalSink_KeepsOnlyTheLatestMessages()
    {
        var sink = new LocalDiscountEmailSender();
        for (var i = 0; i < LocalDiscountEmailSender.RetentionLimit + 5; i++)
            await sink.SendAsync(new DiscountEmailMessage($"u{i}@example.com", "s", "b", $"<{i}>"), default);

        Assert.Equal(LocalDiscountEmailSender.RetentionLimit, sink.Messages.Count);
        Assert.Equal("u5@example.com", sink.Messages[0].Recipient);
    }

    [Fact]
    public async Task TheSmtpSender_RejectsAnInvalidRecipientBeforeConnecting()
    {
        var config = new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build();
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            new SmtpDiscountEmailSender(config).SendAsync(new DiscountEmailMessage("not-an-email", "s", "b", "<1>"), default));
    }
}
