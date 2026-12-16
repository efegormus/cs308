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
        var result=JsonSerializer.Deserialize<AttachmentMessageView>(json,new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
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
    private sealed class App(MySqlFixture fixture,string root):WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Development");builder.UseSetting("MySql:ServerVersion","8.4.13");builder.UseSetting("Email:Transport","Local");builder.UseSetting("ConnectionStrings:DefaultConnection","Server=localhost;Database=unused;User ID=unused;Password=unused");builder.ConfigureLogging(l=>l.ClearProviders());
            builder.ConfigureServices(s=>{s.RemoveAll<StoreDbContext>();s.AddScoped(_=>fixture.Create());s.RemoveAll<IChatAttachmentStorage>();s.AddSingleton<IChatAttachmentStorage>(new FileChatAttachmentStorage(root,root+"-public"));});
        }
    }
}
