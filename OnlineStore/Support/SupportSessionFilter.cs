using System.Security.Claims;
using Microsoft.AspNetCore.SignalR;
using OnlineStore.Accounts;
using OnlineStore.Data;

namespace OnlineStore.Support;

// SCRUM-259: a socket keeps the identity it connected with, and the cookie is only validated on HTTP requests. So a
// signed-in connection is checked again on every call, and on a timer because pushed messages need no call. The server
// closes the connection once the login is no longer valid (sign-out, deactivation, role or password change).
// Expiry is closed by CloseOnAuthenticationExpiration (ChatEndpoints). Guests have no account to check.
public sealed class SupportSessionFilter(IServiceScopeFactory scopes) : IHubFilter
{
    public static readonly TimeSpan CheckEvery = TimeSpan.FromSeconds(5);

    public async Task OnConnectedAsync(HubLifetimeContext context, Func<HubLifetimeContext, Task> next)
    {
        await next(context);
        if (context.Context.User?.Identity?.IsAuthenticated == true) _ = WatchAsync(context.Context);
    }

    public async ValueTask<object?> InvokeMethodAsync(HubInvocationContext context,
        Func<HubInvocationContext, ValueTask<object?>> next)
    {
        if (context.Context.User?.Identity?.IsAuthenticated == true && !await IsCurrentAsync(context.Context.User))
        {
            context.Context.Abort();
            throw new HubException("401: Please log in again.");
        }
        return await next(context);
    }

    private async Task WatchAsync(HubCallerContext connection)
    {
        // Read these before waiting: the connection object must not be used after it has ended.
        var user = connection.User!;
        var ended = connection.ConnectionAborted;
        try
        {
            using var timer = new PeriodicTimer(CheckEvery);
            while (await timer.WaitForNextTickAsync(ended))
                if (!await IsCurrentAsync(user))
                {
                    connection.Abort();
                    return;
                }
        }
        catch (OperationCanceledException) { }
    }

    // The same rule as for an HTTP request. A check that cannot be made does not let the call through.
    private async Task<bool> IsCurrentAsync(ClaimsPrincipal user)
    {
        try
        {
            using var scope = scopes.CreateScope();
            return await SessionEvents.IsCurrentAsync(scope.ServiceProvider.GetRequiredService<StoreDbContext>(), user, default);
        }
        catch (Exception) { return false; }
    }
}
