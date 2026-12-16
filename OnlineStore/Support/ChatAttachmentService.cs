using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Models;
using OnlineStore.Purchasing;

namespace OnlineStore.Support;

public sealed record ChatAttachmentView(long Id, string FileName, string ContentType, long Size);
public sealed record ChatAttachmentDownload(Stream Content, string FileName, string ContentType);

public sealed class ChatAttachmentService(StoreDbContext db, ChatService chat, IChatAttachmentStorage storage, TimeProvider clock,
    ILogger<ChatAttachmentService> log)
{
    public async Task<MessageView> UploadAsync(ChatActor actor, long conversationId, IFormFile file, string? body, CancellationToken ct)
    {
        var access = await chat.AccessAsync(actor, conversationId, ct);
        if (access.Status == ConversationStatus.Closed) throw new PurchaseException(409, "Conversation is closed.");
        var text = body?.Trim();
        if (text?.Length > 2000) throw new PurchaseException(400, "Use at most 2000 characters.");
        if (file.Length > FileChatAttachmentStorage.MaximumBytes) throw new PurchaseException(413, "Files must be 10 MiB or smaller.");
        var type = file.ContentType.Trim().ToLowerInvariant();
        var name = ChatUploadPolicy.SafeName(file.FileName, type);
        await using var input = file.OpenReadStream();
        var saved = await storage.SaveAsync(input, type, ct);
        var committed = false;
        var commitStarted = false;
        try
        {
            await using var transaction = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(ct) : null;
            // Coordinate with claim/close updates. Recheck both access and terminal state after the slow upload.
            if (transaction is not null)
                await db.Conversations.FromSqlInterpolated($"SELECT * FROM Conversations WHERE Id = {conversationId} FOR UPDATE").AsNoTracking().ToListAsync(ct);
            access = await chat.AccessAsync(actor, conversationId, ct);
            if (access.Status == ConversationStatus.Closed) throw new PurchaseException(409, "Conversation is closed.");
            var now = clock.GetUtcNow().UtcDateTime; now = now.AddTicks(-(now.Ticks % 10));
            var kind = actor.UserId is null ? "Guest" : access.ClaimedByUserId == actor.UserId ? "Agent" : "Customer";
            var attachment = new ChatAttachment { ProtectedStorageKey = saved.Key, OriginalFileName = name, ContentType = type,
                SizeBytes = saved.Size, Sha256 = saved.Sha256, CreatedAt = now };
            var message = new ChatMessage { ConversationId = conversationId, SenderUserId = actor.UserId, SenderKind = kind,
                Body = string.IsNullOrEmpty(text) ? null : text, SentAt = now, Attachments = [attachment] };
            db.ChatMessages.Add(message);
            await db.SaveChangesAsync(ct);
            if (transaction is not null) { commitStarted = true; await transaction.CommitAsync(ct); }
            committed = true;
            return new(message.Id, kind, message.Body ?? "", now) { Attachments = [new(attachment.Id, name, type, saved.Size)] };
        }
        finally
        {
            // Cleanup is independent of the aborted request token. Never delete a committed message's file.
            if (!committed && !commitStarted)
            {
                try { await storage.DeleteAsync(saved.Key, CancellationToken.None); }
                catch (IOException) { log.LogWarning("An uncommitted support upload requires storage cleanup."); }
            }
        }
    }
    public async Task<ChatAttachmentDownload> DownloadAsync(ChatActor actor, long conversationId, long attachmentId, CancellationToken ct)
    {
        // Recheck database-backed role, assignment and account activity on every request, including closed chats.
        await chat.AccessAsync(actor, conversationId, ct);
        var attachment = await db.ChatAttachments.AsNoTracking()
            .SingleOrDefaultAsync(a => a.Id == attachmentId && a.ChatMessage.ConversationId == conversationId, ct)
            ?? throw new PurchaseException(404, "Attachment not found.");
        Stream? stream;
        string name;
        try
        {
            name = ChatUploadPolicy.SafeName(attachment.OriginalFileName, attachment.ContentType);
            stream = await storage.OpenReadAsync(attachment.ProtectedStorageKey, ct);
        }
        catch (ArgumentException) { throw new PurchaseException(404, "Attachment not found."); }
        catch (PurchaseException) { throw new PurchaseException(404, "Attachment not found."); }
        if (stream is null) throw new PurchaseException(404, "Attachment not found.");
        try
        {
            if (stream.Length != attachment.SizeBytes || stream.Length > FileChatAttachmentStorage.MaximumBytes)
                throw new PurchaseException(404, "Attachment not found.");
            var hash = await System.Security.Cryptography.SHA256.HashDataAsync(stream, ct);
            if (!System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(hash, attachment.Sha256))
                throw new PurchaseException(404, "Attachment not found.");
            stream.Position = 0;
            return new(stream, name, attachment.ContentType);
        }
        catch { await stream.DisposeAsync(); throw; }
    }

}
