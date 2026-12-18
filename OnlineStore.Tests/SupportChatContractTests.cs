using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Models;
using OnlineStore.Purchasing;
using OnlineStore.Support;

namespace OnlineStore.Tests;

// SCRUM-231: the backend contract of the agent workspace: assigned conversations, safe close, customer context.
public class SupportChatContractTests
{
    private static StoreDbContext Db() => new(new DbContextOptionsBuilder<StoreDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static async Task<User> AgentAsync(StoreDbContext db, string name)
    {
        var u = new User { Name = name, Email = $"{name.ToLowerInvariant()}@example.test", PasswordHash = "unused", Role = UserRole.SupportAgent };
        db.Users.Add(u); await db.SaveChangesAsync(); return u;
    }

    private static async Task<int> StatusOf(Func<Task> action) => (await Assert.ThrowsAsync<PurchaseException>(action)).Status;

    private static async Task<long> ClaimedGuestChatAsync(ChatService s, User agent, string guest = "guest")
    {
        var chat = await s.StartAsync(new(null, guest), default);
        await s.ClaimAsync(new(agent.Id, null), chat.Id, default);
        return chat.Id;
    }

    [Fact]
    public async Task AssignedList_ShowsOnlyTheAgentsOwnChats_AndFiltersByState()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System);
        var a = await AgentAsync(db, "Alice"); var b = await AgentAsync(db, "Bob");
        var open = await ClaimedGuestChatAsync(s, a); var done = await ClaimedGuestChatAsync(s, a);
        await s.CloseAsync(new(a.Id, null), done, default);
        await ClaimedGuestChatAsync(s, b);
        await s.StartAsync(new(null, "waiting-guest"), default);
        await s.SendAsync(new(null, "guest"), open, "hello", default);

        var all = await s.AssignedAsync(new(a.Id, null), null, 0, default);
        var active = await s.AssignedAsync(new(a.Id, null), "active", 0, default);
        var closed = await s.AssignedAsync(new(a.Id, null), "CLOSED", 0, default);

        Assert.Equal([open, done], all.Chats.Select(c => c.Id));
        Assert.Equal([open], active.Chats.Select(c => c.Id));
        Assert.Equal([done], closed.Chats.Select(c => c.Id));
        Assert.Null(all.NextAfterId);
        Assert.All(all.Chats, c => { Assert.True(c.IsGuest); Assert.Null(c.CustomerName); });
        Assert.NotNull(all.Chats[0].LastMessageAt);
        Assert.Null(all.Chats[1].LastMessageAt);
        Assert.NotNull(closed.Chats[0].ClosedAt);
    }

    [Fact]
    public async Task AssignedList_IsPaginatedAndResumesFromTheLastId()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System); var a = await AgentAsync(db, "Alice");
        var ids = new List<long>();
        for (var i = 0; i < 52; i++) ids.Add(await ClaimedGuestChatAsync(s, a, $"g{i}"));

        var first = await s.AssignedAsync(new(a.Id, null), "active", 0, default);
        Assert.Equal(50, first.Chats.Count);
        Assert.Equal(ids[49], first.NextAfterId);
        var second = await s.AssignedAsync(new(a.Id, null), "active", first.NextAfterId!.Value, default); // reconnect and resume
        Assert.Equal(ids.Skip(50), second.Chats.Select(c => c.Id));
        Assert.Null(second.NextAfterId);
    }

    [Fact]
    public async Task AssignedList_RejectsOtherRolesBadStatesAndBadCursors()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System); var a = await AgentAsync(db, "Alice");
        var fixture = await ReviewFixture.SeedAsync(db);
        Assert.Equal(403, await StatusOf(() => s.AssignedAsync(new(fixture.Buyer.Id, null), null, 0, default)));
        Assert.Equal(403, await StatusOf(() => s.AssignedAsync(new(null, "guest"), null, 0, default)));
        Assert.Equal(400, await StatusOf(() => s.AssignedAsync(new(a.Id, null), "waiting", 0, default)));
        Assert.Equal(400, await StatusOf(() => s.AssignedAsync(new(a.Id, null), "all", -1, default)));
    }

    [Fact]
    public async Task AssignedList_NamesALoggedInCustomerButNeverShowsEmail()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System); var a = await AgentAsync(db, "Alice");
        var fixture = await ReviewFixture.SeedAsync(db);
        var chat = await s.StartAsync(new(fixture.Buyer.Id, null), default);
        await s.ClaimAsync(new(a.Id, null), chat.Id, default);

        var page = await s.AssignedAsync(new(a.Id, null), null, 0, default);

        var row = Assert.Single(page.Chats);
        Assert.False(row.IsGuest);
        Assert.Equal("Buyer", row.CustomerName);
        Assert.DoesNotContain(fixture.Buyer.Email, System.Text.Json.JsonSerializer.Serialize(page));
    }

    [Fact]
    public async Task Close_IsIdempotentAndKeepsTheFirstClosedTime()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System); var a = await AgentAsync(db, "Alice");
        var id = await ClaimedGuestChatAsync(s, a);

        var first = await s.CloseAsync(new(a.Id, null), id, default);
        var second = await s.CloseAsync(new(a.Id, null), id, default);

        Assert.Equal("Closed", first.Status);
        Assert.NotNull(first.ClosedAt);
        Assert.Equal(first, second);
        Assert.Equal(ConversationStatus.Closed, (await db.Conversations.SingleAsync()).Status);
    }

    [Fact]
    public async Task Close_IsDeniedToOtherAgentsCustomersGuestsAndWaitingChats()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System);
        var a = await AgentAsync(db, "Alice"); var b = await AgentAsync(db, "Bob");
        var fixture = await ReviewFixture.SeedAsync(db);
        var id = await ClaimedGuestChatAsync(s, a);
        var waiting = (await s.StartAsync(new(null, "w"), default)).Id;

        Assert.Equal(404, await StatusOf(() => s.CloseAsync(new(b.Id, null), id, default)));
        Assert.Equal(404, await StatusOf(() => s.CloseAsync(new(a.Id, null), waiting, default)));
        Assert.Equal(404, await StatusOf(() => s.CloseAsync(new(a.Id, null), 9999, default)));
        Assert.Equal(403, await StatusOf(() => s.CloseAsync(new(fixture.Buyer.Id, null), id, default)));
        Assert.Equal(403, await StatusOf(() => s.CloseAsync(new(null, "guest"), id, default)));
        Assert.Equal(ConversationStatus.Active, (await db.Conversations.SingleAsync(c => c.Id == id)).Status);
    }

    [Fact]
    public async Task AClosedChat_RejectsNewMessagesAndClaims_ButStaysReadableForParticipants()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System);
        var a = await AgentAsync(db, "Alice"); var b = await AgentAsync(db, "Bob");
        var guest = new ChatActor(null, "guest");
        var id = await ClaimedGuestChatAsync(s, a);
        await s.SendAsync(guest, id, "before", default);
        await s.CloseAsync(new(a.Id, null), id, default);

        Assert.Equal(409, await StatusOf(() => s.SendAsync(guest, id, "after", default)));
        Assert.Equal(409, await StatusOf(() => s.SendAsync(new(a.Id, null), id, "after", default)));
        Assert.Equal(409, await StatusOf(() => s.ClaimAsync(new(b.Id, null), id, default)));
        Assert.Equal("before", Assert.Single((await s.HistoryAsync(guest, id, 0, default)).Messages).Body);
        Assert.Single((await s.HistoryAsync(new(a.Id, null), id, 0, default)).Messages);
        Assert.NotNull(await s.ContextAsync(new(a.Id, null), id, default));
        Assert.Equal(404, await StatusOf(() => s.HistoryAsync(new(b.Id, null), id, 0, default)));
    }

    [Fact]
    public async Task Context_HasNameEmailAndTheLatestDeliveryStatusOfEachOrder_AndNothingPrivate()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System); var a = await AgentAsync(db, "Alice");
        var fixture = await ReviewFixture.SeedAsync(db, OrderStatus.InTransit);
        var order = await db.Orders.SingleAsync();
        db.Deliveries.Add(new Delivery { OrderId = order.Id, UserId = fixture.Buyer.Id, AddressSnapshot = "Private address", Status = OrderStatus.InTransit });
        await db.SaveChangesAsync();
        var chat = await s.StartAsync(new(fixture.Buyer.Id, null), default);
        await s.ClaimAsync(new(a.Id, null), chat.Id, default);

        var context = await s.ContextAsync(new(a.Id, null), chat.Id, default);

        Assert.Equal(fixture.Buyer.Id, context.CustomerId);
        Assert.Equal("Buyer", context.Name);
        Assert.Equal(fixture.Buyer.Email, context.Email);
        var summary = Assert.Single(context.Orders);
        Assert.Equal(order.Id, summary.Id);
        Assert.Equal("InTransit", summary.DeliveryStatus);
        var json = System.Text.Json.JsonSerializer.Serialize(context);
        foreach (var secret in new[] { "PasswordHash", fixture.Buyer.PasswordHash, "Private address", "TAX", "taxId", "address" })
            Assert.DoesNotContain(secret, json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Context_OfAnOrderWithoutDeliveryHasNullDeliveryStatus_AndGuestsHaveNoAccountData()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System); var a = await AgentAsync(db, "Alice");
        var fixture = await ReviewFixture.SeedAsync(db, OrderStatus.Processing);
        var customerChat = await s.StartAsync(new(fixture.Buyer.Id, null), default);
        await s.ClaimAsync(new(a.Id, null), customerChat.Id, default);
        var guestChat = await ClaimedGuestChatAsync(s, a);

        Assert.Null(Assert.Single((await s.ContextAsync(new(a.Id, null), customerChat.Id, default)).Orders).DeliveryStatus);
        var guest = await s.ContextAsync(new(a.Id, null), guestChat, default);
        Assert.Null(guest.CustomerId); Assert.Null(guest.Name); Assert.Null(guest.Email);
        Assert.Empty(guest.Cart); Assert.Empty(guest.Orders); Assert.Empty(guest.Wishlist);
    }

    [Fact]
    public async Task ADeactivatedAgent_LosesEveryAgentOperationImmediately()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System); var a = await AgentAsync(db, "Alice");
        var id = await ClaimedGuestChatAsync(s, a);
        var user = await db.Users.SingleAsync(u => u.Id == a.Id); user.IsActive = false; await db.SaveChangesAsync();

        Assert.Equal(403, await StatusOf(() => s.AssignedAsync(new(a.Id, null), null, 0, default)));
        Assert.Equal(403, await StatusOf(() => s.CloseAsync(new(a.Id, null), id, default)));
        Assert.Equal(403, await StatusOf(() => s.ContextAsync(new(a.Id, null), id, default)));
        Assert.Equal(404, await StatusOf(() => s.HistoryAsync(new(a.Id, null), id, 0, default)));
    }

    [Fact]
    public async Task AfterAReconnect_HistoryResumesFromTheLastMessageAndTheClosedStateSurvives()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System); var a = await AgentAsync(db, "Alice");
        var guest = new ChatActor(null, "guest"); var id = await ClaimedGuestChatAsync(s, a);
        var first = await s.SendAsync(guest, id, "one", default);
        await s.SendAsync(new(a.Id, null), id, "two", default);
        await s.CloseAsync(new(a.Id, null), id, default);

        var resumed = await s.HistoryAsync(guest, id, first.Id, default);

        Assert.Equal(["two"], resumed.Messages.Select(m => m.Body));
        Assert.Equal("Closed", Assert.Single((await s.AssignedAsync(new(a.Id, null), "closed", 0, default)).Chats).Status);
    }

    [Fact]
    public async Task CompetingClaims_LeaveOneOwner_AndOnlyThatAgentSeesItInTheList()
    {
        await using var db = Db(); var s = new ChatService(db, TimeProvider.System);
        var a = await AgentAsync(db, "Alice"); var b = await AgentAsync(db, "Bob");
        var chat = await s.StartAsync(new(null, "guest"), default);
        await s.ClaimAsync(new(a.Id, null), chat.Id, default);

        Assert.Equal(409, await StatusOf(() => s.ClaimAsync(new(b.Id, null), chat.Id, default)));
        Assert.Single((await s.AssignedAsync(new(a.Id, null), null, 0, default)).Chats);
        Assert.Empty((await s.AssignedAsync(new(b.Id, null), null, 0, default)).Chats);
    }
}
