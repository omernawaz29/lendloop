# Implementation plans

Each phase is one branch cut from `main` and one pull request, implementing part of the [specification](../spec.md).

| Phase | Plan | Branch |
|---|---|---|
| 1 | [Foundation](01-foundation.md) | `feat/foundation` |
| 2 | [Lending core](02-lending-core.md) | `feat/lending-core` |
| 3 | [Application UI](03-app-ui.md) | `feat/app-ui` |
| 4 | [Automation](04-automation.md) | `feat/n8n-automation` |
| 5 | [Documentation](05-documentation.md) | `docs/readme` |

For every phase:

- Start from an up-to-date `main`, after the previous pull request is merged.
- Write tests with the behavior they cover.
- Record changes and fixes in the [changelog](../changelog.md).
- Commit in self-contained units.
- Finish only when lint, type check, tests and build pass.
- If something contradicts the specification, settle it and update the specification in the same pull request.
