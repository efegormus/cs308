using OnlineStore.Models;
using OnlineStore.Returns;

namespace OnlineStore.Tests;

// SCRUM-89: the 30-day rule counts from the purchase, and the refund is the price paid (discount included).
public class ReturnPolicyTests
{
    private static readonly DateTime Purchased = new(2026, 11, 1, 10, 0, 0, DateTimeKind.Utc);

    private static (int Status, string Message)? Check(DateTime now, int quantity = 1, int delivered = 2, int requested = 0,
        OrderStatus status = OrderStatus.Delivered, PaymentStatus payment = PaymentStatus.Confirmed, DateTime? purchasedAt = null) =>
        ReturnPolicy.Check(status, payment, purchasedAt ?? Purchased, delivered, requested, quantity, now);

    [Fact]
    public void Window_IsOpenUntilExactly30DaysAfterThePurchase()
    {
        Assert.True(ReturnPolicy.IsWithinWindow(Purchased, Purchased));
        Assert.True(ReturnPolicy.IsWithinWindow(Purchased, Purchased.AddDays(29)));
        Assert.True(ReturnPolicy.IsWithinWindow(Purchased, Purchased.AddDays(30)));
        Assert.False(ReturnPolicy.IsWithinWindow(Purchased, Purchased.AddDays(30).AddTicks(1)));
        Assert.Equal(new DateTime(2026, 12, 1, 10, 0, 0, DateTimeKind.Utc), ReturnPolicy.Deadline(Purchased));
    }

    [Fact]
    public void Window_WithoutAPurchaseTime_IsClosed()
    {
        Assert.Null(ReturnPolicy.Deadline(null));
        Assert.False(ReturnPolicy.IsWithinWindow(null, Purchased));
        var blocked = ReturnPolicy.Check(OrderStatus.Delivered, PaymentStatus.Confirmed, null, 2, 0, 1, Purchased);
        Assert.Equal(409, blocked?.Status);
    }

    [Fact]
    public void Check_LateDeliveryDoesNotRestartTheClock()
    {
        // Delivered on day 25, asked on day 31: the purchase date decides, so it is too late.
        var blocked = Check(Purchased.AddDays(31));
        Assert.Equal(409, blocked?.Status);
        Assert.Contains("2026-12-01", blocked?.Message);
        Assert.Null(Check(Purchased.AddDays(30)));
    }

    [Theory]
    [InlineData(OrderStatus.Processing)]
    [InlineData(OrderStatus.InTransit)]
    [InlineData(OrderStatus.Cancelled)]
    public void Check_OrderThatIsNotDelivered_IsBlocked(OrderStatus status) =>
        Assert.Equal(409, Check(Purchased.AddDays(1), status: status)?.Status);

    [Fact]
    public void Check_UnpaidOrNotDeliveredLine_IsBlocked()
    {
        Assert.Equal(409, Check(Purchased.AddDays(1), payment: PaymentStatus.Pending)?.Status);
        Assert.Equal(409, Check(Purchased.AddDays(1), delivered: 0)?.Status);
    }

    [Fact]
    public void Check_QuantityMustFitTheUnitsNotYetInARequest()
    {
        var now = Purchased.AddDays(1);
        Assert.Null(Check(now, quantity: 2, delivered: 2));
        Assert.Equal(400, Check(now, quantity: 3, delivered: 2)?.Status);
        Assert.Equal(400, Check(now, quantity: 0)?.Status);
        Assert.Equal(400, Check(now, quantity: -1)?.Status);
        Assert.Null(Check(now, quantity: 1, delivered: 2, requested: 1));
        Assert.Equal(400, Check(now, quantity: 2, delivered: 2, requested: 1)?.Status);
        Assert.Equal(409, Check(now, quantity: 1, delivered: 2, requested: 2)?.Status);
    }

    [Theory]
    [InlineData(2, 0, 2)]
    [InlineData(2, 1, 1)]
    [InlineData(2, 2, 0)]
    [InlineData(0, 0, 0)]
    public void ReturnableQuantity_IsDeliveredMinusRequested(int delivered, int requested, int expected) =>
        Assert.Equal(expected, ReturnPolicy.ReturnableQuantity(delivered, requested));

    [Fact]
    public void RefundAmount_IsThePaidUnitPriceTimesQuantity()
    {
        // List price 100 with a 15% discount: the customer paid 85.00 per unit, so two units refund 170.00.
        var line = OrderItem.Snapshot(new Product { Sku = "RET-1", Name = "Phone", Price = 100m }, 2, paidUnitPrice: 85m);
        Assert.Equal(170m, ReturnPolicy.RefundAmount(line.UnitPrice, 2));
        Assert.Equal(85m, ReturnPolicy.RefundAmount(line.UnitPrice, 1));
        Assert.Equal(99.99m, ReturnPolicy.RefundAmount(33.33m, 3));
    }

    [Fact]
    public void RefundAmount_RejectsImpossibleInput()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => ReturnPolicy.RefundAmount(10m, 0));
        Assert.Throws<ArgumentOutOfRangeException>(() => ReturnPolicy.RefundAmount(-1m, 1));
    }
}
