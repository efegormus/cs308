using Microsoft.EntityFrameworkCore;
using OnlineStore.Models;
using OnlineStore.Purchasing;
using OnlineStore.Returns;

namespace OnlineStore.Tests;

// SCRUM-89 on real MySQL: a delivered product can be asked back within 30 days of the purchase, for at most the
// delivered units, and the request lands in the sales manager's queue with the price that was paid.
[Collection("MySql")]
public class ReturnRequestMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>
{
    private const int StartStock = 5;

    internal sealed class FixedClock(DateTime now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(now, TimeSpan.Zero);
    }

    internal sealed record Purchase(User Buyer, User Other, User Manager, Product Product, long OrderId, DateTime PurchasedAt);

    private static MockCard Card() => new()
        { Number = "4242424242424242", ExpiryMonth = 12, ExpiryYear = DateTime.UtcNow.Year + 1, SecurityCode = "123" };

    // A buyer pays for 2 units of a product (optionally with a 15% discount); delivered unless told otherwise.
    internal static async Task<Purchase> PurchaseAsync(MySqlFixture fixture, bool deliver = true, bool discounted = false)
    {
        await fixture.ResetAsync();
        await using var db = fixture.Create();
        User NewUser(string email, UserRole role) => new()
            { Name = "Return Buyer", Email = email, TaxId = "TAX-1", HomeAddress = "Test address", PasswordHash = "x", Role = role };
        var buyer = NewUser("return-buyer@example.com", UserRole.Customer);
        var other = NewUser("return-other@example.com", UserRole.Customer);
        var manager = NewUser("return-sales@example.com", UserRole.SalesManager);
        var product = new Product { Sku = "RETURN-1", Name = "Return product", Price = 100, StockQuantity = StartStock,
            Category = new Category { Name = "Return category" } };
        CatalogFixture.CompleteDetails(product);
        db.Users.AddRange(buyer, other, manager);
        db.Products.Add(product);
        await db.SaveChangesAsync();
        if (discounted)
        {
            db.DiscountProducts.Add(new DiscountProduct { ProductId = product.Id, Discount = new Discount { Name = "Fifteen",
                Rate = .15m, StartsAt = DateTime.UtcNow.AddHours(-1), EndsAt = DateTime.UtcNow.AddHours(1), CreatedByUserId = manager.Id } });
        }
        db.Carts.Add(new Cart { UserId = buyer.Id, Items = [new CartItem { ProductId = product.Id, Quantity = 2 }] });
        await db.SaveChangesAsync();
        var checkout = new CheckoutService(db, new MockPaymentGateway(TimeProvider.System), TimeProvider.System);
        var quote = await checkout.QuoteAsync(buyer.Id, default);
        var receipt = (await checkout.CompleteAsync(buyer.Id,
            new CheckoutRequest(quote.CartId, Guid.NewGuid().ToString("D"), quote.QuoteToken, Card()), default)).Receipt;
        if (deliver)
        {
            var deliveries = new DeliveryService(db, TimeProvider.System);
            foreach (var target in new[] { "InTransit", "Delivered" })
            {
                var delivery = (await deliveries.ListAsync(0, default)).Items.Single();
                await deliveries.TransitionAsync(delivery.Id, new(target, delivery.Version), default);
            }
        }
        var purchasedAt = await db.Orders.AsNoTracking().Where(order => order.Id == receipt.OrderId)
            .Select(order => order.PurchasedAt!.Value).SingleAsync();
        return new Purchase(buyer, other, manager, product, receipt.OrderId, purchasedAt);
    }

    private Task<Purchase> PurchaseAsync(bool deliver = true, bool discounted = false) => PurchaseAsync(fixture, deliver, discounted);

    private async Task<ReturnRequestView> RequestAsync(Purchase p, int quantity = 1, DateTime? now = null, long? userId = null,
        long? productId = null, string? reason = "Too small")
    {
        await using var db = fixture.Create();
        var service = new ReturnService(db, now is { } at ? new FixedClock(at) : TimeProvider.System);
        return await service.RequestAsync(userId ?? p.Buyer.Id, p.OrderId,
            new ReturnRequestInput(productId ?? p.Product.Id, quantity, reason), default);
    }

    private async Task<int> BlockedAsync(Purchase p, int quantity = 1, DateTime? now = null, long? userId = null, long? productId = null) =>
        (await Assert.ThrowsAsync<PurchaseException>(() => RequestAsync(p, quantity, now, userId, productId))).Status;

    private async Task<OrderItem> LineAsync(Purchase p)
    {
        await using var db = fixture.Create();
        return await db.OrderItems.AsNoTracking().SingleAsync(line => line.OrderId == p.OrderId);
    }

    [MySqlFact]
    public async Task MySql_Return_DeliveredProduct_CreatesARequestAndReservesTheUnits()
    {
        var p = await PurchaseAsync();
        var view = await RequestAsync(p, quantity: 1);
        Assert.Equal("Requested", view.Status);
        Assert.Equal(p.OrderId, view.OrderId);
        Assert.Equal(p.Product.Id, view.ProductId);
        Assert.Equal(1, view.Quantity);
        Assert.Equal(100m, view.RefundAmount);
        Assert.Equal("Too small", view.Reason);
        Assert.Null(view.ReviewedAt);
        Assert.Equal(1, (await LineAsync(p)).ReturnRequestedQuantity);
        await using var check = fixture.Create();
        var stored = await check.ReturnRequests.AsNoTracking().SingleAsync();
        Assert.Equal(ReturnStatus.Requested, stored.Status);
        Assert.Equal(p.Buyer.Id, stored.UserId);
        // Nothing is refunded and no stock comes back before the sales manager decides.
        Assert.Empty(await check.Refunds.ToListAsync());
        Assert.Equal(StartStock - 2, await check.Products.Where(x => x.Id == p.Product.Id).Select(x => x.StockQuantity).SingleAsync());
    }

    [MySqlFact]
    public async Task MySql_Return_RefundAmountIsThePaidDiscountedPrice()
    {
        var p = await PurchaseAsync(discounted: true);
        var view = await RequestAsync(p, quantity: 2);
        Assert.Equal(85m, view.UnitPrice);
        Assert.Equal(100m, view.ListUnitPrice);
        Assert.Equal(.15m, view.DiscountRate);
        Assert.Equal(170m, view.RefundAmount);
    }

    [MySqlFact]
    public async Task MySql_Return_After30DaysFromPurchase_IsBlocked()
    {
        var p = await PurchaseAsync();
        Assert.Equal(409, await BlockedAsync(p, now: p.PurchasedAt.AddDays(30).AddSeconds(1)));
        var onTime = await RequestAsync(p, now: p.PurchasedAt.AddDays(30));
        Assert.Equal("Requested", onTime.Status);
    }

    [MySqlFact]
    public async Task MySql_Return_NotDeliveredOrder_IsBlocked()
    {
        var p = await PurchaseAsync(deliver: false);
        Assert.Equal(409, await BlockedAsync(p));
        Assert.Equal(0, (await LineAsync(p)).ReturnRequestedQuantity);
    }

    [MySqlFact]
    public async Task MySql_Return_MoreThanTheDeliveredUnits_IsBlocked()
    {
        var p = await PurchaseAsync();
        Assert.Equal(400, await BlockedAsync(p, quantity: 3));
        await RequestAsync(p, quantity: 2);
        Assert.Equal(409, await BlockedAsync(p, quantity: 1));
        Assert.Equal(2, (await LineAsync(p)).ReturnRequestedQuantity);
    }

    [MySqlFact]
    public async Task MySql_Return_TwoRequestsAtTheSameTime_NeverOverReturn()
    {
        var p = await PurchaseAsync();
        var attempts = await Task.WhenAll(Enumerable.Range(0, 3).Select(async _ =>
        {
            try { await RequestAsync(p, quantity: 1); return true; }
            catch (PurchaseException) { return false; }
        }));
        Assert.Equal(2, attempts.Count(ok => ok));
        Assert.Equal(2, (await LineAsync(p)).ReturnRequestedQuantity);
    }

    [MySqlFact]
    public async Task MySql_Return_AnotherCustomersOrderOrAnUnknownProduct_Is404()
    {
        var p = await PurchaseAsync();
        Assert.Equal(404, await BlockedAsync(p, userId: p.Other.Id));
        Assert.Equal(404, await BlockedAsync(p, productId: p.Product.Id + 1000));
        await using var check = fixture.Create();
        Assert.Empty(await check.ReturnRequests.ToListAsync());
    }

    [MySqlFact]
    public async Task MySql_Return_CustomerSeesOnlyTheirOwnRequests()
    {
        var p = await PurchaseAsync();
        var created = await RequestAsync(p);
        await using var db = fixture.Create();
        var service = new ReturnService(db, TimeProvider.System);
        Assert.Equal(created.Id, (await service.ListMineAsync(p.Buyer.Id, null, default)).Items.Single().Id);
        Assert.Empty((await service.ListMineAsync(p.Other.Id, null, default)).Items);
    }

    [MySqlFact]
    public async Task MySql_Return_NewRequestAppearsInTheSalesManagersQueue()
    {
        var p = await PurchaseAsync();
        var created = await RequestAsync(p, quantity: 2);
        await using var db = fixture.Create();
        var service = new ReturnService(db, TimeProvider.System);
        var waiting = Assert.Single((await service.ListAsync(ReturnStatus.Requested, null, default)).Items);
        Assert.Equal(created.Id, waiting.Id);
        Assert.Equal("Return Buyer", waiting.CustomerName);
        Assert.Equal(200m, waiting.RefundAmount);
        Assert.Single((await service.ListAsync(null, null, default)).Items);
        Assert.Empty((await service.ListAsync(ReturnStatus.Approved, null, default)).Items);
    }
}
