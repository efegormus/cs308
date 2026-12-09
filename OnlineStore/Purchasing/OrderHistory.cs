using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Models;
using OnlineStore.Returns;

namespace OnlineStore.Purchasing;

// One row of the customer's order history (SCRUM-76). Status is Processing, InTransit, Delivered or Cancelled.
public sealed record OrderSummary(long OrderId, string Status, string PaymentStatus, DateTime? PurchasedAt,
    DateTime? DeliveredAt, int ItemCount, decimal Total, string InvoiceStatus, string? InvoiceUrl,
    IReadOnlyList<OrderReviewItem>? ReviewItems = null, DateTime? ReturnDeadline = null, bool CanReturn = false,
    IReadOnlyList<OrderReturnItem>? ReturnItems = null);

public sealed record OrderReviewItem(long ProductId, string Name, bool CanRate, bool CanComment);

// SCRUM-89: a delivered line and its return counters. Returnable units can still be asked for (CanReturn on the order
// says whether the 30-day window is open); Pending units wait for the sales manager; Refunded units were paid back.
public sealed record OrderReturnItem(long ProductId, string Name, decimal UnitPrice, int Returnable, int Pending, int Refunded);

// NextBeforeId is the id to send as ?beforeId= for the next (older) page, or null on the last page.
public sealed record OrderHistoryPage(IReadOnlyList<OrderSummary> Orders, long? NextBeforeId);

public static class OrderHistory
{
    public const int PageSize = 20;

    // The customer's paid orders, newest first (a cancelled order whose payment was paid back is Refunded and stays in the
    // list, SCRUM-209). Unpaid attempts are not orders the customer has placed yet.
    // Only the rows of this customer are read, so one customer can never see another one's orders.
    public static async Task<OrderHistoryPage> ListAsync(StoreDbContext db, long userId, long? beforeId,
        CancellationToken cancellationToken, int pageSize = PageSize, DateTime? now = null)
    {
        var at = now ?? DateTime.UtcNow;
        var query = db.Orders.AsNoTracking()
            .Where(order => order.UserId == userId
                && (order.PaymentStatus == PaymentStatus.Confirmed || order.PaymentStatus == PaymentStatus.Refunded));
        if (beforeId is > 0) query = query.Where(order => order.Id < beforeId);

        // One extra row tells whether an older page exists.
        var rows = await query.OrderByDescending(order => order.Id).Take(pageSize + 1)
            .Select(order => new
            {
                order.Id, order.Status, order.PaymentStatus, order.PurchasedAt, order.DeliveredAt,
                ItemCount = order.OrderItems.Sum(line => line.Quantity),
                Total = order.OrderItems.Sum(line => line.UnitPrice * line.Quantity),
                InvoiceReady = order.Invoice != null && order.Invoice.ProtectedDocumentKey != null,
                ReviewItems = order.OrderItems.Where(line => order.Status == OrderStatus.Delivered && line.DeliveredQuantity > 0)
                    .Select(line => new OrderReviewItem(line.ProductId, line.ProductName,
                        !db.Ratings.Any(r => r.UserId == userId && r.ProductId == line.ProductId),
                        !db.Comments.Any(c => c.UserId == userId && c.ProductId == line.ProductId))).ToList(),
                ReturnItems = order.OrderItems.Where(line => order.Status == OrderStatus.Delivered && line.DeliveredQuantity > 0)
                    .Select(line => new { line.ProductId, line.ProductName, line.UnitPrice, line.DeliveredQuantity,
                        line.ReturnRequestedQuantity, line.RefundedQuantity }).ToList()
            })
            .ToListAsync(cancellationToken);

        var page = rows.Take(pageSize).Select(row => new OrderSummary(row.Id, row.Status.ToString(),
            row.PaymentStatus.ToString(), row.PurchasedAt, row.DeliveredAt, row.ItemCount, row.Total,
            row.InvoiceReady ? "Ready" : "Pending",
            row.InvoiceReady ? $"/api/customer/orders/{row.Id}/invoice" : null, row.ReviewItems,
            row.Status == OrderStatus.Delivered ? ReturnPolicy.Deadline(row.PurchasedAt) : null,
            row.Status == OrderStatus.Delivered && ReturnPolicy.IsWithinWindow(row.PurchasedAt, at),
            row.ReturnItems.Select(line => new OrderReturnItem(line.ProductId, line.ProductName, line.UnitPrice,
                ReturnPolicy.ReturnableQuantity(line.DeliveredQuantity, line.ReturnRequestedQuantity),
                line.ReturnRequestedQuantity - line.RefundedQuantity, line.RefundedQuantity)).ToList())).ToList();
        return new OrderHistoryPage(page, rows.Count > pageSize ? page[^1].OrderId : null);
    }
}
