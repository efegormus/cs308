using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using OnlineStore.Data;
using OnlineStore.Models;
using OnlineStore.Purchasing;
using OnlineStore.Support;

namespace OnlineStore.Tests;

public sealed class ChatUploadTests : IDisposable
{
    private readonly string root = Path.Combine(Path.GetTempPath(), "chat-upload-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { if (Directory.Exists(root)) Directory.Delete(root, true); }
    private FileChatAttachmentStorage Storage() => new(root, root + "-public");
    public static IEnumerable<object[]> Samples => new[]
    {
        new object[]{"application/pdf", "report.pdf", Encoding.ASCII.GetBytes("%PDF-1.7\n%%EOF")},
        ["image/png", "photo.png", new byte[]{137,80,78,71,13,10,26,10,0}],
        ["image/jpeg", "photo.jpg", new byte[]{255,216,255,224,0}],
        ["image/gif", "photo.gif", Encoding.ASCII.GetBytes("GIF89a data")],
        ["image/webp", "photo.webp", Encoding.ASCII.GetBytes("RIFF0000WEBPVP8 ")],
        ["video/mp4", "clip.mp4", new byte[]{0,0,0,24,102,116,121,112,105,115,111,109,0,0,0,0}],
        ["video/webm", "clip.webm", new byte[]{26,69,223,163,66,130,132,119,101,98,109}]
    };
    [Theory, MemberData(nameof(Samples))]
    public async Task SupportedSignaturesAreSavedPrivatelyWithHash(string type, string name, byte[] bytes)
    {
        Assert.Equal(name, ChatUploadPolicy.SafeName(name, type));
        var storage = Storage(); var saved = await storage.SaveAsync(new MemoryStream(bytes), type, default);
        Assert.Equal(bytes.Length, saved.Size); Assert.Equal(System.Security.Cryptography.SHA256.HashData(bytes), saved.Sha256);
        Assert.Matches("^[a-f0-9]{32}\\.bin$", saved.Key);
        Assert.Equal(bytes, await File.ReadAllBytesAsync(storage.PathFor(saved.Key)));
        Assert.Single(Directory.GetFiles(root));
    }
    [Theory]
    [InlineData("text/html", "report.html")]
    [InlineData("image/svg+xml", "report.svg")]
    [InlineData("application/pdf", "report.html")]
    public void ActiveAndMismatchedTypesAreRejected(string type, string name)
        => Assert.Equal(415, Assert.Throws<PurchaseException>(() => ChatUploadPolicy.SafeName(name, type)).Status);
    [Fact] public void FilenamesCannotSupplyStoragePathsOrHeaderCharacters()
    {
        Assert.Equal("report.pdf", ChatUploadPolicy.SafeName("../../report.pdf", "application/pdf"));
        Assert.Equal("report.pdf", ChatUploadPolicy.SafeName("C:\\secret\\report.pdf", "application/pdf"));
        Assert.Equal("evil.pdf", ChatUploadPolicy.SafeName("evil\r\n.pdf", "application/pdf"));
        Assert.Throws<ArgumentException>(()=>Storage().PathFor("../../file"));
        Assert.Throws<InvalidOperationException>(()=>new FileChatAttachmentStorage(root+"/public/nested",root+"/public"));
    }
    [Theory, InlineData(0), InlineData(30), InlineData(FileChatAttachmentStorage.MaximumBytes + 1)]
    public async Task EmptyForgedAndOversizedStreamsLeaveNoFiles(int size)
    {
        var error = await Assert.ThrowsAsync<PurchaseException>(()=>Storage().SaveAsync(new MemoryStream(new byte[size]), "application/pdf", default));
        Assert.Equal(size == 0 ? 400 : size > FileChatAttachmentStorage.MaximumBytes ? 413 : 415, error.Status);
        Assert.Empty(Directory.GetFiles(root));
    }
    [Fact] public async Task CancelledStreamLeavesNoFiles()
    {
        using var cts = new CancellationTokenSource(); cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(()=>Storage().SaveAsync(new MemoryStream("%PDF-1.7"u8.ToArray()),"application/pdf",cts.Token));
        Assert.Empty(Directory.GetFiles(root));
    }
    private static StoreDbContext Db() => new(new DbContextOptionsBuilder<StoreDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private static IFormFile UploadFile() => new FormFile(new MemoryStream("%PDF-1.7\n%%EOF"u8.ToArray()),0,14,"file","../../report.pdf") { Headers = new HeaderDictionary(), ContentType="application/pdf" };
    [Fact] public async Task AttachmentOnlyMessagesPersistTogetherAndRejectOtherParticipants()
    {
        await using var db=Db();var chat=new ChatService(db,TimeProvider.System);var actor=new ChatActor(null,"owner");var conversation=await chat.StartAsync(actor,default);
        var service=new ChatAttachmentService(db,chat,Storage(),TimeProvider.System,NullLogger<ChatAttachmentService>.Instance);
        Assert.Equal(404,(await Assert.ThrowsAsync<PurchaseException>(()=>service.UploadAsync(new(null,"other"),conversation.Id,UploadFile(),null,default))).Status);
        var result=await service.UploadAsync(actor,conversation.Id,UploadFile(),null,default);
        Assert.Equal("",result.Body);Assert.Equal("report.pdf",Assert.Single(result.Attachments).FileName);
        Assert.Null(Assert.Single(db.ChatMessages).Body);Assert.Equal(result.Id,Assert.Single(db.ChatAttachments).ChatMessageId);
        Assert.Single(Directory.GetFiles(root));
    }
    [Fact] public async Task ClosingDuringUploadRechecksAccessAndCleansFile()
    {
        await using var db=Db();var chat=new ChatService(db,TimeProvider.System);var actor=new ChatActor(null,"owner");var conversation=await chat.StartAsync(actor,default);
        var storage=new ClosingStorage(Storage(),async()=>{var row=await db.Conversations.SingleAsync();row.Status=ConversationStatus.Closed;row.ClosedAt=DateTime.UtcNow;await db.SaveChangesAsync();});
        var service=new ChatAttachmentService(db,chat,storage,TimeProvider.System,NullLogger<ChatAttachmentService>.Instance);
        Assert.Equal(409,(await Assert.ThrowsAsync<PurchaseException>(()=>service.UploadAsync(actor,conversation.Id,UploadFile(),null,default))).Status);
        Assert.Empty(db.ChatMessages);Assert.Empty(db.ChatAttachments);Assert.Empty(Directory.GetFiles(root));
    }
    private sealed class ClosingStorage(IChatAttachmentStorage inner, Func<Task> close) : IChatAttachmentStorage
    {
        public async Task<StoredChatFile> SaveAsync(Stream source,string type,CancellationToken ct){var saved=await inner.SaveAsync(source,type,ct);await close();return saved;}
        public Task DeleteAsync(string key,CancellationToken ct)=>inner.DeleteAsync(key,ct);
        public Task<Stream?> OpenReadAsync(string key,CancellationToken ct)=>inner.OpenReadAsync(key,ct);
    }
}
