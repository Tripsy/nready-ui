---
paths:
  - "package.json"
  - "pnpm-workspace.yaml"
---

# Dependencies

**pnpm 11 no longer reads the `pnpm` field in `package.json`** - settings live in
`pnpm-workspace.yaml`. A dependency whose install scripts are blocked reports
`ERR_PNPM_IGNORED_BUILDS` and pnpm writes a placeholder into `allowBuilds` there for you to
resolve; setting it in `package.json` is silently ignored with a warning. This matters for
anything whose postinstall fetches a binary, because the install and often the build still succeed
without it and only the downstream artefact is missing. The Sentry uploader that `next build` uses
for source maps (`sentry`) is not one: it ships its binary and has no install script.
