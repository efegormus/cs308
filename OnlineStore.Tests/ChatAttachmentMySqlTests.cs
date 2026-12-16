using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using OnlineStore.Data;
using OnlineStore.Models;
using OnlineStore.Support;

namespace OnlineStore.Tests;

[Collection("MySql")]
public sealed class ChatAttachmentMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>, IDisposable
{
    private readonly string root=Path.Combine(Path.GetTempPath(),"support-http-"+Guid.NewGuid().ToString("N"));
    private const string Password="Support test passphrase!";
    public void Dispose(){if(Directory.Exists(root))Directory.Delete(root,true);}
    private async Task<User> User(string email,UserRole role)
    {
        await using var db=fixture.Create();var user=new User{Name="Chat participant",Email=email,Role=role,PasswordHash=""};
        user.PasswordHash=new Microsoft.AspNetCore.Identity.PasswordHasher<User>().HashPassword(user,Password);
        db.Users.Add(user);await db.SaveChangesAsync();return user;
    }
    private static async Task<string> Token(HttpClient client)=>(await client.GetFromJsonAsync<JsonElement>("/api/auth/csrf")).GetProperty("token").GetString()!;
    private static async Task Login(HttpClient client,string email)
    {
        using var req=new HttpRequestMessage(HttpMethod.Post,"/api/auth/login"){Content=JsonContent.Create(new{email,password=Password})};req.Headers.Add("X-CSRF-TOKEN",await Token(client));
        Assert.Equal(HttpStatusCode.OK,(await client.SendAsync(req)).StatusCode);
    }
    private static async Task<long> Start(HttpClient client)
    {
        using var req=new HttpRequestMessage(HttpMethod.Post,"/api/chat/conversations");req.Headers.Add("X-CSRF-TOKEN",await Token(client));
        var result=await client.SendAsync(req);Assert.Equal(HttpStatusCode.Created,result.StatusCode);
        return (await result.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt64();
    }
    internal static async Task<HttpResponseMessage> Upload(HttpClient client,long id,byte[]? data=null,string type="application/pdf",string name="report.pdf",bool csrf=true,string? body=null)
    {
        var form=new MultipartFormDataContent();var part=new ByteArrayContent(data??"%PDF-1.7\n%%EOF"u8.ToArray());part.Headers.ContentType=new MediaTypeHeaderValue(type);form.Add(part,"file",name);
        if(body is not null)form.Add(new StringContent(body),"body");
        using var req=new HttpRequestMessage(HttpMethod.Post,$"/api/chat/conversations/{id}/attachments"){Content=form};if(csrf)req.Headers.Add("X-CSRF-TOKEN",await Token(client));
        return await client.SendAsync(req);
    }
    [MySqlFact] public async Task MySql_UploadRequiresCsrfAndConversationOwnershipAndCommitsMessageWithFile()
    {
        await fixture.ResetAsync();using var app=new App(fixture,root);using var guest=app.CreateClient();using var stranger=app.CreateClient();
        var id=await Start(guest);await Start(stranger);
        Assert.Equal(HttpStatusCode.BadRequest,(await Upload(guest,id,csrf:false)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await Upload(stranger,id)).StatusCode);
        var uploaded=await Upload(guest,id,name:"../../report.pdf");Assert.Equal(HttpStatusCode.Created,uploaded.StatusCode);
        Assert.Equal("no-store",uploaded.Headers.CacheControl!.ToString());var json=await uploaded.Content.ReadAsStringAsync();Assert.DoesNotContain("storage",json,StringComparison.OrdinalIgnoreCase);Assert.DoesNotContain(root,json);
        var result=JsonSerializer.Deserialize<MessageView>(json,new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        Assert.Equal("Guest",result.Sender);Assert.Equal("",result.Body);Assert.Equal("report.pdf",Assert.Single(result.Attachments).FileName);
        await using var db=fixture.Create();var message=await db.ChatMessages.SingleAsync();var file=await db.ChatAttachments.SingleAsync();
        Assert.Equal(message.Id,file.ChatMessageId);Assert.Equal(result.Id,message.Id);Assert.Null(message.Body);Assert.Single(Directory.GetFiles(root));
    }
    [MySqlFact] public async Task MySql_CustomerAndAssignedAgentCanUploadButWrongRolesAndClosedChatsCannot()
    {
        await fixture.ResetAsync();var customer=await User("chat-customer@example.test",UserRole.Customer);var agent=await User("chat-agent@example.test",UserRole.SupportAgent);var other=await User("other-agent@example.test",UserRole.SupportAgent);var manager=await User("manager@example.test",UserRole.ProductManager);
        using var app=new App(fixture,root);using var buyer=app.CreateClient();using var staff=app.CreateClient();using var unrelated=app.CreateClient();using var pm=app.CreateClient();
        await Login(buyer,customer.Email);await Login(staff,agent.Email);await Login(unrelated,other.Email);await Login(pm,manager.Email);var id=await Start(buyer);
        Assert.Equal(HttpStatusCode.NotFound,(await Upload(staff,id)).StatusCode);
        await using(var db=fixture.Create())await new ChatService(db,TimeProvider.System).ClaimAsync(new(agent.Id,null),id,default);
        Assert.Equal(HttpStatusCode.Created,(await Upload(buyer,id,body:"My invoice")).StatusCode);
        Assert.Equal(HttpStatusCode.Created,(await Upload(staff,id)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await Upload(unrelated,id)).StatusCode);Assert.Equal(HttpStatusCode.NotFound,(await Upload(pm,id)).StatusCode);
        await using(var db=fixture.Create()){var c=await db.Conversations.SingleAsync();c.Status=ConversationStatus.Closed;c.ClosedAt=DateTime.UtcNow;await db.SaveChangesAsync();}
        Assert.Equal(HttpStatusCode.Conflict,(await Upload(buyer,id)).StatusCode);
        await using var check=fixture.Create();Assert.Equal(2,await check.ChatMessages.CountAsync());Assert.Equal(2,Directory.GetFiles(root).Length);
    }
    [MySqlFact] public async Task MySql_InvalidSignaturesOversizeAndUploadRateAreBounded()
    {
        await fixture.ResetAsync();using var app=new App(fixture,root);using var guest=app.CreateClient();var id=await Start(guest);
        Assert.Equal(HttpStatusCode.UnsupportedMediaType,(await Upload(guest,id,data:"<html>bad</html>"u8.ToArray())).StatusCode);
        Assert.Equal(HttpStatusCode.UnsupportedMediaType,(await Upload(guest,id,type:"image/svg+xml",name:"active.svg")).StatusCode);
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge,(await Upload(guest,id,data:new byte[FileChatAttachmentStorage.MaximumBytes+100_000])).StatusCode);
        HttpResponseMessage? last=null;
        for(var i=0;i<11;i++){last=await Upload(guest,id,type:"text/html",name:"bad.html");if(last.StatusCode==HttpStatusCode.TooManyRequests)break;}
        Assert.Equal(HttpStatusCode.TooManyRequests,last!.StatusCode);Assert.NotNull(last.Headers.RetryAfter);
        await using var db=fixture.Create();Assert.Empty(db.ChatAttachments);Assert.Empty(db.ChatMessages);Assert.False(Directory.Exists(root)&&Directory.GetFiles(root).Length>0);
    }
    [MySqlFact] public async Task MySql_DownloadChecksEveryParticipantAndSupportsSafePreviewAndRanges()
    {
        await fixture.ResetAsync();var customer=await User("download-customer@example.test",UserRole.Customer);var agent=await User("download-agent@example.test",UserRole.SupportAgent);var other=await User("download-other@example.test",UserRole.SupportAgent);var manager=await User("download-manager@example.test",UserRole.SalesManager);
        using var app=new App(fixture,root);using var buyer=app.CreateClient();using var staff=app.CreateClient();using var stranger=app.CreateClient();using var pm=app.CreateClient();using var anonymous=app.CreateClient();
        await Login(buyer,customer.Email);await Login(staff,agent.Email);await Login(stranger,other.Email);await Login(pm,manager.Email);var id=await Start(buyer);
        await using(var db=fixture.Create())await new ChatService(db,TimeProvider.System).ClaimAsync(new(agent.Id,null),id,default);
        var created=await Upload(buyer,id);var message=(await created.Content.ReadFromJsonAsync<MessageView>())!;var attachment=Assert.Single(message.Attachments);
        var path=$"/api/chat/conversations/{id}/attachments/{attachment.Id}";
        var download=await buyer.GetAsync(path);Assert.Equal(HttpStatusCode.OK,download.StatusCode);
        Assert.Equal("attachment",download.Content.Headers.ContentDisposition!.DispositionType);Assert.Equal("application/pdf",download.Content.Headers.ContentType!.MediaType);
        Assert.Equal("no-store",download.Headers.CacheControl!.ToString());Assert.Equal("nosniff",Assert.Single(download.Headers.GetValues("X-Content-Type-Options")));
        Assert.Contains("sandbox",Assert.Single(download.Headers.GetValues("Content-Security-Policy")));
        Assert.Equal("%PDF-1.7\n%%EOF"u8.ToArray(),await download.Content.ReadAsByteArrayAsync());
        var preview=await staff.GetAsync(path+"?inline=true");Assert.Equal(HttpStatusCode.OK,preview.StatusCode);Assert.Equal("inline",preview.Content.Headers.ContentDisposition!.DispositionType);
        using var range=new HttpRequestMessage(HttpMethod.Get,path);range.Headers.Range=new RangeHeaderValue(0,3);var partial=await buyer.SendAsync(range);
        Assert.Equal(HttpStatusCode.PartialContent,partial.StatusCode);Assert.Equal("%PDF"u8.ToArray(),await partial.Content.ReadAsByteArrayAsync());
        foreach(var denied in new[]{stranger,pm,anonymous})Assert.Equal(HttpStatusCode.NotFound,(await denied.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await buyer.GetAsync($"/api/chat/conversations/{id+1}/attachments/{attachment.Id}")).StatusCode);
        await using(var db=fixture.Create()){var row=await db.Conversations.SingleAsync();row.Status=ConversationStatus.Closed;row.ClosedAt=DateTime.UtcNow;await db.SaveChangesAsync();}
        Assert.Equal(HttpStatusCode.OK,(await buyer.GetAsync(path)).StatusCode);
        await using(var db=fixture.Create()){var row=await db.Users.FindAsync(customer.Id);row!.IsActive=false;await db.SaveChangesAsync();}
        Assert.Equal(HttpStatusCode.NotFound,(await buyer.GetAsync(path)).StatusCode);
    }
    [MySqlFact] public async Task MySql_GuestHistoryKeepsAttachmentsAndMissingOrCorruptFilesReturnNotFound()
    {
        await fixture.ResetAsync();using var app=new App(fixture,root);using var guest=app.CreateClient();using var other=app.CreateClient();var id=await Start(guest);
        var uploaded=(await (await Upload(guest,id)).Content.ReadFromJsonAsync<MessageView>())!;var file=Assert.Single(uploaded.Attachments);var path=$"/api/chat/conversations/{id}/attachments/{file.Id}";
        Assert.Equal(HttpStatusCode.OK,(await guest.GetAsync(path)).StatusCode);Assert.Equal(HttpStatusCode.NotFound,(await other.GetAsync(path)).StatusCode);
        await using(var db=fixture.Create())
        {
            var conversation=await db.Conversations.SingleAsync();var actor=new ChatActor(null,conversation.GuestTokenHash);var chat=new ChatService(db,TimeProvider.System);
            await chat.SendAsync(actor,id,"plain text still works",default);
        }
        await using(var db=fixture.Create())
        {
            var actor=new ChatActor(null,(await db.Conversations.SingleAsync()).GuestTokenHash);var history=await new ChatService(db,TimeProvider.System).HistoryAsync(actor,id,0,default);
            Assert.Equal(2,history.Messages.Count);Assert.Equal(file,Assert.Single(history.Messages[0].Attachments));Assert.Empty(history.Messages[1].Attachments);
            Assert.Equal("plain text still works",history.Messages[1].Body);
            var json=JsonSerializer.Serialize(history);Assert.DoesNotContain("StorageKey",json);Assert.DoesNotContain("Sha256",json);Assert.DoesNotContain(root,json);
        }
        var filename=Assert.Single(Directory.GetFiles(root));await File.WriteAllBytesAsync(filename,new byte[(int)file.Size]);
        Assert.Equal(HttpStatusCode.NotFound,(await guest.GetAsync(path)).StatusCode);
        File.Delete(filename);Assert.Equal(HttpStatusCode.NotFound,(await guest.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await guest.GetAsync($"/api/chat/conversations/{id}/attachments/999999")).StatusCode);
    }
    [MySqlFact] public async Task MySql_UploadBroadcastAndSocketHistoryUseTheSamePersistedAttachmentMetadata()
    {
        await fixture.ResetAsync();using var app=new App(fixture,root);using var guest=app.CreateClient();var token=new string('a',64);
        guest.DefaultRequestHeaders.Add("Cookie","OnlineStore.Chat="+token);var id=await Start(guest);
        var client=app.Server.CreateWebSocketClient();client.ConfigureRequest=r=>r.Headers.Cookie="OnlineStore.Chat="+token;
        using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(15));using var socket=await client.ConnectAsync(new Uri("ws://localhost/hubs/support"),timeout.Token);
        async Task Send(string data)=>await socket.SendAsync(System.Text.Encoding.UTF8.GetBytes(data+'\u001e'),System.Net.WebSockets.WebSocketMessageType.Text,true,timeout.Token);
        async Task<string> Receive(){var bytes=new byte[16384];var part=await socket.ReceiveAsync(bytes,timeout.Token);return System.Text.Encoding.UTF8.GetString(bytes,0,part.Count);}
        await Send("{\"protocol\":\"json\",\"version\":1}");await Receive();
        await Send(JsonSerializer.Serialize(new{type=1,invocationId="join",target="Join",arguments=new object[]{id}}));Assert.Contains("join",await Receive());
        var created=(await (await Upload(guest,id,body:"Attachment message")).Content.ReadFromJsonAsync<MessageView>())!;
        var broadcast=await Receive();Assert.Contains("\"target\":\"Message\"",broadcast);Assert.Contains("report.pdf",broadcast);Assert.Contains("\"attachments\"",broadcast);
        await Send(JsonSerializer.Serialize(new{type=1,invocationId="history",target="History",arguments=new object[]{id,0}}));
        var history=await Receive();Assert.Contains("report.pdf",history);Assert.Contains("\"id\":"+created.Id,history);Assert.DoesNotContain("StorageKey",history);
    }
    private sealed class App(MySqlFixture fixture,string root):WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Development");builder.UseSetting("MySql:ServerVersion","8.4.13");builder.UseSetting("Email:Transport","Local");builder.UseSetting("ConnectionStrings:DefaultConnection","Server=localhost;Database=unused;User ID=unused;Password=unused");builder.ConfigureLogging(l=>l.ClearProviders());
            builder.ConfigureServices(s=>{s.RemoveAll<StoreDbContext>();s.AddScoped(_=>fixture.Create());s.RemoveAll<IChatAttachmentStorage>();s.AddSingleton<IChatAttachmentStorage>(new FileChatAttachmentStorage(root,root+"-public"));});
        }
    }
}
