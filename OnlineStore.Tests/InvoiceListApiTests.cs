using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OnlineStore.Accounts;
using OnlineStore.Data;
using OnlineStore.Invoicing;
using OnlineStore.Models;

namespace OnlineStore.Tests;

// SCRUM-86: GET /api/sales/invoices?from=&to= over HTTP (role guard, validation, response shape).
public class InvoiceListApiTests
{
    private const string Week = "/api/sales/invoices?from=2026-11-09T00:00:00Z&to=2026-11-16T00:00:00Z";

    [Fact]
    public async Task OnlySalesManagersCanListInvoices()
    {
        await using var server = await TestServer.CreateAsync();

        using var anonymous = await server.Client.GetAsync(Week);
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        foreach (var role in new[] { RolePolicies.Customer, RolePolicies.ProductManager, RolePolicies.SupportAgent })
        {
            using var forbidden = await server.GetAsync(Week, role);
            Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
        }
        using var allowed = await server.GetAsync(Week, RolePolicies.SalesManager);
        Assert.Equal(HttpStatusCode.OK, allowed.StatusCode);
        Assert.Equal("no-store", allowed.Headers.CacheControl!.ToString());
    }

    [Theory]
    [InlineData("/api/sales/invoices")]
    [InlineData("/api/sales/invoices?from=2026-11-09T00:00:00Z")]
    [InlineData("/api/sales/invoices?from=2026-11-09&to=2026-11-16")]
    [InlineData("/api/sales/invoices?from=2026-11-16T00:00:00Z&to=2026-11-09T00:00:00Z")]
    [InlineData("/api/sales/invoices?from=2024-11-09T00:00:00Z&to=2026-11-16T00:00:00Z")]
    [InlineData("/api/sales/invoices?from=yesterday&to=today")]
    [InlineData(Week + "&page=0")]
    [InlineData(Week + "&pageSize=101")]
    [InlineData(Week + "&page=abc")]
    public async Task ABadRangeAnswers400(string path)
    {
        await using var server = await TestServer.CreateAsync();

        using var response = await server.GetAsync(path, RolePolicies.SalesManager);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task TheListHasTheCustomerButNoTaxIdOrAddress()
    {
        await using var server = await TestServer.CreateAsync(seedInvoice: true);

        using var response = await server.GetAsync(Week, RolePolicies.SalesManager);
        var body = await response.Content.ReadAsStringAsync();
        var list = (await response.Content.ReadFromJsonAsync<InvoiceListResponse>())!;

        var invoice = Assert.Single(list.Invoices);
        Assert.Equal("Ada Customer", invoice.CustomerName);
        Assert.Equal("INV-2026-000001", invoice.InvoiceNumber);
        Assert.Equal(200m, invoice.Total);
        Assert.Equal($"/api/sales/invoices/{invoice.OrderId}", invoice.PdfUrl);
        Assert.Equal(1, list.Count);
        Assert.Equal(1, list.Page);
        Assert.Equal(InvoiceListService.DefaultPageSize, list.PageSize);
        Assert.Equal(1, list.TotalPages);
        Assert.DoesNotContain("PRIVATE", body);
    }

    [Fact]
    public async Task TheRequestedPageAndPageSizeAreUsed()
    {
        await using var server = await TestServer.CreateAsync(seedInvoice: true);

        using var response = await server.GetAsync(Week + "&page=2&pageSize=1", RolePolicies.SalesManager);
        var list = (await response.Content.ReadFromJsonAsync<InvoiceListResponse>())!;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(2, list.Page);
        Assert.Equal(1, list.PageSize);
        Assert.Empty(list.Invoices);
        Assert.Equal(1, list.Count);
    }

    [Theory]
    [InlineData(false, "attachment")]
    [InlineData(true, "inline")]
    public async Task ThePdfIsSavedByDefaultAndShownInlineOnRequest(bool inline, string disposition)
    {
        var context = new DefaultHttpContext
        {
            RequestServices = new ServiceCollection().AddLogging().BuildServiceProvider(),
            Response = { Body = new MemoryStream() }
        };

        await InvoiceEndpoints.Pdf(new InvoiceFile("INV-2026-000001.pdf", [1, 2, 3]), inline).ExecuteAsync(context);

        Assert.Equal("application/pdf", context.Response.ContentType);
        var header = context.Response.Headers.ContentDisposition.ToString();
        Assert.StartsWith(disposition, header);
        Assert.Contains("INV-2026-000001.pdf", header);
        Assert.Equal(3, context.Response.Body.Length);
    }

    [Fact]
    public async Task AMissingInvoiceAnswers404()
    {
        var context = new DefaultHttpContext { RequestServices = new ServiceCollection().AddLogging().BuildServiceProvider() };

        await InvoiceEndpoints.Pdf(null, inline: true).ExecuteAsync(context);

        Assert.Equal(StatusCodes.Status404NotFound, context.Response.StatusCode);
    }

    private sealed class TestServer : IAsyncDisposable
    {
        private TestServer(WebApplication app) { App = app; Client = app.GetTestClient(); }

        public WebApplication App { get; }
        public HttpClient Client { get; }

        public static async Task<TestServer> CreateAsync(bool seedInvoice = false)
        {
            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseTestServer();
            var databaseName = Guid.NewGuid().ToString();
            builder.Services.AddDbContext<StoreDbContext>(options => options.UseInMemoryDatabase(databaseName));
            builder.Services.AddScoped<InvoiceListService>();
            builder.Services.AddAuthentication("invoice-test")
                .AddScheme<AuthenticationSchemeOptions, RoleHeaderHandler>("invoice-test", _ => { });
            builder.Services.AddAuthorization(RolePolicies.Configure);

            var app = builder.Build();
            app.UseRouting();
            app.UsePrivateResponseNoStore();
            app.UseAuthentication();
            app.UseAuthorization();
            app.MapInvoiceListEndpoints();
            if (seedInvoice)
            {
                await using var scope = app.Services.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<StoreDbContext>();
                var user = new User { Name = "Ada Customer", Email = "ada@example.com", TaxId = "PRIVATE",
                    HomeAddress = "PRIVATE", PasswordHash = "hash", Role = UserRole.Customer };
                var order = new Order { User = user }.WithCustomerSnapshot(user);
                order.ConfirmPayment(new DateTime(2026, 11, 10, 9, 0, 0, DateTimeKind.Utc));
                db.Orders.Add(order);
                await db.SaveChangesAsync();
                db.Invoices.Add(new Invoice
                {
                    OrderId = order.Id, Order = order, InvoiceNumber = "INV-2026-000001",
                    CustomerNameSnapshot = "Ada Customer", TaxIdSnapshot = "PRIVATE", AddressSnapshot = "PRIVATE",
                    ProtectedDocumentKey = "invoice.pdf", IssuedAt = new DateTime(2026, 11, 10, 9, 0, 0, DateTimeKind.Utc),
                    GrandTotal = 200m
                });
                await db.SaveChangesAsync();
            }
            await app.StartAsync();
            return new TestServer(app);
        }

        public Task<HttpResponseMessage> GetAsync(string path, string role)
        {
            var request = new HttpRequestMessage(HttpMethod.Get, path);
            request.Headers.Add("X-Test-Role", role);
            return Client.SendAsync(request);
        }

        public async ValueTask DisposeAsync()
        {
            Client.Dispose();
            await App.DisposeAsync();
        }
    }

    private sealed class RoleHeaderHandler(IOptionsMonitor<AuthenticationSchemeOptions> options,
        ILoggerFactory logger, UrlEncoder encoder) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue("X-Test-Role", out var role))
                return Task.FromResult(AuthenticateResult.NoResult());
            var identity = new ClaimsIdentity([new Claim(ClaimTypes.Role, role.ToString()), new Claim(ClaimTypes.NameIdentifier, "1")],
                "invoice-test");
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), "invoice-test")));
        }
    }
}
