using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;

namespace OnlineStore.Invoicing;

/// <summary>One invoice in the sales manager's list: who it was for, when it was issued and its total.</summary>
public sealed record InvoiceListItem(long OrderId, string InvoiceNumber, DateTimeOffset IssuedAt, string CustomerName,
    decimal Total, string CurrencyCode, string PdfUrl);

/// <summary>
/// One page of the invoices issued in a half-open UTC period, newest first. Count and Total cover every invoice in the
/// period, not only this page; TotalPages is at least 1, so an empty period still has page 1.
/// </summary>
public sealed record InvoiceListResponse(DateTimeOffset From, DateTimeOffset To, string CurrencyCode, int Page,
    int PageSize, int TotalPages, int Count, decimal Total, IReadOnlyList<InvoiceListItem> Invoices);

// Sales managers list the invoices issued between two dates (SCRUM-86). Only the customer name snapshot is read;
// tax ID and address stay on the PDF.
public sealed class InvoiceListService(StoreDbContext db)
{
    public const int DefaultPageSize = 25;
    public const int MaximumPageSize = 100;
    public const int MaximumPage = 10_000;

    public static string PdfUrlFor(long orderId) => $"/api/sales/invoices/{orderId}";

    // A page past the last one answers an empty list with the right count, so the screen can go back.
    public async Task<InvoiceListResponse> ListAsync(DateTimeOffset from, DateTimeOffset to, int page, int pageSize,
        CancellationToken ct)
    {
        var start = from.UtcDateTime;
        var end = to.UtcDateTime;
        var inPeriod = db.Invoices.AsNoTracking().Where(invoice => invoice.IssuedAt >= start && invoice.IssuedAt < end);

        var count = await inPeriod.CountAsync(ct);
        var total = count == 0 ? 0m : await inPeriod.SumAsync(invoice => invoice.GrandTotal, ct);
        var rows = await inPeriod
            .OrderByDescending(invoice => invoice.IssuedAt).ThenByDescending(invoice => invoice.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(invoice => new
            {
                invoice.OrderId, invoice.InvoiceNumber, invoice.IssuedAt, invoice.CustomerNameSnapshot,
                invoice.GrandTotal, invoice.CurrencyCode
            })
            .ToListAsync(ct);

        var invoices = rows.Select(row => new InvoiceListItem(row.OrderId, row.InvoiceNumber,
            new DateTimeOffset(DateTime.SpecifyKind(row.IssuedAt, DateTimeKind.Utc)), row.CustomerNameSnapshot,
            row.GrandTotal, row.CurrencyCode, PdfUrlFor(row.OrderId))).ToList();
        var totalPages = Math.Max(1, (count + pageSize - 1) / pageSize);
        return new InvoiceListResponse(from, to, InvoiceService.Currency, page, pageSize, totalPages, count, total, invoices);
    }
}
