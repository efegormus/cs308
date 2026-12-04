using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Models;
using OnlineStore.Pricing;
using OnlineStore.Purchasing;

namespace OnlineStore.Returns;

// POST /api/sales/returns/{id}/reject. The note is shown to the customer (at most 500 characters).
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ReturnDecisionInput(string? Note)
{
    public Dictionary<string, string[]> Validate() => Note is { Length: > ReturnRequestInput.MaxReasonLength }
        ? new() { ["note"] = [$"Keep the note under {ReturnRequestInput.MaxReasonLength} characters."] }
        : [];
}

// AlreadyDecided is true when an earlier call made the same decision; nothing changed then.
public sealed record ReturnDecision(ReturnRequestView Request, bool AlreadyDecided, int StockRestored, decimal Refunded);

// SCRUM-90: the sales manager approves a return once the product is back (stock goes up, the paid price is refunded)
// or rejects it (the units become returnable again). The customer gets an in-app notification and an email.
public sealed class ReturnDecisionService(StoreDbContext db, TimeProvider clock, ReturnService returns,
    IDiscountEmailSender? mail = null, ILogger<ReturnDecisionService>? log = null)
{
    public async Task<ReturnDecision> ApproveAsync(long managerId, long returnId, CancellationToken ct)
    {
        var (decision, email) = await DecideAsync(managerId, returnId, approve: true, note: null, ct);
        await SendAsync(email, returnId, ct);
        return decision;
    }

    public async Task<ReturnDecision> RejectAsync(long managerId, long returnId, string? note, CancellationToken ct)
    {
        var (decision, email) = await DecideAsync(managerId, returnId, approve: false, note, ct);
        await SendAsync(email, returnId, ct);
        return decision;
    }

    // Locks in the same order as checkout, cancellation and new return requests: the order, then the order line, then
    // the return request. A second manager (or a double click) waits and then sees the decision that was already made.
    private async Task<(ReturnDecision Decision, DiscountEmailMessage? Email)> DecideAsync(long managerId, long returnId,
        bool approve, string? note, CancellationToken ct)
    {
        var target = await db.ReturnRequests.AsNoTracking().Where(request => request.Id == returnId)
            .Select(request => new { request.OrderItemId, request.OrderItem.OrderId }).SingleOrDefaultAsync(ct)
            ?? throw new PurchaseException(404, "Return request not found.");

        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        var order = (await db.Orders.FromSqlInterpolated(
            $"SELECT * FROM Orders WHERE Id = {target.OrderId} FOR UPDATE").ToListAsync(ct)).Single();
        var line = (await db.OrderItems.FromSqlInterpolated(
            $"SELECT * FROM OrderItems WHERE Id = {target.OrderItemId} FOR UPDATE").ToListAsync(ct)).Single();
        var request = (await db.ReturnRequests.FromSqlInterpolated(
            $"SELECT * FROM ReturnRequests WHERE Id = {returnId} FOR UPDATE").ToListAsync(ct)).Single();

        var wanted = approve ? ReturnStatus.Approved : ReturnStatus.Rejected;
        if (request.Status == wanted)
            return (new ReturnDecision(await returns.ViewAsync(returnId, ct), true, 0, 0m), null);
        if (request.Status is ReturnStatus.Approved or ReturnStatus.Rejected)
            throw new PurchaseException(409, $"This return was already {request.Status.ToString().ToLowerInvariant()}.");

        var now = clock.GetUtcNow().UtcDateTime;
        now = now.AddTicks(-(now.Ticks % 10)); // Match MySQL datetime(6) before persisting and returning it.
        request.Status = wanted;
        request.ReviewedByUserId = managerId;
        request.ReviewedAt = now;
        request.ReviewNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();

        var amount = ReturnPolicy.RefundAmount(line.UnitPrice, request.Quantity);
        var money = amount.ToString("0.00", CultureInfo.InvariantCulture);
        string title, body;
        if (approve)
        {
            // Approving confirms that the product arrived back, so receipt and approval are stored together.
            request.ReceivedAt = now;
            line.RefundedQuantity += request.Quantity;
            var quantity = request.Quantity;
            var changed = await db.Products.Where(product => product.Id == line.ProductId)
                .ExecuteUpdateAsync(update => update.SetProperty(product => product.StockQuantity,
                    product => product.StockQuantity + quantity), ct);
            if (changed != 1) throw new PurchaseException(409, "The product of this return no longer exists.");

            // Like a cancellation, the mock gateway has no refund call, so the refund is Completed right away. One refund
            // per return request is enforced by UX_Refunds_ReturnRequest and the idempotency key.
            if (amount > 0)
            {
                var payment = await db.Payments.SingleAsync(value => value.OrderId == order.Id
                    && value.Status == PaymentStatus.Confirmed, ct);
                db.Refunds.Add(new Refund
                {
                    OrderId = order.Id, PaymentId = payment.Id, ReturnRequest = request, Reason = "Return", Amount = amount,
                    IdempotencyKey = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"return:{returnId}"))),
                    Status = "Completed", CreatedAt = now, RefundedAt = now
                });
            }
            title = "Your return was approved";
            body = $"We received {request.Quantity} x {line.ProductName} from order #{order.Id} and refunded {money} TRY, "
                + "the price you paid, to your card.";
        }
        else
        {
            // The units are no longer reserved, so they can be asked for again while the 30-day window is open.
            line.ReturnRequestedQuantity -= request.Quantity;
            title = "Your return request was rejected";
            body = $"Your request to return {request.Quantity} x {line.ProductName} from order #{order.Id} was rejected."
                + (request.ReviewNote is null ? "" : $" Note from the sales team: {request.ReviewNote}");
        }
        db.Notifications.Add(new Notification
        {
            UserId = order.UserId, ProductId = line.ProductId, Kind = approve ? NotificationKind.RefundApproved : NotificationKind.ReturnRejected,
            Title = title, Body = body.Length > 1000 ? body[..1000] : body, DeduplicationKey = $"return:{returnId}:{wanted}", CreatedAt = now
        });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        var email = string.IsNullOrWhiteSpace(order.EmailSnapshot) ? null
            : new DiscountEmailMessage(order.EmailSnapshot, title, body, $"<return-{returnId}-{wanted.ToString().ToLowerInvariant()}@onlinestore.invalid>");
        return (new ReturnDecision(await returns.ViewAsync(returnId, ct), false, approve ? request.Quantity : 0,
            approve ? amount : 0m), email);
    }

    // The email goes out after the commit, through the same plain-text sender (Local or SMTP) as the wishlist discount
    // emails. A mail problem never undoes the decision: the in-app notification is already stored.
    private async Task SendAsync(DiscountEmailMessage? email, long returnId, CancellationToken ct)
    {
        if (email is null || mail is null) return;
        try { await mail.SendAsync(email, ct); }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            log?.LogWarning("Return email for request {ReturnId} could not be sent ({Error}).", returnId, e.GetType().Name);
        }
    }
}
