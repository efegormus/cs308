using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Invoicing;
using OnlineStore.Models;

namespace OnlineStore.Tests;

// SCRUM-86: the sales manager's invoice list filtered by a date range (service level, in-memory database).
public class InvoiceListServiceTests
{
    private static readonly DateTime Day1 = new(2026, 11, 9, 0, 0, 0, DateTimeKind.Utc);
    private static readonly DateTimeOffset From = new(Day1);
    private static readonly DateTimeOffset To = new(Day1.AddDays(3));

    private static StoreDbContext NewDb() => new(new DbContextOptionsBuilder<StoreDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    // One paid order with its invoice, issued at the given moment to the named customer.
    private static async Task<Invoice> IssueAsync(StoreDbContext db, DateTime issuedAt, decimal total,
        string customer = "Ada Lovelace")
    {
        var user = new User { Name = customer, Email = $"{Guid.NewGuid():N}@example.com", PasswordHash = "hash",
            TaxId = "TAX-PRIVATE", HomeAddress = "Private address", Role = UserRole.Customer };
        var order = new Order { User = user }.WithCustomerSnapshot(user);
        order.ConfirmPayment(issuedAt);
        order.GrandTotal = total;
        db.Orders.Add(order);
        await db.SaveChangesAsync();
        var invoice = new Invoice
        {
            OrderId = order.Id, Order = order, InvoiceNumber = $"INV-{issuedAt.Year}-{order.Id:D6}",
            CustomerNameSnapshot = customer, TaxIdSnapshot = "TAX-PRIVATE", AddressSnapshot = "Private address",
            ProtectedDocumentKey = $"INV-{order.Id}.pdf", IssuedAt = issuedAt, GrandTotal = total
        };
        db.Invoices.Add(invoice);
        await db.SaveChangesAsync();
        return invoice;
    }

    private static Task<InvoiceListResponse> List(StoreDbContext db, DateTimeOffset? from = null, DateTimeOffset? to = null) =>
        new InvoiceListService(db).ListAsync(from ?? From, to ?? To, default);

    [Fact]
    public async Task ListAsync_ReturnsOnlyInvoicesIssuedInsideTheRange()
    {
        await using var db = NewDb();
        await IssueAsync(db, Day1.AddDays(-1), 10m);
        var inside = await IssueAsync(db, Day1.AddDays(1), 20m);
        await IssueAsync(db, Day1.AddDays(5), 30m);

        var result = await List(db);

        var row = Assert.Single(result.Invoices);
        Assert.Equal(inside.OrderId, row.OrderId);
        Assert.Equal(1, result.Count);
        Assert.Equal(20m, result.Total);
    }

    [Fact]
    public async Task ListAsync_IncludesTheStartAndExcludesTheEnd()
    {
        await using var db = NewDb();
        var atStart = await IssueAsync(db, Day1, 10m);
        var lastTick = await IssueAsync(db, To.UtcDateTime.AddTicks(-1), 20m);
        await IssueAsync(db, To.UtcDateTime, 30m);

        var result = await List(db);

        Assert.Equal(new[] { lastTick.OrderId, atStart.OrderId }, result.Invoices.Select(i => i.OrderId));
        Assert.Equal(30m, result.Total);
    }

    [Fact]
    public async Task ListAsync_ComparesInUtcWhenTheRangeHasAnOffset()
    {
        await using var db = NewDb();
        // 9 Nov 00:00 in Istanbul (+03:00) is 8 Nov 21:00 UTC.
        var istanbulMidnight = new DateTimeOffset(2026, 11, 9, 0, 0, 0, TimeSpan.FromHours(3));
        var lateEvening = await IssueAsync(db, new DateTime(2026, 11, 8, 22, 0, 0, DateTimeKind.Utc), 15m);
        await IssueAsync(db, new DateTime(2026, 11, 8, 20, 0, 0, DateTimeKind.Utc), 99m);

        var result = await List(db, istanbulMidnight, istanbulMidnight.AddDays(1));

        Assert.Equal(lateEvening.OrderId, Assert.Single(result.Invoices).OrderId);
    }

    [Fact]
    public async Task ListAsync_ListsNewestFirstWithCustomerTotalAndPdfLink()
    {
        await using var db = NewDb();
        var older = await IssueAsync(db, Day1.AddHours(9), 120.50m, "Grace Hopper");
        var newer = await IssueAsync(db, Day1.AddDays(2), 75.25m, "Alan Turing");

        var result = await List(db);

        Assert.Equal(new[] { newer.OrderId, older.OrderId }, result.Invoices.Select(i => i.OrderId));
        var row = result.Invoices[1];
        Assert.Equal("Grace Hopper", row.CustomerName);
        Assert.Equal(older.InvoiceNumber, row.InvoiceNumber);
        Assert.Equal(120.50m, row.Total);
        Assert.Equal("TRY", row.CurrencyCode);
        Assert.Equal(new DateTimeOffset(Day1.AddHours(9)), row.IssuedAt);
        Assert.Equal(TimeSpan.Zero, row.IssuedAt.Offset);
        Assert.Equal($"/api/sales/invoices/{older.OrderId}", row.PdfUrl);
        Assert.Equal(195.75m, result.Total);
        Assert.False(result.Truncated);
    }

    [Fact]
    public async Task ListAsync_ReturnsAnEmptyListWhenNothingWasIssued()
    {
        await using var db = NewDb();
        await IssueAsync(db, Day1.AddDays(10), 50m);

        var result = await List(db);

        Assert.Empty(result.Invoices);
        Assert.Equal(0, result.Count);
        Assert.Equal(0m, result.Total);
        Assert.False(result.Truncated);
        Assert.Equal(From, result.From);
        Assert.Equal(To, result.To);
    }

    [Fact]
    public async Task ListAsync_CutsTheListButCountsAndAddsEveryInvoice()
    {
        await using var db = NewDb();
        for (var i = 0; i < InvoiceListService.MaximumInvoices + 2; i++)
            await IssueAsync(db, Day1.AddMinutes(i), 1m);

        var result = await List(db);

        Assert.Equal(InvoiceListService.MaximumInvoices, result.Invoices.Count);
        Assert.Equal(InvoiceListService.MaximumInvoices + 2, result.Count);
        Assert.Equal(InvoiceListService.MaximumInvoices + 2, result.Total);
        Assert.True(result.Truncated);
        Assert.Equal(Day1.AddMinutes(InvoiceListService.MaximumInvoices + 1), result.Invoices[0].IssuedAt.UtcDateTime);
    }

    [Theory]
    [InlineData("2026-11-01T00:00:00Z", "2026-11-08T00:00:00Z", true)]
    [InlineData("2026-11-01T00:00:00+03:00", "2026-11-08T00:00:00+03:00", true)]
    [InlineData("2026-11-01T00:00:00", "2026-11-08T00:00:00Z", false)]
    [InlineData("2026-11-08T00:00:00Z", "2026-11-08T00:00:00Z", false)]
    [InlineData("2026-11-09T00:00:00Z", "2026-11-08T00:00:00Z", false)]
    [InlineData("2025-01-01T00:00:00Z", "2026-11-08T00:00:00Z", false)]
    public void IsValidRange_NeedsOffsetsAnOrderedRangeAndAtMostAYear(string from, string to, bool valid)
    {
        Assert.Equal(valid, InvoiceEndpoints.IsValidRange(DateTimeOffset.Parse(from), DateTimeOffset.Parse(to), from, to));
    }

    [Fact]
    public void IsValidRange_RejectsAMissingEnd()
    {
        Assert.False(InvoiceEndpoints.IsValidRange(From, null, "2026-11-09T00:00:00Z", ""));
        Assert.False(InvoiceEndpoints.IsValidRange(null, To, "", "2026-11-12T00:00:00Z"));
    }
}
