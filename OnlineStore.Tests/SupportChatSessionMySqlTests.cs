using System.Net;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using OnlineStore.Data;
using OnlineStore.Models;

namespace OnlineStore.Tests;

// SCRUM-259: what a chat connection that is already open may still do after its login ends.
// The short cookie lifetime exists only in this test host; the application has no switch for it.
[Collection("MySql")]
public class SupportChatSessionMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>
{
    private const string Password = "Correct-Horse-Battery-9";

    private sealed class ChatApplication(MySqlFixture fixture, TimeSpan? lifetime) : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Development");
            builder.UseSetting("MySql:ServerVersion", "8.4.13");
            builder.UseSetting("Email:Transport", "Local");
            builder.UseSetting("ConnectionStrings:DefaultConnection", "Server=localhost;Database=unused;User ID=unused;Password=unused");
            builder.ConfigureLogging(logging => logging.ClearProviders());
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<StoreDbContext>();
                services.AddScoped(_ => fixture.Create());
                if (lifetime is { } span)
                    services.PostConfigure<CookieAuthenticationOptions>(CookieAuthenticationDefaults.AuthenticationScheme,
                        options => options.ExpireTimeSpan = span);
            });
        }
    }

    // One browser: keeps its own cookies and sends them on HTTP requests and on the socket.
    private sealed class Browser(ChatApplication app)
    {
        private readonly HttpClient http = app.CreateDefaultClient();
        private readonly Dictionary<string, string> cookies = [];
        private string Header => string.Join("; ", cookies.Select(c => $"{c.Key}={c.Value}"));

        public async Task<HttpResponseMessage> Send(HttpMethod method, string path, object? body = null)
        {
            using var request = new HttpRequestMessage(method, path);
            if (method != HttpMethod.Get)
            {
                var csrf = await (await Send(HttpMethod.Get, "/api/auth/csrf")).Content.ReadFromJsonAsync<JsonElement>();
                request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
            }
            if (cookies.Count > 0) request.Headers.Add("Cookie", Header);
            if (body is not null) request.Content = JsonContent.Create(body);
            var response = await http.SendAsync(request);
            if (response.Headers.TryGetValues("Set-Cookie", out var set))
                foreach (var pair in set.Select(value => value.Split(';')[0].Split('=', 2)))
                    if (pair[1].Length == 0) cookies.Remove(pair[0]); else cookies[pair[0]] = pair[1];
            return response;
        }

        public async Task Login(string email) => Assert.Equal(HttpStatusCode.OK,
            (await Send(HttpMethod.Post, "/api/auth/login", new { email, password = Password })).StatusCode);

        public async Task<Socket> Connect()
        {
            var client = app.Server.CreateWebSocketClient();
            var header = Header;
            client.ConfigureRequest = request => request.Headers.Cookie = header;
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
            var socket = new Socket(await client.ConnectAsync(new Uri("ws://localhost/hubs/support"), timeout.Token));
            await socket.Write("{\"protocol\":\"json\",\"version\":1}");
            Assert.StartsWith("{}", await socket.Read());
            return socket;
        }
    }

    private sealed class Socket(WebSocket socket)
    {
        private readonly StringBuilder buffer = new();
        private int calls;

        public Task Write(string data) => socket.SendAsync(Encoding.UTF8.GetBytes(data + '\u001e'),
            WebSocketMessageType.Text, true, CancellationToken.None);

        // The next protocol record, or null once the server has closed the connection.
        public async Task<string?> Read(int seconds = 20)
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(seconds));
            var bytes = new byte[8192];
            while (!buffer.ToString().Contains('\u001e'))
            {
                try
                {
                    var result = await socket.ReceiveAsync(bytes, timeout.Token);
                    if (result.MessageType == WebSocketMessageType.Close) return null;
                    buffer.Append(Encoding.UTF8.GetString(bytes, 0, result.Count));
                }
                catch (Exception e) when (e is WebSocketException or IOException or InvalidOperationException) { return null; }
            }
            var all = buffer.ToString();
            var end = all.IndexOf('\u001e');
            buffer.Remove(0, end + 1);
            return all[..end];
        }

        // Calls a hub method and returns its completion record; null when the server closed instead.
        public async Task<string?> Call(string target, params object[] arguments)
        {
            var id = $"call-{++calls}";
            try { await Write(JsonSerializer.Serialize(new { type = 1, invocationId = id, target, arguments })); }
            catch (Exception e) when (e is WebSocketException or IOException or InvalidOperationException) { return null; }
            while (await Read() is { } record)
            {
                if (record.Contains($"\"invocationId\":\"{id}\"")) return record;
                if (record.StartsWith("{\"type\":7")) return null;
            }
            return null;
        }

        // Everything the server still pushes until it closes the connection.
        public async Task<string> UntilClosed()
        {
            var seen = new StringBuilder();
            var deadline = DateTime.UtcNow.AddSeconds(30); // keep-alive pings would otherwise keep this loop going
            while (await Read() is { } record)
            {
                Assert.True(DateTime.UtcNow < deadline, "The server did not close the connection.");
                seen.AppendLine(record);
                if (record.StartsWith("{\"type\":7")) break;
            }
            return seen.ToString();
        }
    }

    private async Task SeedAsync()
    {
        await fixture.ResetAsync();
        await using var db = fixture.Create();
        foreach (var (email, role) in new[] { ("chat-customer@example.com", UserRole.Customer), ("chat-agent@example.com", UserRole.SupportAgent) })
        {
            var user = new User { Name = email.Split('@')[0], Email = email, TaxId = "TAX", HomeAddress = "Address", PasswordHash = "", Role = role };
            user.PasswordHash = new Microsoft.AspNetCore.Identity.PasswordHasher<User>().HashPassword(user, Password);
            db.Users.Add(user);
        }
        await db.SaveChangesAsync();
    }

    private sealed record Chat(long Id, Browser Customer, Browser Agent, Socket CustomerSocket, Socket AgentSocket);

    private static async Task<long> StartChatAsync(Browser customer)
    {
        var response = await customer.Send(HttpMethod.Post, "/api/chat/conversations");
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt64();
    }

    private static async Task<Chat> OpenChatAsync(ChatApplication app)
    {
        var customer = new Browser(app);
        var agent = new Browser(app);
        await customer.Login("chat-customer@example.com");
        await agent.Login("chat-agent@example.com");
        var id = await StartChatAsync(customer);
        var customerSocket = await customer.Connect();
        var agentSocket = await agent.Connect();
        Assert.DoesNotContain("\"error\"", await agentSocket.Call("Claim", id));
        Assert.DoesNotContain("\"error\"", await customerSocket.Call("Join", id));
        Assert.DoesNotContain("\"error\"", await customerSocket.Call("Send", id, "Before the end"));
        return new(id, customer, agent, customerSocket, agentSocket);
    }

    private async Task<List<string?>> BodiesAsync()
    {
        await using var db = fixture.Create();
        return await db.ChatMessages.OrderBy(m => m.Id).Select(m => m.Body).ToListAsync();
    }

    private static void AssertRefused(string? completion)
    {
        if (completion is not null) Assert.Contains("\"error\"", completion);
    }

    [MySqlFact]
    public async Task MySql_AnExpiredLogin_ClosesBothConnectionsAndAFreshLoginRecovers()
    {
        await SeedAsync();
        using var app = new ChatApplication(fixture, TimeSpan.FromSeconds(8));
        var chat = await OpenChatAsync(app);

        await chat.CustomerSocket.UntilClosed();
        await chat.AgentSocket.UntilClosed();

        foreach (var socket in new[] { chat.CustomerSocket, chat.AgentSocket })
        {
            Assert.Null(await socket.Call("Send", chat.Id, "After expiry"));
            Assert.Null(await socket.Call("History", chat.Id, 0));
        }
        Assert.Equal(["Before the end"], await BodiesAsync());
        Assert.Equal(HttpStatusCode.NotFound,
            (await chat.Customer.Send(HttpMethod.Get, $"/api/chat/conversations/{chat.Id}/attachments/1")).StatusCode);

        await chat.Customer.Login("chat-customer@example.com");
        var again = await chat.Customer.Connect();
        var history = await again.Call("History", chat.Id, 0);
        Assert.Equal(2, history!.Split("Before the end").Length); // exactly once
    }

    [MySqlFact]
    public async Task MySql_AfterSignOut_TheOpenConnectionCannotReadOrSend()
    {
        await SeedAsync();
        using var app = new ChatApplication(fixture, null);
        var chat = await OpenChatAsync(app);

        Assert.True((await chat.Agent.Send(HttpMethod.Post, "/api/auth/logout")).IsSuccessStatusCode);

        AssertRefused(await chat.AgentSocket.Call("Send", chat.Id, "After sign-out"));
        AssertRefused(await chat.AgentSocket.Call("History", chat.Id, 0));
        AssertRefused(await chat.AgentSocket.Call("CustomerContext", chat.Id));
        AssertRefused(await chat.AgentSocket.Call("Claim", chat.Id));
        Assert.Equal(["Before the end"], await BodiesAsync());
    }

    [MySqlFact]
    public async Task MySql_ADeactivatedAccount_LosesItsIdleConnectionAndGetsNoLaterMessage()
    {
        await SeedAsync();
        using var app = new ChatApplication(fixture, null);
        var chat = await OpenChatAsync(app);
        var guest = new Browser(app);
        var guestChat = await StartChatAsync(guest);
        var guestSocket = await guest.Connect();
        Assert.DoesNotContain("\"error\"", await guestSocket.Call("Join", guestChat));
        await using (var db = fixture.Create())
        {
            var agent = await db.Users.SingleAsync(u => u.Role == UserRole.SupportAgent);
            agent.IsActive = false;
            await db.SaveChangesAsync();
        }

        await chat.AgentSocket.UntilClosed();
        Assert.DoesNotContain("\"error\"", await chat.CustomerSocket.Call("Send", chat.Id, "For nobody else"));

        Assert.Null(await chat.AgentSocket.Read(3));
        Assert.DoesNotContain("\"error\"", await guestSocket.Call("Send", guestChat, "Guest still here"));
    }
}
