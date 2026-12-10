using System.Globalization;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace OnlineStore.Invoicing;

public sealed record InvoiceLine(string ProductName, int Quantity, decimal UnitPrice)
{
    public decimal Total => UnitPrice * Quantity;
}

// Everything printed on an invoice. Built only from purchase-time snapshots, never from current products or profiles.
public sealed record InvoiceData(string InvoiceNumber, long OrderId, DateTime PurchasedAt, DateTime IssuedAt,
    string CustomerName, string TaxId, string Address, string Currency, IReadOnlyList<InvoiceLine> Lines)
{
    public decimal Total => Lines.Sum(line => line.Total);
}

public static class InvoiceDocument
{
    private static readonly CultureInfo Format = CultureInfo.InvariantCulture;

    // SCRUM-213: the invoice follows the same money and date rules as the site (frontend/src/lib/admin-format.js):
    // "₺1.050,00" and "07.12.2026 21:03", with the time in the shop's local time (Turkey, UTC+3, no daylight saving
    // since 2016), the same time the invoice on the page shows. Dates are stored in UTC.
    private static readonly CultureInfo Turkish = CultureInfo.GetCultureInfo("tr-TR");
    private static readonly TimeZoneInfo ShopTime = FindShopTime();

    private static TimeZoneInfo FindShopTime()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById("Europe/Istanbul"); }
        catch (Exception e) when (e is TimeZoneNotFoundException or InvalidTimeZoneException)
        {
            // A container without tzdata: fall back to the fixed offset, which is correct for every date since 2016.
            return TimeZoneInfo.CreateCustomTimeZone("Europe/Istanbul", TimeSpan.FromHours(3), "Turkey", "Turkey");
        }
    }

    // QuestPDF's free Community license covers this course project.
    static InvoiceDocument() => QuestPDF.Settings.License = LicenseType.Community;

    public static byte[] Render(InvoiceData data)
    {
        if (data.Lines.Count == 0) throw new ArgumentException("An invoice needs at least one line.", nameof(data));
        return Document.Create(container => container.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.Margin(40);
            page.DefaultTextStyle(text => text.FontSize(10));

            page.Header().Row(row =>
            {
                row.RelativeItem().Column(column =>
                {
                    column.Item().Text("Siesta").FontSize(20).Bold();
                });
                row.RelativeItem().AlignRight().Column(column =>
                {
                    column.Item().Text("INVOICE").FontSize(20).Bold();
                    column.Item().Text($"Invoice no: {data.InvoiceNumber}");
                    column.Item().Text($"Order no: {data.OrderId}");
                    column.Item().Text($"Purchase date: {Date(data.PurchasedAt)}");
                    column.Item().Text($"Issued: {Date(data.IssuedAt)}");
                });
            });

            page.Content().PaddingVertical(20).Column(column =>
            {
                column.Spacing(16);
                column.Item().Column(customer =>
                {
                    customer.Item().Text("Bill to").Bold();
                    customer.Item().Text(data.CustomerName);
                    customer.Item().Text($"Tax ID: {data.TaxId}");
                    customer.Item().Text(data.Address);
                });

                column.Item().Table(table =>
                {
                    table.ColumnsDefinition(columns =>
                    {
                        columns.RelativeColumn(5);
                        columns.RelativeColumn(1);
                        columns.RelativeColumn(2);
                        columns.RelativeColumn(2);
                    });
                    table.Header(header =>
                    {
                        header.Cell().Element(HeaderCell).Text("Product");
                        header.Cell().Element(HeaderCell).AlignRight().Text("Qty");
                        header.Cell().Element(HeaderCell).AlignRight().Text("Unit price");
                        header.Cell().Element(HeaderCell).AlignRight().Text("Total");
                    });
                    foreach (var line in data.Lines)
                    {
                        table.Cell().Element(BodyCell).Text(line.ProductName);
                        table.Cell().Element(BodyCell).AlignRight().Text(line.Quantity.ToString(Format));
                        table.Cell().Element(BodyCell).AlignRight().Text(Money(line.UnitPrice, data.Currency));
                        table.Cell().Element(BodyCell).AlignRight().Text(Money(line.Total, data.Currency));
                    }
                });

                column.Item().AlignRight().Text($"Total: {Money(data.Total, data.Currency)}").FontSize(14).Bold();
            });

            page.Footer().AlignCenter().Text("Prices are the amounts paid at purchase time, including any discount.")
                .FontSize(8).FontColor(Colors.Grey.Darken1);
        })).GeneratePdf();
    }

    // "₺1.050,00" for TRY, the same as the site; any other currency keeps its code in front ("USD 1.050,00").
    public static string Money(decimal amount, string currency) =>
        $"{(currency == "TRY" ? "₺" : currency + " ")}{amount.ToString("N2", Turkish)}";

    // "07.12.2026 21:03" in the shop's local time. A stored UTC value (Kind Utc or Unspecified) is converted.
    public static string Date(DateTime value)
    {
        var utc = value.Kind == DateTimeKind.Local ? value.ToUniversalTime() : DateTime.SpecifyKind(value, DateTimeKind.Utc);
        return TimeZoneInfo.ConvertTimeFromUtc(utc, ShopTime).ToString("dd.MM.yyyy HH:mm", Format);
    }

    private static IContainer HeaderCell(IContainer cell) =>
        cell.BorderBottom(1).BorderColor(Colors.Grey.Darken1).PaddingVertical(4).DefaultTextStyle(text => text.Bold());

    private static IContainer BodyCell(IContainer cell) =>
        cell.BorderBottom(1).BorderColor(Colors.Grey.Lighten2).PaddingVertical(4);
}
