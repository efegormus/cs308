using Microsoft.AspNetCore.Builder;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using OnlineStore.Accounts;
using OnlineStore.Data;
using OnlineStore.Invoicing;
using OnlineStore.Models;
using OnlineStore.Purchasing;
using OnlineStore.Seeding;
using OnlineStore.Support;

namespace OnlineStore.Tests;

[Collection("MySql")]
public class DemoSeedMySqlTests(MySqlFixture fixture) : IClassFixture<MySqlFixture>
{
    [MySqlFact]
    public async Task DemoSeed_IsCompleteAndRepeatableWithoutResettingInventory()
    {
        await fixture.ResetAsync();
        var root = Path.Combine(Path.GetTempPath(), "onlinestore-demo-" + Guid.NewGuid());
        Directory.CreateDirectory(Path.Combine(root, "OnlineStore"));
        Directory.CreateDirectory(Path.Combine(root, "SeedData"));
        var source = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory,
            "..", "..", "..", "..", "SeedData", "seed-products.json"));
        File.Copy(source, Path.Combine(root, "SeedData", "seed-products.json"));
        try
        {
            var builder = WebApplication.CreateBuilder(new WebApplicationOptions {
                EnvironmentName = "Development", ContentRootPath = Path.Combine(root, "OnlineStore") });
            builder.Logging.ClearProviders();
            var credentialFile = Path.Combine(root, "private-state", "demo-accounts.json");
            builder.Configuration["Demo:AccountsFile"] = credentialFile;
            var attachmentStorage = new FileChatAttachmentStorage(Path.Combine(root, "chat-files"), Path.Combine(root, "OnlineStore", "wwwroot"));
            builder.Services.AddSingleton<IChatAttachmentStorage>(attachmentStorage);
            builder.Services.AddScoped<StoreDbContext>(_ => fixture.Create());
            builder.AddStoreAccounts();
            builder.Services.AddSingleton(TimeProvider.System);
            builder.Services.AddScoped<ICheckoutPaymentGateway, MockPaymentGateway>();
            builder.Services.AddScoped<CheckoutService>();
            builder.Services.AddScoped<DeliveryService>();
            builder.Services.AddSingleton<IInvoiceStorage>(new FileInvoiceStorage(Path.Combine(root, "invoices")));
            builder.Services.AddScoped<InvoiceService>();
            builder.Services.AddScoped<InvoiceEmailOutbox>();
            await using var app = builder.Build();
            Assert.Equal(0, await DemoSeedCommand.RunAsync(app));
            await using (var db = fixture.Create())
            {
                Assert.Equal(129, await db.Products.CountAsync());
                Assert.Equal(10, await db.Categories.CountAsync(c => c.ParentId == null));
                Assert.Equal(10, await db.Categories.CountAsync(c => c.ParentId != null));
                Assert.Equal(4, await db.Users.Select(u => u.Role).Distinct().CountAsync());
                Assert.Equal(12, await db.Orders.CountAsync());
                Assert.Equal(3, await db.Orders.Select(o => o.Status).Distinct().CountAsync());
                var ordered = await db.Orders.OrderBy(o => o.Id).ToListAsync();
                Assert.Equal(ordered.Select(o => o.PurchasedAt).OrderBy(x => x), ordered.Select(o => o.PurchasedAt));
                Assert.All(ordered, o => Assert.True(o.PurchasedAt < DateTime.UtcNow));
                var demoCustomerId = await db.Users.Where(u => u.EmailBlindIndex == db.Protector.EmailIndex("customer@onlinestore.invalid"))
                    .Select(u => u.Id).SingleAsync();
                Assert.True(await db.Orders.AnyAsync(o => o.UserId == demoCustomerId && o.Status == OrderStatus.Processing));
                Assert.True(await db.Orders.AnyAsync(o => o.UserId == demoCustomerId && o.Status == OrderStatus.InTransit));
                Assert.False(await db.Categories.AnyAsync(c => c.Name == "test category"));
                Assert.False(await db.Products.AnyAsync(p => p.Name == "Test Telefon"));
                Assert.Equal(4, await db.Comments.CountAsync());
                Assert.True(await db.Comments.AnyAsync(c => c.ApprovalStatus == ApprovalStatus.Pending));
                Assert.True(await db.Comments.AnyAsync(c => c.ApprovalStatus == ApprovalStatus.Approved));
                Assert.True(await db.Ratings.AnyAsync());
                Assert.True(await db.Discounts.AnyAsync());
                var customers = await db.Users.Where(u => u.Role == UserRole.Customer).ToListAsync();
                Assert.Equal(2, customers.Count);
                foreach (var customer in customers)
                {
                    var deliveredProducts = await db.OrderItems.Where(i => i.UserId == customer.Id
                        && i.Order.Status == OrderStatus.Delivered && i.DeliveredQuantity > 0)
                        .Select(i => i.ProductId).Distinct().CountAsync();
                    Assert.True(deliveredProducts >= 3);
                    Assert.True(await db.OrderItems.AnyAsync(i => i.UserId == customer.Id
                        && i.Order.Status == OrderStatus.Delivered && i.DeliveredQuantity > 0
                        && !db.Ratings.Any(r => r.UserId == customer.Id && r.ProductId == i.ProductId)
                        && !db.Comments.Any(c => c.UserId == customer.Id && c.ProductId == i.ProductId)));
                }
                var phoneId = await db.Products.Where(p => p.Sku == "PHONE-001").Select(p => p.Id).SingleAsync();
                Assert.Equal(4d, await db.Ratings.Where(r => r.ProductId == phoneId).AverageAsync(r => r.Stars));
                Assert.Equal(2, await db.Ratings.CountAsync(r => r.ProductId == phoneId));
                Assert.Equal(2, await db.Comments.CountAsync(c => c.ApprovalStatus == ApprovalStatus.Approved));
                Assert.Equal(2, await db.Comments.CountAsync(c => c.ApprovalStatus == ApprovalStatus.Pending));
                Assert.All(await db.Ratings.Include(r => r.OrderItem).ThenInclude(i => i.Order).ToListAsync(), rating =>
                {
                    Assert.Equal(rating.UserId, rating.OrderItem.UserId);
                    Assert.Equal(rating.ProductId, rating.OrderItem.ProductId);
                    Assert.Equal(OrderStatus.Delivered, rating.OrderItem.Order.Status);
                    Assert.True(rating.OrderItem.DeliveredQuantity > 0);
                });
                var requested = await db.ReturnRequests.Include(r => r.OrderItem).ThenInclude(i => i.Order)
                    .SingleAsync(r => r.Status == ReturnStatus.Requested);
                Assert.Equal(OrderStatus.Delivered, requested.OrderItem.Order.Status);
                Assert.InRange(DateTime.UtcNow - requested.OrderItem.Order.PurchasedAt!.Value, TimeSpan.Zero, TimeSpan.FromDays(30));
                Assert.Null(requested.ReceivedAt); Assert.Null(requested.ReviewedByUserId);
                Assert.Equal(1, requested.OrderItem.ReturnRequestedQuantity); Assert.Equal(0, requested.OrderItem.RefundedQuantity);
                Assert.True(await db.Products.AnyAsync(p => p.StockQuantity == 0 && p.IsActive && p.Price > 0));
                Assert.True(await db.Conversations.AnyAsync(c => c.Status == ConversationStatus.Waiting && c.ClaimedByUserId == null));
                var attachment = await db.ChatAttachments.SingleAsync();
                Assert.DoesNotContain(Path.DirectorySeparatorChar.ToString(), attachment.ProtectedStorageKey);
                var conversation = await db.ChatMessages.Where(m => m.Id == attachment.ChatMessageId).Select(m => m.ConversationId).SingleAsync();
                var downloaded = await new ChatAttachmentService(db, new ChatService(db, TimeProvider.System), attachmentStorage, TimeProvider.System,
                    Microsoft.Extensions.Logging.Abstractions.NullLogger<ChatAttachmentService>.Instance)
                    .DownloadAsync(new ChatActor(demoCustomerId, null), conversation, attachment.Id, default);
                Assert.NotNull(downloaded); await using var stream = downloaded.Content;
                using var bytes = new MemoryStream(); await stream.CopyToAsync(bytes);
                Assert.True(bytes.ToArray().AsSpan().StartsWith("%PDF"u8));
                var bought = await db.OrderItems.Include(i => i.Order).SingleAsync(i => i.Order.OrderNumber == "DEMO-DELIVERED-001");
                Assert.True(bought.UnitPrice < bought.ListUnitPrice);
                Assert.True(await db.InvoiceEmailDeliveries.AnyAsync(e => e.Kind == "WishlistDiscount"));
                var dates = await db.Orders.Select(o => o.PurchasedAt!.Value.Date).Distinct().ToListAsync();
                Assert.True(dates.Count >= 4);
                Assert.Equal(2, await db.Discounts.CountAsync()); Assert.Equal(3, await db.WishlistItems.CountAsync());
                var processing = await db.Orders.SingleAsync(o => o.OrderNumber == "DEMO-PROCESSING-001");
                var demoDelivery = new DeliveryService(db, TimeProvider.System);
                var delivery = (await demoDelivery.ListAsync(0, default)).Items.Single(d => d.OrderId == processing.Id);
                delivery = await demoDelivery.TransitionAsync(delivery.Id, new("InTransit", delivery.Version), default);
                await demoDelivery.TransitionAsync(delivery.Id, new("Delivered", delivery.Version), default);
                // A live support agent can claim the waiting example; a reseed must retain that decision.
                var waiting = await db.Conversations.SingleAsync(c => c.Status == ConversationStatus.Waiting);
                waiting.Status = ConversationStatus.Active;
                waiting.ClaimedByUserId = await db.Users.Where(u => u.Role == UserRole.SupportAgent).Select(u => u.Id).SingleAsync();
                waiting.ClaimedAt = DateTime.UtcNow;
                requested.Status = ReturnStatus.Rejected;
                requested.ReviewedByUserId = await db.Users.Where(u => u.Role == UserRole.SalesManager).Select(u => u.Id).SingleAsync();
                requested.ReviewedAt = DateTime.UtcNow;
                var product = await db.Products.SingleAsync(p => p.Sku == "PHONE-001");
                product.StockQuantity = 123;
                var pending = await db.Comments.FirstAsync(c => c.ApprovalStatus == ApprovalStatus.Pending);
                pending.ApprovalStatus = ApprovalStatus.Rejected;
                pending.ModeratedByUserId = await db.Users.Where(u => u.Role == UserRole.ProductManager).Select(u => u.Id).SingleAsync();
                pending.ModeratedAt = DateTime.UtcNow;
                var live = await db.OrderItems.Include(i => i.Order).SingleAsync(i => i.Order.OrderNumber == "DEMO-RATE-LIVE-001");
                db.Ratings.Add(new Rating { UserId = live.UserId, ProductId = live.ProductId, OrderItemId = live.Id, Stars = 2 });
                db.Comments.Add(new Comment { UserId = live.UserId, ProductId = live.ProductId,
                    OrderItemId = live.Id, Body = "Customer-written during the live demo", ApprovalStatus = ApprovalStatus.Pending });
                await db.SaveChangesAsync();
            }
            Assert.False(File.Exists(Path.Combine(root, ".local", "database", "demo-accounts.json")));
            Assert.False(File.Exists(Path.Combine(root, ".local", "db-redesign", "demo-accounts.json")));
            var originalCredentials = await File.ReadAllTextAsync(credentialFile);
            Assert.Equal(0, await DemoSeedCommand.RunAsync(app));
            Assert.Equal(originalCredentials, await File.ReadAllTextAsync(credentialFile));
            await using var check = fixture.Create();
            Assert.Equal(129, await check.Products.CountAsync());
            Assert.Equal(20, await check.Categories.CountAsync());
            Assert.Equal(5, await check.Users.CountAsync());
            Assert.Equal(12, await check.Orders.CountAsync());
            Assert.Equal(12, await check.Deliveries.CountAsync());
            Assert.Equal(12, await check.Invoices.CountAsync());
            Assert.Equal(5, await check.Comments.CountAsync());
            Assert.Equal(4, await check.Ratings.CountAsync());
            Assert.True(await check.Comments.AnyAsync(c => c.ApprovalStatus == ApprovalStatus.Rejected));
            Assert.True(await check.Comments.AnyAsync(c => c.Body == "Customer-written during the live demo"));
            Assert.Equal(1, await check.Refunds.CountAsync());
            Assert.Equal(2, await check.ReturnRequests.CountAsync());
            Assert.True(await check.ReturnRequests.AnyAsync(r => r.Status == ReturnStatus.Rejected));
            Assert.Equal(2, await check.Conversations.CountAsync());
            Assert.False(await check.Conversations.AnyAsync(c => c.Status == ConversationStatus.Waiting));
            Assert.Equal(2, await check.Discounts.CountAsync()); Assert.Equal(3, await check.WishlistItems.CountAsync());
            Assert.Equal(OrderStatus.Delivered, await check.Orders.Where(o => o.OrderNumber == "DEMO-PROCESSING-001")
                .Select(o => o.Status).SingleAsync());
            Assert.Equal(123, await check.Products.Where(p => p.Sku == "PHONE-001").Select(p => p.StockQuantity).SingleAsync());
        }
        finally { Directory.Delete(root, recursive: true); }
    }
}
