using Microsoft.EntityFrameworkCore;
using OnlineStore.Invoicing;
using OnlineStore.Models;
using OnlineStore.Purchasing;

namespace OnlineStore.Tests;

[Collection("MySql")]
public sealed class OutboxUpgradeMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>
{
    private const string Upgrade = "20261222170000_WishlistOutboxUpgrade";

    [MySqlFact]
    public async Task MySql_FreshDatabaseAppliesBothMigrationsAndRepeatingDoesNothing()
    {
        await using var db = fixture.Create();
        await db.Database.EnsureDeletedAsync(); // guarded local *_tests database only
        await db.Database.MigrateAsync();
        await db.Database.MigrateAsync();
        Assert.Contains(Upgrade, await db.Database.GetAppliedMigrationsAsync());
        Assert.Empty(await db.Database.GetPendingMigrationsAsync());
        await db.InvoiceEmailDeliveries.ToListAsync();
    }

    [MySqlFact] public Task MySql_LegacySchemaPreservesPaidOrderAndEncryptedOutbox() => UpgradeExisting(0);
    [MySqlFact] public Task MySql_PartialRepairConvergesWithoutDuplicateColumns() => UpgradeExisting(1);
    [MySqlFact] public Task MySql_AlreadyRepairedSchemaConvergesWithoutDuplicateConstraints() => UpgradeExisting(2);

    private async Task UpgradeExisting(int repair)
    {
        await fixture.ResetAsync();
        var root = Path.Combine(Path.GetTempPath(), "outbox-upgrade-" + Guid.NewGuid().ToString("N"));
        try
        {
            await using var db = fixture.Create();
            var user = new User { Name = "Upgrade buyer", Email = "upgrade@example.test", TaxId = "upgrade-tax",
                HomeAddress = "Upgrade address", PasswordHash = "retained-password-hash" };
            var product = new Product { Sku = "UPGRADE", Name = "Upgrade product", Price = 100, StockQuantity = 3,
                Category = new Category { Name = "Upgrade category" } };
            CatalogFixture.CompleteDetails(product);
            db.AddRange(user, product); await db.SaveChangesAsync();
            db.Carts.Add(new Cart { UserId = user.Id, Items = [new CartItem { ProductId = product.Id, Quantity = 1 }] });
            await db.SaveChangesAsync();
            var clock = TimeProvider.System;
            var checkout = new CheckoutService(db, new MockPaymentGateway(clock), clock);
            var quote = await checkout.QuoteAsync(user.Id, default);
            var completed = await checkout.CompleteAsync(user.Id, new(quote.CartId, Guid.NewGuid().ToString("D"), quote.QuoteToken,
                new MockCard { Number = "4242424242424242", SecurityCode = "123", ExpiryMonth = 12, ExpiryYear = DateTime.UtcNow.Year + 1 }), default);
            var id = completed.Receipt.OrderId;
            var invoices = new InvoiceService(db, new FileInvoiceStorage(root), clock);
            await invoices.EnsureAsync(id, default);
            await new InvoiceEmailOutbox(db, clock).EnqueueAsync(id, default);
            var before = await db.InvoiceEmailDeliveries.AsNoTracking().SingleAsync();
            var originalPdf = (await invoices.GetPdfAsync(id, default))!.Content;
            var encrypted = await db.Database.SqlQueryRaw<byte[]>("SELECT RecipientEmailEnc AS Value FROM EmailOutbox").SingleAsync();

            if (repair < 2)
            {
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE EmailOutbox DROP CHECK CK_EmailOutbox_Kind, DROP FOREIGN KEY FK_EmailOutbox_Discounts, DROP INDEX IX_EmailOutbox_Discount, DROP COLUMN DiscountId");
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE EmailOutbox ADD CONSTRAINT CK_EmailOutbox_Kind CHECK ((Kind='InvoiceEmail' AND InvoiceId IS NOT NULL AND RefundId IS NULL) OR (Kind='RefundNotice' AND RefundId IS NOT NULL AND InvoiceId IS NULL))");
                if (repair == 1) await db.Database.ExecuteSqlRawAsync("ALTER TABLE EmailOutbox ADD COLUMN DiscountId BIGINT UNSIGNED NULL AFTER RefundId");
            }
            await db.Database.ExecuteSqlRawAsync($"DELETE FROM __EFMigrationsHistory WHERE MigrationId = '{Upgrade}'");
            await db.Database.MigrateAsync(); await db.Database.MigrateAsync();
            var after = await db.InvoiceEmailDeliveries.AsNoTracking().SingleAsync();
            Assert.Equal(before.Id, after.Id); Assert.Equal(before.DedupKey, after.DedupKey);
            Assert.Equal(before.RecipientSnapshot, after.RecipientSnapshot);
            Assert.Equal(encrypted, await db.Database.SqlQueryRaw<byte[]>("SELECT RecipientEmailEnc AS Value FROM EmailOutbox").SingleAsync());
            Assert.Equal(originalPdf, (await invoices.GetPdfAsync(id, default))!.Content);
            Assert.Equal("retained-password-hash", (await db.Users.AsNoTracking().SingleAsync()).PasswordHash);
            Assert.Equal(1, await db.Orders.CountAsync());

            var sales = new User { Name = "Sales", Email = "upgrade-sales@example.test", Role = UserRole.SalesManager, PasswordHash = "hash" };
            db.Users.Add(sales); await db.SaveChangesAsync();
            var discount = new Discount { Name = "Upgrade discount", Rate = .1m, StartsAt = DateTime.UtcNow.AddDays(-1),
                EndsAt = DateTime.UtcNow.AddDays(1), CreatedByUserId = sales.Id };
            db.Discounts.Add(discount); await db.SaveChangesAsync();
            await new CancellationService(db, clock).CancelAsync(user.Id, id, default);
            var refund = await db.Refunds.SingleAsync();
            db.InvoiceEmailDeliveries.AddRange(
                new InvoiceEmailDelivery { Kind = "WishlistDiscount", DiscountId = discount.Id, RecipientUserId = user.Id,
                    RecipientSnapshot = user.Email, DedupKey = "upgrade-wishlist", CreatedAt = DateTime.UtcNow, NextAttemptAt = DateTime.UtcNow },
                new InvoiceEmailDelivery { Kind = "RefundNotice", RefundId = refund.Id, RecipientUserId = user.Id,
                    RecipientSnapshot = user.Email, DedupKey = "upgrade-refund", CreatedAt = DateTime.UtcNow, NextAttemptAt = DateTime.UtcNow });
            await db.SaveChangesAsync();
            Assert.Equal(3, await db.InvoiceEmailDeliveries.CountAsync());
        }
        finally { if (Directory.Exists(root)) Directory.Delete(root, true); }
    }
}
