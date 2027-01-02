namespace OnlineStore.Data;

internal static class LocalDatabaseFiles
{
    // Match scripts/local_database.py. Existing installations keep their original keys and account files.
    internal static string DirectoryFor(string root)
    {
        var local = Path.Combine(root, ".local");
        var legacy = Path.Combine(local, "db-redesign");
        return Directory.Exists(legacy) ? legacy : Path.Combine(local, "database");
    }
}
