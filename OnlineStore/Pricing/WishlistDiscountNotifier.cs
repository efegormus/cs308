using System.Globalization;
using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Models;

namespace OnlineStore.Pricing;

// SCRUM-85 / SCRUM-233: when a discount is created, every active customer who has a discounted product on their
// wishlist gets an in-app Notification per product and one email per customer listing those products.
// The in-app notifications and the customer's email task (a "WishlistDiscount" row of the email outbox) are stored in
// one transaction, so a committed notification can never lose its email. Sending is done later and retried by
// WishlistDiscountDispatcher. The deduplication keys (notification: discount+product+customer, email: discount+customer)
// make a repeated run create nothing twice.
public sealed class WishlistDiscountNotifier(StoreDbContext db, TimeProvider? clock = null,
    ILogger<WishlistDiscountNotifier>? log = null)
{
    public const string Title = "A product on your wishlist is on sale";
    public const string Kind = "WishlistDiscount";
    public const int MaxListedProducts = 10;

    public static string Key(long discountId, long productId, long userId) => $"wishlist-discount:{discountId}:{productId}:{userId}";
    public static string EmailKey(long discountId, long userId) => $"wishlist-discount-email:{discountId}:{userId}";

    public static string Percent(decimal rate) => (rate * 100).ToString("0.##", CultureInfo.InvariantCulture);
    public static string Period(Discount d) => $"{d.StartsAt:yyyy-MM-dd} to {d.EndsAt:yyyy-MM-dd} (UTC)";

    // The text of the one email a customer gets. Only product names and the campaign period; no personal data.
    public static string EmailBody(Discount discount, IReadOnlyList<string> productNames)
    {
        var lines = productNames.Take(MaxListedProducts).Select(n => $"- {n}").ToList();
        if (productNames.Count > MaxListedProducts) lines.Add($"- and {productNames.Count - MaxListedProducts} more");
        return $"Products on your wishlist are {Percent(discount.Rate)}% off, {Period(discount)}:\n{string.Join('\n', lines)}";
    }

    // Returns how many customers got a new email task. Never sends mail itself, so an SMTP outage cannot affect it.
    public async Task<int> NotifyAsync(long discountId, CancellationToken ct)
    {
        var discount = await db.Discounts.AsNoTracking().Include(d => d.Products)
            .SingleOrDefaultAsync(d => d.Id == discountId, ct);
        if (discount is null || discount.CancelledAt is not null) return 0;
        var productIds = discount.Products.Select(p => p.ProductId).ToList();

        var wishes = await db.WishlistItems.AsNoTracking()
            .Where(w => productIds.Contains(w.ProductId) && db.Users.Any(u => u.Id == w.UserId && u.IsActive))
            .Select(w => new { w.UserId, w.ProductId, ProductName = w.Product.Name })
            .ToListAsync(ct);
        if (wishes.Count == 0) return 0;

        var keys = wishes.Select(w => Key(discountId, w.ProductId, w.UserId)).ToList();
        var existing = (await db.Notifications.AsNoTracking().Where(n => keys.Contains(n.DeduplicationKey))
            .Select(n => n.DeduplicationKey).ToListAsync(ct)).ToHashSet();
        var fresh = wishes.Where(w => !existing.Contains(Key(discountId, w.ProductId, w.UserId))).ToList();
        if (fresh.Count == 0) return 0;

        var now = (clock ?? TimeProvider.System).GetUtcNow().UtcDateTime;
        var percent = Percent(discount.Rate);
        var period = Period(discount);
        db.Notifications.AddRange(fresh.Select(w => new Notification
        {
            UserId = w.UserId, ProductId = w.ProductId, DiscountId = discountId, Kind = NotificationKind.WishlistDiscount,
            Title = Title, Body = $"{w.ProductName} is {percent}% off, {period}.",
            DeduplicationKey = Key(discountId, w.ProductId, w.UserId), CreatedAt = now
        }));

        // One email task per customer, in the same SaveChanges as the notifications.
        var userIds = fresh.Select(w => w.UserId).Distinct().ToList();
        var emailKeys = userIds.Select(id => EmailKey(discountId, id)).ToList();
        var queued = (await db.InvoiceEmailDeliveries.AsNoTracking().Where(x => emailKeys.Contains(x.DedupKey))
            .Select(x => x.DedupKey).ToListAsync(ct)).ToHashSet();
        var recipients = await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, u.Email }).ToListAsync(ct);
        var tasks = recipients.Where(u => !string.IsNullOrWhiteSpace(u.Email) && !queued.Contains(EmailKey(discountId, u.Id)))
            .Select(u => new InvoiceEmailDelivery
            {
                DedupKey = EmailKey(discountId, u.Id), Kind = Kind, RecipientUserId = u.Id, RecipientSnapshot = u.Email,
                DiscountId = discountId, CreatedAt = now, NextAttemptAt = now
            }).ToList();
        db.InvoiceEmailDeliveries.AddRange(tasks);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException)
        {
            // A parallel run already stored some of these keys; that run owns their notifications and email tasks.
            log?.LogWarning("Wishlist notifications for discount {DiscountId} were already stored.", discountId);
            foreach (var entry in db.ChangeTracker.Entries().Where(x => x.State == EntityState.Added).ToList())
                entry.State = EntityState.Detached;
            return 0;
        }
        return tasks.Count;
    }
}
