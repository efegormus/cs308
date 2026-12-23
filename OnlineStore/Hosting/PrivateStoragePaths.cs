namespace OnlineStore.Hosting;

// Resolve existing links as well as lexical '..' segments before trusting a private directory.
public static class PrivateStoragePaths
{
    public static string OutsideWebRoot(string root, string webRoot)
    {
        var storage = Resolve(root);
        var publiclyServed = Resolve(webRoot).TrimEnd(Path.DirectorySeparatorChar);
        if (storage.Equals(publiclyServed, StringComparison.OrdinalIgnoreCase)
            || storage.StartsWith(publiclyServed + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Private documents must be stored outside the public web directory.");
        return storage;
    }

    private static string Resolve(string path, int depth = 0)
    {
        if (depth > 32) throw new InvalidOperationException("Private storage contains too many links.");
        var absolute = Path.GetFullPath(path);
        var current = Path.GetPathRoot(absolute)!;
        foreach (var segment in absolute[current.Length..].Split(Path.DirectorySeparatorChar, StringSplitOptions.RemoveEmptyEntries))
        {
            current = Path.Combine(current, segment);
            var directory = new DirectoryInfo(current);
            if (directory.LinkTarget is not null)
                current = Resolve(directory.ResolveLinkTarget(returnFinalTarget: true)?.FullName
                    ?? throw new InvalidOperationException("Private storage contains an unresolved link."), depth + 1);
        }
        return Path.GetFullPath(current).TrimEnd(Path.DirectorySeparatorChar);
    }
}
