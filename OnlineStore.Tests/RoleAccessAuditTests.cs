using System.Net;
using System.Security.Claims;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OnlineStore.Data;
using OnlineStore.Models;

namespace OnlineStore.Tests;

// Every API endpoint of the real application, with the role that may call it. A new endpoint fails
// EveryApiEndpoint_HasTheExpectedGuard until it is added here, so a missing role guard cannot slip in unnoticed.
// The support hub (/hubs/support) is anonymous at the HTTP level; ChatService checks the role of every hub call
// (SupportChatTests, SupportChatContractTests).
public sealed class RoleAccessAuditTests : IClassFixture<RoleAccessAuditTests.AuditApplication>
{
    private const string Anonymous = "anonymous";
    private const string SignedIn = "signed-in";
    private static readonly string[] Roles = ["Customer", "SalesManager", "ProductManager", "SupportAgent"];

    // Who may call each endpoint. A policy name is the role it requires; Staff and Managers are role sets
    // (RolePolicies). SignedIn is any signed-in account.
    private static readonly Dictionary<string, string> Expected = new()
    {
        ["GET /api/health"] = Anonymous,
        ["GET /api/catalog"] = Anonymous,
        ["GET /api/products"] = Anonymous,
        ["GET /api/products/{id:long}"] = Anonymous,
        ["GET /api/categories"] = Anonymous,
        ["GET /api/brands"] = Anonymous,
        ["GET /api/products/{productId:long}/reviews"] = Anonymous,
        ["GET /api/auth/csrf"] = Anonymous,
        ["POST /api/auth/register"] = Anonymous,
        ["POST /api/auth/login"] = Anonymous,
        ["GET /api/auth/me"] = Anonymous,
        ["POST /api/auth/logout"] = SignedIn,
        ["GET /api/me"] = SignedIn,
        ["GET /api/cart"] = Anonymous,
        ["POST /api/cart/items"] = Anonymous,
        ["PUT /api/cart/items/{productId:long}"] = Anonymous,
        ["DELETE /api/cart/items/{productId:long}"] = Anonymous,
        ["POST /api/cart/merge"] = SignedIn,
        ["POST /api/chat/conversations"] = Anonymous,
        ["GET /api/chat/conversations/{id:long}/attachments/{attachmentId:long}"] = Anonymous,
        ["POST /api/chat/conversations/{id:long}/attachments"] = Anonymous,

        ["GET /api/customer/profile"] = "Customer",
        ["PUT /api/customer/profile"] = "Customer",
        ["GET /api/customer/dashboard"] = "Customer",
        ["GET /api/customer/checkout"] = "Customer",
        ["POST /api/customer/checkout"] = "Customer",
        ["GET /api/customer/checkout/attempts/{key:guid}"] = "Customer",
        ["GET /api/customer/orders"] = "Customer",
        ["GET /api/customer/orders/{id:long}"] = "Customer",
        ["POST /api/customer/orders/{id:long}/cancel"] = "Customer",
        ["POST /api/customer/orders/{id:long}/returns"] = "Customer",
        ["GET /api/customer/returns"] = "Customer",
        ["GET /api/customer/orders/{id:long}/invoice"] = "Customer",
        ["GET /api/customer/orders/{id:long}/invoice/details"] = "Customer",
        ["GET /api/customer/products/{productId:long}/review"] = "Customer",
        ["POST /api/customer/products/{productId:long}/review"] = "Customer",
        ["GET /api/customer/wishlist"] = "Customer",
        ["POST /api/customer/wishlist/{productId:long}"] = "Customer",
        ["DELETE /api/customer/wishlist/{productId:long}"] = "Customer",

        ["GET /api/sales/dashboard"] = "SalesManager",
        ["GET /api/sales/reports/profit"] = "SalesManager",
        ["GET /api/sales/invoices"] = "SalesManager",
        ["GET /api/sales/invoices/{orderId:long}"] = "SalesManager",
        ["GET /api/sales/products"] = "SalesManager",
        ["PUT /api/sales/products/{id:long}/price"] = "SalesManager",
        ["GET /api/sales/discounts"] = "SalesManager",
        ["POST /api/sales/discounts"] = "SalesManager",
        ["POST /api/sales/discounts/{id:long}/cancel"] = "SalesManager",
        ["GET /api/sales/returns"] = "SalesManager",
        ["POST /api/sales/returns/{id:long}/approve"] = "SalesManager",
        ["POST /api/sales/returns/{id:long}/reject"] = "SalesManager",

        ["GET /api/product-management/dashboard"] = "ProductManager",
        ["GET /api/product-management/invoices/{orderId:long}"] = "ProductManager",
        ["GET /api/product-management/deliveries"] = "ProductManager",
        ["POST /api/product-management/deliveries/{id:long}/status"] = "ProductManager",
        ["GET /api/product-management/comments"] = "ProductManager",
        ["POST /api/product-management/comments/{commentId:long}/decision"] = "ProductManager",
        ["POST /api/product-management/comments/{id:long}/moderation"] = "ProductManager",
        ["GET /api/product-management/categories"] = "ProductManager",
        ["POST /api/product-management/categories"] = "ProductManager",
        ["PUT /api/product-management/categories/{id:long}"] = "ProductManager",
        ["DELETE /api/product-management/categories/{id:long}"] = "ProductManager",
        ["GET /api/product-management/products"] = "ProductManager",
        ["POST /api/product-management/products"] = "ProductManager",
        ["PUT /api/product-management/products/{id:long}"] = "ProductManager",
        ["PUT /api/product-management/products/{id:long}/stock"] = "ProductManager",
        ["DELETE /api/product-management/products/{id:long}"] = "ProductManager",

        ["GET /api/management/users"] = "Managers",
        ["GET /api/management/session"] = "Staff",
    };

    private static readonly Dictionary<string, string[]> Allowed = new()
    {
        ["Staff"] = ["SalesManager", "ProductManager", "SupportAgent"],
        ["Managers"] = ["SalesManager", "ProductManager"],
    };

    private readonly AuditApplication application;

    public RoleAccessAuditTests(AuditApplication application) => this.application = application;

    public static IEnumerable<object[]> Guarded =>
        Expected.Where(entry => entry.Value != Anonymous).Select(entry => new object[] { entry.Key });

    [Fact]
    public void EveryApiEndpoint_HasTheExpectedGuard()
    {
        var actual = ApiEndpoints(application.Services).ToDictionary(e => e.Key, e => e.Access);
        var missing = Expected.Keys.Except(actual.Keys).Order().ToList();
        var unknown = actual.Keys.Except(Expected.Keys).Order().ToList();
        var wrong = actual.Where(e => Expected.TryGetValue(e.Key, out var access) && access != e.Value)
            .Select(e => $"{e.Key}: expected {Expected[e.Key]}, found {e.Value}").Order().ToList();
        Assert.True(missing.Count == 0 && unknown.Count == 0 && wrong.Count == 0,
            $"Not in the app: {string.Join(", ", missing)}\nNot in the audit table: {string.Join(", ", unknown)}\n" +
            $"Wrong guard: {string.Join("; ", wrong)}");
    }

    // A guest gets 401, every other role 403 before the handler runs, and the allowed roles get past the guard.
    [Theory]
    [MemberData(nameof(Guarded))]
    public async Task GuardedEndpoint_AnswersGuestsAndWrongRoles(string key)
    {
        var access = Expected[key];
        var allowed = access == SignedIn ? Roles : Allowed.GetValueOrDefault(access, [access]);
        var (method, template) = (key[..key.IndexOf(' ')], key[(key.IndexOf(' ') + 1)..]);
        var path = Sample(template);

        Assert.Equal(HttpStatusCode.Unauthorized, await Send(method, path, role: null));
        foreach (var role in Roles)
        {
            var status = await Send(method, path, role);
            if (allowed.Contains(role))
                Assert.True(status is not HttpStatusCode.Unauthorized and not HttpStatusCode.Forbidden,
                    $"{key} refused {role} with {(int)status}");
            else
                Assert.True(status == HttpStatusCode.Forbidden, $"{key} answered {(int)status} to {role}, not 403");
        }
    }

    private async Task<HttpStatusCode> Send(string method, string path, string? role)
    {
        await application.SeedAccountsAsync();
        using var client = application.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        using var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (role is not null) request.Headers.Add(RoleHeaderHandler.Header, role);
        if (method is "POST" or "PUT") request.Content = new StringContent("{}", Encoding.UTF8, "application/json");
        using var response = await client.SendAsync(request);
        return response.StatusCode;
    }

    // Route values that match the constraints; the record does not need to exist.
    private static string Sample(string template) => System.Text.RegularExpressions.Regex.Replace(template,
        @"\{[^}:]+:(\w+)\}", match => match.Groups[1].Value == "guid" ? Guid.Empty.ToString() : "1");

    private static IEnumerable<(string Key, string Access)> ApiEndpoints(IServiceProvider services)
    {
        foreach (var endpoint in services.GetServices<EndpointDataSource>().SelectMany(source => source.Endpoints)
                     .OfType<RouteEndpoint>())
        {
            var template = "/" + (endpoint.RoutePattern.RawText ?? "").Trim('/');
            if (!template.StartsWith("/api/", StringComparison.Ordinal)) continue;
            var methods = endpoint.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? ["ANY"];
            string access;
            if (endpoint.Metadata.GetMetadata<IAllowAnonymous>() is not null) access = Anonymous;
            else
            {
                var policies = endpoint.Metadata.GetOrderedMetadata<IAuthorizeData>()
                    .Select(data => data.Policy ?? data.Roles).Where(value => !string.IsNullOrEmpty(value)).Distinct().ToList();
                access = policies.Count == 0 ? SignedIn : string.Join("+", policies);
            }
            foreach (var method in methods) yield return ($"{method} {template}", access);
        }
    }

    public sealed class AuditApplication : WebApplicationFactory<Program>
    {
        private readonly SemaphoreSlim seeding = new(1, 1);
        private bool seeded;

        // One account per role, so a handler that looks up the signed-in account finds it.
        public async Task SeedAccountsAsync()
        {
            await seeding.WaitAsync();
            try
            {
                if (seeded) return;
                await using var scope = Services.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<StoreDbContext>();
                foreach (var role in Roles)
                    db.Users.Add(new User { Name = $"Audit {role}", Email = $"{role.ToLowerInvariant()}@audit.invalid",
                        TaxId = "10000000146", HomeAddress = "Audit address", PasswordHash = "hash", Role = Enum.Parse<UserRole>(role) });
                await db.SaveChangesAsync();
                foreach (var user in db.Users) RoleHeaderHandler.Ids[user.Role.ToString()] = user.Id;
                seeded = true;
            }
            finally { seeding.Release(); }
        }

        private readonly string root = Path.Combine(Path.GetTempPath(), "role-audit-" + Guid.NewGuid().ToString("N"));

        public AuditApplication()
        {
            Directory.CreateDirectory(root);
            File.WriteAllText(Path.Combine(root, "index.html"), "<!doctype html><html><body></body></html>");
        }

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Development");
            builder.UseSetting("Frontend:DistPath", root);
            builder.UseSetting("ConnectionStrings:DefaultConnection", "Server=localhost;Database=unused;User ID=unused;Password=unused");
            var name = Guid.NewGuid().ToString("N");
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<StoreDbContext>();
                services.AddScoped(_ => new StoreDbContext(new DbContextOptionsBuilder<StoreDbContext>().UseInMemoryDatabase(name).Options));
            });
            builder.ConfigureTestServices(services =>
            {
                services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, RoleHeaderHandler>(RoleHeaderHandler.SchemeName, _ => { });
                services.PostConfigure<AuthenticationOptions>(options =>
                {
                    options.DefaultScheme = RoleHeaderHandler.SchemeName;
                    options.DefaultAuthenticateScheme = RoleHeaderHandler.SchemeName;
                    options.DefaultChallengeScheme = RoleHeaderHandler.SchemeName;
                    options.DefaultForbidScheme = RoleHeaderHandler.SchemeName;
                });
            });
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing && Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }

    private sealed class RoleHeaderHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        public const string SchemeName = "role-audit";
        public const string Header = "X-Audit-Role";
        public static readonly System.Collections.Concurrent.ConcurrentDictionary<string, long> Ids = new();

        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue(Header, out var role)) return Task.FromResult(AuthenticateResult.NoResult());
            var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, Ids.GetValueOrDefault(role.ToString(), 0).ToString()), new Claim(ClaimTypes.Name, "Audit"),
                new Claim(ClaimTypes.Role, role.ToString())], SchemeName);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName)));
        }
    }
}
