using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using OnlineStore.Data;

namespace OnlineStore.Tests;

// SCRUM-162: a textual merge can leave duplicate endpoints even when individual services compile.
public class ReviewRouteIntegrationTests
{
    [Fact]
    public async Task MergedModerationQueueHasOneGetRouteAndBothDecisionContracts()
    {
        using var app = new Application();
        using var client = app.CreateClient();
        using var response = await client.GetAsync("/api/product-management/comments");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);

        var endpoints = app.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>();
        void SingleRoute(string method, string path) =>
            Assert.Single(endpoints, e => e.RoutePattern.RawText == path
                && e.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods.Contains(method) == true);

        SingleRoute("GET", "/api/product-management/comments");
        SingleRoute("POST", "/api/product-management/comments/{id:long}/moderation");
        SingleRoute("POST", "/api/product-management/comments/{commentId:long}/decision");
    }

    private sealed class Application : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Development");
            builder.UseSetting("MySql:ServerVersion", "8.4.13");
            builder.UseSetting("Email:Transport", "Local");
            builder.UseSetting("ConnectionStrings:DefaultConnection", "Server=localhost;Database=unused");
            builder.ConfigureLogging(logging => logging.ClearProviders());
            var options = new DbContextOptionsBuilder<StoreDbContext>()
                .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<StoreDbContext>();
                services.AddScoped(_ => new StoreDbContext(options));
            });
        }
    }
}
