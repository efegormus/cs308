using Microsoft.EntityFrameworkCore;
using OnlineStore.Models;
using OnlineStore.Purchasing;
using OnlineStore.Support;

namespace OnlineStore.Tests;

// SCRUM-231 on real MySQL: closing is idempotent under a race, and no message can be stored after the close
// (Send and Close take the same conversation row lock).
[Collection("MySql")]
public class SupportChatCloseMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>
{
    private async Task<(long Agent, long Chat)> SeedAsync()
    {
        await fixture.ResetAsync();
        await using var db = fixture.Create();
        var agent = new User { Name = "Agent", Email = "agent@example.test", PasswordHash = "unused", Role = UserRole.SupportAgent };
        db.Users.Add(agent); await db.SaveChangesAsync();
        var service = new ChatService(db, TimeProvider.System);
        var chat = await service.StartAsync(new(null, "guest-hash"), default);
        await service.ClaimAsync(new(agent.Id, null), chat.Id, default);
        return (agent.Id, chat.Id);
    }

    [MySqlFact]
    public async Task MySql_TwoClosesAtOnceBothSucceedWithOneClosedTime()
    {
        var (agent, chat) = await SeedAsync();
        async Task<ChatView> Close() { await using var db = fixture.Create(); return await new ChatService(db, TimeProvider.System).CloseAsync(new(agent, null), chat, default); }

        var results = await Task.WhenAll(Close(), Close());

        Assert.All(results, r => Assert.Equal("Closed", r.Status));
        Assert.Equal(results[0].ClosedAt, results[1].ClosedAt);
        await using var check = fixture.Create();
        Assert.Equal(results[0].ClosedAt, (await check.Conversations.SingleAsync()).ClosedAt);
    }

    [MySqlFact]
    public async Task MySql_NoMessageIsStoredAfterTheConversationIsClosed()
    {
        var (agent, chat) = await SeedAsync();
        async Task<int> Send(int i)
        {
            await using var db = fixture.Create();
            try { await new ChatService(db, TimeProvider.System).SendAsync(new(null, "guest-hash"), chat, $"m{i}", default); return 200; }
            catch (PurchaseException e) { return e.Status; }
        }
        async Task Close() { await using var db = fixture.Create(); await new ChatService(db, TimeProvider.System).CloseAsync(new(agent, null), chat, default); }

        var sends = Enumerable.Range(0, 20).Select(Send).ToList();
        await Task.WhenAll(sends.Append(Task.Run(async () => { await Close(); return 0; })));

        Assert.All(await Task.WhenAll(sends), status => Assert.Contains(status, new[] { 200, 409 }));
        await using var check = fixture.Create();
        var closedAt = (await check.Conversations.SingleAsync()).ClosedAt!.Value;
        Assert.All(await check.ChatMessages.ToListAsync(), m => Assert.True(m.SentAt <= closedAt));
        Assert.Equal(409, await Send(99));
    }
}
