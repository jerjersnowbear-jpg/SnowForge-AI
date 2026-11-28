# SnowForge AI v0.2.0

An hourly, GitHub-hosted, AI-assisted maintenance controller. It discovers accessible owned repositories, rotates through explicitly approved targets, reads bounded source files, checks recent commits, issues, PRs and CI, proposes a focused edit, and uploads a draft pull request. It never merges, deploys or publishes releases.

## Activate

1. For private projects, first make this controller repository private. Never place government, regulated, personal or sensitive repositories on the allowlist.
2. Create a fine-grained GitHub token limited to the approved target repositories, with Contents and Pull requests read/write, Issues and Actions read, and Metadata read. Set it as repository Actions secret `SNOWFORGE_GH_TOKEN`. Do not give it administration, workflow-write or secrets permissions.
3. Create a separately billed OpenAI API project key with a spending budget. Set it as Actions secret `OPENAI_API_KEY`. Set Actions variable `SNOWFORGE_MODEL` to an available Responses API model.
4. Set Actions secret `SNOWFORGE_TARGETS` to a JSON object of exact repository names and exact approved source file paths, for example `{"my-demo":["src/example.js","tests/example.test.js"]}`. This explicitly authorizes those files to be processed by the AI API. Never approve files containing secrets, personal or sensitive data. No target is approved by default.
5. Run the SnowForge Hourly workflow manually with writes disabled first. Review the outcome. Set Actions variable `SNOWFORGE_WRITE` to `true` only when ready to enable draft PR creation. The schedule runs at minute 17 each hour, subject to GitHub scheduling delays. Set the variable to false or disable the workflow to stop writes. The scheduled ChatGPT agent is separate; do not run both writers for the same targets concurrently.

## Command Center

Download or open `dashboard/index.html` locally in your browser. Use the approved-target builder to generate the `SNOWFORGE_TARGETS` secret JSON without exposing tokens to the dashboard. Open the workflow run, find its job summary, and copy the `SnowForge cycle report` JSON into the import box. The dashboard displays aggregate metrics, cycle outcomes, parse-only syntax status, imported history and exportable history JSON. No live API connection, network scripts, credentials, local storage or analytics are used.

## v0.2 reliability changes

- Verify the exact tracked file using immutable Git tree entries and the Git blob hash before sending any source to the model; symlinks, executable files and submodules are excluded.
- Reject newly added suspicious API patterns (such as execution, network requests, credential handling or DOM injection), in addition to the existing patch-size and secret checks. This is a conservative heuristic, not a complete security review.
- Build the new tree and commit before publishing a branch ref. Branch names include the full baseline SHA. Recheck the baseline immediately before publishing.
- If a proposal branch already exists without an open PR, stop rather than overwrite it. Inspect that branch, open a PR manually if appropriate, or delete it after reviewing its contents. No automatic branch deletion.
- Emit aggregate, schema-versioned cycle telemetry to the GitHub job summary. Reports intentionally omit repository names, source, credentials, model text and PR URLs, so a public controller cannot reveal private target names through telemetry.
- Credential-free PR regression workflow validates source syntax, policy checks, mocked GitHub/OpenAI interaction and dashboard script syntax. These tests do not establish real API connectivity or production quality.

## Safety and limitations

- One model call and at most one focused draft PR per run; one open SnowForge PR per repository; archived, disabled, forked and non-owned repos excluded. This controller is excluded.
- Source paths are exact allowlisted entries, with a denylist for sensitive names, workflow/config paths, signing/auth/payment and credential material. The scanner is heuristic, not proof that a file is safe. Only approve non-sensitive repos and files.
- No target code is executed, no target dependencies installed, no target credentials read. JavaScript syntax is parsed using Node without executing code; all runtime/CI validation remains unverified. Draft PRs must be independently reviewed and tested before merging.
- Private targets are skipped unless GitHub confirms this controller is private. Source snippets are sent to the configured OpenAI API only after explicit approval; API usage is separately billed.
- No raw source, model output, private repo names or tokens are printed in public workflow logs. PRs include the bounded change and observed evidence. Errors are summarized without raw response bodies.
- GitHub Actions schedule is best effort, not a guaranteed real-time service. Rejected file proposals are not retried automatically if a prior SnowForge PR for that exact file was closed without merging.
- This is an initial maintenance engine, not a full codebase sandbox or autonomous production release system.

## Verify

Use Node.js 20 or later. Run:

```sh
node --check snowforge.mjs
node snowforge.mjs --self-test
node --test tests/integration.test.mjs
```

The hourly workflow executes policy checks before any network call. The controller PR workflow also runs mocked integration tests. Mocked tests use fake credentials and intercepted fetch calls; they do not make real API requests.

## Release gates

Before calling this production-ready, verify a real dry run on an explicitly approved non-sensitive test repository, confirm actual billing limits and repository permissions, enable writes for the test repository, verify the resulting draft and its target CI, and obtain independent security review. Never treat a successful parse check or a generated health assessment as proof of a working application. For multi-user commercial distribution, add portable identity configuration, tenant isolation, authenticated persistent reporting and an independent privacy/security assessment.

## References

GitHub. (n.d.). *Workflow syntax for GitHub Actions*. https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax

GitHub. (n.d.). *Permissions required for fine-grained personal access tokens*. https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens

OpenAI. (n.d.). *API platform documentation*. https://platform.openai.com/docs
