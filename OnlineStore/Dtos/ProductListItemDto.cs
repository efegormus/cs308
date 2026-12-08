using System.Linq.Expressions;
using OnlineStore.Models;
using OnlineStore.Catalog;

namespace OnlineStore.Dtos;

// What the product list API returns for one product.
public record ProductListItemDto(
    long Id,
    string Name,
    decimal Price,
    int StockQuantity,
    bool InStock,
    string? ImageUrl,
    long CategoryId,
    string CategoryName,
    string? Description = null,
    string? BrandName = null,
    decimal? ListPrice = null,
    decimal? DiscountRate = null,
    // SCRUM-126: the public average of all ratings (null when nobody rated yet) and how many there are.
    // Filled for GET /api/products by ProductRatings.AttachAsync; other responses leave the defaults.
    double? AverageRating = null,
    int RatingCount = 0,
    // Up to MaxImageUrls pictures in display order, the cover first, for the product card's thumbnails.
    IReadOnlyList<string>? ImageUrls = null)
{
    public const int MaxImageUrls = 4;

    // Kept as an Expression so EF Core can translate it into SQL
    // (only the needed columns are selected) and tests can still Compile() it.
    public static readonly Expression<Func<Product, ProductListItemDto>> FromProduct =
        product => new ProductListItemDto(
            product.Id,
            product.Name,
            product.Price,
            product.StockQuantity,
            product.StockQuantity > 0,
            product.Images.Where(image => image.IsPrimary).Select(image => image.StorageKey).FirstOrDefault(),
            product.CategoryId,
            product.Category.Name,
            product.Description,
            product.Brand != null && product.Brand.IsActive ? product.Brand.Name : null, product.Price, 0m, null, 0,
            product.Images.OrderBy(image => image.SortOrder).ThenBy(image => image.Id)
                .Select(image => image.StorageKey).Take(MaxImageUrls).ToList());

    public static readonly Expression<Func<PricedProduct, ProductListItemDto>> FromPricedProduct = priced =>
        new ProductListItemDto(priced.Product.Id, priced.Product.Name, priced.Price, priced.Product.StockQuantity,
            priced.Product.StockQuantity > 0,
            priced.Product.Images.Where(i => i.IsPrimary).OrderBy(i => i.SortOrder).ThenBy(i => i.Id).Select(i => i.StorageKey).FirstOrDefault(),
            priced.Product.CategoryId, priced.Product.Category.Name, priced.Product.Description,
            priced.Product.Brand != null && priced.Product.Brand.IsActive ? priced.Product.Brand.Name : null,
            priced.ListPrice, priced.DiscountRate, null, 0,
            priced.Product.Images.OrderBy(i => i.SortOrder).ThenBy(i => i.Id)
                .Select(i => i.StorageKey).Take(MaxImageUrls).ToList());
}
