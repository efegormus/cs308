using System.Data;
using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Models;
using OnlineStore.Purchasing;

namespace OnlineStore.Returns;

// SCRUM-89: customers ask to return delivered products; the requests wait in the sales manager's queue.
public sealed class ReturnService(StoreDbContext db, TimeProvider clock)
{
    public const int PageSize = 50;

    // The order row is locked first (the same order as checkout, cancellation and delivery), then the order line. The
    // units asked for are reserved on the line (ReturnRequestedQuantity), so two requests at the same time can never
    // ask for more units than were delivered.
    public async Task<ReturnRequestView> RequestAsync(long userId, long orderId, ReturnRequestInput input, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        var order = (await db.Orders.FromSqlInterpolated(
            $"SELECT * FROM Orders WHERE Id = {orderId} AND UserId = {userId} FOR UPDATE").ToListAsync(ct)).SingleOrDefault()
            ?? throw new PurchaseException(404, "Order not found.");
        var line = (await db.OrderItems.FromSqlInterpolated(
            $"SELECT * FROM OrderItems WHERE OrderId = {orderId} AND ProductId = {input.ProductId} FOR UPDATE").ToListAsync(ct))
            .SingleOrDefault() ?? throw new PurchaseException(404, "This product is not part of the order.");

        var now = Now();
        if (ReturnPolicy.Check(order.Status, order.PaymentStatus, order.PurchasedAt, line.DeliveredQuantity,
                line.ReturnRequestedQuantity, input.Quantity, now) is { } blocked)
            throw new PurchaseException(blocked.Status, blocked.Message);

        line.ReturnRequestedQuantity += input.Quantity;
        var request = new ReturnRequest
        {
            OrderItemId = line.Id, UserId = userId, ProductId = line.ProductId, Quantity = input.Quantity,
            Reason = input.Reason?.Trim() ?? "", Status = ReturnStatus.Requested, RequestedAt = now
        };
        db.ReturnRequests.Add(request);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return await ViewAsync(request.Id, ct);
    }

    // The customer's own requests, newest first. Another customer's requests are never read.
    public Task<ReturnRequestPage> ListMineAsync(long userId, long? beforeId, CancellationToken ct) =>
        PageAsync(db.ReturnRequests.Where(request => request.UserId == userId), beforeId, ct);

    // The sales manager's queue, newest first. status = Requested shows only the requests that wait for a decision.
    public Task<ReturnRequestPage> ListAsync(ReturnStatus? status, long? beforeId, CancellationToken ct) =>
        PageAsync(status is { } wanted ? db.ReturnRequests.Where(request => request.Status == wanted) : db.ReturnRequests,
            beforeId, ct);

    public async Task<ReturnRequestView> ViewAsync(long id, CancellationToken ct) =>
        (await PageAsync(db.ReturnRequests.Where(request => request.Id == id), null, ct)).Items.SingleOrDefault()
        ?? throw new PurchaseException(404, "Return request not found.");

    private async Task<ReturnRequestPage> PageAsync(IQueryable<ReturnRequest> query, long? beforeId, CancellationToken ct)
    {
        if (beforeId is > 0) query = query.Where(request => request.Id < beforeId);
        var rows = await query.AsNoTracking().OrderByDescending(request => request.Id).Take(PageSize + 1)
            .Select(request => new
            {
                request.Id, request.OrderItem.OrderId, request.ProductId, request.OrderItem.ProductName,
                CustomerName = request.OrderItem.Order.CustomerNameSnapshot, request.Quantity, request.OrderItem.UnitPrice,
                request.OrderItem.ListUnitPrice, request.OrderItem.DiscountRate, request.Reason, request.Status,
                request.OrderItem.Order.PurchasedAt, request.RequestedAt, request.ReviewedAt, request.ReviewNote,
                RefundedAt = request.Refund == null ? null : request.Refund.RefundedAt
            }).ToListAsync(ct);
        var items = rows.Take(PageSize).Select(row => new ReturnRequestView(row.Id, row.OrderId, row.ProductId, row.ProductName,
            row.CustomerName ?? "", row.Quantity, row.UnitPrice, row.ListUnitPrice, row.DiscountRate,
            ReturnPolicy.RefundAmount(row.UnitPrice, row.Quantity), row.Reason, row.Status.ToString(), row.PurchasedAt,
            row.RequestedAt, row.ReviewedAt, row.ReviewNote, row.RefundedAt)).ToList();
        return new ReturnRequestPage(items, rows.Count > PageSize ? items[^1].Id : null);
    }

    private DateTime Now()
    {
        var now = clock.GetUtcNow().UtcDateTime;
        return now.AddTicks(-(now.Ticks % 10)); // Match MySQL datetime(6) before persisting and returning it.
    }
}
