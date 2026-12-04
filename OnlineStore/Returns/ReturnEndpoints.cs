using System.Security.Claims;
using OnlineStore.Accounts;
using OnlineStore.Models;
using OnlineStore.Purchasing;

namespace OnlineStore.Returns;

// SCRUM-89 customer routes and the sales manager's queue. The contract is in docs/returns.md.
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

        var sales = app.MapSalesManagerApi().AddEndpointFilter<PurchaseErrorFilter>();

        // Every customer's requests, newest first, 50 per page. ?status=Requested lists only those that wait for a decision.
        sales.MapGet("/returns", async (string? status, long? beforeId, ReturnService service, CancellationToken ct) =>
        {
            ReturnStatus? wanted = null;
            if (!string.IsNullOrEmpty(status))
            {
                if (!Enum.TryParse<ReturnStatus>(status, ignoreCase: false, out var parsed) || !Enum.IsDefined(parsed))
                    return Results.ValidationProblem(new Dictionary<string, string[]>
                        { ["status"] = ["Use Requested, Received, Approved or Rejected."] });
                wanted = parsed;
            }
            return Results.Ok(await service.ListAsync(wanted, beforeId, ct));
        });
    }

    private static long Owner(ClaimsPrincipal user) => long.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
}
