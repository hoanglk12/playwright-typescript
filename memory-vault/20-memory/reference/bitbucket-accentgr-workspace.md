---
name: bitbucket-accentgr-workspace
description: Company Bitbucket workspace slug is `accentgr` (not `accentgra`); which repos exist there and which one fits QA-owned CI such as the GRA + TAF Lighthouse pipeline
type: reference
tags: [memory, reference, bitbucket, ci, lighthouse, repos]
last_verified: 2026-11-10
---

The company Bitbucket workspace slug is **`accentgr`**. `accentgra` (the old value of `BITBUCKET_WORKSPACE` in the `bitbucket-mcp` entry of `~/.claude.json`) returns 404. The config was changed to `accentgr` on 2026-11-10, and the change takes effect only after the MCP server restarts. `hp95` is a separate personal workspace that holds the GitHub mirror `hp95/playwright-typescript`. `bitbucket-mirror.yml` force-pushes to that mirror, so never commit there directly.

The bitbucket-mcp server can't read files. To inspect a repo, run `git clone --depth 1 --filter=blob:none --no-checkout` into the scratchpad with `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never` set, then use `git show HEAD:<path>`.

Repo landscape as of 2026-11-10 (197 repos, mostly `ewave_*` and `accent-group-module-*` Magento modules):
- `accent-group-automation-e2e` (project AC, default branch `master`, merges through PRs): the QA-owned multi-brand Playwright repo, with Platypus, Skechers, Vans and Dr. Martens in `brands/`. TAF is planned under `tests/taf/` but hasn't been started. It is the chosen home for QA CI such as the GRA + TAF Lighthouse pipeline. It had no `bitbucket-pipelines.yml` or pipeline runs as of 2026-11-10.
- `platypus`, `skechers`, `vans`, `drmartens`: dev-owned (Jackson Mathew), one Magento Cloud repo per brand. Each builds its PWA and deploys on its `staging`/production branch. A post-deploy Lighthouse run should trigger the e2e repo's custom pipeline (`atlassian/trigger-pipeline`) rather than being added to these repos.
- `*-pwa` and `white-label-pwa`: PWA source code. The white-label deploy is commented out.
- `accentgroup-int`: TAF backend integrations (serverless). **No TAF frontend or PWA repo exists in accentgr.**
- `accentgr.bitbucket.io`: the dev team's Satis Composer package site. It is not a host for dashboards.
- `platypus-automation`: an old Platypus-only QA repo, stale since 2025-09.

Workspace admin and Pipelines budget: someone else owns the workspace. Pipeline variables and Pipelines enablement go to them as a checklist attached to the PR.

Related: [[ecommerce-storefronts]], [[gra-find-in-store-location-bug]].
