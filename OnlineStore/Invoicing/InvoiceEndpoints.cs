using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;
using OnlineStore.Accounts;
using OnlineStore.Dashboards;
using OnlineStore.Data;
using OnlineStore.Purchasing;

namespace OnlineStore.Invoicing;

public static class InvoiceEndpoints
{
    public static readonly TimeSpan MaximumListRange = TimeSpan.FromDays(366);

    public static void MapInvoiceEndpoints(this WebApplication app)
    {
        app.MapCustomerApi().AddEndpointFilter<PurchaseErrorFilter>().MapGet("/orders/{id:long}/invoice/details",
            async (long id, ClaimsPrincipal user, StoreDbContext db, InvoiceService invoices, CancellationToken ct) =>
            {
                var owner = long.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
                if (!await db.Orders.AnyAsync(order => order.Id == id && order.UserId == owner, ct)) return Results.NotFound();
                var data = await invoices.GetDataAsync(id, ct);
                return data is null ? Results.NotFound() : Results.Ok(data);
            });

        // The owning customer only. Another customer's order answers 404, so order IDs cannot be probed.
        app.MapCustomerApi().AddEndpointFilter<PurchaseErrorFilter>().MapGet("/orders/{id:long}/invoice",
            async (long id, bool? inline, ClaimsPrincipal user, StoreDbContext db, InvoiceService invoices, CancellationToken ct) =>
            {
                var owner = long.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
                if (!await db.Orders.AnyAsync(order => order.Id == id && order.UserId == owner, ct)) return Results.NotFound();
                return Pdf(await invoices.GetPdfAsync(id, ct), inline == true);
            });

        // Sales managers (invoice lists, SCRUM-75) and product managers (delivery department) may read any invoice.
        foreach (var staff in new[] { app.MapSalesManagerApi(), app.MapProductManagerApi() })
        {
            // ?inline=true shows the PDF in the browser (open in a tab, print) instead of saving it (SCRUM-86).
            staff.AddEndpointFilter<PurchaseErrorFilter>().MapGet("/invoices/{orderId:long}",
                async (long orderId, bool? inline, InvoiceService invoices, CancellationToken ct) =>
                    Pdf(await invoices.GetPdfAsync(orderId, ct), inline == true));
        }
    }

    // SCRUM-86: the invoices issued between two dates, for the sales manager's Invoices screen.
    public static void MapInvoiceListEndpoints(this WebApplication app)
    {
        var sales = app.MapSalesManagerApi().AddEndpointFilter<DashboardErrorFilter>();
        sales.MapGet("/invoices", async (DateTimeOffset? from, DateTimeOffset? to, int? page, int? pageSize,
            HttpRequest request, InvoiceListService invoices, CancellationToken ct) =>
        {
            var errors = new Dictionary<string, string[]>();
            if (!IsValidRange(from, to, request.Query["from"].ToString(), request.Query["to"].ToString()))
                errors["dateRange"] = [$"Provide from and to with explicit UTC offsets, from < to, and a range no greater than {MaximumListRange.TotalDays:0} days."];
            var requestedPage = page ?? 1;
            var requestedPageSize = pageSize ?? InvoiceListService.DefaultPageSize;
            if (!IsValidPage(requestedPage, requestedPageSize))
                errors["page"] = [$"page must be 1 to {InvoiceListService.MaximumPage} and pageSize 1 to {InvoiceListService.MaximumPageSize}."];
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            return Results.Ok(await invoices.ListAsync(from!.Value, to!.Value, requestedPage, requestedPageSize, ct));
        })
            .WithName("ListSalesInvoices")
            .WithSummary("List the invoices issued in a date range, one page at a time")
            .Produces<InvoiceListResponse>()
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status503ServiceUnavailable)
            .WithMetadata(PrivateResponseMetadata.Instance);
    }

    // The range is half-open [from, to). Both ends need an explicit offset so the server never guesses a time zone.
    public static bool IsValidRange(DateTimeOffset? from, DateTimeOffset? to, string rawFrom, string rawTo) =>
        from is not null && to is not null && from.Value < to.Value && to.Value - from.Value <= MaximumListRange
        && HasExplicitOffset(rawFrom) && HasExplicitOffset(rawTo);

    public static bool IsValidPage(int page, int pageSize) =>
        page is >= 1 and <= InvoiceListService.MaximumPage && pageSize is >= 1 and <= InvoiceListService.MaximumPageSize;

    private static bool HasExplicitOffset(string value)
    {
        value = value.Trim();
        if (value.EndsWith('Z') || value.EndsWith('z')) return true;

        var offsetStart = value.Length - 6;
        return offsetStart >= 0
            && value[offsetStart] is '+' or '-'
            && char.IsAsciiDigit(value[offsetStart + 1]) && char.IsAsciiDigit(value[offsetStart + 2])
            && value[offsetStart + 3] == ':'
            && char.IsAsciiDigit(value[offsetStart + 4]) && char.IsAsciiDigit(value[offsetStart + 5]);
    }

    public static IResult Pdf(InvoiceFile? file, bool inline = false) =>
        file is null ? Results.NotFound()
        : inline ? new InlinePdfResult(file)
        : Results.File(file.Content, "application/pdf", file.FileName);

    // Content-Disposition: inline keeps the file name, so saving from the browser's viewer still names it INV-....pdf.
    private sealed class InlinePdfResult(InvoiceFile file) : IResult
    {
        public Task ExecuteAsync(HttpContext httpContext)
        {
            var disposition = new ContentDispositionHeaderValue("inline");
            disposition.SetHttpFileName(file.FileName);
            httpContext.Response.Headers.ContentDisposition = disposition.ToString();
            return Results.File(file.Content, "application/pdf").ExecuteAsync(httpContext);
        }
    }
}
