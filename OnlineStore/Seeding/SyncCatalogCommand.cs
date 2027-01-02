using OnlineStore.Data;
using System.ComponentModel.DataAnnotations;

namespace OnlineStore.Seeding;

// `dotnet run --project OnlineStore -- --sync-catalog [--dry-run]`: brings an existing development database in line
// with SeedData/seed-products.json without deleting products (see SeedDataLoader.SyncAsync). With --dry-run it only
// prints which SKUs would be added, updated and hidden, and which distributors would be renamed.
public static class SyncCatalogCommand
{
    public const string Flag = "--sync-catalog";
    public const string DryRunFlag = "--dry-run";

    public static async Task<int> RunAsync(WebApplication app, string[] args)
    {
        if (!app.Environment.IsDevelopment())
        {
            Console.Error.WriteLine("Syncing the catalog is only allowed in the Development environment.");
            return 1;
        }

        var filePath = Path.GetFullPath(
            Path.Combine(app.Environment.ContentRootPath, "..", "SeedData", "seed-products.json"));
        if (!File.Exists(filePath))
        {
            Console.Error.WriteLine($"Seed file not found: {filePath}");
            return 1;
        }

        try
        {
            var catalog = SeedCatalogReader.ReadFromFile(filePath);
            var errors = SeedCatalogValidator.Validate(catalog);
            if (errors.Count > 0) throw new InvalidDataException("Seed data is invalid: " + string.Join(" ", errors));
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<StoreDbContext>();
            var dryRun = args.Contains(DryRunFlag);
            var plan = dryRun
                ? await SeedDataLoader.PlanSyncAsync(db, catalog)
                : await SeedDataLoader.SyncAsync(db, catalog);
            var verb = dryRun ? "Would" : "Did";
            Console.WriteLine($"{verb} add {plan.Added.Count}: {string.Join(", ", plan.Added)}");
            Console.WriteLine($"{verb} update {plan.Updated.Count}: {string.Join(", ", plan.Updated)}");
            Console.WriteLine($"{verb} hide {plan.Deactivated.Count}: {string.Join(", ", plan.Deactivated)}");
            Console.WriteLine($"{verb} rename {plan.RenamedDistributors.Count} distributor(s): {string.Join(", ", plan.RenamedDistributors)}");
            Console.WriteLine($"{verb} remove {plan.RemovedCategories.Count} empty category(ies): {string.Join(", ", plan.RemovedCategories)}");
            Console.WriteLine(dryRun ? "Dry run: nothing was written." : "Catalog sync finished; no product was deleted.");
            return 0;
        }
        catch (InvalidDataException exception)
        {
            Console.Error.WriteLine(exception.Message);
            return 1;
        }
        catch (ValidationException)
        {
            Console.Error.WriteLine("Seed data contains incomplete or overlong active product fields.");
            return 1;
        }
        catch (Exception exception) when (DatabaseErrors.IsUnavailable(exception))
        {
            Console.Error.WriteLine(
                "Could not write to the database. Is MySQL running and are the migrations applied?");
            return 1;
        }
    }
}
