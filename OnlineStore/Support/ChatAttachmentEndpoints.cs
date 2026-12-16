using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.SignalR;
using OnlineStore.Accounts;
using OnlineStore.Purchasing;

namespace OnlineStore.Support;

public static class ChatAttachmentEndpoints
{
    public const long MaximumRequestBytes = FileChatAttachmentStorage.MaximumBytes + 64 * 1024;
    public static void MapChatAttachments(this WebApplication app)
    {
        app.MapGet("/api/chat/conversations/{id:long}/attachments/{attachmentId:long}",
            async (long id, long attachmentId, bool? inline, HttpContext http, ChatAttachmentService attachments, CancellationToken ct) =>
            {
                var actor = ChatService.Actor(http.User, http.Request.Cookies["OnlineStore.Chat"]);
                var file = await attachments.DownloadAsync(actor, id, attachmentId, ct);
                var disposition = new Microsoft.Net.Http.Headers.ContentDispositionHeaderValue(inline == true ? "inline" : "attachment");
                disposition.SetHttpFileName(file.FileName);
                http.Response.Headers.ContentDisposition = disposition.ToString();
                http.Response.Headers["X-Content-Type-Options"] = "nosniff";
                http.Response.Headers["Content-Security-Policy"] = "sandbox; default-src 'none'; frame-ancestors 'none'";
                return Results.Stream(file.Content, file.ContentType, enableRangeProcessing: true);
            }).AllowAnonymous().WithMetadata(PrivateResponseMetadata.Instance).AddEndpointFilter<PurchaseErrorFilter>();
        app.MapPost("/api/chat/conversations/{id:long}/attachments", async (long id, HttpContext http, ChatService chat,
            ChatAttachmentService attachments, IHubContext<SupportChatHub> hub, ILogger<ChatAttachmentService> log, CancellationToken ct) =>
        {
            var actor = ChatService.Actor(http.User, http.Request.Cookies["OnlineStore.Chat"]);
            await chat.AccessAsync(actor, id, ct);
            if (http.Request.ContentLength > MaximumRequestBytes) return Results.Problem(statusCode:413, title:"Files must be 10 MiB or smaller.");
            var size = http.Features.Get<IHttpMaxRequestBodySizeFeature>();
            if (size is { IsReadOnly: false }) size.MaxRequestBodySize = MaximumRequestBytes;
            if (!http.Request.HasFormContentType || !http.Request.ContentType!.StartsWith("multipart/form-data", StringComparison.OrdinalIgnoreCase))
                return Results.Problem(statusCode:415, title:"Use multipart/form-data with one file.");
            IFormCollection form;
            try
            {
                form = await http.Request.ReadFormAsync(new FormOptions { MultipartBodyLengthLimit = FileChatAttachmentStorage.MaximumBytes,
                    MemoryBufferThreshold = 64 * 1024, ValueCountLimit = 2, ValueLengthLimit = 2000,
                    MultipartHeadersLengthLimit = 4096, MultipartBoundaryLengthLimit = 128 }, ct);
            }
            catch (InvalidDataException) { return Results.Problem(statusCode:400, title:"Invalid or oversized upload form."); }
            catch (BadHttpRequestException e) { return Results.Problem(statusCode:e.StatusCode, title:"Invalid or oversized upload form."); }
            if (form.Files.Count != 1 || form.Files[0].Name != "file" || form.Keys.Any(key => key != "body") || form["body"].Count > 1)
                return Results.Problem(statusCode:400, title:"Send one file named file and an optional body.");
            var message = await attachments.UploadAsync(actor, id, form.Files[0], form["body"].FirstOrDefault(), ct);
            try { await hub.Clients.Group($"chat:{id}").SendAsync("Message", id, message, ct); }
            catch (Exception) { log.LogWarning("A committed support message broadcast failed; participants can recover history."); }
            return Results.Json(message, statusCode:201);
        }).AllowAnonymous().RequireRateLimiting("chat-upload").WithMetadata(PrivateResponseMetadata.Instance)
            .AddEndpointFilter<CsrfFilter>().AddEndpointFilter<PurchaseErrorFilter>();
    }
}
