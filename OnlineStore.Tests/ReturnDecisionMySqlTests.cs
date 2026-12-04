using Microsoft.EntityFrameworkCore;
using OnlineStore.Models;
using OnlineStore.Pricing;
using OnlineStore.Purchasing;
using OnlineStore.Returns;
using static OnlineStore.Tests.ReturnRequestMySqlTests;

namespace OnlineStore.Tests;

// SCRUM-90 on real MySQL: the sales manager approves (stock back, paid price refunded once, customer told) or rejects
// (units returnable again, customer told) a return request. The refund email goes through the email outbox (SCRUM-161).
[Collection("MySql")]
public class ReturnDecisionMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>
{
    private const int StockAfterPurchase = 3;

    private sealed class FailingSender : IDiscountEmailSender
    {
        public Task SendAsync(DiscountEmailMessage message, CancellationToken ct) => throw new InvalidOperationException("SMTP down");
    }

    private async Task<(Purchase P, long ReturnId)> RequestedAsync(int quantity = 1, bool discounted = false)
    {
        var p = await PurchaseAsync(fixture, discounted: discounted);
        await using var db = fixture.Create();
        var view = await new ReturnService(db, TimeProvider.System).RequestAsync(p.Buyer.Id, p.OrderId,
            new ReturnRequestInput(p.Product.Id, quantity, "Broken"), default);
        return (p, view.Id);
    }

    private async Task<ReturnDecision> DecideAsync(Purchase p, long id, bool approve, string? note = null, IDiscountEmailSender? mail = null)
    {
        await using var db = fixture.Create();
        var service = new ReturnDecisionService(db, TimeProvider.System, new ReturnService(db, TimeProvider.System), mail);
        return approve ? await service.ApproveAsync(p.Manager.Id, id, default) : await service.RejectAsync(p.Manager.Id, id, note, default);
    }

    private sealed class TimeoutSender : IDiscountEmailSender
    {
        public Task SendAsync(DiscountEmailMessage message, CancellationToken ct) => throw new TimeoutException();
    }

    private async Task<bool> DispatchAsync(IDiscountEmailSender mail)
    {
        await using var db = fixture.Create();
        return await new RefundNoticeDispatcher(db, mail, TimeProvider.System).DispatchOneAsync(default);
    }

    private async Task<InvoiceEmailDelivery> ReadOutboxAsync()
    {
        await using var db = fixture.Create();
        return await db.InvoiceEmailDeliveries.AsNoTracking().SingleAsync();
    }

    private async Task<int> StockAsync(Purchase p)
    {
        await using var db = fixture.Create();
        return await db.Products.AsNoTracking().Where(x => x.Id == p.Product.Id).Select(x => x.StockQuantity).SingleAsync();
    }

    [MySqlFact]
    public async Task MySql_Approve_RestoresStockRefundsThePaidPriceAndTellsTheCustomer()
    {
        var (p, id) = await RequestedAsync(quantity: 2, discounted: true);
        var mail = new LocalDiscountEmailSender();
        var result = await DecideAsync(p, id, approve: true, mail: mail);

        Assert.False(result.AlreadyDecided);
        Assert.Equal(2, result.StockRestored);
        Assert.Equal(170m, result.Refunded);
        Assert.Equal("Approved", result.Request.Status);
        Assert.NotNull(result.Request.RefundedAt);
        Assert.Equal(StockAfterPurchase + 2, await StockAsync(p));

        await using var check = fixture.Create();
        var refund = await check.Refunds.AsNoTracking().SingleAsync();
        Assert.Equal("Return", refund.Reason);
        Assert.Equal(170m, refund.Amount);
        Assert.Equal(id, refund.ReturnRequestId);
        Assert.Equal("Completed", refund.Status);
        var stored = await check.ReturnRequests.AsNoTracking().SingleAsync();
        Assert.Equal(p.Manager.Id, stored.ReviewedByUserId);
        Assert.NotNull(stored.ReceivedAt);
        var line = await check.OrderItems.AsNoTracking().SingleAsync(x => x.OrderId == p.OrderId);
        Assert.Equal(2, line.RefundedQuantity);
        var notification = await check.Notifications.AsNoTracking().SingleAsync();
        Assert.Equal(NotificationKind.RefundApproved, notification.Kind);
        Assert.Equal(p.Buyer.Id, notification.UserId);

        // SCRUM-161: the refund email is not sent inline; it waits in the email outbox, tied to the refund.
        Assert.Empty(mail.Messages);
        var queued = await check.InvoiceEmailDeliveries.AsNoTracking().SingleAsync();
        Assert.Equal("RefundNotice", queued.Kind);
        Assert.Equal(refund.Id, queued.RefundId);
        Assert.Null(queued.InvoiceId);
        Assert.Equal("Pending", queued.Status);

        Assert.True(await DispatchAsync(mail));
        var email = Assert.Single(mail.Messages);
        Assert.Equal("return-buyer@example.com", email.Recipient);
        Assert.Contains("170.00 TRY", email.Body);
        Assert.Equal("Sent", (await ReadOutboxAsync()).Status);
        Assert.False(await DispatchAsync(mail));
        Assert.Single(mail.Messages);
    }

    [MySqlFact]
    public async Task MySql_Approve_Twice_RefundsAndRestocksOnlyOnce()
    {
        var (p, id) = await RequestedAsync();
        var results = await Task.WhenAll(DecideAsync(p, id, true), DecideAsync(p, id, true));
        Assert.Equal(1, results.Count(result => !result.AlreadyDecided));
        Assert.Equal(StockAfterPurchase + 1, await StockAsync(p));
        await using var check = fixture.Create();
        Assert.Equal(1, await check.Refunds.CountAsync());
        Assert.Equal(1, await check.Notifications.CountAsync());
        Assert.Equal(1, await check.InvoiceEmailDeliveries.CountAsync());
    }

    [MySqlFact]
    public async Task MySql_Reject_KeepsStockFreesTheUnitsAndTellsTheCustomer()
    {
        var (p, id) = await RequestedAsync(quantity: 2);
        var mail = new LocalDiscountEmailSender();
        var result = await DecideAsync(p, id, approve: false, note: "The box was opened", mail: mail);

        Assert.Equal("Rejected", result.Request.Status);
        Assert.Equal("The box was opened", result.Request.ReviewNote);
        Assert.Equal(0m, result.Refunded);
        Assert.Equal(StockAfterPurchase, await StockAsync(p));
        await using var check = fixture.Create();
        Assert.Empty(await check.Refunds.ToListAsync());
        Assert.Equal(0, (await check.OrderItems.AsNoTracking().SingleAsync(x => x.OrderId == p.OrderId)).ReturnRequestedQuantity);
        Assert.Equal(NotificationKind.ReturnRejected, (await check.Notifications.AsNoTracking().SingleAsync()).Kind);
        Assert.Contains("The box was opened", Assert.Single(mail.Messages).Body);

        // The freed units can be asked for again.
        var again = await new ReturnService(check, TimeProvider.System).RequestAsync(p.Buyer.Id, p.OrderId,
            new ReturnRequestInput(p.Product.Id, 2, null), default);
        Assert.Equal("Requested", again.Status);
    }

    [MySqlFact]
    public async Task MySql_OppositeDecision_IsAConflictAndChangesNothing()
    {
        var (p, id) = await RequestedAsync();
        await DecideAsync(p, id, approve: true);
        var conflict = await Assert.ThrowsAsync<PurchaseException>(() => DecideAsync(p, id, approve: false));
        Assert.Equal(409, conflict.Status);
        Assert.Equal(StockAfterPurchase + 1, await StockAsync(p));

        var (q, other) = await RequestedAsync();
        await DecideAsync(q, other, approve: false);
        Assert.Equal(409, (await Assert.ThrowsAsync<PurchaseException>(() => DecideAsync(q, other, approve: true))).Status);
        Assert.Equal(StockAfterPurchase, await StockAsync(q));
    }

    [MySqlFact]
    public async Task MySql_UnknownReturn_Is404()
    {
        var (p, id) = await RequestedAsync();
        Assert.Equal(404, (await Assert.ThrowsAsync<PurchaseException>(() => DecideAsync(p, id + 1000, true))).Status);
    }

    [MySqlFact]
    public async Task MySql_RefundEmail_UnexpectedFailureStopsWithoutUndoingTheApproval()
    {
        var (p, id) = await RequestedAsync();
        var result = await DecideAsync(p, id, approve: true);
        Assert.Equal("Approved", result.Request.Status);

        Assert.True(await DispatchAsync(new FailingSender()));
        var failed = await ReadOutboxAsync();
        Assert.Equal("Failed", failed.Status); // An unexpected error is not retried forever, like invoice emails.
        Assert.Equal(1, failed.AttemptCount);
        Assert.Equal("unexpected_failure", failed.LastErrorCode);
        Assert.Equal(StockAfterPurchase + 1, await StockAsync(p));
        await using var check = fixture.Create();
        Assert.Equal(ReturnStatus.Approved, (await check.ReturnRequests.AsNoTracking().SingleAsync()).Status);
    }

    [MySqlFact]
    public async Task MySql_RefundEmail_TransientFailureIsRetriedLater()
    {
        var (p, id) = await RequestedAsync();
        await DecideAsync(p, id, approve: true);
        Assert.True(await DispatchAsync(new TimeoutSender()));
        var pending = await ReadOutboxAsync();
        Assert.Equal("Pending", pending.Status);
        Assert.Equal("send_timeout", pending.LastErrorCode);
        Assert.True(pending.NextAttemptAt > DateTime.UtcNow);
        Assert.False(await DispatchAsync(new LocalDiscountEmailSender())); // Not due yet.
    }

    [MySqlFact]
    public async Task MySql_Reject_HasNoRefundSoItsEmailIsSentDirectly()
    {
        var (p, id) = await RequestedAsync();
        var mail = new LocalDiscountEmailSender();
        await DecideAsync(p, id, approve: false, mail: mail);
        Assert.Single(mail.Messages);
        await using var check = fixture.Create();
        Assert.Empty(await check.InvoiceEmailDeliveries.ToListAsync());
    }
}
