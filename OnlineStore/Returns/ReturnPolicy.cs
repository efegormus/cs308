using OnlineStore.Models;

namespace OnlineStore.Returns;

// SCRUM-89, course requirement 16: a customer may return delivered products within 30 days of the purchase.
// Pure rules, so they are unit tested without a database. ReturnService applies them under row locks.
public static class ReturnPolicy
{
    public static readonly TimeSpan Window = TimeSpan.FromDays(30);

    // The clock starts at the confirmed purchase (Orders.PurchasedAt, UTC). Delivery does not restart it, and an order
    // without a purchase time is never guessed from its delivery date: it simply has no return window.
    public static DateTime? Deadline(DateTime? purchasedAt) => purchasedAt?.Add(Window);

    // The last moment of the window still counts (exactly 30 days after the purchase).
    public static bool IsWithinWindow(DateTime? purchasedAt, DateTime nowUtc) =>
        Deadline(purchasedAt) is { } deadline && nowUtc <= deadline;

    // Units of a line that can still be asked for: delivered units minus those already in a request that was not
    // rejected (pending or refunded). A rejected request gives its units back.
    public static int ReturnableQuantity(int deliveredQuantity, int returnRequestedQuantity) =>
        Math.Max(0, deliveredQuantity - returnRequestedQuantity);

    // The refund is the price the customer actually paid per unit (after any discount at purchase time), never the
    // product's current or list price.
    public static decimal RefundAmount(decimal paidUnitPrice, int quantity)
    {
        if (quantity <= 0) throw new ArgumentOutOfRangeException(nameof(quantity));
        if (paidUnitPrice < 0) throw new ArgumentOutOfRangeException(nameof(paidUnitPrice));
        return Math.Round(paidUnitPrice * quantity, 2, MidpointRounding.AwayFromZero);
    }

    // Why a return of this line cannot be requested now, or null when it can. Status codes follow the API: 409 for a
    // state that does not allow a return, 400 for a quantity the customer can fix.
    public static (int Status, string Message)? Check(OrderStatus status, PaymentStatus payment, DateTime? purchasedAt,
        int deliveredQuantity, int returnRequestedQuantity, int quantity, DateTime nowUtc)
    {
        if (quantity <= 0) return (400, "Choose at least one item to return.");
        if (payment != PaymentStatus.Confirmed || status != OrderStatus.Delivered || deliveredQuantity <= 0)
            return (409, "Only delivered products can be returned.");
        if (purchasedAt is null) return (409, "This order has no purchase date, so it cannot be returned online.");
        if (!IsWithinWindow(purchasedAt, nowUtc))
            return (409, $"The 30-day return period for this order ended on {Deadline(purchasedAt):yyyy-MM-dd}.");
        var returnable = ReturnableQuantity(deliveredQuantity, returnRequestedQuantity);
        if (returnable == 0) return (409, "Every delivered unit of this product is already in a return request.");
        if (quantity > returnable) return (400, $"You can return at most {returnable} of this product.");
        return null;
    }
}
