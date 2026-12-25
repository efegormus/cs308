using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Invoicing;
using OnlineStore.Pricing;

namespace OnlineStore.Returns;

// SCRUM-161: sends the "RefundNotice" rows of the email outbox (EmailOutbox), one per approved return. The row is
// stored in the same transaction as the refund, so the email can never be lost after a commit and is retried with
// the same lease, lock and back-off rules as the invoice emails (InvoiceEmailDispatcher).
public sealed class RefundNoticeDispatcher(StoreDbContext db, IDiscountEmailSender sender, TimeProvider clock,
    ILogger<RefundNoticeDispatcher>? log = null)
{
    public const string Kind = "RefundNotice";

    public async Task<bool> DispatchOneAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var id = await db.InvoiceEmailDeliveries.AsNoTracking()
            .Where(x => x.Kind == Kind && x.SentAt == null && x.Status != "Failed" && x.NextAttemptAt <= now
                && (x.LeaseUntil == null || x.LeaseUntil <= now))
            .OrderBy(x => x.NextAttemptAt).Select(x => (long?)x.Id).FirstOrDefaultAsync(ct);
        if (id is null) return false;
        var token = Guid.NewGuid().ToString("N");
        var lease = now.AddMinutes(5);
        var claimed = await db.InvoiceEmailDeliveries.Where(x => x.Id == id && x.SentAt == null && x.Status != "Failed"
                && x.NextAttemptAt <= now && (x.LeaseUntil == null || x.LeaseUntil <= now))
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.LeaseUntil, lease).SetProperty(x => x.LeaseToken, token)
                .SetProperty(x => x.Status, "Sending").SetProperty(x => x.LastAttemptAt, now)
                .SetProperty(x => x.AttemptCount, x => x.AttemptCount + 1), ct);
        if (claimed == 0) return false;

        // The row lock is held while sending, so a second worker cannot send the same notice at the same time.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var delivery = (await db.InvoiceEmailDeliveries.FromSqlInterpolated(
            $"SELECT * FROM EmailOutbox WHERE Id = {id.Value} FOR UPDATE").AsNoTracking().ToListAsync(ct)).Single();
        if (delivery.SentAt != null || delivery.Status == "Failed" || delivery.LeaseToken != token) return false;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromMinutes(1));
        try
        {
            var notice = await db.Refunds.AsNoTracking().Where(refund => refund.Id == delivery.RefundId && refund.ReturnRequest != null)
                .Select(refund => new
                {
                    refund.Id, refund.Amount, refund.ReturnRequest.Quantity, refund.ReturnRequest.OrderItem.ProductName,
                    refund.ReturnRequest.OrderItem.OrderId
                }).SingleOrDefaultAsync(timeout.Token) ?? throw new InvalidOperationException("Refund unavailable.");
            var (subject, body) = ReturnDecisionService.ApprovalText(notice.Quantity, notice.ProductName, notice.OrderId, notice.Amount);
            await sender.SendAsync(new DiscountEmailMessage(delivery.RecipientSnapshot, subject, body,
                $"<refund-{notice.Id}@onlinestore.invalid>"), timeout.Token);
            ct.ThrowIfCancellationRequested();
        }
        catch (Exception e) when (!ct.IsCancellationRequested)
        {
            // Never store or log the exception text: SMTP errors can contain the address.
            var failure = InvoiceEmailFailure.Classify(e);
            var (status, code) = InvoiceEmailDispatcher.AfterFailure(failure, delivery.AttemptCount);
            var next = clock.GetUtcNow().UtcDateTime.Add(InvoiceEmailDispatcher.RetryDelay(delivery.AttemptCount));
            await db.InvoiceEmailDeliveries.Where(x => x.Id == id && x.LeaseToken == token)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.NextAttemptAt, next).SetProperty(x => x.LeaseUntil, (DateTime?)null)
                    .SetProperty(x => x.LeaseToken, (string?)null).SetProperty(x => x.LastErrorCode, code)
                    .SetProperty(x => x.Status, status), ct);
            log?.LogWarning("Refund notice {DeliveryId} attempt {Attempt}: {ErrorCode}", id, delivery.AttemptCount, code);
            await transaction.CommitAsync(ct);
            return true;
        }
        var sent = clock.GetUtcNow().UtcDateTime;
        await db.InvoiceEmailDeliveries.Where(x => x.Id == id && x.LeaseToken == token)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Status, "Sent").SetProperty(x => x.SentAt, sent)
                .SetProperty(x => x.LeaseUntil, (DateTime?)null).SetProperty(x => x.LeaseToken, (string?)null)
                .SetProperty(x => x.LastErrorCode, (string?)null), ct);
        await transaction.CommitAsync(ct);
        return true;
    }
}
