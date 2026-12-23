using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Invoicing;
using OnlineStore.Models;
using OnlineStore.Pricing;
using OnlineStore.Returns;
using static OnlineStore.Tests.ReturnRequestMySqlTests;

namespace OnlineStore.Tests;

// SCRUM-260 on real MySQL: the edges of the sales manager's date range, and the paid prices on an invoice PDF after a
// later discount and refund.
[Collection("MySql")]
public class InvoiceListMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>, IDisposable
{
    private readonly string storageRoot = Path.Combine(Path.GetTempPath(), $"invoice-list-{Guid.NewGuid():N}");

    public void Dispose()
    {
        if (Directory.Exists(storageRoot)) Directory.Delete(storageRoot, recursive: true);
    }

    private static readonly TimeSpan Smallest = TimeSpan.FromMicroseconds(1); // IssuedAt is DATETIME(6).

    private async Task<Dictionary<string, long>> IssueAtAsync(params (string Name, DateTimeOffset At)[] moments)
    {
        await fixture.ResetAsync();
        await using var db = fixture.Create();
        var user = new User { Name = "Boundary buyer", Email = "boundary@example.com", TaxId = "TAX-1", HomeAddress = "Test address",
            PasswordHash = "x", Role = UserRole.Customer };
        var orders = new Dictionary<string, long>();
        foreach (var (name, at) in moments)
        {
            var order = new Order { User = user }.WithCustomerSnapshot(user);
            order.ConfirmPayment(at.UtcDateTime);
            order.Subtotal = order.GrandTotal = 10m;
            db.Orders.Add(order);
            await db.SaveChangesAsync();
            db.Invoices.Add(new Invoice { OrderId = order.Id, InvoiceNumber = $"INV-{at.Year}-{order.Id:D6}", IssuedAt = at.UtcDateTime,
                CustomerNameSnapshot = "Boundary buyer", TaxIdSnapshot = "TAX-1", AddressSnapshot = "Test address",
                ProtectedDocumentKey = $"INV-{order.Id}.pdf", Subtotal = 10m, GrandTotal = 10m });
            await db.SaveChangesAsync();
            orders[name] = order.Id;
        }
        return orders;
    }

    // The range is what frontend/src/lib/invoice-list.js sends for these local days: first midnight to the one after the last day.
    [MySqlTheory]
    [InlineData("two days in Istanbul", "2026-11-09T00:00:00+03:00", "2026-11-11T00:00:00+03:00")]
    [InlineData("one day in Istanbul over the new year", "2026-01-01T00:00:00+03:00", "2026-01-02T00:00:00+03:00")]
    [InlineData("the 23-hour day in New York", "2026-03-08T00:00:00-05:00", "2026-03-09T00:00:00-04:00")]
    [InlineData("the 25-hour day in New York", "2026-11-01T00:00:00-04:00", "2026-11-02T00:00:00-05:00")]
    public async Task MySql_List_IncludesTheFirstMomentAndExcludesTheMomentAfterTheLastDay(string days, string from, string to)
    {
        var start = DateTimeOffset.Parse(from);
        var end = DateTimeOffset.Parse(to);
        var orders = await IssueAtAsync(("just before the start", start - Smallest), ("at the start", start), ("just after the start", start + Smallest),
            ("just before the end", end - Smallest), ("at the end", end), ("just after the end", end + Smallest));

        await using var db = fixture.Create();
        var list = await new InvoiceListService(db).ListAsync(start, end, 1, 25, default);

        var expected = new[] { "just before the end", "just after the start", "at the start" }; // Newest first.
        Assert.True(expected.Select(name => orders[name]).SequenceEqual(list.Invoices.Select(row => row.OrderId)), days);
        Assert.Equal(3, list.Count);
        Assert.Equal(30m, list.Total);

        // The next range starts where this one ends, so an invoice is never in both and never in neither.
        var next = await new InvoiceListService(db).ListAsync(end, end.AddDays(1), 1, 25, default);
        Assert.Equal([orders["just after the end"], orders["at the end"]], next.Invoices.Select(row => row.OrderId));
    }

    [MySqlFact]
    public async Task MySql_Pdf_KeepsThePaidPricesAfterALaterDiscountAndRefund()
    {
        var p = await PurchaseAsync(fixture, discounted: true); // Two units at 100.00 with 15% off: 85.00 each.
        byte[] original;
        await using (var db = fixture.Create())
            original = (await Invoices(db).GetPdfAsync(p.OrderId, default))!.Content;

        await using (var db = fixture.Create())
        {
            // A bigger discount, a new list price and a new name, all after the purchase.
            var product = await db.Products.SingleAsync(row => row.Id == p.Product.Id);
            product.Price = 60m;
            product.Name = "Renamed product";
            db.DiscountProducts.Add(new DiscountProduct { ProductId = product.Id, Discount = new Discount { Name = "Later half price", Rate = .5m,
                StartsAt = DateTime.UtcNow.AddMinutes(-1), EndsAt = DateTime.UtcNow.AddHours(1), CreatedByUserId = p.Manager.Id } });
            await db.SaveChangesAsync();
        }
        await using (var db = fixture.Create())
        {
            var returns = new ReturnService(db, TimeProvider.System);
            var request = await returns.RequestAsync(p.Buyer.Id, p.OrderId, new ReturnRequestInput(p.Product.Id, 1, "Broken"), default);
            var decision = await new ReturnDecisionService(db, TimeProvider.System, returns).ApproveAsync(p.Manager.Id, request.Id, default);
            Assert.Equal(85m, decision.Refunded);
        }

        await using var check = fixture.Create();
        Assert.Equal(original, (await Invoices(check).GetPdfAsync(p.OrderId, default))!.Content);

        // A lost file is rebuilt from the stored purchase, so the refund and the new prices still do not reach it.
        foreach (var file in Directory.GetFiles(storageRoot)) File.Delete(file);
        Assert.NotEmpty((await Invoices(check).GetPdfAsync(p.OrderId, default))!.Content);
        var printed = (await Invoices(check).GetDataAsync(p.OrderId, default))!;
        var line = Assert.Single(printed.Lines);
        Assert.Equal(("Return product", 2, 85m, 170m), (line.ProductName, line.Quantity, line.UnitPrice, line.Total));
        Assert.Equal(170m, printed.Total);
        var issued = await check.Invoices.AsNoTracking().SingleAsync();
        var listed = await new InvoiceListService(check).ListAsync(issued.IssuedAt.AddMinutes(-1), issued.IssuedAt.AddMinutes(1), 1, 25, default);
        Assert.Equal(printed.Total, Assert.Single(listed.Invoices).Total);
    }

    private InvoiceService Invoices(StoreDbContext db) => new(db, new FileInvoiceStorage(storageRoot), TimeProvider.System);
}
