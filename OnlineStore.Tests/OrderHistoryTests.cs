using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Models;
using OnlineStore.Purchasing;

namespace OnlineStore.Tests;

// SCRUM-76: the customer's order history (list, ownership, paging, status) without MySQL.
public class OrderHistoryTests
{
    private static StoreDbContext NewDb() =>
        new(new DbContextOptionsBuilder<StoreDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static User NewUser(string email) => new()
    {
        Name = "Customer " + email, Email = email, TaxId = "TAX", HomeAddress = "Address",
        PasswordHash = "x", Role = UserRole.Customer
    };

    private static Product NewProduct(string sku)
    {
        var product = new Product { Sku = sku, Name = "Product " + sku, Price = 100, StockQuantity = 50,
            Category = new Category { Name = "Category " + sku } };
        CatalogFixture.CompleteDetails(product);
        return product;
    }

    private static readonly DateTime Purchased = new(2026, 11, 5, 9, 30, 0, DateTimeKind.Utc);

    // An order of this customer with the purchase-time snapshots every order needs.
    private static Order NewOrder(User user) => new()
    {
        UserId = user.Id, CustomerNameSnapshot = user.Name, TaxIdSnapshot = user.TaxId,
        EmailSnapshot = user.Email, AddressSnapshot = user.HomeAddress
    };

    // A paid order with one line of `quantity` units at `unitPrice`.
    private static Order PaidOrder(User user, Product product, int quantity = 1, decimal unitPrice = 100m)
    {
        var order = NewOrder(user);
        order.OrderItems.Add(OrderItem.Snapshot(product, quantity, unitPrice));
        order.ConfirmPayment(Purchased);
        return order;
    }

    [Fact]
    public async Task List_ShowsTheCustomersPaidOrdersNewestFirstWithCountsAndTotals()
    {
        await using var db = NewDb();
        var user = NewUser("a@example.com");
        var product = NewProduct("P1");
        db.AddRange(user, product);
        await db.SaveChangesAsync();
        var older = PaidOrder(user, product, quantity: 2, unitPrice: 80m);
        var newer = PaidOrder(user, product, quantity: 1, unitPrice: 49.99m);
        db.Orders.AddRange(older, newer);
        await db.SaveChangesAsync();

        var page = await OrderHistory.ListAsync(db, user.Id, null, default);

        Assert.Equal([newer.Id, older.Id], page.Orders.Select(order => order.OrderId));
        Assert.Null(page.NextBeforeId);
        var oldest = page.Orders[1];
        Assert.Equal(2, oldest.ItemCount);
        Assert.Equal(160m, oldest.Total);
        Assert.Equal("Processing", oldest.Status);
        Assert.Equal("Confirmed", oldest.PaymentStatus);
        Assert.Equal("Pending", oldest.InvoiceStatus);
        Assert.Null(oldest.InvoiceUrl);
    }

    [Fact]
    public async Task List_ShowsProcessingInTransitAndDelivered()
    {
        await using var db = NewDb();
        var user = NewUser("a@example.com");
        var product = NewProduct("P1");
        db.AddRange(user, product);
        await db.SaveChangesAsync();
        var processing = PaidOrder(user, product);
        var inTransit = PaidOrder(user, product);
        Assert.True(inTransit.TransitionTo(OrderStatus.InTransit, Purchased.AddDays(1)));
        var delivered = PaidOrder(user, product);
        Assert.True(delivered.TransitionTo(OrderStatus.InTransit, Purchased.AddDays(1)));
        Assert.True(delivered.TransitionTo(OrderStatus.Delivered, Purchased.AddDays(2)));
        db.Orders.AddRange(processing, inTransit, delivered);
        await db.SaveChangesAsync();

        var page = await OrderHistory.ListAsync(db, user.Id, null, default);

        Assert.Equal(["Delivered", "InTransit", "Processing"], page.Orders.Select(order => order.Status));
        Assert.NotNull(page.Orders[0].DeliveredAt);
        Assert.Null(page.Orders[1].DeliveredAt);
    }

    [Fact]
    public async Task List_NeverShowsAnotherCustomersOrdersOrUnpaidOnes()
    {
        await using var db = NewDb();
        var me = NewUser("me@example.com");
        var other = NewUser("other@example.com");
        var product = NewProduct("P1");
        db.AddRange(me, other, product);
        await db.SaveChangesAsync();
        var mine = PaidOrder(me, product);
        var theirs = PaidOrder(other, product);
        var unpaid = NewOrder(me);
        unpaid.OrderItems.Add(OrderItem.Snapshot(product, 1, 100m));
        db.Orders.AddRange(mine, theirs, unpaid);
        await db.SaveChangesAsync();

        var page = await OrderHistory.ListAsync(db, me.Id, null, default);

        Assert.Equal([mine.Id], page.Orders.Select(order => order.OrderId));
        Assert.Empty((await OrderHistory.ListAsync(db, other.Id + 1000, null, default)).Orders);
    }

    [Fact]
    public async Task List_PagesWithBeforeIdUntilTheLastPage()
    {
        await using var db = NewDb();
        var user = NewUser("a@example.com");
        var product = NewProduct("P1");
        db.AddRange(user, product);
        await db.SaveChangesAsync();
        var orders = Enumerable.Range(0, 5).Select(_ => PaidOrder(user, product)).ToList();
        db.Orders.AddRange(orders);
        await db.SaveChangesAsync();
        var newestFirst = orders.OrderByDescending(order => order.Id).Select(order => order.Id).ToList();

        var first = await OrderHistory.ListAsync(db, user.Id, null, default, pageSize: 2);
        Assert.Equal(newestFirst.Take(2), first.Orders.Select(order => order.OrderId));
        Assert.Equal(newestFirst[1], first.NextBeforeId);

        var second = await OrderHistory.ListAsync(db, user.Id, first.NextBeforeId, default, pageSize: 2);
        Assert.Equal(newestFirst.Skip(2).Take(2), second.Orders.Select(order => order.OrderId));

        var last = await OrderHistory.ListAsync(db, user.Id, second.NextBeforeId, default, pageSize: 2);
        Assert.Equal(newestFirst.Skip(4), last.Orders.Select(order => order.OrderId));
        Assert.Null(last.NextBeforeId);
    }

    [Fact]
    public async Task List_ReportsAReadyInvoiceWithItsDownloadLink()
    {
        await using var db = NewDb();
        var user = NewUser("a@example.com");
        var product = NewProduct("P1");
        db.AddRange(user, product);
        await db.SaveChangesAsync();
        var order = PaidOrder(user, product);
        order.Invoice = new Invoice
        {
            InvoiceNumber = "INV-2026-000001", CustomerNameSnapshot = "N", TaxIdSnapshot = "T",
            AddressSnapshot = "A", ProtectedDocumentKey = "INV-2026-000001.pdf"
        };
        db.Orders.Add(order);
        await db.SaveChangesAsync();

        var summary = (await OrderHistory.ListAsync(db, user.Id, null, default)).Orders.Single();

        Assert.Equal("Ready", summary.InvoiceStatus);
        Assert.Equal($"/api/customer/orders/{order.Id}/invoice", summary.InvoiceUrl);
    }

    // SCRUM-89: a delivered order lists its lines with what can still be returned, and the window closes 30 days
    // after the purchase (not after the delivery).
    [Fact]
    public async Task List_DeliveredOrderShowsReturnableUnitsAndTheReturnDeadline()
    {
        await using var db = NewDb();
        var user = NewUser("a@example.com");
        var product = NewProduct("P1");
        db.AddRange(user, product);
        await db.SaveChangesAsync();
        var delivered = PaidOrder(user, product, quantity: 3, unitPrice: 85m);
        Assert.True(delivered.TransitionTo(OrderStatus.InTransit, Purchased.AddDays(1)));
        Assert.True(delivered.TransitionTo(OrderStatus.Delivered, Purchased.AddDays(25)));
        var line = delivered.OrderItems.Single();
        line.DeliveryAllocatedQuantity = line.DeliveredQuantity = 3;
        line.ReturnRequestedQuantity = 2;
        line.RefundedQuantity = 1;
        var processing = PaidOrder(user, product);
        db.Orders.AddRange(delivered, processing);
        await db.SaveChangesAsync();

        var open = await OrderHistory.ListAsync(db, user.Id, null, default, now: Purchased.AddDays(30));
        var summary = open.Orders.Single(order => order.OrderId == delivered.Id);
        Assert.True(summary.CanReturn);
        Assert.Equal(Purchased.AddDays(30), summary.ReturnDeadline);
        var item = Assert.Single(summary.ReturnItems!);
        Assert.Equal(new OrderReturnItem(product.Id, product.Name, 85m, Returnable: 1, Pending: 1, Refunded: 1), item);
        var notDelivered = open.Orders.Single(order => order.OrderId == processing.Id);
        Assert.False(notDelivered.CanReturn);
        Assert.Null(notDelivered.ReturnDeadline);
        Assert.Empty(notDelivered.ReturnItems!);

        var late = await OrderHistory.ListAsync(db, user.Id, null, default, now: Purchased.AddDays(30).AddSeconds(1));
        Assert.False(late.Orders.Single(order => order.OrderId == delivered.Id).CanReturn);
    }
}
