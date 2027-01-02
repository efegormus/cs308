# Reporting security issues

Contact a repository maintainer privately through the team's course channel. If GitHub offers **Report a vulnerability** under Security, you can also use that private form. Avoid publishing a report in an issue or pull request.

Include the affected commit, role, observed behavior and minimal steps using disposable data. Remove cookies, credentials, keys, addresses, invoices and chat files from any attachments. If a credential has been shared, revoke it and notify the owner privately.

## Local development

- Store credentials and data keys outside Git. Keep matching backups of the database, keys and private files. See [local configuration](docs/database/local-setup.md) and [release recovery](docs/development/release-state.md).
- Use simulated payment details and a disposable mailbox for testing. Keep integration and browser databases separate from the development store.
- Review [data handling](docs/security/final-data-audit.md) and [authentication](docs/api/authentication.md) before changing access to customer data.
- CI scans commit history for secrets and checks NuGet dependencies. Investigate failures before merging. Never suppress a real credential finding.
