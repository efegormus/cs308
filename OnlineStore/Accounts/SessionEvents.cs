using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;

namespace OnlineStore.Accounts;

public sealed class SessionEvents(StoreDbContext db) : CookieAuthenticationEvents
{
    public const string StampClaim = "security_stamp";

    public override async Task ValidatePrincipal(CookieValidatePrincipalContext context)
    {
        if (!long.TryParse(context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier), out _))
        {
            context.RejectPrincipal();
            return;
        }
        try
        {
            if (await IsCurrentAsync(db, context.Principal!, context.HttpContext.RequestAborted)) return;
            context.RejectPrincipal();
            await context.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        }
        catch (Exception exception) when (DatabaseErrors.IsUnavailable(exception))
        {
            // A database outage must never authorize stale staff privileges.
            context.RejectPrincipal();
        }
    }

    // True while the account behind these claims is active and unchanged since the login.
    public static async Task<bool> IsCurrentAsync(StoreDbContext db, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (!long.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id)) return false;
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(user => user.Id == id, ct);
        return user is not null && user.IsActive && !string.IsNullOrEmpty(user.SecurityStamp)
            && principal.FindFirstValue(StampClaim) == user.SecurityStamp
            && principal.FindFirstValue(ClaimTypes.Role) == user.Role.ToString();
    }

    public override Task RedirectToLogin(RedirectContext<CookieAuthenticationOptions> context)
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        return Task.CompletedTask;
    }

    public override Task RedirectToAccessDenied(RedirectContext<CookieAuthenticationOptions> context)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return Task.CompletedTask;
    }
}
