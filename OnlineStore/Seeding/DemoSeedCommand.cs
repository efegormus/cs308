using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using OnlineStore.Accounts;
using OnlineStore.Data;
using OnlineStore.Invoicing;
using OnlineStore.Models;
using OnlineStore.Purchasing;
using OnlineStore.Pricing;
using OnlineStore.Support;

namespace OnlineStore.Seeding;

// Development fixtures built through the same account/checkout/delivery services as the UI.
public static class DemoSeedCommand
{
    public const string Flag = "--seed-demo";
    public static async Task<int> RunAsync(WebApplication app)
    {
        if (!app.Environment.IsDevelopment()) throw new InvalidOperationException("Demo seeding requires Development.");
        var result = await SeedCommand.RunAsync(app);
        if (result != 0) return result;
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<StoreDbContext>();
        var accounts = scope.ServiceProvider.GetRequiredService<AccountService>();
        var invoices = scope.ServiceProvider.GetRequiredService<InvoiceService>();
        var outbox = scope.ServiceProvider.GetRequiredService<InvoiceEmailOutbox>();
        var directory = LocalDatabaseFiles.DirectoryFor(Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, "..")));
        Directory.CreateDirectory(directory);
        var credentialFile = app.Configuration["Demo:AccountsFile"]
            ?? Environment.GetEnvironmentVariable("ONLINESTORE_DEMO_ACCOUNTS_FILE")
            ?? Path.Combine(directory, "demo-accounts.json");
        var credentials = await DemoAccountCredentials.LoadAsync(credentialFile,
            Enum.GetNames<UserRole>().Select(role => role.ToLowerInvariant() + "@onlinestore.invalid")
                .Append("reviewer@onlinestore.invalid"));
        var users = new Dictionary<UserRole, User>();
        foreach (var role in Enum.GetValues<UserRole>())
        {
            var email = role.ToString().ToLowerInvariant() + "@onlinestore.invalid";
            var index = db.Protector.EmailIndex(email);
            var user = await db.Users.SingleOrDefaultAsync(u => u.EmailBlindIndex == index);
            if (user is null)
            {
                user = await accounts.CreateCustomerAsync(new("Demo " + role, email, "DEMO-TAX-" + role, "Kadıköy, İstanbul"), credentials[email])
                    ?? throw new InvalidOperationException("Cannot create demo account.");
                await accounts.SetRoleAsync(email, role);
            }
            users[role] = user;
        }
        var reference = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow().UtcDateTime.Date.AddDays(-1);
        var customer = users[UserRole.Customer];
        var productManager = users[UserRole.ProductManager];
        var salesManager = users[UserRole.SalesManager];
        var support = users[UserRole.SupportAgent];
        const string reviewerEmail = "reviewer@onlinestore.invalid";
        var reviewerIndex = db.Protector.EmailIndex(reviewerEmail);
        var reviewer = await db.Users.SingleOrDefaultAsync(u => u.EmailBlindIndex == reviewerIndex);
        if (reviewer is null)
            reviewer = await accounts.CreateCustomerAsync(new("Demo Reviewer", reviewerEmail, "DEMO-TAX-REVIEWER",
                "Beşiktaş, İstanbul"), credentials[reviewerEmail])
                ?? throw new InvalidOperationException("Cannot create second demo customer.");
        var phone = await db.Products.SingleAsync(p => p.Sku == "PHONE-001");
        if (!await db.Discounts.AnyAsync(d => d.Name == "Demo electronics discount"))
        {
            db.Discounts.Add(new Discount { Name = "Demo electronics discount", CreatedByUserId = salesManager.Id,
                Rate = .10m, StartsAt = reference.AddDays(-30), EndsAt = reference.AddDays(30),
                Products = [new DiscountProduct { ProductId = phone.Id }] });
            await db.SaveChangesAsync();
        }

        var purchaseSlot = 0;
        async Task<Order> Purchase(string marker, string sku, int quantity, OrderStatus target, User? buyer = null, int daysAgo = 0)
        {
            buyer ??= customer;
            var slot = purchaseSlot++;
            var existing = await db.Orders.Include(o => o.OrderItems).SingleOrDefaultAsync(o => o.OrderNumber == marker);
            if (existing is not null) return existing;
            var product = await db.Products.SingleAsync(p => p.Sku == sku);
            // Retain the demo customer's live draft while the fixture uses a temporary checkout cart.
            var savedCart = await db.Carts.SingleOrDefaultAsync(c => c.UserId == buyer.Id && c.State == CartState.Open);
            if (savedCart is not null) { savedCart.State = CartState.Abandoned; await db.SaveChangesAsync(); }
            var cart = new Cart { UserId = buyer.Id, Items = [new CartItem { ProductId = product.Id, Quantity = quantity }] };
            db.Carts.Add(cart);
            await db.SaveChangesAsync();
            try
            {
                // Only newly created fixture purchases use the demo clock. Existing paid snapshots are never rewritten.
                var demoClock = new DemoClock(reference.AddDays(-daysAgo).AddHours(10).AddMinutes(slot));
                var demoCheckout = new CheckoutService(db, scope.ServiceProvider.GetRequiredService<ICheckoutPaymentGateway>(), demoClock);
                var demoDelivery = new DeliveryService(db, demoClock);
                var demoInvoices = new InvoiceService(db, scope.ServiceProvider.GetRequiredService<IInvoiceStorage>(), demoClock);
                var quote = await demoCheckout.QuoteAsync(buyer.Id, default);
                var receipt = await demoCheckout.CompleteAsync(buyer.Id, new(quote.CartId, Guid.NewGuid().ToString("D"), quote.QuoteToken,
                    new MockCard { Number = "4242424242424242", ExpiryMonth = 12, ExpiryYear = DateTime.UtcNow.Year + 1, SecurityCode = "123" }), default);
                var order = await db.Orders.Include(o => o.OrderItems).SingleAsync(o => o.Id == receipt.Receipt.OrderId);
                order.OrderNumber = marker;
                await db.SaveChangesAsync();
                if (target is OrderStatus.InTransit or OrderStatus.Delivered)
                {
                    var view = (await demoDelivery.ListAsync(0, default)).Items.Single(d => d.OrderId == order.Id);
                    view = await demoDelivery.TransitionAsync(view.Id, new("InTransit", view.Version), default);
                    if (target == OrderStatus.Delivered) await demoDelivery.TransitionAsync(view.Id, new("Delivered", view.Version), default);
                }
                await demoInvoices.EnsureAsync(order.Id, default);
                await outbox.EnqueueAsync(order.Id, default);
                return order;
            }
            finally
            {
                // Checkout updates cart state through SQL; reload before deciding whether the temporary cart is still open.
                await db.Entry(cart).ReloadAsync();
                if (cart.State == CartState.Open) { cart.State = CartState.Abandoned; await db.SaveChangesAsync(); }
                if (savedCart is not null) { savedCart.State = CartState.Open; await db.SaveChangesAsync(); }
            }
        }

        // Create oldest first: generated order/invoice IDs and purchase dates tell the same story.
        // Rehearsal status changes are retained by reseeding; a backed-up reset restores these scenarios.
        await Purchase("DEMO-REPORT-21D", "MONITORS-001", 1, OrderStatus.Delivered, daysAgo: 21);
        await Purchase("DEMO-REPORT-14D", "WEARABLES-001", 1, OrderStatus.Delivered, daysAgo: 14);
        await Purchase("DEMO-REPORT-7D", "ACCESSORIES-001", 1, OrderStatus.Delivered, daysAgo: 7);
        var delivered = await Purchase("DEMO-DELIVERED-001", "PHONE-001", 2, OrderStatus.Delivered, daysAgo: 5);
        var pendingOrder = await Purchase("DEMO-REVIEW-001", "TABLET-001", 1, OrderStatus.Delivered, daysAgo: 4);
        var reviewerPhone = await Purchase("DEMO-REVIEWER-PHONE-001", "PHONE-001", 1, OrderStatus.Delivered, reviewer, daysAgo: 3);
        var reviewerTablet = await Purchase("DEMO-REVIEWER-TABLET-001", "TABLET-001", 1, OrderStatus.Delivered, reviewer, daysAgo: 3);
        await Purchase("DEMO-REVIEWER-LIVE-001", "LAPTOPS-002", 1, OrderStatus.Delivered, reviewer, daysAgo: 2);
        await Purchase("DEMO-RATE-LIVE-001", "AUDIO-002", 1, OrderStatus.Delivered, daysAgo: 2);
        var returnOrder = await Purchase("DEMO-RETURN-PENDING-001", "AUDIO-001", 1, OrderStatus.Delivered, daysAgo: 1);
        await Purchase("DEMO-PROCESSING-001", "LAPTOPS-001", 1, OrderStatus.Processing);
        await Purchase("DEMO-INTRANSIT-001", "AUDIO-001", 1, OrderStatus.InTransit);
        var line = delivered.OrderItems.Single();
        // Use a different delivered product for the moderation queue: comments
        // are unique per customer/product, so the approved phone cannot be reused.
        var pendingLine = pendingOrder.OrderItems.Single();
        if (!await db.Comments.AnyAsync(c => c.UserId == customer.Id && c.ProductId == pendingLine.ProductId))
        {
            db.Comments.Add(new Comment { UserId = customer.Id, ProductId = pendingLine.ProductId,
                OrderItemId = pendingLine.Id, Body = "Demo: tablet delivered; awaiting moderation.",
                ApprovalStatus = ApprovalStatus.Pending });
            await db.SaveChangesAsync();
        }
        if (!await db.Ratings.AnyAsync(r => r.UserId == customer.Id && r.ProductId == phone.Id))
        {
            db.Ratings.Add(new Rating { UserId = customer.Id, ProductId = phone.Id, OrderItemId = line.Id, Stars = 5 });
            await db.SaveChangesAsync();
        }
        if (!await db.Comments.AnyAsync(c => c.UserId == customer.Id && c.ProductId == phone.Id))
        {
            db.Comments.Add(new Comment { UserId = customer.Id, ProductId = phone.Id, OrderItemId = line.Id,
                Body = "Demo: product arrived and works well.", ApprovalStatus = ApprovalStatus.Approved,
                ModeratedByUserId = productManager.Id, ModeratedAt = DateTime.UtcNow });
            await db.SaveChangesAsync();
        }
        // Both customers have several delivered products. Keep these last two
        // completely unreviewed so the live form can submit a rating AND comment.

        async Task SeedReview(Order reviewedOrder, byte stars, string body, ApprovalStatus status)
        {
            var reviewedLine = reviewedOrder.OrderItems.Single();
            if (!await db.Ratings.AnyAsync(r => r.UserId == reviewer.Id && r.ProductId == reviewedLine.ProductId))
                db.Ratings.Add(new Rating { UserId = reviewer.Id, ProductId = reviewedLine.ProductId,
                    OrderItemId = reviewedLine.Id, Stars = stars });
            if (!await db.Comments.AnyAsync(c => c.UserId == reviewer.Id && c.ProductId == reviewedLine.ProductId))
                db.Comments.Add(new Comment { UserId = reviewer.Id, ProductId = reviewedLine.ProductId,
                    OrderItemId = reviewedLine.Id, Body = body, ApprovalStatus = status,
                    ModeratedByUserId = status == ApprovalStatus.Approved ? productManager.Id : null,
                    ModeratedAt = status == ApprovalStatus.Approved ? DateTime.UtcNow : null });
            await db.SaveChangesAsync();
        }
        await SeedReview(reviewerPhone, 3, "Demo: delivered phone, second customer's approved review.", ApprovalStatus.Approved);
        await SeedReview(reviewerTablet, 4, "Demo: delivered tablet, second customer's comment awaits approval.", ApprovalStatus.Pending);
        if (!await db.ReturnRequests.AnyAsync(r => r.OrderItemId == line.Id))
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            var now = DateTime.UtcNow;
            line.ReturnRequestedQuantity = 1;
            line.RefundedQuantity = 1;
            var request = new ReturnRequest { OrderItemId = line.Id, UserId = customer.Id, ProductId = phone.Id,
                Quantity = 1, Reason = "Demo selective return", Status = ReturnStatus.Approved,
                ReviewedByUserId = salesManager.Id, ReviewedAt = now, ReceivedAt = now };
            var payment = await db.Payments.SingleAsync(p => p.OrderId == delivered.Id);
            request.Refund = new Refund { OrderId = delivered.Id, PaymentId = payment.Id, Reason = "Return",
                IdempotencyKey = Convert.ToHexString(SHA256.HashData(Guid.NewGuid().ToByteArray())),
                Amount = line.UnitPrice, Status = "Completed", RefundedAt = now };
            db.ReturnRequests.Add(request);
            await db.Products.Where(p => p.Id == phone.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.StockQuantity, p => p.StockQuantity + 1));
            db.Notifications.Add(new Notification { UserId = customer.Id, Kind = NotificationKind.RefundApproved,
                Title = "Demo refund approved", Body = $"Demo refund: {line.UnitPrice:0.00} TRY", DeduplicationKey = "demo:refund:1" });
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }
        if (!await db.WishlistItems.AnyAsync(w => w.UserId == customer.Id && w.ProductId == phone.Id))
        {
            db.WishlistItems.Add(new WishlistItem { UserId = customer.Id, ProductId = phone.Id });
            await db.SaveChangesAsync();
        }
        if (!await db.Conversations.AnyAsync(c => c.CustomerUserId == customer.Id))
        {
            var pdf = (await invoices.GetPdfAsync(delivered.Id, default))!;
            var storage = scope.ServiceProvider.GetRequiredService<IChatAttachmentStorage>();
            var saved = await storage.SaveAsync(new MemoryStream(pdf.Content), "application/pdf", default);
            db.Conversations.Add(new Conversation { CustomerUserId = customer.Id, ClaimedByUserId = support.Id,
                ClaimedAt = DateTime.UtcNow, Status = ConversationStatus.Active,
                Messages = [new ChatMessage { SenderUserId = customer.Id, SenderKind = "Customer", Body = "A question about my invoice.",
                    Attachments = [new ChatAttachment { ProtectedStorageKey = saved.Key, OriginalFileName = "invoice.pdf",
                        ContentType = "application/pdf", SizeBytes = saved.Size, Sha256 = saved.Sha256 }] },
                    new ChatMessage { SenderUserId = support.Id, SenderKind = "Agent", Body = "I can help with that." }] });
            await db.SaveChangesAsync();
        }
        var returnLine = returnOrder.OrderItems.Single();
        if (!await db.ReturnRequests.AnyAsync(r => r.OrderItemId == returnLine.Id))
        {
            returnLine.ReturnRequestedQuantity = 1;
            db.ReturnRequests.Add(new ReturnRequest { OrderItemId = returnLine.Id, UserId = customer.Id,
                ProductId = returnLine.ProductId, Quantity = 1, Reason = "Demo: awaiting return receipt and review",
                Status = ReturnStatus.Requested, RequestedAt = reference.AddHours(12) });
            await db.SaveChangesAsync();
        }
        var waitingId = Guid.Parse("00000000-0000-4000-8000-000000000177");
        if (!await db.Conversations.AnyAsync(c => c.PublicId == waitingId))
        {
            db.Conversations.Add(new Conversation { PublicId = waitingId, CustomerUserId = reviewer.Id,
                Status = ConversationStatus.Waiting, CreatedAt = reference.AddHours(11),
                Messages = [new ChatMessage { SenderUserId = reviewer.Id, SenderKind = "Customer",
                    Body = "Demo: I need help with my delivered order.", SentAt = reference.AddHours(11) }] });
            await db.SaveChangesAsync();
        }
        var tablet = await db.Products.SingleAsync(p => p.Sku == "TABLET-001");
        if (!await db.Discounts.AnyAsync(d => d.Name == "Demo tablet discount"))
        {
            db.Discounts.Add(new Discount { Name = "Demo tablet discount", CreatedByUserId = salesManager.Id,
                Rate = .15m, StartsAt = reference.AddDays(-1), EndsAt = reference.AddDays(30),
                Products = [new DiscountProduct { ProductId = tablet.Id }] });
            await db.SaveChangesAsync();
        }
        foreach (var productId in new[] { phone.Id, tablet.Id })
            if (!await db.WishlistItems.AnyAsync(w => w.UserId == reviewer.Id && w.ProductId == productId))
            { db.WishlistItems.Add(new WishlistItem { UserId = reviewer.Id, ProductId = productId }); await db.SaveChangesAsync(); }
        if (!await db.Carts.AnyAsync(c => c.UserId == customer.Id && c.State == CartState.Open))
        {
            db.Carts.Add(new Cart { UserId = customer.Id, Items = [new CartItem { ProductId = phone.Id, Quantity = 1 }] });
            await db.SaveChangesAsync();
        }
        foreach (var discountId in await db.Discounts.Where(d => d.Name == "Demo electronics discount" || d.Name == "Demo tablet discount").Select(d => d.Id).ToListAsync())
            await new WishlistDiscountNotifier(db, scope.ServiceProvider.GetRequiredService<TimeProvider>()).NotifyAsync(discountId, default);
        Console.WriteLine("Demo fixtures ready. Credentials are in the configured private demo account file.");
        return 0;
    }

    private sealed class DemoClock(DateTime utc) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(DateTime.SpecifyKind(utc, DateTimeKind.Utc));
    }
}
