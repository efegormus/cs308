using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using MySqlConnector;
using System.Globalization;
using OnlineStore.Data;
using OnlineStore.Models;

namespace OnlineStore.Invoicing;

public sealed record InvoiceFile(string FileName, byte[] Content);

// Issues exactly one invoice per paid order and serves its PDF. Safe to call again after any failure.
public sealed class InvoiceService(StoreDbContext db, IInvoiceStorage storage, TimeProvider clock)
{
    public const string Currency = "TRY";

    // Preserve old files while upgrading downloaded PDFs to the customer-facing layout.
    public static string DocumentKeyFor(string invoiceNumber) => $"{invoiceNumber}-NO-ORDER-V1.pdf";

    private async Task<string> NextNumberAsync(int year, CancellationToken ct)
    {
        var prefix = $"INV-{year}-";
        var last = await db.Invoices.Where(i => i.InvoiceNumber.StartsWith(prefix))
            .OrderByDescending(i => i.InvoiceNumber.Length).ThenByDescending(i => i.InvoiceNumber)
            .Select(i => i.InvoiceNumber).FirstOrDefaultAsync(ct);
        long previous = 0;
        if (last is not null && (!long.TryParse(last[prefix.Length..], NumberStyles.None,
                CultureInfo.InvariantCulture, out previous) || previous < 1))
            throw new InvalidOperationException("The invoice series needs reconciliation.");
        return prefix + checked(previous + 1).ToString("D6", CultureInfo.InvariantCulture);
    }

    // Returns false when the order does not exist or is not paid. Never touches stock, payment or order status.
    public async Task<bool> EnsureAsync(long orderId, CancellationToken ct)
    {
        var order = await LoadAsync(orderId, ct);
        if (order is null || order.PaymentStatus is not (PaymentStatus.Confirmed or PaymentStatus.Refunded) || order.PurchasedAt is null)
            return false;

        var invoice = order.Invoice;
        if (invoice is null)
        {
            // Serialize number selection through the successful invoice insert/commit.
            // A concurrent issuer may have completed this order while we waited.
            await using var numberLock = await InvoiceNumberLock.AcquireAsync(db, ct);
            invoice = await db.Invoices.SingleOrDefaultAsync(i => i.OrderId == order.Id, ct);
            if (invoice is null)
            {
                var number = await NextNumberAsync(order.PurchasedAt.Value.Year, ct);
                var instant = clock.GetUtcNow().UtcDateTime;
                invoice = new Invoice
                {
                    OrderId = order.Id, InvoiceNumber = number,
                    CustomerNameSnapshot = order.CustomerNameSnapshot ?? "",
                    TaxIdSnapshot = order.TaxIdSnapshot ?? "",
                    AddressSnapshot = order.AddressSnapshot ?? "",
                    IssuedAt = instant.AddTicks(-(instant.Ticks % 10)),
                    Subtotal = order.Subtotal, DiscountTotal = order.DiscountTotal,
                    ShippingTotal = order.ShippingTotal, GrandTotal = order.GrandTotal,
                    ProtectedDocumentKey = DocumentKeyFor(number)
                };
                var document = InvoiceDocument.Render(DataFor(order, invoice));
                invoice.PdfSha256 = SHA256.HashData(document);
                await storage.SaveAsync(invoice.ProtectedDocumentKey!, document, ct);
                db.Invoices.Add(invoice);
                try
                {
                    await db.SaveChangesAsync(ct);
                }
                catch (DbUpdateException error) when (error.InnerException is MySqlException { Number: 1062 })
                {
                    // A concurrent request issued the invoice first (unique OrderId/InvoiceNumber). Use that one.
                    db.ChangeTracker.Clear();
                    order = await LoadAsync(orderId, ct);
                    invoice = order?.Invoice ?? throw new InvalidOperationException("The invoice could not be issued.");
                }
                catch
                {
                    db.Entry(invoice).State = EntityState.Detached;
                    throw;
                }
            }
        }

        // The PDF is rebuilt from the stored snapshots, so a retry always produces the same document.
        var key = DocumentKeyFor(invoice.InvoiceNumber);
        if (invoice.ProtectedDocumentKey == key && await storage.ReadAsync(key, ct) is { } existing
            && MatchesDocument(invoice, existing)) return true;
        var repaired = InvoiceDocument.Render(DataFor(order!, invoice));
        await storage.SaveAsync(key, repaired, ct);
        invoice.PdfSha256 = SHA256.HashData(repaired);
        invoice.ProtectedDocumentKey = key;
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<InvoiceData?> GetDataAsync(long orderId, CancellationToken ct)
    {
        if (!await EnsureAsync(orderId, ct)) return null;
        var order = await LoadAsync(orderId, ct);
        return DataFor(order!, order!.Invoice!);
    }

    // Callers check who may read the order before calling this.
    public async Task<InvoiceFile?> GetPdfAsync(long orderId, CancellationToken ct)
    {
        if (!await EnsureAsync(orderId, ct)) return null;
        var invoice = await db.Invoices.AsNoTracking().SingleAsync(invoice => invoice.OrderId == orderId, ct);
        var content = await storage.ReadAsync(invoice.ProtectedDocumentKey!, ct)
            ?? throw new InvalidOperationException("The invoice document is missing.");
        // Storage can change between checking the invoice and reading the bytes for delivery.
        if (!MatchesDocument(invoice, content))
            throw new InvalidOperationException("The invoice document changed during retrieval.");
        return new InvoiceFile($"{invoice.InvoiceNumber}.pdf", content);
    }

    private static bool MatchesDocument(Invoice invoice, byte[] content) =>
        content.Length != 0 && SHA256.HashData(content).AsSpan().SequenceEqual(invoice.PdfSha256);

    public static InvoiceData DataFor(Order order, Invoice invoice) => new(
        invoice.InvoiceNumber, order.Id, order.PurchasedAt!.Value, invoice.IssuedAt,
        invoice.CustomerNameSnapshot, invoice.TaxIdSnapshot, invoice.AddressSnapshot, Currency,
        order.OrderItems.OrderBy(line => line.ProductId)
            .Select(line => new InvoiceLine(line.ProductName, line.Quantity, line.UnitPrice)).ToList());

    private Task<Order?> LoadAsync(long orderId, CancellationToken ct) =>
        db.Orders.Include(order => order.OrderItems).Include(order => order.Invoice)
            .SingleOrDefaultAsync(order => order.Id == orderId, ct);
}
