using System.Security.Claims;
using OnlineStore.Accounts;
using OnlineStore.Purchasing;

namespace OnlineStore.Returns;

// SCRUM-89 customer routes. The contract is in docs/returns.md.
public static class ReturnEndpoints
{
    public static void MapReturnEndpoints(this WebApplication app)
    {
        var customer = app.MapCustomerApi().AddEndpointFilter<PurchaseErrorFilter>();

        // Ask to return some delivered units of one product of the order. 201 with the new request.
        customer.MapPost("/orders/{id:long}/returns", async (long id, ReturnRequestInput input, ClaimsPrincipal user,
            ReturnService service, CancellationToken ct) =>
        {
            var errors = input.Validate();
            if (errors.Count != 0) return Results.ValidationProblem(errors);
            return Results.Json(await service.RequestAsync(Owner(user), id, input, ct), statusCode: 201);
        }).AddEndpointFilter<CsrfFilter>();

        // The customer's own return requests, newest first, 50 per page.
        customer.MapGet("/returns", async (long? beforeId, ClaimsPrincipal user, ReturnService service, CancellationToken ct) =>
            Results.Ok(await service.ListMineAsync(Owner(user), beforeId, ct)));
    }

    private static long Owner(ClaimsPrincipal user) => long.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
}
