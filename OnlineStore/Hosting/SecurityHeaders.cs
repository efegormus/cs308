namespace OnlineStore.Hosting;

// SCRUM-214: the headers every response carries, so the shop cannot be embedded in another page (clickjacking), the
// browser does not guess content types, and the policy limits where scripts, styles, images and connections come from.
public static class SecurityHeaders
{
    // The storefront is one React bundle served from this origin. Exceptions, each with its reason:
    //  - style-src 'unsafe-inline': React sets style="..." attributes (reveal delays, motion values); a nonce cannot cover attributes.
    //  - style-src / font-src Google Fonts: Poppins and Open Sans are loaded from fonts.googleapis.com / fonts.gstatic.com (index.html).
    //  - img-src https: http: data: product photos are http(s) URLs entered by the product manager (safeImageUrl allows both).
    //  - frame-src blob: Print on the Invoices screen shows the fetched PDF in a hidden frame (SCRUM-260). It only lets our
    //    page frame a file it made itself; who may frame us is frame-ancestors, which stays 'none'.
    // Scripts are 'self' only: no inline script, no eval. Framing is refused twice (frame-ancestors for current browsers,
    // X-Frame-Options for old ones).
    public const string ContentSecurityPolicy =
        "default-src 'self'; " +
        "script-src 'self'; " +
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
        "font-src 'self' https://fonts.gstatic.com data:; " +
        "img-src 'self' data: blob: https: http:; " +
        "connect-src 'self'; " +
        "frame-src 'self' blob:; " +
        "object-src 'none'; " +
        "base-uri 'self'; " +
        "form-action 'self'; " +
        "frame-ancestors 'none'";

    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app) =>
        app.Use((context, next) =>
        {
            // OnStarting runs for every response, including the exception handler's and the 404s from the SPA fallback.
            context.Response.OnStarting(() =>
            {
                var headers = context.Response.Headers;
                headers.TryAdd("Content-Security-Policy", ContentSecurityPolicy);
                headers["X-Frame-Options"] = "DENY";
                headers["X-Content-Type-Options"] = "nosniff";
                headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
                return Task.CompletedTask;
            });
            return next(context);
        });
}
