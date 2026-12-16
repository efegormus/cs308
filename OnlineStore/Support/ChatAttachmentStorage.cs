using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using OnlineStore.Purchasing;

namespace OnlineStore.Support;

public sealed record StoredChatFile(string Key, long Size, byte[] Sha256);
public interface IChatAttachmentStorage
{
    Task<StoredChatFile> SaveAsync(Stream source, string contentType, CancellationToken ct);
    Task DeleteAsync(string key, CancellationToken ct);
    Task<Stream?> OpenReadAsync(string key, CancellationToken ct);
}

// Only generated keys reach the filesystem. Staging and final files share a private directory.
public sealed partial class FileChatAttachmentStorage : IChatAttachmentStorage
{
    public const int MaximumBytes = 10 * 1024 * 1024;
    private readonly string root;
    public FileChatAttachmentStorage(string directory, string publicDirectory)
    {
        root = Path.GetFullPath(directory);
        var publicRoot = Path.GetFullPath(publicDirectory).TrimEnd(Path.DirectorySeparatorChar);
        if (root.Equals(publicRoot, StringComparison.OrdinalIgnoreCase)
            || root.StartsWith(publicRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Chat attachments must be stored outside the public web directory.");
    }

    public async Task<StoredChatFile> SaveAsync(Stream source, string contentType, CancellationToken ct)
    {
        Directory.CreateDirectory(root);
        var key = Guid.NewGuid().ToString("N") + ".bin";
        var final = PathFor(key);
        var temporary = final + ".tmp";
        try
        {
            long size = 0;
            var buffer = new byte[64 * 1024];
            var prefix = new byte[512];
            var prefixLength = 0;
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            await using (var output = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None, buffer.Length, true))
            {
                while (true)
                {
                    var read = await source.ReadAsync(buffer, ct);
                    if (read == 0) break;
                    size += read;
                    if (size > MaximumBytes) throw new PurchaseException(413, "Files must be 10 MiB or smaller.");
                    var copy = Math.Min(read, prefix.Length - prefixLength);
                    buffer.AsSpan(0, copy).CopyTo(prefix.AsSpan(prefixLength)); prefixLength += copy;
                    hash.AppendData(buffer, 0, read);
                    await output.WriteAsync(buffer.AsMemory(0, read), ct);
                }
            }
            if (size == 0) throw new PurchaseException(400, "Choose a non-empty file.");
            if (!ChatUploadPolicy.Matches(contentType, prefix.AsSpan(0, prefixLength)))
                throw new PurchaseException(415, "The file contents do not match the supported file type.");
            ct.ThrowIfCancellationRequested();
            File.Move(temporary, final);
            return new(key, size, hash.GetHashAndReset());
        }
        finally { if (File.Exists(temporary)) File.Delete(temporary); }
    }

    public Task DeleteAsync(string key, CancellationToken ct)
    {
        File.Delete(PathFor(key));
        return Task.CompletedTask;
    }
    public Task<Stream?> OpenReadAsync(string key, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        var path = PathFor(key);
        try { return Task.FromResult<Stream?>(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete, 64 * 1024, true)); }
        catch (FileNotFoundException) { return Task.FromResult<Stream?>(null); }
        catch (DirectoryNotFoundException) { return Task.FromResult<Stream?>(null); }
    }
    internal string PathFor(string key)
    {
        if (!KeyPattern().IsMatch(key)) throw new ArgumentException("Invalid attachment key.", nameof(key));
        return Path.Combine(root, key);
    }
    [GeneratedRegex("^[a-f0-9]{32}\\.bin$")]
    private static partial Regex KeyPattern();
}

public static class ChatUploadPolicy
{
    private static readonly Dictionary<string, string[]> Types = new(StringComparer.Ordinal)
    {
        ["application/pdf"] = [".pdf"], ["image/png"] = [".png"], ["image/jpeg"] = [".jpg", ".jpeg"],
        ["image/gif"] = [".gif"], ["image/webp"] = [".webp"], ["video/mp4"] = [".mp4"], ["video/webm"] = [".webm"]
    };
    public static string SafeName(string raw, string contentType)
    {
        if (!Types.TryGetValue(contentType, out var extensions)) throw new PurchaseException(415, "Use PDF, PNG, JPEG, GIF, WebP, MP4 or WebM files.");
        var name = raw.Replace('\\', '/').Split('/').Last();
        name = string.Concat(name.Where(c => char.IsLetterOrDigit(c) || c is '.' or '-' or '_' or ' ')).Trim(' ', '.');
        var extension = Path.GetExtension(name).ToLowerInvariant();
        if (!extensions.Contains(extension)) throw new PurchaseException(415, "The filename extension must match the file type.");
        var stem = Path.GetFileNameWithoutExtension(name);
        if (stem.Length == 0) stem = "attachment";
        return stem[..Math.Min(stem.Length, 140)] + extension;
    }
    public static bool Matches(string type, ReadOnlySpan<byte> data)
    {
        return type switch
        {
            "application/pdf" => data.StartsWith("%PDF-"u8),
            "image/png" => data.StartsWith(new byte[] {137,80,78,71,13,10,26,10}),
            "image/jpeg" => data.StartsWith(new byte[] {255,216,255}),
            "image/gif" => data.StartsWith("GIF87a"u8) || data.StartsWith("GIF89a"u8),
            "image/webp" => data.Length >= 12 && data[..4].SequenceEqual("RIFF"u8) && data.Slice(8,4).SequenceEqual("WEBP"u8),
            "video/mp4" => data.Length >= 16 && data.Slice(4,4).SequenceEqual("ftyp"u8)
                && (data.Slice(8,4).SequenceEqual("isom"u8) || data.Slice(8,4).SequenceEqual("iso2"u8)
                    || data.Slice(8,4).SequenceEqual("mp41"u8) || data.Slice(8,4).SequenceEqual("mp42"u8)
                    || data.Slice(8,4).SequenceEqual("avc1"u8) || data.Slice(8,4).SequenceEqual("M4V "u8)),
            "video/webm" => data.StartsWith(new byte[] {26,69,223,163}) && data.IndexOf("webm"u8) >= 4,
            _ => false
        };
    }
}
