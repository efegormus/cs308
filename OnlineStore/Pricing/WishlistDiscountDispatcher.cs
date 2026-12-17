using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Invoicing;
using OnlineStore.Models;

namespace OnlineStore.Pricing;

// SCRUM-233: sends the "WishlistDiscount" rows of the email outbox (EmailOutbox), one per customer and discount.
// The row is stored together with the in-app notifications (WishlistDiscountNotifier), so an SMTP failure or a restart
// never loses the intent to send. It uses the same lease, row lock and back-off rules as RefundNoticeDispatcher, and
// stops after MaxAttempts so a dead mailbox is not retried forever.
//
// Campaign rules, decided when the mail is about to go out:
//  - a campaign that has not started yet is still announced (the mail states its period);
//  - a cancelled or already ended campaign is never announced: the task stops with campaign_cancelled / campaign_ended;
//  - a customer who is deactivated, or no longer has any of the products on the wishlist, gets nothing.
public sealed class WishlistDiscountDispatcher(StoreDbContext db, IDiscountEmailSender sender, TimeProvider clock,
    ILogger<WishlistDiscountDispatcher>? log = null)
{
    public const string Kind = WishlistDiscountNotifier.Kind;
    public const int MaxAttempts = 6;

    // What happens to a task after a failed attempt: keep trying (Pending) or give up (Failed).
    public static (string Status, DateTime NextAttemptAt) AfterFailure(InvoiceEmailFailure failure, int attemptCount, DateTime now) =>
        failure.Retryable && attemptCount < MaxAttempts
            ? ("Pending", now.Add(InvoiceEmailDispatcher.RetryDelay(attemptCount)))
            : ("Failed", now);

    // Returns the stop code when the mail must not be sent, otherwise null.
    public static string? SkipReason(Discount? discount, bool recipientActive, int wishedProducts, DateTime now) =>
        discount is null || discount.CancelledAt is not null ? "campaign_cancelled"
        : discount.EndsAt <= now ? "campaign_ended"
        : !recipientActive ? "recipient_inactive"
        : wishedProducts == 0 ? "nothing_to_announce" : null;

    private sealed class SkipSend(string code) : Exception(code) { public string Code { get; } = code; }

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

        // The row lock is held while sending, so a second worker cannot send the same mail at the same time.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var delivery = (await db.InvoiceEmailDeliveries.FromSqlInterpolated(
            $"SELECT * FROM EmailOutbox WHERE Id = {id.Value} FOR UPDATE").AsNoTracking().ToListAsync(ct)).Single();
        if (delivery.SentAt != null || delivery.Status == "Failed" || delivery.LeaseToken != token) return false;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromMinutes(1));
        try
        {
            var discountId = delivery.DiscountId ?? throw new InvalidOperationException("Discount missing.");
            var discount = await db.Discounts.AsNoTracking().SingleOrDefaultAsync(d => d.Id == discountId, timeout.Token);
            var active = await db.Users.AsNoTracking().AnyAsync(u => u.Id == delivery.RecipientUserId && u.IsActive, timeout.Token);
            // Only the products this customer was told about and still has on the wishlist.
            var names = await db.Notifications.AsNoTracking()
                .Where(n => n.DiscountId == discountId && n.UserId == delivery.RecipientUserId
                    && n.Kind == NotificationKind.WishlistDiscount
                    && db.WishlistItems.Any(w => w.UserId == n.UserId && w.ProductId == n.ProductId))
                .OrderBy(n => n.Id).Select(n => n.Product!.Name).Distinct().ToListAsync(timeout.Token);
            var skip = SkipReason(discount, active, names.Count, clock.GetUtcNow().UtcDateTime);
            if (skip is not null) throw new SkipSend(skip);
            await sender.SendAsync(new DiscountEmailMessage(delivery.RecipientSnapshot, WishlistDiscountNotifier.Title,
                WishlistDiscountNotifier.EmailBody(discount!, names),
                $"<wishlist-discount-{discountId}-{delivery.RecipientUserId}@onlinestore.invalid>"), timeout.Token);
            ct.ThrowIfCancellationRequested();
        }
        catch (Exception e) when (!ct.IsCancellationRequested)
        {
            // Never store or log the exception text or the address: SMTP errors can contain them.
            var failure = e is SkipSend skip ? new InvoiceEmailFailure(skip.Code, false) : InvoiceEmailFailure.Classify(e);
            var at = clock.GetUtcNow().UtcDateTime;
            var (status, next) = AfterFailure(failure, delivery.AttemptCount, at);
            var code = status == "Failed" && failure.Retryable ? "retries_exhausted" : failure.Code;
            await db.InvoiceEmailDeliveries.Where(x => x.Id == id && x.LeaseToken == token)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.NextAttemptAt, next).SetProperty(x => x.LeaseUntil, (DateTime?)null)
                    .SetProperty(x => x.LeaseToken, (string?)null).SetProperty(x => x.LastErrorCode, code)
                    .SetProperty(x => x.Status, status), ct);
            log?.LogWarning("Wishlist discount email {DeliveryId} attempt {Attempt}: {ErrorCode}", id, delivery.AttemptCount, code);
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
