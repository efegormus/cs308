using OnlineStore.Invoicing;
using OnlineStore.Support;

namespace OnlineStore.Tests;

public sealed class PrivateDocumentStorageTests : IDisposable
{
    private readonly string root = Path.Combine(Path.GetTempPath(), "private-documents-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { if (Directory.Exists(root)) Directory.Delete(root, true); }

    [Theory]
    [InlineData("")]
    [InlineData("invoices")]
    [InlineData("x/../invoices")]
    public void BothStoresRefusePublicDirectoriesBeforeWriting(string relative)
    {
        var web = Path.Combine(root, "wwwroot");
        var path = Path.Combine(web, relative);
        Assert.Throws<InvalidOperationException>(() => new FileInvoiceStorage(path, web));
        Assert.Throws<InvalidOperationException>(() => new FileChatAttachmentStorage(path, web));
        Assert.False(Directory.Exists(web));
    }

    [Fact]
    public void BothStoresRefuseAStorageLinkIntoPublicAssets()
    {
        var web = Path.Combine(root, "wwwroot"); Directory.CreateDirectory(web);
        var link = Path.Combine(root, "linked"); Directory.CreateSymbolicLink(link, web);
        Assert.Throws<InvalidOperationException>(() => new FileInvoiceStorage(Path.Combine(link, "nested"), web));
        Assert.Throws<InvalidOperationException>(() => new FileChatAttachmentStorage(Path.Combine(link, "nested"), web));
        Assert.False(Directory.Exists(Path.Combine(web, "nested")));
    }

    [Fact]
    public void PublicDirectoryLinksCannotDisguiseTheRealLocation()
    {
        var assets = Path.Combine(root, "assets"); Directory.CreateDirectory(assets);
        var web = Path.Combine(root, "wwwroot"); Directory.CreateSymbolicLink(web, assets);
        Assert.Throws<InvalidOperationException>(() => new FileInvoiceStorage(Path.Combine(assets, "pdf"), web));
        Assert.Throws<InvalidOperationException>(() => new FileChatAttachmentStorage(Path.Combine(assets, "files"), web));
    }

    [Fact]
    public async Task SiblingPrivateDirectoriesStillRoundTripAndMissingFilesStayMissing()
    {
        var web = Path.Combine(root, "wwwroot");
        var invoices = new FileInvoiceStorage(Path.Combine(root, "wwwroot-private"), web);
        byte[] bytes = "%PDF-1.7\n%%EOF"u8.ToArray();
        await invoices.SaveAsync("INV-TEST.pdf", bytes, default);
        Assert.Equal(bytes, await invoices.ReadAsync("INV-TEST.pdf", default));
        Assert.Null(await invoices.ReadAsync("INV-MISSING.pdf", default));
        var chat = new FileChatAttachmentStorage(Path.Combine(root, "chat"), web);
        var saved = await chat.SaveAsync(new MemoryStream(bytes), "application/pdf", default);
        await using var stream = await chat.OpenReadAsync(saved.Key, default);
        Assert.NotNull(stream); using var output = new MemoryStream(); await stream.CopyToAsync(output);
        Assert.Equal(bytes, output.ToArray());
    }
}
