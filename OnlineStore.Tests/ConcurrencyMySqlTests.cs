using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using OnlineStore.Catalog;
using OnlineStore.Data;
using OnlineStore.Models;
using OnlineStore.Purchasing;
using OnlineStore.Reporting;
using OnlineStore.Returns;
using static OnlineStore.Tests.ReturnRequestMySqlTests;

namespace OnlineStore.Tests;

// Requirement 18 covers concurrent operations on MySQL. Each race is repeated, because one lucky interleaving proves little.
[Collection("MySql")]
public class ConcurrencyMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>
{
    private const int Rounds = 10;

    private static MockCard Card(string number = "4242424242424242") => new()
        { Number = number, ExpiryMonth = 12, ExpiryYear = DateTime.UtcNow.Year + 1, SecurityCode = "123" };

    private static CheckoutService Checkout(StoreDbContext db) => new(db, new MockPaymentGateway(TimeProvider.System), TimeProvider.System);

    private sealed record Shop(long First, long Second, long ProductManager, long ProductId);

    private async Task<Shop> ShopAsync(int stock)
    {
        await fixture.ResetAsync();
        await using var db = fixture.Create();
        User NewUser(string email, UserRole role = UserRole.Customer) => new()
            { Name = "Racer", Email = email, TaxId = "TAX-1", HomeAddress = "Test address", PasswordHash = "x", Role = role };
        var first = NewUser("race-first@example.com");
        var second = NewUser("race-second@example.com");
        var manager = NewUser("race-stock@example.com", UserRole.ProductManager);
        var product = new Product { Sku = "RACE-1", Name = "Race product", Price = 100, StockQuantity = stock,
            Category = new Category { Name = "Race category" } };
        CatalogFixture.CompleteDetails(product);
        db.Users.AddRange(first, second, manager);
        db.Products.Add(product);
        await db.SaveChangesAsync();
        db.Carts.AddRange(new[] { first, second }.Select(user => new Cart
            { UserId = user.Id, Items = [new CartItem { ProductId = product.Id, Quantity = 1 }] }));
        await db.SaveChangesAsync();
        return new(first.Id, second.Id, manager.Id, product.Id);
    }

    private async Task<CheckoutRequest> PrepareAsync(long userId, string card = "4242424242424242")
    {
        await using var db = fixture.Create();
        var quote = await Checkout(db).QuoteAsync(userId, default);
        return new(quote.CartId, Guid.NewGuid().ToString("D"), quote.QuoteToken, Card(card));
    }

    // Returns 200 for success, otherwise the status the customer would see.
    private async Task<int> BuyAsync(long userId, CheckoutRequest request)
    {
        await Task.Yield();
        await using var db = fixture.Create();
        try { await Checkout(db).CompleteAsync(userId, request, default); return 200; }
        catch (PurchaseException error) { return error.Status; }
    }

    // Commit a real checkout on a second connection between the report's payment and cost reads.
    private sealed class BuyAfterFirstRead(Func<Task> buy) : DbCommandInterceptor
    {
        private bool started;

        public override async ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand command,
            CommandExecutedEventData eventData, DbDataReader result, CancellationToken cancellationToken = default)
        {
            if (!started)
            {
                started = true;
                await buy();
            }
            return result;
        }
    }

    [MySqlFact]
    public async Task MySql_ProfitSnapshotIncludesBothSidesOfAConcurrentSaleOrNeither()
    {
        var shop = await ShopAsync(1);
        var request = await PrepareAsync(shop.First);
        var from = DateTimeOffset.UtcNow.AddHours(-1);
        var to = from.AddHours(2);
        await using var original = fixture.Create();
        var options = new DbContextOptionsBuilder<StoreDbContext>()
            .UseMySql(original.Database.GetConnectionString(), new MySqlServerVersion(new Version(8, 4, 13)))
            .AddInterceptors(new BuyAfterFirstRead(async () => Assert.Equal(200, await BuyAsync(shop.First, request))))
            .Options;
        await using var db = new StoreDbContext(options);
        var service = new ProfitReportService(db);

        var during = await service.GetAsync(from, to, default);
        Assert.Equal((0m, 0m, 0m), (during.Revenue, during.Cost, during.Profit));
        var after = await service.GetAsync(from, to, default);
        Assert.Equal((100m, 50m, 50m), (after.Revenue, after.Cost, after.Profit));
    }

    private async Task<int> SetStockAsync(Shop shop, int quantity, int expected)
    {
        await Task.Yield();
        await using var db = fixture.Create();
        try
        {
            await new CatalogManagementService(db, TimeProvider.System)
                .SetStockAsync(shop.ProductManager, shop.ProductId, new StockChange(quantity, expected), default);
            return 200;
        }
        catch (PurchaseException error) { return error.Status; }
    }

    [MySqlFact]
    public async Task MySql_LastUnit_AlwaysHasExactlyOneBuyer()
    {
        for (var round = 0; round < Rounds; round++)
        {
            var shop = await ShopAsync(stock: 1);
            var first = await PrepareAsync(shop.First);
            var second = await PrepareAsync(shop.Second);

            var results = await Task.WhenAll(BuyAsync(shop.First, first), BuyAsync(shop.Second, second));

            Assert.Equal([200, 409], results.Order());
            await using var db = fixture.Create();
            Assert.Equal(0, (await db.Products.SingleAsync()).StockQuantity);
            Assert.Equal(1, await db.Orders.CountAsync());
            Assert.Equal(1, await db.Payments.CountAsync());
        }
    }

    [MySqlFact]
    public async Task MySql_DeclinedPaymentBesideASale_TakesNoStock()
    {
        for (var round = 0; round < Rounds; round++)
        {
            var shop = await ShopAsync(stock: 2);
            var good = await PrepareAsync(shop.First);
            var declined = await PrepareAsync(shop.Second, "4000000000000002");

            var results = await Task.WhenAll(BuyAsync(shop.First, good), BuyAsync(shop.Second, declined));

            Assert.Equal([200, 402], results);
            await using var db = fixture.Create();
            Assert.Equal(1, (await db.Products.SingleAsync()).StockQuantity);
            Assert.Equal(1, await db.Orders.CountAsync());
            Assert.Equal(shop.Second, (await db.CartItems.Select(line => line.Cart.UserId).SingleAsync()));
        }
    }

    [MySqlFact]
    public async Task MySql_StockEditRacingCheckout_NeverLosesEitherChange()
    {
        for (var round = 0; round < Rounds; round++)
        {
            var shop = await ShopAsync(stock: 5);
            var request = await PrepareAsync(shop.First);

            var results = await Task.WhenAll(BuyAsync(shop.First, request), SetStockAsync(shop, 20, 5));

            Assert.Equal(200, results[0]);
            await using var db = fixture.Create();
            var stock = (await db.Products.SingleAsync()).StockQuantity;
            // Edit first: 20 minus the sale. Sale first: the edit saw a stale count and was refused.
            if (results[1] == 200) Assert.Equal(19, stock);
            else
            {
                Assert.Equal(409, results[1]);
                Assert.Equal(4, stock);
            }
        }
    }

    [MySqlFact]
    public async Task MySql_TwoManagersApprovingAtOnce_RefundAndRestockOnce()
    {
        for (var round = 0; round < Rounds; round++)
        {
            var p = await PurchaseAsync(fixture);
            long returnId, secondManager;
            int before;
            await using (var db = fixture.Create())
            {
                returnId = (await new ReturnService(db, TimeProvider.System).RequestAsync(p.Buyer.Id, p.OrderId,
                    new ReturnRequestInput(p.Product.Id, 1, "Broken"), default)).Id;
                var other = new User { Name = "Second sales", Email = "second-sales@example.com", TaxId = "TAX-2",
                    HomeAddress = "Office", PasswordHash = "x", Role = UserRole.SalesManager };
                db.Users.Add(other);
                await db.SaveChangesAsync();
                secondManager = other.Id;
                before = (await db.Products.AsNoTracking().SingleAsync()).StockQuantity;
            }
            async Task<ReturnDecision> Approve(long manager)
            {
                await Task.Yield();
                await using var db = fixture.Create();
                return await new ReturnDecisionService(db, TimeProvider.System, new ReturnService(db, TimeProvider.System))
                    .ApproveAsync(manager, returnId, default);
            }

            var results = await Task.WhenAll(Approve(p.Manager.Id), Approve(secondManager));

            Assert.Single(results, result => result.AlreadyDecided);
            await using var check = fixture.Create();
            Assert.Equal(before + 1, (await check.Products.SingleAsync()).StockQuantity);
            Assert.Equal(1, await check.Refunds.CountAsync());
            Assert.Equal(1, await check.InvoiceEmailDeliveries.CountAsync(mail => mail.RefundId != null));
            Assert.Equal(1, await check.Notifications.CountAsync(note => note.Kind == NotificationKind.RefundApproved));
        }
    }

    // Holds a checkout between its lock on the customer and its lock on the product.
    private sealed class PauseBeforeProductLock(Func<Task> pause) : DbCommandInterceptor
    {
        public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command,
            CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            if (command.CommandText.Contains("FROM Products WHERE Id", StringComparison.Ordinal)
                && command.CommandText.Contains("FOR UPDATE", StringComparison.Ordinal)) await pause();
            return result;
        }
    }

    [MySqlFact]
    public async Task MySql_ApprovalWhileTheSameCustomerBuysThatProduct_DoesNotDeadlock()
    {
        var p = await PurchaseAsync(fixture);
        long returnId;
        int before;
        await using (var db = fixture.Create())
        {
            returnId = (await new ReturnService(db, TimeProvider.System).RequestAsync(p.Buyer.Id, p.OrderId,
                new ReturnRequestInput(p.Product.Id, 1, "Broken"), default)).Id;
            var cart = await db.Carts.Include(c => c.Items).SingleOrDefaultAsync(c => c.UserId == p.Buyer.Id && c.State == CartState.Open);
            if (cart is null) db.Carts.Add(new Cart { UserId = p.Buyer.Id, Items = [new CartItem { ProductId = p.Product.Id, Quantity = 1 }] });
            else cart.Items.Add(new CartItem { ProductId = p.Product.Id, Quantity = 1 });
            await db.SaveChangesAsync();
            before = (await db.Products.AsNoTracking().SingleAsync()).StockQuantity;
        }
        var request = await PrepareAsync(p.Buyer.Id);
        Task<ReturnDecision>? approval = null;
        async Task StartApproval()
        {
            approval = Task.Run(async () =>
            {
                await using var db = fixture.Create();
                return await new ReturnDecisionService(db, TimeProvider.System, new ReturnService(db, TimeProvider.System))
                    .ApproveAsync(p.Manager.Id, returnId, default);
            });
            // Give the approval time to take its locks, or to start waiting for the customer.
            await Task.WhenAny(approval, Task.Delay(TimeSpan.FromSeconds(2)));
        }
        await using var original = fixture.Create();
        var options = new DbContextOptionsBuilder<StoreDbContext>()
            .UseMySql(original.Database.GetConnectionString(), new MySqlServerVersion(new Version(8, 4, 13)))
            .AddInterceptors(new PauseBeforeProductLock(StartApproval)).Options;

        await using (var db = new StoreDbContext(options))
            await Checkout(db).CompleteAsync(p.Buyer.Id, request, default);
        var decision = await approval!;

        Assert.False(decision.AlreadyDecided);
        await using var check = fixture.Create();
        Assert.Equal(before, (await check.Products.SingleAsync()).StockQuantity); // one sold, one returned
        Assert.Equal(2, await check.Orders.CountAsync());
        Assert.Equal(1, await check.Refunds.CountAsync());
    }
}
