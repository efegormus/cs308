using System.Text.Json.Serialization;

namespace OnlineStore.Returns;

// POST /api/customer/orders/{orderId}/returns. Reason is optional free text (at most 500 characters).
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ReturnRequestInput(long ProductId, int Quantity, string? Reason)
{
    public const int MaxReasonLength = 500;

    public Dictionary<string, string[]> Validate()
    {
        var errors = new Dictionary<string, string[]>();
        if (ProductId <= 0) errors["productId"] = ["Choose a product of the order."];
        if (Quantity <= 0) errors["quantity"] = ["Choose at least one item to return."];
        if (Reason is { Length: > MaxReasonLength }) errors["reason"] = [$"Keep the reason under {MaxReasonLength} characters."];
        return errors;
    }
}

// One return request as the customer and the sales manager see it. UnitPrice is the price paid at purchase time
// (discount included) and RefundAmount = UnitPrice x Quantity. RefundedAt is set once the refund was paid.
public sealed record ReturnRequestView(long Id, long OrderId, long ProductId, string ProductName, string CustomerName,
    int Quantity, decimal UnitPrice, decimal ListUnitPrice, decimal? DiscountRate, decimal RefundAmount, string Reason,
    string Status, DateTime? PurchasedAt, DateTime RequestedAt, DateTime? ReviewedAt, string? ReviewNote, DateTime? RefundedAt);

// NextBeforeId is the id to send as ?beforeId= for the next (older) page, or null on the last page.
public sealed record ReturnRequestPage(IReadOnlyList<ReturnRequestView> Items, long? NextBeforeId);
