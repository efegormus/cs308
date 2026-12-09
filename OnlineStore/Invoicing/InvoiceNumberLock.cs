using System.Data;
using Microsoft.EntityFrameworkCore;
using OnlineStore.Data;

namespace OnlineStore.Invoicing;

// The committed Invoices rows are the durable sequence. Keep the same physical
// MySQL connection open until the insert commits; named locks outlive transactions.
internal sealed class InvoiceNumberLock(StoreDbContext db, bool opened) : IAsyncDisposable
{
    private const string LockName = "SHA2(CONCAT(DATABASE(), ':invoice-numbers'), 256)";

    public static async Task<InvoiceNumberLock> AcquireAsync(StoreDbContext db, CancellationToken ct)
    {
        if (!db.Database.IsRelational()) return new(db, false);
        if (db.Database.CurrentTransaction is not null)
            throw new InvalidOperationException("Issue invoices after the purchase transaction has committed and disposed.");
        var opened = db.Database.GetDbConnection().State != ConnectionState.Open;
        if (opened) await db.Database.OpenConnectionAsync(ct);
        var lease = new InvoiceNumberLock(db, opened);
        try
        {
            await using var command = db.Database.GetDbConnection().CreateCommand();
            command.CommandText = $"SELECT GET_LOCK({LockName}, 10)";
            var result = await command.ExecuteScalarAsync(ct);
            if (result is null or DBNull || Convert.ToInt32(result) != 1)
                throw new TimeoutException("Invoice numbering is busy. Retry invoice issuance.");
            return lease;
        }
        catch
        {
            await lease.DisposeAsync();
            throw;
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (!db.Database.IsRelational()) return;
        try
        {
            if (db.Database.GetDbConnection().State == ConnectionState.Open)
            {
                await using var command = db.Database.GetDbConnection().CreateCommand();
                command.CommandText = $"SELECT RELEASE_LOCK({LockName})";
                command.CommandTimeout = 5;
                await command.ExecuteScalarAsync(CancellationToken.None);
            }
        }
        finally
        {
            if (opened) await db.Database.CloseConnectionAsync();
        }
    }
}
