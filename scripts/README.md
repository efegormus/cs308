# Repository tools

Run commands from the repository root. Choose the database setup before running any script that writes data.

| Task | Tool | Instructions |
| --- | --- | --- |
| Start MySQL in Compose or build React | [dev.py](dev.py) | [Local development](../docs/development/local-development.md) |
| Create keys for a fresh database | [init_data_keys.py](init_data_keys.py) | [Keys and existing data](../docs/development/local-development.md#keys-and-existing-data) |
| Manage an already configured private native MySQL instance | [native_mysql.py](native_mysql.py) | [Native helper](../docs/database/local-setup.md#private-native-helper) |
| Prepare a clean rehearsal | [final_demo.py](final_demo.py) | [Final demo setup](../docs/final-demo/setup.md) |
| Publish, back up and restore private state | [release_state.py](release_state.py) | [Release workflow](../docs/development/release-state.md) |
| Configure SMTP locally | [configure_smtp.py](configure_smtp.py) | [Invoices and email](../docs/api/invoices.md) |
| Check exported messages offline | [verify_demo_mail.py](verify_demo_mail.py) | [Mailbox verification](../docs/testing/customer-email.md) |
| Check a published app in Chromium | `verify_*_browser.py` | [Browser checks](../docs/testing/ci.md#browser-checks) |
| Exercise concurrent checkouts and chat | [load_test.py](load_test.py) | [Load test](../docs/testing/load-test.md) |

## Before running checks

- Browser and load scenarios create accounts, submit orders and change stock. Use a disposable instance with a local mail catcher.
- Install each tool's dependencies in a virtual environment. Browser checks use [requirements-browser.txt](requirements-browser.txt), load tests use [requirements-load.txt](requirements-load.txt) and native database tooling uses [requirements-database.txt](requirements-database.txt).
- Run the Python unit suite with `python3 -I -m unittest discover -s scripts -p 'test_*.py'`.
- [ci_require_executed.py](ci_require_executed.py) checks test reports for skipped or missing MySQL tests. The [workflow](../.github/workflows/ci.yml) shows the arguments for each CI step.
