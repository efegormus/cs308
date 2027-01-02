using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Dtos;
using OnlineStore.Models;
using OnlineStore.Seeding;

namespace OnlineStore.Tests;

// Integration tests: the loader runs against an EF Core in-memory database (no MySQL needed).
// The in-memory provider does not enforce MySQL rules such as check constraints.
public class SeedDataLoaderTests
{
    // A new context on the same named database, so tests read what was really saved.
    private static StoreDbContext OpenDb(string name) => new(
        new DbContextOptionsBuilder<StoreDbContext>().UseInMemoryDatabase(name).Options);

    private static SeedProduct Sample(string key, string categoryCode, decimal price = 1000m, int stock = 5) => new()
    {
        SeedKey = key, Name = $"Name {key}", Model = $"Model {key}", SerialNumber = $"SERIAL-{key}",
        Description = "Sample item", QuantityInStock = stock, Price = price, Cost = price / 2,
        WarrantyStatus = "Active", DistributorInformation = "Demo Distributor", CategoryCode = categoryCode
    };

    private static SeedCatalog SmallCatalog() => new()
    {
        Categories = new List<SeedCategory>
        {
            new() { Code = "PHONES", Name = "Phones" },
            new() { Code = "TABLETS", Name = "Tablets" }
        },
        Products = new List<SeedProduct>
        {
            Sample("P-1", "PHONES", price: 2000m, stock: 7),
            Sample("P-2", "PHONES"),
            Sample("T-1", "TABLETS")
        }
    };

    private static string SeedFilePath => Path.GetFullPath(Path.Combine(
        AppContext.BaseDirectory, "..", "..", "..", "..", "SeedData", "seed-products.json"));

    [Fact]
    public async Task Load_OnEmptyDatabase_AddsAllCategoriesAndProducts()
    {
        var name = Guid.NewGuid().ToString();
        using (var db = OpenDb(name))
        {
            var result = await SeedDataLoader.LoadAsync(db, SmallCatalog());
            Assert.Equal(new SeedResult(2, 3), result);
        }

        using var check = OpenDb(name);
        Assert.Equal(2, await check.Categories.CountAsync());
        Assert.Equal(3, await check.Products.CountAsync());
    }

    [Fact]
    public async Task Load_AddsOneImagePerPictureInOrderWithOnlyTheCoverPrimary()
    {
        var name = Guid.NewGuid().ToString();
        var catalog = SmallCatalog();
        catalog.Products[0] = catalog.Products[0] with
        {
            ImageUrl = "/p-1-1.jpg", Images = new List<string> { "/p-1-1.jpg", "/p-1-2.jpg", "/p-1-3.jpg" }
        };
        catalog.Products[1] = catalog.Products[1] with { ImageUrl = "/p-2-1.jpg" };
        using (var db = OpenDb(name))
            await SeedDataLoader.LoadAsync(db, catalog);

        using var check = OpenDb(name);
        var images = await check.ProductImages.Where(i => i.ProductId == check.Products.Single(p => p.Sku == "P-1").Id)
            .OrderBy(i => i.SortOrder).ToListAsync();
        Assert.Equal(new[] { "/p-1-1.jpg", "/p-1-2.jpg", "/p-1-3.jpg" }, images.Select(i => i.StorageKey));
        Assert.Equal(new[] { 0, 1, 2 }, images.Select(i => i.SortOrder));
        Assert.Equal(new[] { true, false, false }, images.Select(i => i.IsPrimary));
        Assert.All(images, i => Assert.Equal("Name P-1", i.AltText));
        // A product with only imageUrl (an older seed file) still gets its cover.
        var single = await check.Products.Include(p => p.Images).SingleAsync(p => p.Sku == "P-2");
        Assert.Equal("/p-2-1.jpg", Assert.Single(single.Images).StorageKey);
        Assert.Empty((await check.Products.Include(p => p.Images).SingleAsync(p => p.Sku == "T-1")).Images);
    }

    [Fact]
    public async Task Sync_UpdatesInPlaceAddsMissingAndHidesOldDemoProductsWithoutDeleting()
    {
        var name = Guid.NewGuid().ToString();
        var old = SmallCatalog();
        old.Products.Add(Sample("DEMO-X-001", "PHONES"));
        old.Products[0] = old.Products[0] with { ImageUrl = "/old.svg" };
        long phoneId;
        using (var db = OpenDb(name))
        {
            await SeedDataLoader.LoadAsync(db, old);
            phoneId = (await db.Products.SingleAsync(p => p.Sku == "P-1")).Id;
        }

        // The new seed renames P-1 and gives it two pictures, drops T-1 (not a demo SKU) and DEMO-X-001, adds N-1.
        var next = SmallCatalog();
        next.Products[0] = next.Products[0] with { Name = "Galaxy S25 Navy", Price = 48000m, ImageUrl = "/s25-1.jpg",
            Images = new List<string> { "/s25-1.jpg", "/s25-2.jpg" } };
        next.Products.RemoveAt(2);
        next.Products.Add(Sample("N-1", "TABLETS"));
        using (var db = OpenDb(name))
        {
            var plan = await SeedDataLoader.SyncAsync(db, next);
            Assert.Equal(new[] { "N-1" }, plan.Added);
            Assert.Equal(new[] { "P-1", "P-2" }, plan.Updated);
            Assert.Equal(new[] { "DEMO-X-001" }, plan.Deactivated);
        }

        using var check = OpenDb(name);
        Assert.Equal(5, await check.Products.CountAsync());
        var phone = await check.Products.Include(p => p.Images).SingleAsync(p => p.Sku == "P-1");
        Assert.Equal(phoneId, phone.Id);
        Assert.Equal("Galaxy S25 Navy", phone.Name);
        Assert.Equal(48000m, phone.Price);
        Assert.Equal(new[] { "/s25-1.jpg", "/s25-2.jpg" }, phone.Images.OrderBy(i => i.SortOrder).Select(i => i.StorageKey));
        Assert.Single(phone.Images, i => i.IsPrimary);
        Assert.False((await check.Products.SingleAsync(p => p.Sku == "DEMO-X-001")).IsActive);
        Assert.True((await check.Products.SingleAsync(p => p.Sku == "T-1")).IsActive);
        // A second run changes nothing more.
        Assert.Empty((await SeedDataLoader.PlanSyncAsync(check, next)).Deactivated);
    }

    [Fact]
    public async Task Sync_RemovesReplacedSubcategoriesButKeepsOnesHoldingOtherProducts()
    {
        var name = Guid.NewGuid().ToString();
        var catalog = SeedCatalogReader.ReadFromFile(SeedFilePath);
        using (var db = OpenDb(name))
        {
            await SeedDataLoader.LoadAsync(db, catalog);
            var phones = await db.Categories.SingleAsync(c => c.Name == "Phones");
            var accessories = await db.Categories.SingleAsync(c => c.Name == "Accessories");
            var smartphones = new OnlineStore.Models.Category { Name = "Smartphones", Slug = "category-12", Parent = phones };
            var chargers = new OnlineStore.Models.Category { Name = "Chargers", Slug = "chargers", Parent = accessories };
            db.Categories.AddRange(smartphones, chargers);
            (await db.Products.SingleAsync(p => p.Sku == "PHONE-001")).Category = smartphones;
            // An old demo product that is no longer in the seed must not keep the category alive.
            var old = await db.Products.SingleAsync(p => p.Sku == "PHONE-003");
            old.Sku = "DEMO-PHONE-OLD";
            old.Category = smartphones;
            // A product that is not in the seed file keeps its old category alive.
            var own = await db.Products.SingleAsync(p => p.Sku == "PHONE-002");
            own.Sku = "MANAGER-1";
            own.Category = chargers;
            await db.SaveChangesAsync();
        }

        using (var db = OpenDb(name))
        {
            Assert.Equal(new[] { "Smartphones" }, (await SeedDataLoader.PlanSyncAsync(db, catalog)).RemovedCategories);
            var plan = await SeedDataLoader.SyncAsync(db, catalog);
            Assert.Equal(new[] { "Smartphones" }, plan.RemovedCategories);
        }

        using var check = OpenDb(name);
        Assert.False(await check.Categories.AnyAsync(c => c.Name == "Smartphones"));
        Assert.True(await check.Categories.AnyAsync(c => c.Name == "Chargers"));
        var hidden = await check.Products.Include(p => p.Category).SingleAsync(p => p.Sku == "DEMO-PHONE-OLD");
        Assert.Equal("Phones", hidden.Category.Name);
        Assert.False(hidden.IsActive);
        Assert.Equal("iPhone", (await check.Products.Include(p => p.Category).SingleAsync(p => p.Sku == "PHONE-001")).Category.Name);
    }

    // Older seeds named distributors "Catalog distributor N" and kept the real name as contact text.
    [Fact]
    public async Task Sync_GivesGeneratedDistributorsTheirRealNameOnceAndKeepsManagerNames()
    {
        var name = Guid.NewGuid().ToString();
        using (var db = OpenDb(name))
        {
            await SeedDataLoader.LoadAsync(db, SmallCatalog());
            (await db.Distributors.SingleAsync()).Name = "Catalog distributor 2";
            // Entered by a manager: one shares the seed's contact text, one looks generated but has its own contact.
            var category = await db.Categories.FirstAsync();
            foreach (var (sku, distributor) in new[]
                     { ("M-1", new Distributor { Name = "Acme", ContactInfo = "Demo Distributor" }),
                       ("M-2", new Distributor { Name = "Catalog distributor 9", ContactInfo = "sales@example.com" }) })
                db.Products.Add(new Product { Sku = sku, Name = sku, Model = "M", SerialNumber = sku, Description = "D",
                    Price = 5m, WarrantyStatus = "1 year", Distributor = distributor, Category = category });
            await db.SaveChangesAsync();
        }

        async Task<Dictionary<string, string>> LabelsAsync()
        {
            using var db = OpenDb(name);
            var skus = await db.Products.ToDictionaryAsync(p => p.Id, p => p.Sku);
            return (await db.Products.Select(ProductDetailDto.FromProduct).ToListAsync())
                .ToDictionary(p => skus[p.Id], p => p.DistributorInformation);
        }
        async Task<List<string>> RowsAsync()
        {
            using var db = OpenDb(name);
            return await db.Distributors.OrderBy(d => d.Id).Select(d => d.Id + "|" + d.Name + "|" + d.ContactInfo).ToListAsync();
        }

        using (var db = OpenDb(name))
        {
            // The dry run reports the rename and writes nothing.
            var plan = await SeedDataLoader.PlanSyncAsync(db, SmallCatalog());
            Assert.Equal(new[] { "Catalog distributor 2 -> Demo Distributor" }, plan.RenamedDistributors);
        }
        Assert.Contains(await RowsAsync(), row => row.Contains("|Catalog distributor 2|"));

        using (var db = OpenDb(name)) Assert.Single((await SeedDataLoader.SyncAsync(db, SmallCatalog())).RenamedDistributors);
        var labels = await LabelsAsync(); var rows = await RowsAsync();
        foreach (var sku in new[] { "P-1", "P-2", "T-1" }) Assert.Equal("Demo Distributor", labels[sku]);
        Assert.Equal("Acme · Demo Distributor", labels["M-1"]);
        Assert.Equal("Catalog distributor 9 · sales@example.com", labels["M-2"]);
        Assert.Equal(3, rows.Count);

        using (var db = OpenDb(name)) Assert.Empty((await SeedDataLoader.SyncAsync(db, SmallCatalog())).RenamedDistributors);
        Assert.Equal(labels, await LabelsAsync());
        Assert.Equal(rows, await RowsAsync());
    }

    [Fact]
    public async Task Sync_WhenAManagerAlreadyUsesTheRealName_MovesSeedProductsThereWithoutRenaming()
    {
        var name = Guid.NewGuid().ToString();
        using (var db = OpenDb(name))
        {
            await SeedDataLoader.LoadAsync(db, SmallCatalog());
            (await db.Distributors.SingleAsync()).Name = "Catalog distributor 1";
            db.Distributors.Add(new Distributor { Name = "Demo Distributor", ContactInfo = "desk@example.com" });
            await db.SaveChangesAsync();
            Assert.Empty((await SeedDataLoader.SyncAsync(db, SmallCatalog())).RenamedDistributors);
        }

        using var check = OpenDb(name);
        Assert.Equal(new[] { "Catalog distributor 1", "Demo Distributor" }, await check.Distributors.OrderBy(d => d.Id).Select(d => d.Name).ToListAsync());
        Assert.All(await check.Products.ToListAsync(), p => Assert.Equal("Demo Distributor", p.Distributor.Name));
    }

    [Fact]
    public async Task Load_SavesProductFieldsAndCategory()
    {
        var name = Guid.NewGuid().ToString();
        using (var db = OpenDb(name))
        {
            await SeedDataLoader.LoadAsync(db, SmallCatalog());
        }

        using var check = OpenDb(name);
        var product = await check.Products.Include(p => p.Category).SingleAsync(p => p.Sku == "P-1");
        Assert.Equal("Name P-1", product.Name);
        Assert.Equal("Model P-1", product.Model);
        Assert.Equal("SERIAL-P-1", product.SerialNumber);
        Assert.Equal(2000m, product.Price);
        Assert.Equal(1000m, product.Cost);
        Assert.Equal(7, product.StockQuantity);
        Assert.Equal("Active", product.WarrantyStatus);
        Assert.Equal("Demo Distributor", product.DistributorInformation);
        Assert.Equal("Phones", product.Category.Name);
    }

    [Fact]
    public async Task Load_RunTwice_DoesNotAddDuplicates()
    {
        var name = Guid.NewGuid().ToString();
        using (var db = OpenDb(name))
        {
            await SeedDataLoader.LoadAsync(db, SmallCatalog());
        }

        using (var db = OpenDb(name))
        {
            var second = await SeedDataLoader.LoadAsync(db, SmallCatalog());
            Assert.Equal(new SeedResult(0, 0), second);
        }

        using var check = OpenDb(name);
        Assert.Equal(2, await check.Categories.CountAsync());
        Assert.Equal(3, await check.Products.CountAsync());
    }

    [Fact]
    public async Task Load_WhenCategoryAlreadyExists_ReusesIt()
    {
        var name = Guid.NewGuid().ToString();
        using (var db = OpenDb(name))
        {
            db.Categories.Add(new Category { Name = "Phones", Description = "Already here" });
            await db.SaveChangesAsync();
            var result = await SeedDataLoader.LoadAsync(db, SmallCatalog());
            Assert.Equal(1, result.CategoriesAdded);   // only "Tablets" is new
        }

        using var check = OpenDb(name);
        var phones = await check.Categories.Include(c => c.Products).SingleAsync(c => c.Name == "Phones");
        Assert.Equal("Already here", phones.Description);
        Assert.Equal(2, phones.Products.Count);
    }

    [Fact]
    public async Task Load_WhenSkuAlreadyExists_KeepsTheExistingProduct()
    {
        var name = Guid.NewGuid().ToString();
        using (var db = OpenDb(name))
        {
            db.Products.Add(new Product
            {
                Sku = "P-1", Name = "Edited by a manager", Price = 1m, StockQuantity = 99,
                Model = "Edited model", SerialNumber = "EDITED-1", Description = "Edited description",
                WarrantyStatus = "Active", DistributorInformation = "Test distributor",
                Category = new Category { Name = "Phones" }
            });
            await db.SaveChangesAsync();
            var result = await SeedDataLoader.LoadAsync(db, SmallCatalog());
            Assert.Equal(2, result.ProductsAdded);   // P-2 and T-1; P-1 is skipped
        }

        using var check = OpenDb(name);
        var product = await check.Products.SingleAsync(p => p.Sku == "P-1");
        Assert.Equal("Edited by a manager", product.Name);
        Assert.Equal(99, product.StockQuantity);
    }

    [Fact]
    public async Task Load_WithInvalidSeedData_WritesNothing()
    {
        var name = Guid.NewGuid().ToString();
        var catalog = SmallCatalog();
        catalog.Products.Add(Sample("BAD-1", "PHONES", price: 0m));   // invalid price

        using (var db = OpenDb(name))
        {
            await Assert.ThrowsAsync<InvalidDataException>(() => SeedDataLoader.LoadAsync(db, catalog));
        }

        using var check = OpenDb(name);
        Assert.Empty(await check.Categories.ToListAsync());
        Assert.Empty(await check.Products.ToListAsync());
    }

    [Fact]
    public async Task Load_RealSeedFile_AddsTenDepartmentsWithSubcategoriesAndAllProducts()
    {
        var name = Guid.NewGuid().ToString();
        using (var db = OpenDb(name))
        {
            var result = await SeedDataLoader.LoadAsync(db, SeedCatalogReader.ReadFromFile(SeedFilePath));
            Assert.Equal(new SeedResult(32, 129), result);
        }

        using var check = OpenDb(name);
        Assert.Equal(9, await check.Products.CountAsync(p => p.Category.Name == "iPhone"));
        Assert.Equal(18, await check.Products.CountAsync(p => p.Category.Name == "Android Phones"));
        Assert.Equal(8, await check.Products.CountAsync(p => p.Category.Name == "iPad"));
        // Every picture of the seed becomes a ProductImage row; the cover is the only primary one.
        var phone = await check.Products.Include(p => p.Images).SingleAsync(p => p.Sku == "PHONE-001");
        Assert.Equal("/assets/catalog/products/phone-001-1.jpg", phone.ImageUrl);
        Assert.True(phone.Images.Count > 1);
    }

    [Fact]
    public async Task Load_ExpandedHierarchy_PromotesLegacyDepartmentsWithoutChangingInventory()
    {
        using var db = OpenDb(Guid.NewGuid().ToString());
        var catalog = SeedCatalogReader.ReadFromFile(SeedFilePath);
        var oldRoot = new OnlineStore.Models.Category { Name = "Electronics", Slug = "electronics" };
        db.Categories.Add(new OnlineStore.Models.Category { Name = "Phones", Slug = "phones", Parent = oldRoot });
        await db.SaveChangesAsync();
        await SeedDataLoader.LoadAsync(db, catalog);
        Assert.Null((await db.Categories.SingleAsync(c => c.Name == "Phones")).ParentId);
        var product = await db.Products.SingleAsync(p => p.Sku == "PHONE-001");
        product.StockQuantity = 123;
        await db.SaveChangesAsync();
        Assert.Equal(new SeedResult(0, 0), await SeedDataLoader.LoadAsync(db, catalog));
        Assert.Equal(123, product.StockQuantity);
        Assert.Equal(129, await db.Products.CountAsync());
    }
}
