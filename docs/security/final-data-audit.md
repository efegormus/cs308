# Sensitive-data review (SCRUM-247)

Scope: final-demo account, mock payment, invoice and support file handling. This is an implementation and functional
access review, not a claim of a penetration test or a cryptographic security proof.

| Data | Implementation and expected exposure | Verification |
| --- | --- | --- |
| Password | ASP.NET Identity PasswordHasher, configured at 210,000 iterations; independent salt for each password; no plaintext password column | Real-MySQL checkout audit checks different hashes for equal passwords, successful verification and absence from responses/logs |
| Mock card | PAN/CVV are transient request input; Payments stores brand and last four digits, amount/status and provider reference | Real checkout, physical column audit and persisted last-four assertion; no input object serialized/logged |
| Account identifiers | Email/tax/address converters use existing AES-GCM protection; email lookup uses a separate blind index; keys live outside MySQL/Git | Existing RedesignTests and purchasing MySQL raw-column/profile tests; fresh login and restored-profile evidence in SCRUM-258 |
| Customer invoice | Owner-scoped order check, another customer gets 404; guest 401; SalesManager and ProductManager have explicit own staff routes | Existing InvoiceMySqlTests/DeliveryInvoiceApiTests plus sensitive-response regression |
| Support files | Owner/assigned-agent checks on every download, private no-store, safe content disposition and missing-file 404 | Existing ChatAttachmentMySqlTests and SCRUM-240 real browser tests |
| API/log output | Account/receipt DTOs, safe failures and default EF parameter redaction; MockCard.ToString is redacted | New real login/checkout/profile/public-products/forbidden-invoice run captures application logs and rejects password, password hash and full PAN |

## Findings fixed

Invoice storage accepted an arbitrary configured directory without checking whether it was publicly served. Chat
storage checked lexical `wwwroot` paths but did not resolve directory links. A configuration pointing into a public
asset directory could therefore make protected files reachable through static hosting before the API authorization
checks run.

Both stores now validate against the public web directory, resolving existing symlinks and parent segments before
creating/writing directories. Startup additionally checks the actual React asset root, including `Frontend:DistPath`
and the development frontend directory. Static files retain their existing behavior; private state cannot use their
root. Tests cover direct/nested/normalized paths, links in the storage and public paths, allowed sibling private paths,
round trips and missing files.

## Operational boundaries

PDFs and chat attachments are private files, not encrypted file content. Their protection at rest also depends on
filesystem access and private backup handling. Database keys must be backed up with the matching database;
losing/replacing keys makes personal data unreadable. The storage-path check runs at startup; an operator who can
replace directories/links later is outside this boundary. Keep private state owned by the application operator and
non-writable by unrelated users.

Authorized profile and invoice DTOs intentionally include the customer's name, address/tax information where needed;
"no sensitive response" means no password, key, full payment input or another customer's private record. It does not
mean removing the owner's invoice details. Application-log capture exercises normal flows, not every third-party log
sink or an operator enabling sensitive EF logging. Production log/backup access and SMTP credentials remain private
operational configuration. The global cross-role screen audit is owned by SCRUM-243.

Run the focused checks with a guarded local disposable MySQL connection in `ONLINESTORE_TEST_MYSQL`:

```sh
dotnet test cs308.sln --filter 'FullyQualifiedName~PrivateDocumentStorageTests|FullyQualifiedName~InvoiceMySqlTests|FullyQualifiedName~RedesignTests|FullyQualifiedName~ChatAttachmentMySqlTests'
```

Never include the connection value, data keys, captured private payloads or real mailbox credentials in an MR.
