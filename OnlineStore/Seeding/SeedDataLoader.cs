using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;
using OnlineStore.Models;

namespace OnlineStore.Seeding;

// How many new rows a seed run added (0 and 0 when everything already existed).
public sealed record SeedResult(int CategoriesAdded, int ProductsAdded);

// What a catalog sync would do or did, by SKU: products to add, to update in place, and to hide (IsActive = false).
// RenamedDistributors lists the generated distributor names that get their real name, as "old -> new".
// RemovedCategories lists the old seed subcategories that are left empty and get removed.
public sealed record SyncPlan(IReadOnlyList<string> Added, IReadOnlyList<string> Updated, IReadOnlyList<string> Deactivated,
    IReadOnlyList<string> RenamedDistributors, IReadOnlyList<string> RemovedCategories);

public static class SeedDataLoader
{
    // Writes the sample catalog into the database. Safe to run again:
    // categories are matched by name and products by SKU; existing rows are left untouched.
    public static async Task<SeedResult> LoadAsync(
        StoreDbContext db, SeedCatalog catalog, CancellationToken cancellationToken = default)
    {
        // Refuse to write anything if the sample data itself is broken.
        var errors = SeedCatalogValidator.Validate(catalog);
        if (errors.Count > 0)
        {
            throw new InvalidDataException("Seed data is invalid: " + string.Join(" ", errors));
        }

        var categoriesByName = await db.Categories
            .ToDictionaryAsync(category => category.Name, StringComparer.OrdinalIgnoreCase, cancellationToken);
        var categoriesByCode = new Dictionary<string, Category>(StringComparer.OrdinalIgnoreCase);
        var categoriesAdded = 0;

        foreach (var seedCategory in catalog.Categories)
        {
            if (!categoriesByName.TryGetValue(seedCategory.Name, out var category))
            {
                category = new Category { Name = seedCategory.Name, Slug = seedCategory.Code.ToLowerInvariant().Replace("_", "-") };
                db.Categories.Add(category);
                categoriesByName[seedCategory.Name] = category;
                categoriesAdded++;
            }

            categoriesByCode[seedCategory.Code] = category;
        }

        // Reconcile the demo hierarchy too: the original seed placed every
        // department under Electronics. Existing inventory remains untouched.
        foreach (var seedCategory in catalog.Categories)
        {
            var category = categoriesByCode[seedCategory.Code];
            category.Parent = seedCategory.ParentCode is null ? null : categoriesByCode[seedCategory.ParentCode];
            if (seedCategory.ParentCode is null) category.ParentId = null;
        }
        var distributors = await DistributorsBySeedTextAsync(db, cancellationToken);
        var brands = await db.Brands.ToDictionaryAsync(b => b.Name, cancellationToken);
        var definitions = await db.AttributeDefinitions.Include(d => d.Category).ToListAsync(cancellationToken);

        // The seed key becomes the product SKU, which is unique in the database.
        var existingSkus = new HashSet<string>(
            await db.Products.Select(product => product.Sku).ToListAsync(cancellationToken),
            StringComparer.OrdinalIgnoreCase);
        var productsAdded = 0;
        var context = new ProductContext(distributors, brands, definitions, categoriesByCode);

        foreach (var seedProduct in catalog.Products)
        {
            if (existingSkus.Contains(seedProduct.SeedKey))
            {
                continue;
            }

            var product = new Product { Sku = seedProduct.SeedKey, Name = seedProduct.Name };
            Apply(product, seedProduct, context);
            db.Products.Add(product);
            productsAdded++;
        }

        // One SaveChanges is one transaction: either everything is written or nothing.
        await db.SaveChangesAsync(cancellationToken);
        return new SeedResult(categoriesAdded, productsAdded);
    }

    // Old demo products that are no longer in the seed file are hidden, never deleted (their SKUs start with this).
    public const string RetiredSkuPrefix = "DEMO-";

    // Older seeds stored the distributor only as contact text and generated its name: "Catalog distributor 1", 2, ...
    private static bool HasGeneratedName(Distributor distributor) =>
        Regex.IsMatch(distributor.Name, @"^Catalog distributor [0-9]+\z");

    // The distributor each seed text means: the one with that name, else an older row with a generated name and that
    // contact text. A distributor a manager entered is only ever matched by its name.
    private static async Task<Dictionary<string, Distributor>> DistributorsBySeedTextAsync(
        StoreDbContext db, CancellationToken cancellationToken)
    {
        var rows = await db.Distributors.OrderBy(d => d.Id).ToListAsync(cancellationToken);
        var result = new Dictionary<string, Distributor>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in rows) result.TryAdd(row.Name, row);
        foreach (var row in rows.Where(HasGeneratedName)) result.TryAdd(row.ContactInfo, row);
        return result;
    }

    // The rows with a generated name whose contact text is still a seed distributor: that text is their real name.
    // Skipped when the name is taken (names are unique); the seed's products then move to the row that has it.
    private static async Task<List<Distributor>> DistributorsToRenameAsync(
        StoreDbContext db, SeedCatalog catalog, CancellationToken cancellationToken)
    {
        var seedNames = catalog.Products.Select(p => p.DistributorInformation).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var rows = await db.Distributors.OrderBy(d => d.Id).ToListAsync(cancellationToken);
        var taken = rows.Select(d => d.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return rows.Where(d => HasGeneratedName(d) && seedNames.Contains(d.ContactInfo) && taken.Add(d.ContactInfo)).ToList();
    }

    // Subcategories of earlier seed files that newer ones replaced, as (parent, name). Only these are ever removed.
    // They are matched by name, like every seed category: older databases gave them other slugs.
    private static readonly (string Parent, string Name)[] RetiredCategories =
        [("Phones", "Smartphones"), ("Laptops", "Ultrabooks"), ("Accessories", "Chargers")];

    // The retired categories a sync can remove: no subcategory, and only seed products (they move to the category the
    // seed file gives them) or old demo products (hidden by the sync, they move up to the department).
    private static async Task<List<Category>> CategoriesToRemoveAsync(
        StoreDbContext db, SeedCatalog catalog, CancellationToken cancellationToken)
    {
        var seedNames = catalog.Categories.Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var seedSkus = catalog.Products.Select(p => p.SeedKey).ToList();
        var retiredNames = RetiredCategories.Select(r => r.Name).ToList();
        var candidates = await db.Categories.Include(c => c.Parent)
            .Where(c => retiredNames.Contains(c.Name)
                && !db.Categories.Any(child => child.ParentId == c.Id)
                && !db.Products.Any(p => p.CategoryId == c.Id && !seedSkus.Contains(p.Sku)
                    && !p.Sku.StartsWith(RetiredSkuPrefix)))
            .OrderBy(c => c.Id)
            .ToListAsync(cancellationToken);
        return candidates.Where(c => !seedNames.Contains(c.Name)
            && RetiredCategories.Contains((c.Parent?.Name ?? "", c.Name))).ToList();
    }

    // What SyncAsync would add, update, hide, rename and remove. Reads only.
    public static async Task<SyncPlan> PlanSyncAsync(
        StoreDbContext db, SeedCatalog catalog, CancellationToken cancellationToken = default)
    {
        var existing = await db.Products.Select(p => new { p.Sku, p.IsActive }).ToListAsync(cancellationToken);
        var existingSkus = new HashSet<string>(existing.Select(p => p.Sku), StringComparer.OrdinalIgnoreCase);
        var seedSkus = new HashSet<string>(catalog.Products.Select(p => p.SeedKey), StringComparer.OrdinalIgnoreCase);
        return new SyncPlan(
            catalog.Products.Select(p => p.SeedKey).Where(sku => !existingSkus.Contains(sku)).ToList(),
            catalog.Products.Select(p => p.SeedKey).Where(existingSkus.Contains).ToList(),
            existing.Where(p => p.IsActive && !seedSkus.Contains(p.Sku)
                    && p.Sku.StartsWith(RetiredSkuPrefix, StringComparison.OrdinalIgnoreCase))
                .Select(p => p.Sku).OrderBy(sku => sku, StringComparer.Ordinal).ToList(),
            (await DistributorsToRenameAsync(db, catalog, cancellationToken)).Select(d => $"{d.Name} -> {d.ContactInfo}").ToList(),
            (await CategoriesToRemoveAsync(db, catalog, cancellationToken)).Select(c => c.Name).ToList());
    }

    // Brings an existing database in line with the seed file without deleting any product: missing products are
    // added, products whose SKU is in the seed get its name, description, price, stock, pictures and
    // specifications (their ID stays, so orders, ratings and comments keep pointing at them; order items keep
    // their own purchase-time name and price), and old demo products (RetiredSkuPrefix) not in the seed are hidden.
    // Only the updated products' old ProductImage and ProductAttributeValue rows are replaced. Distributors with a
    // generated name get their real name; names a manager entered stay as they are. Replaced seed subcategories
    // are removed with their specification definitions; hidden demo products left in them move up to the department.
    public static async Task<SyncPlan> SyncAsync(
        StoreDbContext db, SeedCatalog catalog, CancellationToken cancellationToken = default)
    {
        var plan = await PlanSyncAsync(db, catalog, cancellationToken);
        var transaction = db.Database.IsRelational()
            ? await db.Database.BeginTransactionAsync(cancellationToken) : null;
        try
        {
            foreach (var distributor in await DistributorsToRenameAsync(db, catalog, cancellationToken))
                distributor.Name = distributor.ContactInfo;
            await db.SaveChangesAsync(cancellationToken);
            await LoadAsync(db, catalog, cancellationToken);

            var updated = new HashSet<string>(plan.Updated, StringComparer.OrdinalIgnoreCase);
            var products = await db.Products.Include(p => p.Images).Include(p => p.Attributes)
                .Where(p => plan.Updated.Contains(p.Sku)).ToListAsync(cancellationToken);
            // Remove the old pictures and values first, in their own save, so the one-primary-image index never
            // sees two primary pictures of one product.
            foreach (var product in products)
            {
                db.ProductImages.RemoveRange(product.Images);
                db.RemoveRange(product.Attributes);
                product.Images.Clear();
                product.Attributes.Clear();
            }
            await db.SaveChangesAsync(cancellationToken);

            var categories = await db.Categories.ToDictionaryAsync(c => c.Name, StringComparer.OrdinalIgnoreCase, cancellationToken);
            var context = new ProductContext(
                await DistributorsBySeedTextAsync(db, cancellationToken),
                await db.Brands.ToDictionaryAsync(b => b.Name, cancellationToken),
                await db.AttributeDefinitions.Include(d => d.Category).ToListAsync(cancellationToken),
                catalog.Categories.ToDictionary(c => c.Code, c => categories[c.Name], StringComparer.OrdinalIgnoreCase));
            var bySku = products.ToDictionary(p => p.Sku, StringComparer.OrdinalIgnoreCase);
            foreach (var seedProduct in catalog.Products.Where(p => updated.Contains(p.SeedKey)))
            {
                var product = bySku[seedProduct.SeedKey];
                Apply(product, seedProduct, context);
                product.IsActive = true;
                product.UpdatedAt = DateTime.UtcNow;
            }

            foreach (var product in await db.Products.Where(p => plan.Deactivated.Contains(p.Sku)).ToListAsync(cancellationToken))
            {
                product.IsActive = false;
                product.UpdatedAt = DateTime.UtcNow;
            }
            await db.SaveChangesAsync(cancellationToken);

            // The seed products have moved by now; only hidden demo products can still sit in a replaced subcategory.
            foreach (var category in await CategoriesToRemoveAsync(db, catalog, cancellationToken))
            {
                foreach (var hidden in await db.Products.Where(p => p.CategoryId == category.Id)
                    .ToListAsync(cancellationToken))
                    hidden.Category = category.Parent!;

                // Values of the category's definitions go with them, also on a product that was moved elsewhere
                // earlier: editing a product's category keeps its values.
                var definitions = await db.AttributeDefinitions.Where(d => d.Category == category)
                    .ToListAsync(cancellationToken);
                db.RemoveRange(await db.Set<ProductAttributeValue>().Where(v => definitions.Contains(v.Definition))
                    .ToListAsync(cancellationToken));
                db.RemoveRange(definitions);
                db.Categories.Remove(category);
            }
            await db.SaveChangesAsync(cancellationToken);
            if (transaction is not null) await transaction.CommitAsync(cancellationToken);
            return plan;
        }
        finally
        {
            if (transaction is not null) await transaction.DisposeAsync();
        }
    }

    // What Apply needs to find or create a product's distributor, brand, category and attribute definitions.
    private sealed record ProductContext(
        Dictionary<string, Distributor> Distributors, Dictionary<string, Brand> Brands,
        List<AttributeDefinition> Definitions, Dictionary<string, Category> CategoriesByCode);

    // Copies one seed product onto a new or tracked product, with its pictures and specifications.
    // The product must have no images or attribute values yet (SyncAsync removes the old ones first).
    private static void Apply(Product product, SeedProduct seedProduct, ProductContext context)
    {
        if (!context.Distributors.TryGetValue(seedProduct.DistributorInformation, out var distributor))
        {
            distributor = new Distributor { Name = seedProduct.DistributorInformation, ContactInfo = seedProduct.DistributorInformation };
            context.Distributors.Add(seedProduct.DistributorInformation, distributor);
        }
        Brand? brand = null;
        if (seedProduct.Brand is { Length: > 0 } brandName && !context.Brands.TryGetValue(brandName, out brand))
        { brand = new Brand { Name = brandName }; context.Brands.Add(brandName, brand); }

        product.Name = seedProduct.Name;
        product.Model = seedProduct.Model;
        product.SerialNumber = seedProduct.SerialNumber;
        product.Description = seedProduct.Description;
        product.Price = seedProduct.Price;
        product.StockQuantity = seedProduct.QuantityInStock;
        product.WarrantyStatus = seedProduct.WarrantyStatus;
        product.Distributor = distributor;
        product.Brand = brand;
        product.Cost = seedProduct.Cost;
        product.Category = context.CategoriesByCode[seedProduct.CategoryCode];

        // One ProductImage per picture, in order; only the cover is primary. Older seed files list only imageUrl.
        var imageUrls = seedProduct.Images.Count > 0 ? seedProduct.Images
            : seedProduct.ImageUrl is { Length: > 0 } cover ? [cover] : new List<string>();
        for (var index = 0; index < imageUrls.Count; index++)
        {
            product.Images.Add(new ProductImage { StorageKey = imageUrls[index], AltText = seedProduct.Name,
                SortOrder = index, IsPrimary = index == 0 });
        }

        foreach (var spec in seedProduct.Specifications)
        {
            var definition = context.Definitions.SingleOrDefault(d => d.Category == product.Category && d.Code == spec.Code);
            if (definition is null)
            {
                definition = new AttributeDefinition { Category = product.Category, Code = spec.Code,
                    Label = spec.Label, DataType = spec.DataType, Unit = spec.Unit, IsFilterable = true };
                context.Definitions.Add(definition);
            }
            product.Attributes.Add(new ProductAttributeValue { Definition = definition, DataType = spec.DataType,
                ValueText = spec.Text, ValueNumber = spec.Number, ValueBool = spec.Bool });
        }
    }
}
