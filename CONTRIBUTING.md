# Contributing to Siesta

## Start a change

Pick a Jira card in the SCRUM project, assign it to yourself and move it to **In Progress**. Report bugs with the `bug` label, reproduction steps, expected and actual results, and the related card.

Start from the current remote main branch with a clean working tree. Replace `SCRUM-XX` with the issue key.

```sh
git fetch origin
git switch --no-track -c SCRUM-XX-short-name origin/main
```

Keep the PR focused on one task. Include the Jira key in the commit subject. Keep credentials, connection strings, private files and real customer data out of Git, logs and screenshots.

## Verify and review

1. Review the staged diff with `git diff --cached`. Commit with a subject such as `SCRUM-XX Show refund dates in order history`.
2. Fetch again and merge `origin/main` into your branch if it has moved. Resolve conflicts before testing.
3. Run the [local checks](README.md#test-locally) and the [integration checks](docs/testing/ci.md) for the changed area. Report skipped checks explicitly.
4. Push with `git push -u origin HEAD`. Open a PR targeting `main`. Use the [template](.github/pull_request_template.md) to link the issue, explain the change and include steps a reviewer can repeat.
5. Move the issue to **In Review**. Obtain at least one teammate's approval and verify the [CI jobs](docs/testing/ci.md#jobs) before merging. Use a PR for every change to `main`.
6. Move the card to **Done** after the merge. Remove the merged feature branch only when nobody depends on it.

For setup see [local development](docs/development/local-development.md). For UI work use the [design guide](DESIGN.md) and [implemented styles](docs/design/README.md).
