using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using OnlineStore.Accounts;
using OnlineStore.Data;
using OnlineStore.Invoicing;
using OnlineStore.Models;
using OnlineStore.Purchasing;

namespace OnlineStore.Tests;

// SCRUM-74 against real MySQL: the checkout issues the invoice and only the right people can download it.
[Collection("MySql")]
public class InvoiceMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>, IDisposable
{
    private const string Password = "Invoice test passphrase!";
    private readonly string storageRoot = Path.Combine(Path.GetTempPath(), $"invoices-{Guid.NewGuid():N}");

    public void Dispose()
    {
        if (Directory.Exists(storageRoot)) Directory.Delete(storageRoot, recursive: true);
    }

    private async Task<(User Buyer, User Other, User Product, User Sales)> SeedAsync()
    {
        await fixture.ResetAsync();
        await using var db = fixture.Create();
        User NewUser(string email, UserRole role = UserRole.Customer)
        {
            var user = new User { Name = "Invoice buyer", Email = email, TaxId = "TAX-ORIGINAL",
                HomeAddress = "Original address", PasswordHash = "", Role = role };
            user.PasswordHash = new Microsoft.AspNetCore.Identity.PasswordHasher<User>().HashPassword(user, Password);
            return user;
        }
        var users = (Buyer: NewUser("invoice@example.com"), Other: NewUser("other-invoice@example.com"),
            Product: NewUser("pm-invoice@example.com", UserRole.ProductManager),
            Sales: NewUser("sm-invoice@example.com", UserRole.SalesManager));
        var product = new Product { Sku = "INVOICE", Name = "Invoice phone", Price = 100, StockQuantity = 5,
            Category = new Category { Name = "Invoice category" } };
        CatalogFixture.CompleteDetails(product);
        db.Users.AddRange(users.Buyer, users.Other, users.Product, users.Sales);
        db.Products.Add(product);
        await db.SaveChangesAsync();
        db.Carts.Add(new Cart { UserId = users.Buyer.Id, Items = [new CartItem { ProductId = product.Id, Quantity = 2 }] });
        await db.SaveChangesAsync();
        return users;
    }

    [MySqlFact]
    public async Task MySql_Checkout_IssuesInvoiceThatOnlyOwnerAndManagersCanDownload()
    {
        var users = await SeedAsync();
        using var app = new InvoiceApplication(fixture, storageRoot);
        using var anonymous = app.CreateClient();
        using var buyer = app.CreateClient();
        using var other = app.CreateClient();
        using var productManager = app.CreateClient();
        using var salesManager = app.CreateClient();
        await Login(buyer, users.Buyer.Email); await Login(other, users.Other.Email);
        await Login(productManager, users.Product.Email); await Login(salesManager, users.Sales.Email);

        var quote = (await buyer.GetFromJsonAsync<CheckoutQuote>("/api/customer/checkout"))!;
        var card = new MockCard { Number = "4242424242424242", ExpiryMonth = 12, ExpiryYear = DateTime.UtcNow.Year + 1, SecurityCode = "123" };
        var request = new CheckoutRequest(quote.CartId, Guid.NewGuid().ToString("D"), quote.QuoteToken, card);
        var purchased = await Post(buyer, "/api/customer/checkout", request);
        Assert.Equal(HttpStatusCode.Created, purchased.StatusCode);
        var receipt = (await purchased.Content.ReadFromJsonAsync<PurchaseReceipt>())!;
        Assert.Equal("Ready", receipt.InvoiceStatus);
        Assert.Equal($"/api/customer/orders/{receipt.OrderId}/invoice", receipt.InvoiceUrl);

        // A retry of the same checkout returns the same order and does not issue a second invoice.
        var replay = (await (await Post(buyer, "/api/customer/checkout", request)).Content.ReadFromJsonAsync<PurchaseReceipt>())!;
        Assert.Equal(receipt.OrderId, replay.OrderId);
        Assert.Equal("Ready", replay.InvoiceStatus);

        var download = await buyer.GetAsync(receipt.InvoiceUrl);
        Assert.Equal(HttpStatusCode.OK, download.StatusCode);
        Assert.Equal("application/pdf", download.Content.Headers.ContentType!.MediaType);
        Assert.Equal("no-store", download.Headers.CacheControl!.ToString());
        Assert.StartsWith("%PDF", System.Text.Encoding.ASCII.GetString(await download.Content.ReadAsByteArrayAsync(), 0, 4));

        var inlinePath = receipt.InvoiceUrl + "?inline=true";
        var preview = await buyer.GetAsync(inlinePath);
        Assert.Equal(HttpStatusCode.OK, preview.StatusCode);
        Assert.Equal("inline", preview.Content.Headers.ContentDisposition!.DispositionType);
        Assert.Equal("attachment", download.Content.Headers.ContentDisposition!.DispositionType);
        Assert.Equal("application/pdf", preview.Content.Headers.ContentType!.MediaType);
        Assert.Equal("no-store", preview.Headers.CacheControl!.ToString());
        Assert.Equal(await download.Content.ReadAsByteArrayAsync(), await preview.Content.ReadAsByteArrayAsync());
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(inlinePath)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(inlinePath)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await productManager.GetAsync(inlinePath)).StatusCode);

        var detailPath = $"/api/customer/orders/{receipt.OrderId}/invoice/details";
        var onScreen = await buyer.GetAsync(detailPath);
        Assert.Equal(HttpStatusCode.OK, onScreen.StatusCode);
        Assert.Equal("no-store", onScreen.Headers.CacheControl!.ToString());
        var invoiceData = (await onScreen.Content.ReadFromJsonAsync<InvoiceData>())!;
        Assert.Equal(receipt.OrderId, invoiceData.OrderId); Assert.Equal(receipt.Total, invoiceData.Total);
        Assert.Equal("Original address", invoiceData.Address); Assert.NotEmpty(invoiceData.InvoiceNumber);
        Assert.Equal(HttpStatusCode.Unauthorized,(await anonymous.GetAsync(detailPath)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await other.GetAsync(detailPath)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,(await productManager.GetAsync(detailPath)).StatusCode);
        Assert.DoesNotContain("unitCost",await onScreen.Content.ReadAsStringAsync(),StringComparison.OrdinalIgnoreCase);

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(receipt.InvoiceUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(receipt.InvoiceUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await productManager.GetAsync(receipt.InvoiceUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await productManager.GetAsync($"/api/product-management/invoices/{receipt.OrderId}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await salesManager.GetAsync($"/api/sales/invoices/{receipt.OrderId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await buyer.GetAsync($"/api/sales/invoices/{receipt.OrderId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await salesManager.GetAsync($"/api/product-management/invoices/{receipt.OrderId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await salesManager.GetAsync($"/api/sales/invoices/{receipt.OrderId + 1000}")).StatusCode);

        // The invoice keeps the purchase-time snapshot after the customer edits the profile.
        await using (var changes = fixture.Create())
        {
            var buyerRow = await changes.Users.FindAsync(users.Buyer.Id);
            buyerRow!.HomeAddress = "New address";
            await changes.SaveChangesAsync();
        }
        await using var check = fixture.Create();
        var invoice = await check.Invoices.SingleAsync();
        Assert.Equal("Original address", invoice.AddressSnapshot);
        Assert.Equal($"INV-{DateTime.UtcNow.Year}-000001", invoice.InvoiceNumber);
        Assert.True(File.Exists(Path.Combine(storageRoot, invoice.ProtectedDocumentKey!)));
        Assert.Equal("Original address", (await buyer.GetFromJsonAsync<InvoiceData>(detailPath))!.Address);
    }

    [MySqlFact]
    public async Task MySql_ConcurrentRequests_IssueExactlyOneInvoice()
    {
        var users = await SeedAsync();
        long orderId;
        await using (var setup = fixture.Create())
        {
            var product = await setup.Products.SingleAsync();
            var order = new Order { UserId = users.Buyer.Id, CustomerNameSnapshot = "Buyer", TaxIdSnapshot = "TAX",
                EmailSnapshot = "invoice@example.com", AddressSnapshot = "Address" };
            order.OrderItems.Add(OrderItem.Snapshot(product, 1));
            order.ConfirmPayment(DateTime.UtcNow);
            setup.Orders.Add(order);
            await setup.SaveChangesAsync();
            orderId = order.Id;
        }

        var storage = new FileInvoiceStorage(storageRoot);
        var results = await Task.WhenAll(Enumerable.Range(0, 5).Select(async _ =>
        {
            await using var db = fixture.Create();
            return await new InvoiceService(db, storage, TimeProvider.System).EnsureAsync(orderId, default);
        }));

        Assert.All(results, Assert.True);
        await using var check = fixture.Create();
        var invoice = await check.Invoices.SingleAsync();
        Assert.NotNull(invoice.ProtectedDocumentKey);
    }

    private static Order NumberingOrder(User buyer, Product product, DateTime? purchasedAt = null)
    {
        var order = new Order { UserId = buyer.Id }.WithCustomerSnapshot(buyer);
        order.OrderItems.Add(OrderItem.Snapshot(product, 1));
        order.ConfirmPayment(purchasedAt ?? DateTime.UtcNow);
        return order;
    }

    [MySqlFact]
    public async Task MySql_RolledBackOrderId_DoesNotCreateAnInvoiceNumberGap()
    {
        var users = await SeedAsync();
        long firstId, rolledBackId, secondId;
        var storage = new FileInvoiceStorage(storageRoot);
        await using (var db = fixture.Create())
        {
            var first = NumberingOrder(users.Buyer, await db.Products.SingleAsync());
            db.Orders.Add(first); await db.SaveChangesAsync(); firstId = first.Id;
            Assert.True(await new InvoiceService(db, storage, TimeProvider.System).EnsureAsync(firstId, default));
        }
        await using (var db = fixture.Create())
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            var failed = NumberingOrder(users.Buyer, await db.Products.SingleAsync());
            db.Orders.Add(failed); await db.SaveChangesAsync(); rolledBackId = failed.Id;
            await transaction.RollbackAsync();
        }
        await using (var db = fixture.Create())
        {
            var second = NumberingOrder(users.Buyer, await db.Products.SingleAsync());
            db.Orders.Add(second); await db.SaveChangesAsync(); secondId = second.Id;
            Assert.True(await new InvoiceService(db, storage, TimeProvider.System).EnsureAsync(secondId, default));
        }
        Assert.True(rolledBackId > firstId && secondId > rolledBackId);
        await using var check = fixture.Create();
        Assert.False(await check.Orders.AnyAsync(o => o.Id == rolledBackId));
        Assert.Equal(new[] { $"INV-{DateTime.UtcNow.Year}-000001", $"INV-{DateTime.UtcNow.Year}-000002" },
            await check.Invoices.OrderBy(i => i.InvoiceNumber).Select(i => i.InvoiceNumber).ToArrayAsync());
    }

    [MySqlFact]
    public async Task MySql_FailedPdfThenConcurrentDifferentOrders_KeepACommittedConsecutiveSeries()
    {
        var users = await SeedAsync();
        long[] ids;
        await using (var db = fixture.Create())
        {
            var product = await db.Products.SingleAsync();
            var orders = Enumerable.Range(0, 5).Select(_ => NumberingOrder(users.Buyer, product)).ToArray();
            db.Orders.AddRange(orders); await db.SaveChangesAsync(); ids = orders.Select(o => o.Id).ToArray();
        }
        var storage = new FileInvoiceStorage(storageRoot);
        await using (var failed = fixture.Create())
        {
            await Assert.ThrowsAsync<IOException>(() => new InvoiceService(failed, new UnavailableStorage(), TimeProvider.System)
                .EnsureAsync(ids[0], default));
        }
        var results = await Task.WhenAll(ids.Select(async id =>
        {
            await using var db = fixture.Create();
            return await new InvoiceService(db, storage, TimeProvider.System).EnsureAsync(id, default);
        }));
        Assert.All(results, Assert.True);
        await using var check = fixture.Create();
        var before = await check.Invoices.AsNoTracking().OrderBy(i => i.InvoiceNumber).ToListAsync();
        Assert.Equal(Enumerable.Range(1, 5).Select(n => $"INV-{DateTime.UtcNow.Year}-{n:D6}"), before.Select(i => i.InvoiceNumber));
        Assert.Equal(5, before.Select(i => i.OrderId).Distinct().Count());
        foreach (var invoice in before)
        {
            var bytes = await storage.ReadAsync(invoice.ProtectedDocumentKey!, default);
            Assert.Equal(invoice.PdfSha256, System.Security.Cryptography.SHA256.HashData(bytes!));
            Assert.True(await new InvoiceService(check, storage, TimeProvider.System).EnsureAsync(invoice.OrderId, default));
            Assert.Equal(bytes, await storage.ReadAsync(invoice.ProtectedDocumentKey!, default));
        }
        Assert.Equal(5, await check.Invoices.CountAsync());
    }

    [MySqlFact]
    public async Task MySql_LegacyInvoiceIsUnchanged_AndEachPurchaseYearHasItsOwnSeries()
    {
        var users = await SeedAsync();
        var storage = new FileInvoiceStorage(storageRoot);
        await using var db = fixture.Create();
        var product = await db.Products.SingleAsync();
        var year = DateTime.UtcNow.Year;
        var old = NumberingOrder(users.Buyer, product);
        db.Orders.Add(old); await db.SaveChangesAsync();
        var service = new InvoiceService(db, storage, TimeProvider.System);
        Assert.True(await service.EnsureAsync(old.Id, default));
        var legacy = await db.Invoices.SingleAsync();
        legacy.InvoiceNumber = $"INV-{year}-000064";
        legacy.ProtectedDocumentKey = InvoiceService.DocumentKeyFor(legacy.InvoiceNumber);
        var bytes = InvoiceDocument.Render(InvoiceService.DataFor(old, legacy));
        legacy.PdfSha256 = System.Security.Cryptography.SHA256.HashData(bytes);
        await storage.SaveAsync(legacy.ProtectedDocumentKey, bytes, default); await db.SaveChangesAsync();
        var newer = NumberingOrder(users.Buyer, product);
        var priorYear = NumberingOrder(users.Buyer, product, new DateTime(year - 1, 12, 1, 10, 0, 0, DateTimeKind.Utc));
        db.Orders.AddRange(newer, priorYear); await db.SaveChangesAsync();
        Assert.True(await service.EnsureAsync(newer.Id, default));
        Assert.True(await service.EnsureAsync(priorYear.Id, default));
        Assert.True(await service.EnsureAsync(old.Id, default));
        Assert.Equal($"INV-{year}-000065", (await db.Invoices.SingleAsync(i => i.OrderId == newer.Id)).InvoiceNumber);
        Assert.Equal($"INV-{year - 1}-000001", (await db.Invoices.SingleAsync(i => i.OrderId == priorYear.Id)).InvoiceNumber);
        Assert.Equal($"INV-{year}-000064", legacy.InvoiceNumber);
        Assert.Equal(bytes, await storage.ReadAsync(legacy.ProtectedDocumentKey, default));
    }

    private sealed class UnavailableStorage : IInvoiceStorage
    {
        public Task SaveAsync(string key, byte[] content, CancellationToken ct) => throw new IOException("Test storage unavailable");
        public Task<byte[]?> ReadAsync(string key, CancellationToken ct) => Task.FromResult<byte[]?>(null);
    }

    private static async Task Login(HttpClient client, string email) =>
        Assert.Equal(HttpStatusCode.OK, (await Post(client, "/api/auth/login", new LoginRequest(email, Password))).StatusCode);

    private static async Task<HttpResponseMessage> Post(HttpClient client, string path, object body)
    {
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/auth/csrf");
        using var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = JsonContent.Create(body) };
        request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        return await client.SendAsync(request);
    }

    private sealed class InvoiceApplication(MySqlFixture fixture, string storageRoot) : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Development");
            builder.UseSetting("ConnectionStrings:DefaultConnection", "Server=localhost;Database=unused;User ID=unused;Password=unused");
            builder.UseSetting("Invoices:StoragePath", storageRoot);
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<StoreDbContext>();
                services.AddScoped(_ => fixture.Create());
            });
        }
    }
}
