namespace OnlineStore.Data;

internal static class LocalDatabaseFiles
{
    // Keep the default in sync with scripts/local_database.py.
    internal static string DirectoryFor(string root) => Path.Combine(root, ".local", "db");
}
