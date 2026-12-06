# Review of `ai_qa_skill_benchmark_plan.md`, and a revised plan

- **Reviewed:** 2026-12-06, against `main` (`0a0c30e`) and `feat/claude-agent-sdk-harness` (`480275f`)
- **Updated:** 2026-12-06 for the Arize Phoenix revision of the plan. The Phoenix review is in its own section below, checked against `docs/technical-research/arize-phoenix-lightrag-tracing.research.html` (cited as [PX]). The revision also renumbered the gaps, rewrote the executive summary and merged Phase 1 tasks, so the non-Phoenix verdicts were re-checked against the new text and their references updated.
- **Method:** every file, count, script, flag and vault note the plan names was checked in the repo. Nothing was scaffolded.
- **Legend:** ✅ Keep · ⚠️ Modify (right idea, wrong detail) · ❌ Flag (invalid, with the reason)

## Why many points fail: the plan audited the wrong snapshot

The plan says it checked a "public snapshot verified 2026-12-01". That snapshot is `main`. Most of the work the plan calls a gap is already built on **`feat/claude-agent-sdk-harness`**, which has never been merged:

| On the harness branch, not on `main` | Status |
|---|---|
| `scripts/agents/` nested package, SDK pinned at `0.3.309`, `tools: []`, `settingSources: []`, `strictMcpConfig: true`, `permissionMode: 'dontAsk'`, temp `CLAUDE_CONFIG_DIR` | P0 built and tested (`harness.test.ts`, `invariants.ts`) |
| Convention Reviewer: `prechecks.ts` with 9 deterministic rules, a 34-case `golden.json` (13 clean diffs, 21 defect diffs) and a Q9 gate | P1 built; V1.1–V1.9 passed 2026-10-23 |
| `.github/workflows/agent-convention-review.yml` (push to `main`, `CLAUDE_CODE_OAUTH_TOKEN`, Slack) | P2 built; first CI run passed |
| `scripts/agents/mirror-parity/` + `agent-mirror-parity.yml` | P4 built |

The branch also **lags** `main`: it is 10 commits ahead and **63 behind**. It doesn't have `scripts/lightrag-eval-judge.mjs`, two hooks, or the `.gitignore` rule for `.claude/CLAUDE.md`.

So the points below marked "already built" aren't bad ideas. They are stale, and the real first task is merging the two lines together.

---

## Section-by-section verdict

### Header and repo audit summary

| # | Claim | Verdict | Reason |
|---|---|---|---|
| H1 | LightRAG eval exists: `eval-lightrag.mjs`, golden JSON, judge, `npm run eval:lightrag*` | ✅ Keep | All present on `main`. The flags `--offline`, `--rescore`, `--compare`, `--judge`, `--diagnose` and `--repeat` exist. |
| H2 | 12 hooks, 14 agents | ✅ Keep | True on `main` (12 and 14). The harness branch has 10 hooks, a symptom of the drift above. |
| H3 | "20+ skills across `.claude/skills/` and `.agents/skills/`" | ✅ Keep | 23 and 19 on `main`. |
| H4 | Zod schemas `src/data/api/schemas/gra-*.ts` | ✅ Keep | 13 GRA schema files plus `dummyjson-schemas.ts`. |
| H5 | Gap (2): no eval for agent/skill outputs | ⚠️ Modify | Partly true. The **convention reviewer** already has a golden eval (`scripts/agents/convention-reviewer/eval.ts`). The gap is every *other* agent and skill. |
| H6 | Gap (3): `scripts/agents/` harness not implemented | ❌ Flag | **False.** P0, P1, P2 and P4 are built on the harness branch (see the table above). |
| H7 | Gap (4): no automated skill parity, frontmatter or Windows-hook lint | ✅ Keep | True. The existing mirror-parity agent covers Lighthouse files and `devops-cicd-specialist.md` ↔ `check-ci.md`, not skills or hooks. |
| H8 | Gap (5): no offline PR eval gate | ⚠️ Modify | No *offline* gate exists. But two *LLM* gates already run on push to `main`, so it isn't true that nothing runs in CI. |
| H9 | Bitbucket "mirror with … no `pull-requests:` trigger" | ✅ Keep | Correct. It is actually `custom:`-only, with no push trigger either (CLAUDE.md, *Bitbucket Lighthouse Pipeline*). |
| H10 | New gap (1): "no trace UI linking LightRAG spans with agent/eval runs; P1 researched but not implemented" | ⚠️ Modify | "Not implemented" is true. But [PX] recommends Option D now and P1 only when a §9 trigger fires, and the agent runs never call LightRAG (see X5). So the "linking" half of the gap isn't real. |

### §1 Executive summary

| # | Claim | Verdict | Reason |
|---|---|---|---|
| E1 | "Log parsing alone cannot trace nested tool calls, MCP invocations, token costs and judge verdicts end-to-end", so Phoenix is needed | ❌ Flag | Mostly false, and it's the plan's whole case for Phoenix. The harness already records per-model token usage (`run-agent.ts:146-149`), denied tool names and a saved run per execution. The MCP tools are in-process handlers the harness calls itself, so it can log them directly. The only thing logs can't give is a timeline UI. It is true for one case: overlapping live LightRAG traffic, which is [PX]'s trigger 3. |
| E1b | The recall benchmark (`--diagnose`, `--rescore`, `--compare`, `--judge`, Option D3) is strong | ✅ Keep | All verified in `eval-lightrag.mjs`. |
| E2 | Extend the eval pattern from recall to skill/agent output quality | ✅ Keep | This is the plan's real value, and the reviewer's golden-eval design is the proven template. |
| E3 | "Ship the P0–P1 harness" as the next step | ❌ Flag | Already shipped on the branch. The next step is **merging** it, not building it. |
| E4 | Market stats (89% adoption, the "Zilo" skills list) | ❌ Flag | A Medium post and a vendor blog, neither verified. They don't support any engineering decision in the plan. Drop them, or mark them as unverified context. |

### §2 Scope and architecture

| # | Claim | Verdict | Reason |
|---|---|---|---|
| S1 | Harness option set (`0.3.309`, `tools: []`, …) | ✅ Keep | Exactly what `run-agent.ts:244-250` does. But it's already built, not in scope. |
| S2 | P1 reads rules from `.claude/agents/qa-code-reviewer.md` at runtime | ✅ Keep | Already how `prompt.ts` works. |
| S3 | Benchmark 5 targets: `playwright-test-generator`, `qa-code-reviewer`, `revise-xray-test-case`, `test-case-generator`, `security-reviewer` | ❌ Flag | See **S3 detail** below. Two can't run in the harness, one is a duplicate, and two can. |
| S4 | Static checks: empty assertions, `waitForTimeout` | ⚠️ Modify | Valid, but `waitForTimeout` is already `fixed-sleep` in `prechecks.ts`. **Extend `prechecks.ts`. Don't build a second AST checker.** |
| S5 | Static check: deprecated `isVisible({ timeout })` | ✅ Keep | Backed by vault note `playwright-161-and-helper-migration.md`. Not in `prechecks.ts` yet. |
| S6 | Static check: unguarded GraphQL `errors?.length` | ✅ Keep | Backed by `typescript-coding-rules.md`. Not in `prechecks.ts` yet. |
| S7 | Static check: "exact-color assertions" | ❌ Flag | **No rule backs it.** No vault note or CLAUDE.md rule bans colour checks. `StyleHelper` and `toHaveCSS` are supported, and CLAUDE.md lists `toHaveCSS` as a valid hard assertion. Removing hex checks from TEST-878/852 was a decision for those cards only. Banning them repo-wide would flag correct code. Drop it, or write the rule down first. |
| S8 | Skill parity `.claude/skills/` ↔ `.agents/skills/` | ⚠️ Modify | Valid aim, but strict 1:1 parity is wrong. See **S8 detail**. |
| S9 | Windows hook rules: no `spawnSync('npx')`, no backticks in `node -e` | ⚠️ Modify | Valid, but a naive grep fails on day one. `post-tool-batch.js` and `post-tool-use-failure.js` call `spawnSync('npx', …)` **and are deliberately allowed**: the vault note sanctions `shell: true` with fixed args. The linter needs that exemption. The backtick rule is clean today (0 hits). |
| S10 | Offline gate runs `eval:lightrag:offline` | ✅ Keep | Safe in CI. With no `rag_storage` it prints "Index not checked" and still validates the golden set against the committed vault. |
| S11 | Gate runs `npx tsc --noEmit` | ❌ Flag | Misses `scripts/agents/`. Use `npm run lint`, which on the branch is `tsc --noEmit && tsc -p scripts/agents/tsconfig.json`. That also needs `npm ci` inside `scripts/agents`, which is V0.3, a Linux check the decision note deferred. |
| S12 | Gate "<60s" | ⚠️ Modify | Unrealistic with a root `npm ci` (Playwright and friends) plus the nested install, unless `node_modules` is cached. Make it "<3 min cold, <60s cached", or measure first. |
| S13 | Gate triggers on **PRs** only | ❌ Flag | Your workflow is push-to-`main`. Both existing agent workflows trigger on `push: branches: [main]`. A PR-only gate would almost never run. Use `push` + `pull_request` with the same `paths`. |
| S14 | Out of scope: self-hosted Langfuse and Dockerized Phoenix | ✅ Keep | See X2. |
| S15 | Out of scope: Bitbucket PR triggers | ✅ Keep | 50 build-minute free tier, and `custom:`-only by design. |
| S16 | Out of scope: "running paid LLM agents inside GitHub Actions" | ❌ Flag | **Contradicts a decision you already made and built.** On 2026-10-23 you approved P2/P4 in CI on your personal subscription token, and both workflows exist. Keeping the *new* gate offline is fine. Declaring LLM-in-CI out of scope would reverse that decision. Reword to "the new gate stays offline; the existing agent workflows are unchanged." |

**S3 detail: which agents and skills can actually be benchmarked**

| Target | Can it run under the harness? | Verdict |
|---|---|---|
| `qa-code-reviewer` | Yes, but the convention reviewer already *is* this agent's rules in the harness, with a 34-case golden set | ❌ Duplicate. Grow the existing golden set instead. |
| `playwright-test-generator` | No. It records against a live browser through `playwright-cli`, and the harness is `tools: []`, read-only. Its output is Accent Group staging DOM. | ❌ Out of reach. The decision note says the personal token must **never carry Accent Group data**. |
| `revise-xray-test-case` | No. It confirms every value on all 8 GRA staging sites. | ❌ Same staging-data problem. |
| `test-case-generator` | Yes. It works from text or spec input and the output is text. | ✅ Feasible with sanitised fixtures. |
| `security-reviewer` | Yes, on seeded-vulnerability fixtures | ✅ Feasible. Note it exists as an *agent* and in `.agents/skills/` only, not in `.claude/skills/`. |

**S8 detail: the skill folders aren't mirrors today.** The vault note `project_context_engineering.md` says `.claude/skills` are thin stubs and `.agents/skills` is the single source of truth. That is now only partly true:
- **Stubs that forward to `.agents`:** e.g. `qa-code-reviewer`, `test-case-generator` (8 lines each).
- **Full skills with no `.agents` copy:** `playwright-cli` (388 lines), `revise-xray-test-case` (125), `code-humanizer`, `vault-update`, `llm-council`.
- **In `.agents` only:** `security-reviewer`.

A "zero drift" gate would fail on day one. Define parity as a rule instead: *every `.claude/skills/X` is either a stub that points at an existing `.agents/skills/X`, or is on an allowlist of standalone skills.* Then update the stale vault note.

### §3 Phased plan

| # | Item | Verdict | Reason |
|---|---|---|---|
| P1a | Scaffold `scripts/agents/` | ❌ Flag | Done. Replace with **merging the branch** (Phase 0 below). |
| P1b | P1 reviewer, "test against 5 recent diffs" | ❌ Flag | Done, and validated against a 34-case golden set, which is stronger than 5 diffs. |
| P1c | `scripts/lint-agents-and-skills.mjs` → `npm run lint:agents` | ⚠️ Modify | Keep, with the S8 parity rule and S9 exemption. Put it in `scripts/`, not in the agent package, because it needs no SDK. |
| P1d | `ai-qa-eval-gate.yml` | ⚠️ Modify | Keep, with the S11–S13 fixes. |
| P2a | `scripts/skill-eval-golden.json`, 15–20 scenarios across 5 targets | ⚠️ Modify | Narrow it to the feasible targets in S3. Store fixtures per agent, like `convention-reviewer/golden/`, not as one root JSON. |
| P2b | `scripts/eval-skills.mjs` mirroring `eval-lightrag.mjs` | ⚠️ Modify | The saved-run, `--rescore`, `--compare`, Wilson and McNemar pattern is right. But a skill eval drives the **SDK harness**, so put it in `scripts/agents/<agent>/eval.ts` as the reviewer does, not as a root `.mjs`. |
| P2c | `--judge` reusing `lightrag-eval-judge.mjs` | ⚠️ Modify | Reuse the **host masking**. The judge prompt itself is built for recall answers, so the skill rubric needs its own prompt. That file exists only on `main`, which is another reason for Phase 0. |
| P2d | Tier 1 AST assertion checks | ✅ Keep | As an extension of `prechecks.ts` (S4–S6). |
| P2e | Tier 2 mutation checks (spec must fail when the selector or API response is mutated) | ❌ Flag | It needs to *run* the spec, so it isn't offline, which contradicts the plan's own `--offline` goal and its VPN/flaky-target risk row. Against live staging it's flaky. Against `ApiMockService`/`page.route()` mocks it's feasible but a project in itself. Defer to a later phase, mock-only. |
| P2f | Baseline v1 saved under `.claude/.state/skill-eval-runs/` | ✅ Keep | Gitignored (`.gitignore:175`). |
| P3a | LightRAG 9s tuning | ⚠️ Modify | Valid, but it has nothing to do with the skill benchmark and would compete with it inside 30 hours. Make it a separate track. No latency work is in flight: `feat/lightrag-eval-improvements` is already merged. |
| P3b | Dogfood for 2 weeks | ✅ Keep | — |
| P3c | Refine `.claude/skills/*/SKILL.md` on misses | ⚠️ Modify | For stub skills the canonical file is `.agents/skills/*/SKILL.md`, so editing the stub changes nothing. Edit `.agents/` for stubs and `.claude/` for standalone skills. |
| P3d | HTML report in `docs/technical-research/` style | ✅ Keep | The repo is public and the decision note flags redaction gaps. Review before pushing. |
| P3e | Update `README.md` and `docs/ARCHITECTURE.md` | ✅ Keep | Both exist (623 and 174 lines). |

### §4 Milestones

| Week | Verdict | Reason |
|---|---|---|
| W1 "zero drift" gate | ❌ Flag | Fails on day one (S8). |
| W2 "P1 reviews 5 diffs" | ❌ Flag | Already exceeded (34-case golden, V1.x). |
| W3–W4 | ⚠️ Modify | Narrow to the feasible targets; Tier 2 moves out. |
| W5 LightRAG ≥80% | ⚠️ Modify | Separate track (P3a). |
| W6 docs | ✅ Keep | — |
| Overall: 6 weeks at 4–6 h/week (~30 h) | ⚠️ Modify | Realistic only after the already-built work is removed from scope, which the revised plan does. |

### §5 KPIs

| KPI | Verdict | Reason |
|---|---|---|
| ≥90% seeded-defect catch rate | ✅ Keep | Measurable, and matches how the reviewer's Q9 gate already works. |
| "<2% false-positive pass rate" on 15–20 scenarios | ❌ Flag | One miss in 20 is already 5%, so "<2%" just means "zero" and has no statistical meaning at this size. Say "0 false passes on the golden set" and report a Wilson interval. |
| LightRAG baseline "54% (48/50 correct)" | ❌ Flag | Mixes two numbers. Per `lightrag-eval.md`, **54% = 27/50 delivered in time**, and **48/50 is accuracy** (facts present). |
| LightRAG target ≥80% within 9s | ⚠️ Modify | No way to get there is named. The note says hybrid mode makes two LLM calls and sits right at the 9s limit (median 8.9s). Reaching 80% likely needs a mode or model change, not tuning. The note also says single runs are noise, so use `--repeat` plus McNemar. Make the target "a statistically significant gain on `--compare`", with 80% as a stretch goal. |
| "≥94% accuracy" | ✅ Keep | 48/50 = 96%, so ≥94% allows one miss. Fine. |
| 0 parity/hook violations | ✅ Keep | With the S8/S9 definitions. |
| Rework rate −30%, cycle time −25% | ❌ Flag | No measurement method, and "captured in Week 2" has no instrument. Without a log, such as a per-task row of time spent and lines reworked, these can't be checked. Add a tracking method or drop them. |
| 0 secret/host leaks | ✅ Keep | — |

### §6 Risks

| Risk | Verdict | Reason |
|---|---|---|
| LLM cost in CI | ⚠️ Modify | Keep the new gate offline, but note that the existing P2/P4 workflows already spend your subscription quota. |
| Public repo leakage | ✅ Keep | Add: golden fixtures must be synthetic, because **no Accent Group staging data on the personal token** (decision note). |
| Bitbucket budget | ✅ Keep | — |
| Windows hook pitfalls | ⚠️ Modify | Add the sanctioned `shell: true` exception. |
| Flaky targets / VPN | ✅ Keep | This is exactly why Tier 2 against live staging is cut. |
| **Missing:** branch drift | ❌ Missing | A branch 63 commits behind `main`, with the harness unmerged, is the biggest delivery risk, and the plan doesn't list it. |
| **Missing:** subscription terms (D1) | ❌ Missing | The decision note records that the personal-token-in-CI path rests on the weakest terms footing and that you accepted that risk. Any *new* LLM workflow inherits it. |

---

## Arize Phoenix additions (new in this revision)

### What [PX] actually decided
[PX] (2026-10-03) recommends **Option D now** (D2 per-run JSON + D3 log-phase join) and treats **P1 local Phoenix as an escalation, taken only when a §9 trigger fires**:
1. After **two or more D3 runs**, the phase split is unstable or unexplained (e.g. answer-phase variance that might be ShopAIKey retries).
2. Tuning needs **per-call prompt-token counts**, to relate context size to latency.
3. You need to analyse **live hook or MCP traffic**, where D3's timestamp join is ambiguous because requests overlap.

D3 is built (`SERVER_LOG` and the `phases` join in `eval-lightrag.mjs`, on both `main` and this branch). But **on this machine** there is one saved run (`2026-10-06T15-23-27-hybrid.json`), and it contains no `phases` data. So no D3 phase split has been recorded here, and trigger 1 has never been tested. Saved runs are gitignored and kept per machine, so check the other machine too. The plan never says which trigger fired. Trigger 2 is the only one the plan's Phase 3 could claim.

The plan's Phase 1 and Phase 2 also changed outside Phoenix: Phase 1 now puts the harness scaffold and the reviewer in one task (both still already built, so P1a/P1b stand), and its exit gate now requires Phoenix (see X7). The Phase 2 baseline is now saved "locally and in Phoenix"; keep the saved runs under `.claude/.state/` (P2f) as the source of truth, since Phoenix keeps traces only 14 days under X9.

### Verdicts

| # | Claim | Verdict | Reason |
|---|---|---|---|
| X1 | P1 = one Python process + SQLite, own venv, no Docker | ✅ Keep | Matches [PX]. ELv2 licence is fine for local, internal use. |
| X2 | Langfuse (6 containers / 16 GiB) and Docker Phoenix (P3) out of scope | ✅ Keep | Matches [PX]: the Docker VM has ~0.9 GiB / 1 CPU, below Phoenix's own 1 GiB request. |
| X3 | LightRAG spans via `openinference-instrumentation-openai` + `PYTHONPATH`/`sitecustomize` in gitignored `.lightrag.env`, installed with `uv pip install` | ✅ Keep | Matches [PX]'s probes. Install the **exact pins** from [PX] §4.6 (7 direct pins resolving to 16 packages), kept in a new `scripts/lightrag-tracing-requirements.txt` so the base install stays minimal. The plan doesn't mention the pins. |
| X4 | LightRAG's native `contextvars` OTel propagation | ✅ Keep | Verified in [PX] at source level (LightRAG PR #3386, `utils.py` `copy_context()`). |
| X5 | Agent and skill-eval spans appear "side-by-side with LightRAG retrieval traces", for "end-to-end" traces | ❌ Flag | **"Retrieval traces" don't exist under P1:** [PX] says span names are generic and there are no retrieval spans, only the OpenAI calls (keywords, embedding, answer). And **the agent runs never touch LightRAG.** The harness runs with `settingSources: []`, so no hooks load and no recall happens. The only code that calls both is `eval-lightrag.mjs`. Agent spans and LightRAG spans would sit in Phoenix as unrelated traces. The one real link is `eval-lightrag.mjs` → LightRAG, which needs a `traceparent` header ([PX] §4.10). |
| X6 | Node OTLP/HTTP export from `scripts/agents/` and `eval-skills.mjs`, no-op when `PHOENIX_COLLECTOR_ENDPOINT` is unset | ⚠️ Modify | [PX] §4.10 recommends **deferring the npm OTel stack** (`@arizeai/phoenix-client` brings 9 `@opentelemetry/*` packages into `npm ci` and `npm audit` scope). If you do it, send OTLP JSON with built-in `fetch` (no dependencies), only to `127.0.0.1`. Note that the harness already records per-run model token usage (`run-agent.ts:146-149`) and saves runs, so the new information is mostly the timeline view. |
| X7 | Phoenix set up in **Week 1**, before the harness and linter | ❌ Flag | Wrong order. Phoenix serves the latency question (Phase 3), not the benchmark. It also costs a 158-package second Python env plus 16 packages in the LightRAG venv, on a machine [PX] measured at 3.0 GB free of 15.4 GB. Run two D3 baseline runs first; set up P1 only if a trigger fires. |
| X8 | `OPENINFERENCE_HIDE_*`: "strict lowercase `true`/`false`" | ⚠️ Modify | [PX] says the parser accepts only `true` or `false`; anything else logs a warning and **falls back to capturing content**. "Lowercase" isn't in [PX], so it's unverified but harmless. The real requirement: **all four** flags set to `true` (`INPUTS`, `OUTPUTS`, `EMBEDDINGS_TEXT`, `EMBEDDINGS_VECTORS`), not "true/false". |
| X9 | "Zero external egress" | ❌ Flag | Unsupported as written. [PX] lists **non-negotiable** settings the plan leaves out, and without them Phoenix isn't egress-free or safe: `PHOENIX_HOST=127.0.0.1` (it binds `0.0.0.0` by default, and gRPC 4317 always binds `[::]`), `PHOENIX_ALLOW_EXTERNAL_RESOURCES=false` (a Scarf pixel and Google Fonts load by default), `PHOENIX_TELEMETRY_ENABLED=false`, `PHOENIX_DISABLE_AGENT_ASSISTANT=true`, `PHOENIX_ENABLE_MCP_SERVER=false`, `PHOENIX_DEFAULT_RETENTION_POLICY_DAYS=14` (the default keeps traces forever), batch span export, and `setlocal` in `start-rag.bat`. [PX]'s "never" list also applies: never the `opentelemetry-instrument` wrapper on Windows, never install with `uvx`, never run `opentelemetry-bootstrap`, never in CI or the test suite. |
| X10 | Keep Phoenix opt-in, LightRAG starts cleanly when Phoenix is off | ✅ Keep | Matches [PX]. Batch export is what makes this true: synchronous export would stall LightRAG's event loop whenever Phoenix is down. |
| X11 | `scripts/start-phoenix.bat` launcher | ✅ Keep | [PX]'s "no launcher" means no Python launcher wrapping `lightrag-server`. A start script for the Phoenix server itself is fine, and it's the natural place for the env lines in X9. |
| X12 | "Answer LLM phase 4.3–11.2s per Phoenix research" as a baseline | ⚠️ Modify | [PX] calls these **single samples from mixed callers** (top_k 20/40/30), and the 11.2s one was an MCP call with rerank on, not the hook's settings. They are indicative only. The first D3 run at the hook's own settings is the real baseline. |
| X13 | KPI: "100% opt-in trace coverage (<2 GiB RAM)" | ❌ Flag | "100% coverage" has no denominator; X5 shows the agent half can't be linked. "<2 GiB" is the Phoenix chart's **limit**, not a measurement; [PX] lists actual use as UNVERIFIED. Replace with: "every `eval:lightrag` query has a trace with keyword, embedding and answer spans; Phoenix working set measured during one full eval run". |
| X14 | Risk: RAM, Phoenix opt-in, stopped outside profiling | ✅ Keep | Add [PX]'s rule: stop Phoenix during Playwright suite runs with browsers open. |
| X15 | Risk: masking misconfiguration, gitignore the SQLite DB | ✅ Keep | With X8: verify masking on a test span before any live run. |
| X16 | Missing: P1 must pass [PX]'s **V5 latency gate** and has a **2-week time box** | ❌ Missing | Tracing adds overhead to a recall hook that already misses its 9s budget. [PX] says compare interleaved off/on runs. Without V5, Phoenix could make the very metric it's meant to fix worse. |
| X17 | Missing: two machines | ❌ Missing | You work on two machines. [PX]: only do P1 if you'll maintain the second env on both, or accept leaving one untraced. The plan says nothing. |
| X18 | Missing: vault decision note | ❌ Missing | [PX] Part A asks for `memory-vault/20-memory/project/lightrag-observability-decision.md` (D chosen, P1 escalation and triggers, masking flags). It doesn't exist on either branch. |
| X19 | Phoenix stays out of CI | ✅ Keep | Matches [PX] scope: nothing Phoenix-related in `.github/workflows/**`, `package.json` or the lockfile. |

---

## Revised plan (~30 h over 6 weeks)

### Phase 0: merge the two lines (Week 1, ~4 h)
1. Merge `main` into `feat/claude-agent-sdk-harness`. Resolve hooks, `.gitignore`, `package.json` (`lint` script) and vault notes.
   → verify: `npm run lint` green (root + `scripts/agents`); `scripts/agents` unit tests pass; `.claude/CLAUDE.md` is ignored again.
2. Run V0.3 (`npm ci` in `scripts/agents` on Linux). The decision note deferred this to P2 prep.
3. Merge the branch to `main`. This decides whether P2/P4 go live on `main`, so it's your call.
   → verify: one `workflow_dispatch` run of each agent workflow on `main`.

### Phase 1: offline lint and gate (Weeks 1–2, ~8 h)
1. `scripts/lint-agents-and-skills.mjs` → `npm run lint:agents`:
   - Skill rule: each `.claude/skills/X` is a stub pointing at an existing `.agents/skills/X`, **or** is on a `STANDALONE_SKILLS` allowlist (`playwright-cli`, `revise-xray-test-case`, `code-humanizer`, `vault-update`, `llm-council`).
   - Each `SKILL.md` has valid frontmatter (`name`, `description`).
   - Hooks: no `spawnSync('npx'` / `spawn('npx'` unless `shell: true` with literal args; no backticks or `${` inside `node -e` commands in `settings.json`.
   → verify: green on the merged tree. Then seed one violation of each kind in a scratch copy and confirm each one fails.
2. Add `isVisible({ timeout })`, unguarded `errors.length` and "test with no `expect`" rules to `scripts/agents/convention-reviewer/prechecks.ts`, with golden defect diffs for each.
   → verify: reviewer eval still passes the Q9 gate.
3. `.github/workflows/ai-qa-eval-gate.yml`: on `push` to `main` + `pull_request`, with paths for `.claude/**`, `.agents/**`, `scripts/**`, `tests/**`, `src/**`; `permissions: {}`; no secrets. Runs `npm run lint`, `npm run lint:agents`, `npm run eval:lightrag:offline` and the harness unit tests, with `node_modules` cached.
   → verify: green run; record cold and cached times, then set the time target.
4. Update the stale vault note `project_context_engineering.md` (skills section).

### Phase 2: benchmark the feasible targets (Weeks 3–4, ~10 h)
1. Pick 2 agents/skills that work on synthetic input: `security-reviewer` (seeded-vulnerability fixtures) and `test-case-generator` (synthetic user stories or OpenAPI snippets).
2. Per target, follow the reviewer's layout: `scripts/agents/<name>/{main,prompt,schema,tools,eval}.ts` plus `golden/` with 8–10 clean and defect cases each. All fixtures are synthetic, with no Accent Group or staging content.
3. Reuse the saved-run, `--rescore` and `--compare` (Wilson + McNemar) pattern. For any judge, reuse the host masking from `lightrag-eval-judge.mjs` with a skill-specific rubric.
4. Grow the convention-reviewer golden set rather than starting a separate `qa-code-reviewer` eval.
   → exit: one command per target, saved runs, ≥90% defect catch, 0 false passes on clean cases (report the Wilson interval).

### Phase 3: dogfood and report (Weeks 5–6, ~8 h)
1. Use the loop for 2 weeks. On each miss, edit the canonical rule file (`.agents/` for stubs, `.claude/` for standalone skills), add a golden case, and re-run with `--compare`.
2. If you want the rework and cycle-time KPIs, keep a simple per-task log (date, task, minutes, AI output kept vs rewritten). Otherwise drop those KPIs.
3. Write a v1 vs v2 report in `docs/technical-research/` style, update `README.md` and `docs/ARCHITECTURE.md`, and do a redaction pass before pushing (public repo).

### Track B: LightRAG latency, with Phoenix behind a gate (runs alongside Phases 2–3, ~6 h)
1. **D3 baseline first (~1 h).** Run `npm run eval:lightrag -- --repeat 2` at the hook's own settings, twice on different days. That's the real phase split, replacing the 4.3–11.2s samples.
2. **Check the [PX] §9 triggers.** Is the split unstable, do you need per-call token counts, or do you need live hook/MCP traffic? Write down which one fired, or that none did.
3. **If none fired:** tune without Phoenix. Change one setting at a time (`--mode`, `--param top_k=…`, model) with `--compare prev`, as [PX] §9 itself recommends.
4. **If one fired, set up P1 (~3 h, 2-week time box):**
   - Pins from [PX] §4.6 in `scripts/lightrag-tracing-requirements.txt`; second venv for the Phoenix server. The pins are two months old, so re-run [PX]'s `uv pip install --dry-run` against `.lightrag-venv` before installing.
   - `scripts/start-phoenix.bat` setting every X9 env line; `.lightrag.env` lines from [PX] §11 Part B, with all four `OPENINFERENCE_HIDE_*=true`; `setlocal` in `start-rag.bat`.
   - Verify: masking on a test span; `netstat` shows only `127.0.0.1` binds; Phoenix off → LightRAG still starts; **V5 latency gate** with interleaved off/on runs.
   - Optional link: send a `traceparent` from `eval-lightrag.mjs` so each eval question opens its own LightRAG trace. Don't add agent-harness spans (X5, X6).
5. Adopt a setting only on a McNemar-significant gain with accuracy ≥94%, then confirm with a week of `eval:lightrag:recall`. Target: a significant gain, with ≥80% delivered as a stretch goal.
6. Write `lightrag-observability-decision.md` in the vault (X18), whichever way step 2 went.

### Deferred
- **Tier 2 mutation testing.** Only against `page.route()`/`ApiMockService` mocks, never live staging.
- **Benchmarking `playwright-test-generator` or `revise-xray-test-case`.** They need staging data, which can't go through the personal token. Revisit only with an API-key or Team-seat path that is cleared for Accent Group data (D2/D3).

## Decisions needed from you
1. **Merge the harness branch to `main`?** That turns on P2/P4 on `main`, which spends your subscription quota.
2. **The exact-colour rule:** drop it, or write it down as a real convention first?
3. **The rework and cycle-time KPIs:** keep them with a manual log, or drop them?
4. **Phoenix:** gate it behind the [PX] §9 triggers as in Track B, or override your own research and set it up now? If now, which trigger justifies it, and will you set it up on both machines?
