using OnlineStore.Seeding;
using Xunit;

namespace OnlineStore.Tests;

public class SeedCatalogTests
{
    // From cs308/OnlineStore.Tests/bin/Debug/net8.0 back to cs308/.
    private static string SeedFilePath => Path.GetFullPath(Path.Combine(
        AppContext.BaseDirectory, "..", "..", "..", "..",
        "SeedData", "seed-products.json"));

    private static SeedCatalog Load() => SeedCatalogReader.ReadFromFile(SeedFilePath);

    [Fact]
    public void DemoCatalog_CoversDepartmentsSubcategoriesAndCompleteProducts()
    {
        var catalog = Load();
        var roots = catalog.Categories.Where(c => c.ParentCode is null).ToList();
        Assert.Equal(10, roots.Count);
        Assert.All(roots, root => Assert.Contains(catalog.Categories, c => c.ParentCode == root.Code));
        Assert.True(catalog.Products.Count >= 50);
        Assert.Contains(catalog.Products, p => p.QuantityInStock == 0);
        Assert.All(catalog.Products, p =>
        {
            Assert.False(string.IsNullOrWhiteSpace(p.Brand));
            Assert.False(string.IsNullOrWhiteSpace(p.ImageUrl));
            var image = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(SeedFilePath)!,
                "..", "frontend", "public", p.ImageUrl!.TrimStart('/')));
            Assert.True(File.Exists(image), p.SeedKey + " image missing");
            Assert.NotEmpty(p.Images);
            Assert.Equal(p.ImageUrl, p.Images[0]);
        });
    }

    [Fact]
    public void Validator_RejectsAGalleryWhoseFirstPictureIsNotTheCover()
    {
        var catalog = Load();
        var first = catalog.Products[0];
        var modified = catalog with { Products = catalog.Products
            .Select((p, i) => i == 0 ? p with { Images = first.Images.AsEnumerable().Reverse().ToList() } : p).ToList() };
        Assert.Contains(SeedCatalogValidator.Validate(modified),
            e => e.Contains("first image must be the cover", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Validator_RejectsARepeatedPicture()
    {
        var catalog = Load();
        var first = catalog.Products[0];
        var modified = catalog with { Products = catalog.Products
            .Select((p, i) => i == 0 ? p with { Images = first.Images.Append(first.Images[0]).ToList() } : p).ToList() };
        Assert.Contains(SeedCatalogValidator.Validate(modified),
            e => e.Contains("repeated image", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void SeedFile_CanBeRead() => Assert.NotNull(Load());

    [Fact]
    public void SeedFile_ContainsProducts() => Assert.NotEmpty(Load().Products);

    [Fact]
    public void SeedFile_ContainsCategories() => Assert.NotEmpty(Load().Categories);

    [Fact]
    public void SeedFile_ContainsPhoneAndTabletCategories()
    {
        var categories = Load().Categories;
        Assert.Contains(categories, c => c.Code == "PHONES");
        Assert.Contains(categories, c => c.Code == "TABLETS");
    }

    [Fact]
    public void SeedFile_ContainsProductsInBothCategories()
    {
        // A department lists its subcategories' products, so a phone in Smartphones counts for Phones.
        var catalog = Load();
        bool Under(SeedProduct p, string code) => p.CategoryCode == code
            || catalog.Categories.Any(c => c.Code == p.CategoryCode && c.ParentCode == code);
        Assert.Contains(catalog.Products, p => Under(p, "PHONES"));
        Assert.Contains(catalog.Products, p => Under(p, "TABLETS"));
    }

    [Fact]
    public void SeedFile_PutsEveryProductInASubcategory()
    {
        var catalog = Load();
        var subcategories = catalog.Categories.Where(c => c.ParentCode is not null).Select(c => c.Code).ToHashSet();
        Assert.All(catalog.Products, p => Assert.Contains(p.CategoryCode, subcategories));
        // Every subcategory holds something, so the menu has no empty entry.
        Assert.All(subcategories, code => Assert.Contains(catalog.Products, p => p.CategoryCode == code));
    }

    [Fact]
    public void SeedFile_SplitsPhonesAndTabletsByPlatform()
    {
        var products = Load().Products;
        Assert.All(products.Where(p => p.CategoryCode is "IPHONE" or "IPADS"), p => Assert.Equal("Apple", p.Brand));
        Assert.All(products.Where(p => p.CategoryCode is "ANDROID_PHONES" or "ANDROID_TABLETS"),
            p => Assert.NotEqual("Apple", p.Brand));
        Assert.Equal(27, products.Count(p => p.CategoryCode is "IPHONE" or "ANDROID_PHONES"));
    }

    [Fact]
    public void SeedFile_HasPositivePrices() =>
        Assert.All(Load().Products, p => Assert.True(p.Price > 0, p.SeedKey));

    [Fact]
    public void SeedFile_HasNonnegativeStock() =>
        Assert.All(Load().Products, p => Assert.True(p.QuantityInStock >= 0, p.SeedKey));

    [Fact]
    public void SeedFile_HasUniqueSeedKeys()
    {
        var products = Load().Products;
        Assert.Equal(products.Count, products.Select(p => p.SeedKey)
            .Distinct(StringComparer.OrdinalIgnoreCase).Count());
    }

    [Fact]
    public void SeedFile_HasUniqueSerialNumbers()
    {
        var products = Load().Products;
        Assert.Equal(products.Count, products.Select(p => p.SerialNumber)
            .Distinct(StringComparer.OrdinalIgnoreCase).Count());
    }

    [Fact]
    public void SeedFile_PassesAllValidations() =>
        Assert.Empty(SeedCatalogValidator.Validate(Load()));

    [Fact]
    public void Validator_RejectsNegativePrice()
    {
        var catalog = Load();
        var modified = catalog with { Products = catalog.Products
            .Select((p, i) => i == 0 ? p with { Price = -1 } : p).ToList() };
        Assert.Contains(SeedCatalogValidator.Validate(modified),
            e => e.Contains("invalid price", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Validator_RejectsNegativeStock()
    {
        var catalog = Load();
        var modified = catalog with { Products = catalog.Products
            .Select((p, i) => i == 0 ? p with { QuantityInStock = -1 } : p).ToList() };
        Assert.Contains(SeedCatalogValidator.Validate(modified),
            e => e.Contains("negative stock", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Validator_RejectsDuplicateSeedKey()
    {
        var catalog = Load();
        var modified = catalog with { Products = catalog.Products
            .Select((p, i) => i == 1 ? p with { SeedKey = catalog.Products[0].SeedKey } : p).ToList() };
        Assert.Contains(SeedCatalogValidator.Validate(modified),
            e => e.Contains("Duplicate seed key", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Validator_RejectsUnknownCategory()
    {
        var catalog = Load();
        var modified = catalog with { Products = catalog.Products
            .Select((p, i) => i == 0 ? p with { CategoryCode = "NOT-A-CATEGORY" } : p).ToList() };
        Assert.Contains(SeedCatalogValidator.Validate(modified),
            e => e.Contains("unknown category", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Validator_RejectsMissingProductName()
    {
        var catalog = Load();
        var modified = catalog with { Products = catalog.Products
            .Select((p, i) => i == 0 ? p with { Name = "" } : p).ToList() };
        Assert.Contains(SeedCatalogValidator.Validate(modified),
            e => e.Contains("empty name", StringComparison.OrdinalIgnoreCase));
    }
}
