using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace OnlineStore.Data.Migrations;

[DbContext(typeof(StoreDbContext))]
[Migration("20261222170000_WishlistOutboxUpgrade")]
public sealed class WishlistOutboxUpgrade : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // The published baseline already includes these fields on fresh installations.
        // Inspect each object so old and partially repaired installations converge too.
        Ensure(migrationBuilder, "COLUMNS", "COLUMN_NAME", "DiscountId",
            "ALTER TABLE EmailOutbox ADD COLUMN DiscountId BIGINT UNSIGNED NULL AFTER RefundId");
        Ensure(migrationBuilder, "STATISTICS", "INDEX_NAME", "IX_EmailOutbox_Discount",
            "ALTER TABLE EmailOutbox ADD INDEX IX_EmailOutbox_Discount (DiscountId)");
        Ensure(migrationBuilder, "TABLE_CONSTRAINTS", "CONSTRAINT_NAME", "FK_EmailOutbox_Discounts",
            "ALTER TABLE EmailOutbox ADD CONSTRAINT FK_EmailOutbox_Discounts FOREIGN KEY (DiscountId) REFERENCES Discounts (Id) ON DELETE RESTRICT");
        Conditional(migrationBuilder,
            "EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'EmailOutbox' AND CONSTRAINT_NAME = 'CK_EmailOutbox_Kind')",
            "ALTER TABLE EmailOutbox DROP CHECK CK_EmailOutbox_Kind");
        migrationBuilder.Sql("""
            ALTER TABLE EmailOutbox ADD CONSTRAINT CK_EmailOutbox_Kind CHECK (
                (Kind = 'InvoiceEmail' AND InvoiceId IS NOT NULL AND RefundId IS NULL AND DiscountId IS NULL) OR
                (Kind = 'RefundNotice' AND RefundId IS NOT NULL AND InvoiceId IS NULL AND DiscountId IS NULL) OR
                (Kind = 'WishlistDiscount' AND DiscountId IS NOT NULL AND InvoiceId IS NULL AND RefundId IS NULL))
            """, suppressTransaction: true);
    }

    private static void Ensure(MigrationBuilder builder, string table, string column, string name, string ddl) =>
        Conditional(builder, $"NOT EXISTS (SELECT 1 FROM information_schema.{table} WHERE {(table == "COLUMNS" || table == "STATISTICS" ? "TABLE_SCHEMA" : "CONSTRAINT_SCHEMA")} = DATABASE() AND TABLE_NAME = 'EmailOutbox' AND {column} = '{name}')", ddl);

    private static void Conditional(MigrationBuilder builder, string condition, string ddl)
    {
        builder.Sql($"""
            SET @cs308_outbox_ddl = IF({condition}, '{ddl.Replace("'", "''")}', 'DO 0');
            PREPARE cs308_outbox_statement FROM @cs308_outbox_ddl;
            EXECUTE cs308_outbox_statement;
            DEALLOCATE PREPARE cs308_outbox_statement;
            """, suppressTransaction: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder) =>
        throw new NotSupportedException("This data-preserving upgrade cannot be downgraded while wishlist deliveries may exist. Restore a verified backup instead.");
}
