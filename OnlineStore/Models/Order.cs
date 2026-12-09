namespace OnlineStore.Models;

public partial class Order
{
    public long Id { get; set; }
    public long UserId { get; set; }
    // A cart can produce at most one purchase, even with different retry keys.
    public long? SourceCartId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public OrderStatus Status { get; private set; } = OrderStatus.Processing;
    public PaymentStatus PaymentStatus { get; private set; } = PaymentStatus.Pending;
    public DateTime? PurchasedAt { get; private set; }
    public DateTime? DeliveredAt { get; private set; }

    // Customer data as it was at purchase time. Later profile edits do not change old orders.
    public string? CustomerNameSnapshot { get; set; }
    public string? TaxIdSnapshot { get; set; }
    public string? EmailSnapshot { get; set; }
    public string? AddressSnapshot { get; set; }

    // Updated by MySQL on every change, so two users cannot silently overwrite each other's update.
    public DateTime RowVersion { get; set; }

    public User User { get; set; } = null!;
    public ICollection<OrderItem> OrderItems { get; set; } = new List<OrderItem>();
    public ICollection<Payment> Payments { get; set; } = new List<Payment>();
    public Invoice? Invoice { get; set; }
    public ICollection<Delivery> Deliveries { get; set; } = new List<Delivery>();

    // The checkout service must persist this with guarded stock updates and snapshots in one transaction.
    public bool ConfirmPayment(DateTime purchasedAtUtc)
    {
        RequireUtc(purchasedAtUtc);
        if (Status != OrderStatus.Processing || PaymentStatus is not (PaymentStatus.Pending or PaymentStatus.Failed))
            return false;
        PaymentStatus = PaymentStatus.Confirmed;
        PurchasedAt = purchasedAtUtc;
        return true;
    }

    public bool RecordPaymentFailure()
    {
        if (Status != OrderStatus.Processing || PaymentStatus != PaymentStatus.Pending) return false;
        PaymentStatus = PaymentStatus.Failed;
        return true;
    }

    public bool TransitionTo(OrderStatus target, DateTime occurredAtUtc)
    {
        RequireUtc(occurredAtUtc);
        if (!Enum.IsDefined(target)) throw new ArgumentOutOfRangeException(nameof(target));
        var allowed = (Status, target) switch
        {
            (OrderStatus.Processing, OrderStatus.Cancelled) => true,
            (OrderStatus.Processing, OrderStatus.InTransit) => PaymentStatus == PaymentStatus.Confirmed,
            (OrderStatus.InTransit, OrderStatus.Delivered) => PaymentStatus == PaymentStatus.Confirmed,
            _ => false
        };
        if (!allowed || (PurchasedAt is { } purchased && occurredAtUtc < purchased)) return false;
        Status = target;
        if (target == OrderStatus.Cancelled) CancelledAt = occurredAtUtc;
        if (target == OrderStatus.Delivered) DeliveredAt = occurredAtUtc;
        return true;
    }

    // SCRUM-209: when a paid order is cancelled its payment is paid back, so the order shows Refunded instead of Confirmed.
    // Only a cancelled order whose payment was Confirmed changes; everything else (and a second call) answers false.
    // The Payments row stays Confirmed and the Refunds row records the money, so revenue reports are not affected.
    public bool MarkRefundedAfterCancellation()
    {
        if (Status != OrderStatus.Cancelled || PaymentStatus != PaymentStatus.Confirmed) return false;
        PaymentStatus = PaymentStatus.Refunded;
        return true;
    }

    public bool CanRequestReturn(DateTime requestedAtUtc)
    {
        RequireUtc(requestedAtUtc);
        return Status == OrderStatus.Delivered && PaymentStatus == PaymentStatus.Confirmed
            && PurchasedAt is { } purchased && requestedAtUtc >= purchased
            && requestedAtUtc - purchased <= TimeSpan.FromDays(30)
            && (DeliveredAt is null || requestedAtUtc >= DeliveredAt);
    }

    private static void RequireUtc(DateTime value)
    {
        if (value.Kind != DateTimeKind.Utc) throw new ArgumentException("Order timestamps must be UTC.");
    }
}
