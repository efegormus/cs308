using System.Net;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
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

// SCRUM-232: the product manager's Deliveries screen opens GET /api/product-management/invoices/{orderId}
// (inline to view, attachment to download). These checks run over HTTP without MySQL; InvoiceMySqlTests
// covers issuing the invoice itself.
public sealed class DeliveryInvoiceApiTests : IAsyncLifetime
{
    private const string InvoiceNumber = "INV-2026-000801";
    private readonly string storageRoot = Path.Combine(Path.GetTempPath(), $"delivery-invoice-{Guid.NewGuid():N}");
    private WebApplication app = null!;
    private HttpClient client = null!;
    private long paidOrderId;
    private long unpaidOrderId;

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var databaseName = Guid.NewGuid().ToString();
        builder.Services.AddDbContext<StoreDbContext>(options => options.UseInMemoryDatabase(databaseName));
        var storage = new FileInvoiceStorage(storageRoot);
        builder.Services.AddSingleton<IInvoiceStorage>(storage);
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddScoped<InvoiceService>();
        builder.Services.AddAuthentication("delivery-invoice-test")
            .AddScheme<AuthenticationSchemeOptions, RoleHeaderHandler>("delivery-invoice-test", _ => { });
        builder.Services.AddAuthorization(RolePolicies.Configure);

        app = builder.Build();
        app.UseRouting();
        app.UsePrivateResponseNoStore();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapInvoiceEndpoints();

        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<StoreDbContext>();
            var user = new User { Name = "Ada Customer", Email = "ada@example.com", TaxId = "1234567890",
                HomeAddress = "Ada's address", PasswordHash = "hash", Role = UserRole.Customer };
            var paid = new Order { User = user }.WithCustomerSnapshot(user);
            paid.ConfirmPayment(new DateTime(2026, 12, 10, 9, 0, 0, DateTimeKind.Utc));
            var unpaid = new Order { User = user }.WithCustomerSnapshot(user);
            db.Orders.AddRange(paid, unpaid);
            await db.SaveChangesAsync();
            var key = InvoiceService.DocumentKeyFor(InvoiceNumber);
            var document = "%PDF-1.7 test"u8.ToArray();
            await storage.SaveAsync(key, document, CancellationToken.None);
            db.Invoices.Add(new Invoice
            {
                OrderId = paid.Id, Order = paid, InvoiceNumber = InvoiceNumber,
                CustomerNameSnapshot = "Ada Customer", TaxIdSnapshot = "1234567890", AddressSnapshot = "Ada's address",
                ProtectedDocumentKey = key, PdfSha256 = System.Security.Cryptography.SHA256.HashData(document),
                IssuedAt = new DateTime(2026, 12, 10, 9, 0, 0, DateTimeKind.Utc), GrandTotal = 200m
            });
            await db.SaveChangesAsync();
            paidOrderId = paid.Id;
            unpaidOrderId = unpaid.Id;
        }
        await app.StartAsync();
        client = app.GetTestClient();
    }

    public async Task DisposeAsync()
    {
        client.Dispose();
        await app.DisposeAsync();
        if (Directory.Exists(storageRoot)) Directory.Delete(storageRoot, recursive: true);
    }

    private Task<HttpResponseMessage> GetAsync(string path, string? role)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (role is not null) request.Headers.Add("X-Test-Role", role);
        return client.SendAsync(request);
    }

    [Theory]
    [InlineData(false, "attachment")]
    [InlineData(true, "inline")]
    public async Task AProductManagerGetsTheOrdersInvoiceToViewOrDownload(bool inline, string disposition)
    {
        var path = $"/api/product-management/invoices/{paidOrderId}" + (inline ? "?inline=true" : "");

        using var response = await GetAsync(path, RolePolicies.ProductManager);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/pdf", response.Content.Headers.ContentType!.MediaType);
        Assert.Equal("no-store", response.Headers.CacheControl!.ToString());
        var header = response.Content.Headers.ContentDisposition!;
        Assert.Equal(disposition, header.DispositionType);
        Assert.Equal($"{InvoiceNumber}.pdf", header.FileNameStar ?? header.FileName!.Trim('"'));
        Assert.StartsWith("%PDF", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task OnlyProductManagersCanUseTheDeliveryInvoiceAddress()
    {
        var path = $"/api/product-management/invoices/{paidOrderId}?inline=true";

        using var anonymous = await GetAsync(path, role: null);
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        foreach (var role in new[] { RolePolicies.Customer, RolePolicies.SalesManager, RolePolicies.SupportAgent })
        {
            using var forbidden = await GetAsync(path, role);
            Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
            Assert.NotEqual("application/pdf", forbidden.Content.Headers.ContentType?.MediaType);
        }
    }

    [Fact]
    public async Task AnUnpaidOrMissingOrderHasNoInvoiceYet()
    {
        using var unpaid = await GetAsync($"/api/product-management/invoices/{unpaidOrderId}", RolePolicies.ProductManager);
        using var missing = await GetAsync($"/api/product-management/invoices/{paidOrderId + 1000}", RolePolicies.ProductManager);

        Assert.Equal(HttpStatusCode.NotFound, unpaid.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal("no-store", missing.Headers.CacheControl!.ToString());
    }

    private sealed class RoleHeaderHandler(IOptionsMonitor<AuthenticationSchemeOptions> options,
        ILoggerFactory logger, UrlEncoder encoder) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue("X-Test-Role", out var role))
                return Task.FromResult(AuthenticateResult.NoResult());
            var identity = new ClaimsIdentity([new Claim(ClaimTypes.Role, role.ToString()), new Claim(ClaimTypes.NameIdentifier, "1")],
                "delivery-invoice-test");
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), "delivery-invoice-test")));
        }
    }
}
