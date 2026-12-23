using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using OnlineStore.Data;
using OnlineStore.Hosting;

namespace OnlineStore.Tests;

// SCRUM-214: every response carries the security headers, so the shop cannot be embedded in another page.
public class SecurityHeadersTests
{
    [Theory]
    [InlineData("/")]
    [InlineData("/products")]
    [InlineData("/api/health")]
    [InlineData("/api/not-a-route")]
    [InlineData("/assets/missing.js")]
    public async Task EveryResponse_CarriesTheSecurityHeaders(string path)
    {
        using var app = new HeadersApplication();
        using var client = app.CreateClient();

        var response = await client.GetAsync(path);

        Assert.Equal(SecurityHeaders.ContentSecurityPolicy, Single(response, "Content-Security-Policy"));
        Assert.Equal("DENY", Single(response, "X-Frame-Options"));
        Assert.Equal("nosniff", Single(response, "X-Content-Type-Options"));
        Assert.Equal("strict-origin-when-cross-origin", Single(response, "Referrer-Policy"));
    }

    [Fact]
    public void ThePolicy_RefusesFramingAndInlineScripts()
    {
        var policy = SecurityHeaders.ContentSecurityPolicy;
        Assert.Contains("frame-ancestors 'none'", policy);
        Assert.Contains("script-src 'self';", policy);
        Assert.Contains("object-src 'none'", policy);
        Assert.DoesNotContain("'unsafe-eval'", policy);
        Assert.DoesNotContain("script-src 'self' 'unsafe-inline'", policy);
    }

    // SCRUM-260: Print shows the fetched invoice in a frame of our own page. Nothing else may be framed or embedded.
    [Fact]
    public void ThePolicy_LetsThePageFrameOnlyItselfAndItsOwnFiles()
    {
        var directives = SecurityHeaders.ContentSecurityPolicy.Split("; ");
        Assert.Contains("frame-src 'self' blob:", directives);
        Assert.Contains("object-src 'none'", directives);
        Assert.Contains("frame-ancestors 'none'", directives);
        Assert.Contains("default-src 'self'", directives);
    }

    private static string Single(HttpResponseMessage response, string name) =>
        Assert.Single(response.Headers.GetValues(name));

    private sealed class HeadersApplication : WebApplicationFactory<Program>
    {
        private readonly string root = Path.Combine(Path.GetTempPath(), "headers-" + Guid.NewGuid().ToString("N"));

        public HeadersApplication()
        {
            Directory.CreateDirectory(root);
            File.WriteAllText(Path.Combine(root, "index.html"), "<!doctype html><html><body>SPA-MARKER</body></html>");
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
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing && Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }
}
