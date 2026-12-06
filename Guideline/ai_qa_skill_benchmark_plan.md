# AI QA Skill Benchmark & Agent Harness — Solo Execution Plan (EN / VN)

- **Owner:** Phạm Huy Hoàng (Lincoln) — Personal Project
- **Repository:** [`hoanglk12/playwright-typescript`](https://github.com/hoanglk12/playwright-typescript) (public snapshot verified 2026-12-01)
- **Target Duration:** 6 Weeks (4–6 hours/week)
- **Goal:** Extend existing LightRAG recall evaluation (`scripts/eval-lightrag.mjs`) with **local Arize Phoenix (P1)** OpenTelemetry tracing, ship the local P0–P1 `scripts/agents/` harness, benchmark `.claude/agents/*` and `.claude/skills/*` outputs, and enforce zero-cost offline quality gates in GitHub Actions.

> **Antigravity Execution Context (Repo Audit Summary):**
> Do **not** rebuild what already exists in this repo:
> - **Already Built:** LightRAG recall eval + LLM judge + Option D3 `lightrag.log` phase timing (`scripts/eval-lightrag.mjs`, `scripts/lightrag-eval-golden.json`, `scripts/lightrag-eval-judge.mjs`, `npm run eval:lightrag*`), Phoenix P1 research (`docs/technical-research/arize-phoenix-lightrag-tracing.research.html`), 12 hooks in `.claude/hooks/`, 14 agents in `.claude/agents/`, 20+ skills across `.claude/skills/` and `.agents/skills/`, and Zod API schemas (`src/data/api/schemas/gra-*.ts`).
> - **Real Gaps Targeted by This Plan:** (1) No visual trace UI linking LightRAG spans with multi-step agent/eval runs (Option D covers `lightrag.log` only; P1 local Phoenix is researched but not yet implemented); (2) No evaluation harness for `.claude/agents/*` and `.claude/skills/*` outputs; (3) `scripts/agents/` harness (P0–P1) is not yet implemented; (4) `.claude/skills/` and `.agents/skills/` lack automated parity/frontmatter/Windows-hook linting; (5) No offline PR eval gate in `.github/workflows/` (GitHub Actions is the CI source of truth; `bitbucket-pipelines.yml` is a mirror with a 50 min/month free-tier cap and no `pull-requests:` trigger).

# PART 1: ENGLISH VERSION

## 1. Executive Summary & Project Focus

This repository already has a strong LightRAG recall benchmark (`scripts/eval-lightrag.mjs` with `--diagnose`, `--rescore`, `--compare` McNemar tests, `--judge`, and Option D3 `lightrag.log` phase splits). However, once you add multi-step agent workflows (`scripts/agents/`) and skill evaluations (`scripts/eval-skills.mjs`), log parsing alone cannot trace nested tool calls, MCP invocations, token costs, and judge verdicts end-to-end.

This plan activates the **P1 Local Arize Phoenix** escalation path documented in `docs/technical-research/arize-phoenix-lightrag-tracing.research.html` (single local Python + SQLite process, zero Docker overhead) alongside your **P0–P1 Claude Agent SDK harness** and **QA Skill Benchmark**. Industry data shows 89% of organizations are adopting gen-AI in QA ([QA Engineers in AI Engineering 2026](https://medium.com/@nafisaTonni/why-qa-engineers-are-perfectly-positioned-for-ai-engineering-in-2026-the-data-backed-career-8ce5eb9d43f4)), and combining OpenTelemetry trace inspection with deterministic false-positive detection is the core differentiating engineering skill ([Zilo AI QA Engineer Skills 2026](https://ziloservices.com/blogs/qa-engineer-skills/)).

## 2. Scope & Technical Architecture

### In Scope
- **Local Arize Phoenix Tracing (P1 — Python + SQLite):** Single local Python process (`arize-phoenix`, SQLite-backed, ~1–2 GiB RAM, gitignored storage) capturing OpenTelemetry/OpenInference traces with zero external egress:
  - **LightRAG 1.5.7 spans:** Auto-instrumented via `openinference-instrumentation-openai` (installed into the LightRAG venv with `uv pip install` per `lightrag-uv-managed-venv.md`) + `PYTHONPATH`/`sitecustomize` in gitignored `.lightrag.env`, leveraging LightRAG's native `contextvars` OTel propagation.
  - **Node.js Agent & Eval spans:** OTLP/HTTP trace export from `scripts/agents/` (P1 Convention Reviewer) and `scripts/eval-skills.mjs` (`--judge` and skill runs) into the same local Phoenix collector.
- **Local P0–P1 Agent Harness (`scripts/agents/`):** Implement the nested package (`@anthropic-ai/claude-agent-sdk` pinned to `0.3.309`, read-only in-process MCP server, `tools: []`, `settingSources: []`, `strictMcpConfig: true`, `permissionMode: 'dontAsk'`) starting with P1 **Convention Reviewer** reading rules at runtime from `.claude/agents/qa-code-reviewer.md`.
- **Skill & Agent Benchmark Suite (`scripts/eval-skills.mjs`):** Reuse the architecture of `scripts/eval-lightrag.mjs` (saved runs, `--offline`, `--rescore`, `--compare`, `--judge`) to benchmark 5 core skills/agents (`playwright-test-generator`, `qa-code-reviewer`, `revise-xray-test-case`, `test-case-generator`, `security-reviewer`) against 15–20 curated scenarios.
- **Deterministic Quality & Parity Gates:**
  - Static AST/lint checker catching false-positive Playwright patterns (empty assertions, `waitForTimeout`, deprecated `isVisible({ timeout })`, unguarded GraphQL `errors?.length`, exact-color assertions).
  - Skill/hook parity validator checking `.claude/skills/` vs. `.agents/skills/`, YAML frontmatter, and Windows-safe hook rules (no `spawnSync('npx')`, no backticks in inline `node -e` hooks).
- **Offline GitHub Actions Gate (`.github/workflows/ai-qa-eval-gate.yml`):** Fast (<60s), zero-API-cost PR check running `npm run eval:lightrag:offline`, `npm run lint:agents`, skill parity checks, and `npx tsc --noEmit`.

### Out of Scope
- Self-hosted Langfuse (6 containers / 16 GiB VM guidance) or Dockerized Phoenix (P3 — exceeds the 0.9 GiB / 1 CPU Docker VM limit documented in your Phoenix research report).
- Adding PR triggers to `bitbucket-pipelines.yml` (mirror-only `main` push; 50 min/month free budget).
- Running paid LLM agents directly inside GitHub Actions CI (keep LLM execution and Phoenix tracing local/opt-in; keep CI 100% deterministic and zero-cost).

## 3. Phased Execution Plan (6 Weeks)

### Phase 1: Local Arize Phoenix (P1) + P0–P1 Agent Harness & Parity Linter (Weeks 1–2 | ~10 hours)
- **Objective:** Stand up local Arize Phoenix tracing for LightRAG + Node.js agents, build the `scripts/agents/` foundation, and eliminate drift between `.claude/` and `.agents/`.
- **Tasks:**
  - [ ] Install **Arize Phoenix (P1)** in a dedicated local Python venv (SQLite backend, gitignored data dir) and add a lightweight launcher script (e.g., `scripts/start-phoenix.bat`); wire `openinference-instrumentation-openai` into the LightRAG venv via `uv pip install` and toggle OTel `sitecustomize` via `PYTHONPATH` in gitignored `.lightrag.env` (verify `OPENINFERENCE_HIDE_*` uses strict lowercase `true`/`false`).
  - [ ] Verify end-to-end LightRAG traces in local Phoenix UI (confirming keyword LLM, embedding, and answer LLM spans match Option D3 timings) and keep Phoenix opt-in so LightRAG starts cleanly when Phoenix is off.
  - [ ] Scaffold nested `scripts/agents/` package per `memory-vault/20-memory/project/claude-agent-sdk-harness-decision.md` (P0: pinned SDK, in-process read-only MCP server, minimal `env`, temp `CLAUDE_CONFIG_DIR`) and implement P1 **Convention Reviewer** (local CLI) reading `.claude/agents/qa-code-reviewer.md` and `memory-vault/20-memory/feedback/test-conventions.md`; test against 5 recent diffs in `tests/ecommerce/` and `tests/api/`.
  - [ ] Build `scripts/lint-agents-and-skills.mjs` (wired to `npm run lint:agents`) validating `.claude/skills/` vs. `.agents/skills/` parity, valid `SKILL.md` frontmatter, and Windows hook safety rules (`hooks-never-spawn-npx.md`, `inline-node-hooks-no-backticks.md`).
  - [ ] Add `.github/workflows/ai-qa-eval-gate.yml` running `npm run eval:lightrag:offline`, `npm run lint:agents`, and `npx tsc --noEmit` on PRs touching `.claude/`, `.agents/`, `scripts/`, or `tests/`.
- **Exit Criteria:** Local Phoenix UI captures LightRAG spans with zero external egress; P1 Convention Reviewer runs locally on 5 real diffs; `ai-qa-eval-gate.yml` passes in <60s on GitHub Actions.

### Phase 2: Skill Golden Dataset, False-Positive Eval Runner & Phoenix Span Export (Weeks 3–4 | ~10 hours)
- **Objective:** Measure actual output quality of your skills and generated Playwright specs using deterministic gates + mutation/judge scoring, with every eval run traceable in local Phoenix.
- **Tasks:**
  - [ ] Create `scripts/skill-eval-golden.json` with 15–20 anonymized scenarios spanning `playwright-test-generator`, `qa-code-reviewer`, `revise-xray-test-case`, `test-case-generator`, and `security-reviewer` (including intentionally seeded bad specs: weak assertions, `waitForTimeout`, missing `errors?.length` guard, wrong storefront selector).
  - [ ] Build `scripts/eval-skills.mjs` mirroring `scripts/eval-lightrag.mjs` conventions (saved runs in `.claude/.state/skill-eval-runs/`, `--offline`, `--rescore`, `--compare` with Wilson CI / McNemar p-value, and `--judge` reusing `scripts/lightrag-eval-judge.mjs` with host masking).
  - [ ] Add lightweight Node.js OTLP/HTTP span emission from `scripts/agents/` and `scripts/eval-skills.mjs` (gated behind `PHOENIX_COLLECTOR_ENDPOINT`, no-op when unset) so skill prompts, MCP tool calls, AST gate outcomes, and LLM judge verdicts appear side-by-side with LightRAG retrieval traces in Phoenix.
  - [ ] Add Tier 1 Playwright AST assertion-quality checks (flagging tests with zero meaningful `expect(...)` calls or banned patterns) and Tier 2 mutation checks (verifying generated specs fail when target selector/API response is mutated).
  - [ ] Run Baseline Benchmark v1 and log scorecards locally and in Phoenix.
- **Exit Criteria:** `npm run eval:skills` runs via one CLI command, exports opt-in traces to local Phoenix, saves reproducible scorecards, and catches >=90% of seeded false-positive or convention-violating specs.

### Phase 3: LightRAG Latency Tuning, Personal Dogfooding & Repo Showcase (Weeks 5–6 | ~10 hours)
- **Objective:** Close the LightRAG latency bottleneck using Phoenix + Option D3 trace evidence, iterate on prompts/rules, and package the benchmark as a clean engineering showcase in this repo.
- **Tasks:**
  - [ ] Profile and tune LightRAG's 9s recall budget bottleneck (current baseline: 54% delivered within 9s per `lightrag-eval.md`; answer LLM phase 4.3–11.2s per Phoenix research) using Phoenix trace breakdowns + `eval:lightrag --diagnose` and `--compare` to verify latency gains without dropping accuracy.
  - [ ] Dogfood the full loop (`lint:agents` + P1 Convention Reviewer + `eval:skills` + local Phoenix inspection) across 2 weeks of your own coding/testing tasks, refining weak rules in `.claude/agents/*.md` and `.claude/skills/*/SKILL.md` whenever misses surface.
  - [ ] Generate a self-contained HTML/Markdown benchmark report (matching your existing `docs/technical-research/` style) comparing Baseline v1 vs. Tuned v2 across recall latency, Phoenix trace insights, false-positive catch rate, and spec rework.
  - [ ] Document the architecture, CLI commands, Phoenix local setup, and scorecard results in `README.md` and `docs/ARCHITECTURE.md`.
- **Exit Criteria:** LightRAG 9s delivery rate improved to >=80% without accuracy regression, v2 skill benchmark beats v1 on saved `--compare` runs, and docs/report are published in the repo.

## 4. Milestones & Deliverables

| Week | Milestone | Primary Deliverable | Exit Gate |
| :--- | :--- | :--- | :--- |
| Week 1 | Phoenix P1 + P0 Harness + Linter | Local Phoenix P1 launcher + `scripts/agents/` P0 + `scripts/lint-agents-and-skills.mjs` | Phoenix UI shows LightRAG spans locally; `lint:agents` green with 0 parity drift |
| Week 2 | P1 Reviewer + CI Gate | Local Convention Reviewer + `.github/workflows/ai-qa-eval-gate.yml` | P1 reviews 5 real test diffs; GitHub offline gate runs in <60s |
| Week 3 | Skill Golden Set v1 | `scripts/skill-eval-golden.json` (15–20 scenarios + seeded-bug cases) | Covers 5 core skills/agents across UI, API/GraphQL, and security patterns |
| Week 4 | Skill Eval Runner + OTLP Export | `scripts/eval-skills.mjs` + AST/mutation checks + Phoenix OTLP span export | Single-command run; >=90% false-positive catch rate; traces visible in Phoenix |
| Week 5 | Latency & Prompt Tuning | Tuned LightRAG config + refined `.claude/agents/` & `.claude/skills/` rules | `--compare` shows statistically verified improvement; 9s budget >=80% |
| Week 6 | Benchmark Report & Docs | Before/after benchmark report + updated `README.md` & `docs/ARCHITECTURE.md` | Reproducible CLI + Phoenix workflow documented and verified end-to-end |

## 5. Success Metrics & Target KPIs

| Category | Metric | Baseline (Current Repo) | Target (End of Week 6) |
| :--- | :--- | :--- | :--- |
| Observability (Phoenix P1) | End-to-End Trace Coverage (LightRAG + P1 Agent + `eval:skills`) | `lightrag.log` Option D3 only (no UI / no agent spans) | 100% opt-in local OTel trace coverage in Phoenix UI (<2 GiB RAM) |
| AI Quality & Reliability | False-Positive / Weak-Assertion Catch Rate on Seeded Bad Specs | Manual review only | >= 90% caught automatically by Tier 1/2 checks |
| AI Quality & Reliability | False-Positive Pass Rate on Generated Playwright Specs | Untracked | < 2% on `skill-eval-golden.json` |
| LightRAG Performance | Answers Delivered Within 9s Recall Budget (`eval:lightrag`) | 54% (48/50 correct, 2026-09-28 baseline) | >= 80% within budget while keeping >= 94% accuracy |
| Repo Hygiene | `.claude/skills/` vs. `.agents/skills/` Parity & Hook Lint Errors | Untracked | 0 parity/frontmatter/Windows-hook violations on PRs |
| Personal Productivity | Manual Rework Rate on AI-Generated Specs | Baseline captured in Week 2 | >= 30% reduction vs. Week 2 baseline |
| Personal Productivity | End-to-End Test Authoring & Review Cycle Time | Baseline captured in Week 2 | >= 25% faster with zero assertion-coverage drop |
| Security & Privacy | Secret / Host Leakage in Traces, SQLite DB, or Public Commits | Host-masked in `lightrag-eval-judge.mjs` | 0 incidents (100% local/redacted; `OPENINFERENCE_HIDE_*` verified; gitignored DB) |

## 6. Risks, Constraints & Mitigations

| Risk / Constraint | Impact | Mitigation Strategy |
| :--- | :--- | :--- |
| `OPENINFERENCE_HIDE_*` misconfiguration in Phoenix | Invalid values log a warning and fall back to capturing raw prompts/secrets | Set strictly lowercase `true`/`false` in gitignored `.lightrag.env`, verify masking on a test span before live runs, and gitignore the Phoenix SQLite DB. |
| Local RAM/process overhead on Windows | Always-on Phoenix uses ~1–2 GiB RAM; Docker VM only has 0.9 GiB | Run Phoenix strictly as an opt-in local Python + SQLite process (P1, not Docker), started only during profiling/eval sessions; keep OTLP export no-op when Phoenix is stopped. |
| LLM API/subscription cost or rate limits in CI | Running live LLM evals on every commit burns quota or leaks tokens | Keep `.github/workflows/ai-qa-eval-gate.yml` 100% offline/zero-cost (`eval:lightrag:offline`, `lint:agents`, AST rules); run live `--judge` and P1 Reviewer locally on demand. |
| Bitbucket Free-tier mirror budget (50 min/month) | Adding eval jobs to `bitbucket-pipelines.yml` exhausts monthly minutes | Run all PR eval gates exclusively on GitHub Actions; leave `bitbucket-pipelines.yml` untouched. |
| Windows hook & subprocess pitfalls | `spawnSync('npx')` or backticks in inline Node hooks break on Windows | Enforce vault rules (`hooks-never-spawn-npx.md`, `inline-node-hooks-no-backticks.md`) inside `npm run lint:agents`. |
| Flaky external targets / VPN distorting evals | Network or environment hiccups misattributed to AI skill regressions | Decouple offline deterministic/mutation skill eval (`--offline`) from live E2E execution. |

# PART 2: PHIÊN BẢN TIẾNG VIỆT (VIETNAMESE VERSION)

## 1. Tóm tắt Điều hành & Trọng tâm Dự án

Repo này đã sở hữu hệ thống đo lường LightRAG recall rất bài bản (`scripts/eval-lightrag.mjs` với `--diagnose`, `--rescore`, `--compare` dùng McNemar p-value, `--judge`, và tách phase từ `lightrag.log` theo Option D3). Tuy nhiên, khi mở rộng sang các luồng agent nhiều bước (`scripts/agents/`) và benchmark skill (`scripts/eval-skills.mjs`), chỉ đọc log sẽ không thể soi trực quan toàn bộ chuỗi gọi tool, MCP, token và kết quả chấm điểm từ đầu đến cuối.

Kế hoạch này kích hoạt phương án nâng cấp **Arize Phoenix Local (P1)** đã nghiên cứu trong `docs/technical-research/arize-phoenix-lightrag-tracing.research.html` (1 tiến trình Python + SQLite chạy local, không tốn tài nguyên Docker) song song với **P0–P1 Claude Agent SDK Harness** và **QA Skill Benchmark**. Dữ liệu thị trường 2026 cho thấy 89% tổ chức đang triển khai GenAI trong QA ([QA Engineers in AI Engineering 2026](https://medium.com/@nafisaTonni/why-qa-engineers-are-perfectly-positioned-for-ai-engineering-in-2026-the-data-backed-career-8ce5eb9d43f4)), và việc kết hợp soi trace OpenTelemetry với cổng chặn false-positive định lượng là kỹ năng kỹ thuật tạo khác biệt rõ rệt ([Zilo AI QA Engineer Skills 2026](https://ziloservices.com/blogs/qa-engineer-skills/)).

## 2. Phạm vi & Kiến trúc Kỹ thuật

### Trong phạm vi (In Scope)
- **Arize Phoenix Tracing Local (P1 — Python + SQLite):** 1 tiến trình Python local (`arize-phoenix`, lưu SQLite, ~1–2 GiB RAM, thư mục dữ liệu gitignored) thu thập trace OpenTelemetry/OpenInference không đẩy dữ liệu ra ngoài:
  - **Span từ LightRAG 1.5.7:** Tự động gắn trace bằng `openinference-instrumentation-openai` (cài vào venv LightRAG qua `uv pip install` theo `lightrag-uv-managed-venv.md`) + `PYTHONPATH`/`sitecustomize` trong `.lightrag.env` (gitignored), tận dụng cơ chế truyền ngữ cảnh OTel qua `contextvars` có sẵn của LightRAG.
  - **Span từ Node.js Agent & Eval:** Gửi trace OTLP/HTTP từ `scripts/agents/` (P1 Convention Reviewer) và `scripts/eval-skills.mjs` (`--judge` và các lượt chấm skill) về cùng collector Phoenix local.
- **P0–P1 Agent Harness Local (`scripts/agents/`):** Triển khai package lồng nhau (`@anthropic-ai/claude-agent-sdk` ghim bản `0.3.309`, in-process MCP chỉ đọc, `tools: []`, `settingSources: []`, `strictMcpConfig: true`, `permissionMode: 'dontAsk'`), bắt đầu với P1 **Convention Reviewer** đọc rule trực tiếp từ `.claude/agents/qa-code-reviewer.md`.
- **Bộ Benchmark cho Skills & Agents (`scripts/eval-skills.mjs`):** Kế thừa kiến trúc `scripts/eval-lightrag.mjs` (lưu run, `--offline`, `--rescore`, `--compare`, `--judge`) để chấm điểm 5 skill/agent trọng yếu (`playwright-test-generator`, `qa-code-reviewer`, `revise-xray-test-case`, `test-case-generator`, `security-reviewer`) trên 15–20 tình huống chuẩn.
- **Cổng Kiểm định Định lượng & Đồng bộ (Deterministic & Parity Gates):**
  - Bộ kiểm tra AST/lint tĩnh bắt lỗi false-positive Playwright (assertion rỗng, `waitForTimeout`, `isVisible({ timeout })` đã deprecated, thiếu optional chaining `errors?.length`, assert mã màu cứng).
  - Bộ kiểm tra đồng bộ giữa `.claude/skills/` và `.agents/skills/`, kiểm tra frontmatter YAML và quy tắc an toàn cho hook trên Windows (không dùng `spawnSync('npx')`, không dùng backtick trong inline `node -e`).
- **Cổng CI Offline trên GitHub Actions (`.github/workflows/ai-qa-eval-gate.yml`):** Chạy nhanh (<60s), không tốn chi phí API trên mỗi PR: `npm run eval:lightrag:offline`, `npm run lint:agents`, kiểm tra đồng bộ skill và `npx tsc --noEmit`.

### Ngoài phạm vi (Out of Scope)
- Triển khai Langfuse self-host (cần 6 container / 16 GiB RAM) hoặc Phoenix trên Docker (P3 — vượt giới hạn 0.9 GiB RAM / 1 CPU của Docker VM đã ghi nhận trong báo cáo nghiên cứu).
- Thêm PR trigger vào `bitbucket-pipelines.yml` (chỉ là mirror `main`, giới hạn 50 phút/tháng gói Free).
- Chạy LLM agent có tốn phí trực tiếp trong GitHub Actions CI (giữ toàn bộ lệnh gọi LLM và Phoenix tracing chạy local khi cần; CI chỉ chạy kiểm tra định lượng offline 0 đồng).

## 3. Kế hoạch Triển khai Theo Giai đoạn (6 Tuần)

### Giai đoạn 1: Arize Phoenix Local (P1) + Dựng P0–P1 Harness & Parity Linter (Tuần 1–2 | ~10 giờ)
- **Mục tiêu:** Dựng Arize Phoenix local soi trace LightRAG, triển khai nền tảng `scripts/agents/` và triệt tiêu độ lệch giữa `.claude/` và `.agents/`.
- **Công việc chính:**
  - [ ] Cài đặt **Arize Phoenix (P1)** trong một Python venv riêng ở local (backend SQLite, thư mục DB nằm trong `.gitignore`) và tạo script khởi chạy nhanh (`scripts/start-phoenix.bat`); cài `openinference-instrumentation-openai` vào venv LightRAG bằng `uv pip install` và bật auto-instrumentation qua `PYTHONPATH`/`sitecustomize` trong `.lightrag.env` (kiểm tra kỹ `OPENINFERENCE_HIDE_*` chỉ dùng `true`/`false` chữ thường).
  - [ ] Xác minh trace LightRAG hiển thị đầy đủ trên giao diện Phoenix local (đối chiếu span keyword LLM, embedding và answer LLM với Option D3) và đảm bảo chế độ opt-in để LightRAG vẫn chạy bình thường khi tắt Phoenix.
  - [ ] Khởi tạo package `scripts/agents/` theo thiết kế trong `memory-vault/20-memory/project/claude-agent-sdk-harness-decision.md` (P0: ghim phiên bản SDK, in-process MCP chỉ đọc, `env` tối giản, `CLAUDE_CONFIG_DIR` tạm) và triển khai P1 **Convention Reviewer** (chạy CLI local) đọc rule từ `.claude/agents/qa-code-reviewer.md` và `memory-vault/20-memory/feedback/test-conventions.md`; thử nghiệm trên 5 diff gần đây trong `tests/ecommerce/` và `tests/api/`.
  - [ ] Viết `scripts/lint-agents-and-skills.mjs` (gắn vào `npm run lint:agents`) kiểm tra đồng bộ `.claude/skills/` vs. `.agents/skills/`, kiểm tra `SKILL.md` frontmatter và quy tắc hook an toàn trên Windows (`hooks-never-spawn-npx.md`, `inline-node-hooks-no-backticks.md`).
  - [ ] Tạo `.github/workflows/ai-qa-eval-gate.yml` chạy `npm run eval:lightrag:offline`, `npm run lint:agents` và `npx tsc --noEmit` cho mọi PR chạm vào `.claude/`, `.agents/`, `scripts/`, hoặc `tests/`.
- **Tiêu chí hoàn thành (Exit Criteria):** Giao diện Phoenix local hiển thị đầy đủ span LightRAG không lộ dữ liệu ra ngoài; P1 Convention Reviewer chạy ổn định trên 5 diff thực tế; workflow `ai-qa-eval-gate.yml` chạy xanh dưới 60 giây trên GitHub Actions.

### Giai đoạn 2: Golden Dataset cho Skills, Bộ Chấm False-Positive & Gửi Span lên Phoenix (Tuần 3–4 | ~10 giờ)
- **Mục tiêu:** Đo lường chất lượng đầu ra thực sự của các skills và code Playwright do AI viết bằng cổng kiểm tra định lượng kết hợp mutation/LLM judge, đồng thời đẩy toàn bộ trace eval lên Phoenix local.
- **Công việc chính:**
  - [ ] Tạo `scripts/skill-eval-golden.json` gồm 15–20 kịch bản đã ẩn danh cho `playwright-test-generator`, `qa-code-reviewer`, `revise-xray-test-case`, `test-case-generator` và `security-reviewer` (kèm các mẫu spec lỗi cấy chủ đích: assertion yếu, `waitForTimeout`, thiếu guard `errors?.length`, sai selector).
  - [ ] Viết `scripts/eval-skills.mjs` theo chuẩn của `scripts/eval-lightrag.mjs` (lưu run trong `.claude/.state/skill-eval-runs/`, hỗ trợ `--offline`, `--rescore`, `--compare` với Wilson CI / McNemar p-value, và `--judge` tái sử dụng `scripts/lightrag-eval-judge.mjs` có che host).
  - [ ] Tích hợp xuất span OTLP/HTTP gọn nhẹ từ Node.js trong `scripts/agents/` và `scripts/eval-skills.mjs` (chỉ bật khi có `PHOENIX_COLLECTOR_ENDPOINT`, bỏ qua an toàn khi tắt) để soi prompt skill, lệnh gọi MCP, kết quả cổng AST và điểm LLM judge ngay cạnh trace LightRAG trên Phoenix.
  - [ ] Bổ sung kiểm tra AST Tầng 1 cho chất lượng assertion Playwright (bắt các test không có `expect(...)` thực chất hoặc chứa anti-pattern) và kiểm tra mutation Tầng 2 (xác minh test sinh ra phải FAIL khi làm hỏng selector/API mục tiêu).
  - [ ] Chạy Baseline Benchmark v1 và lưu bảng điểm ở local cùng Phoenix.
- **Tiêu chí hoàn thành (Exit Criteria):** Chạy `npm run eval:skills` bằng 1 lệnh CLI, đẩy được trace opt-in lên Phoenix local, xuất bảng điểm lặp lại được, và phát hiện >=90% các spec lỗi/false-positive cấy chủ đích.

### Giai đoạn 3: Tối ưu Độ trễ LightRAG, Tự kiểm chứng & Đóng gói Showcase (Tuần 5–6 | ~10 giờ)
- **Mục tiêu:** Giải quyết điểm nghẽn độ trễ LightRAG dựa trên dữ liệu trace từ Phoenix + Option D3, tinh chỉnh prompt/rule và đóng gói kết quả thành tài liệu kỹ thuật hoàn chỉnh ngay trong repo.
- **Công việc chính:**
  - [ ] Phân tích và tối ưu điểm nghẽn ngưỡng recall 9s của LightRAG (mức nền hiện tại: 54% trả về trong 9s theo `lightrag-eval.md`; phase answer LLM chiếm 4.3–11.2s theo báo cáo Phoenix) bằng biểu đồ trace Phoenix + `eval:lightrag --diagnose` và `--compare` để tăng tốc độ mà không giảm độ chính xác.
  - [ ] Tự sử dụng toàn bộ vòng lặp (`lint:agents` + P1 Convention Reviewer + `eval:skills` + soi trace Phoenix local) trong 2 tuần cho các tác vụ code/test cá nhân, cập nhật lại các rule yếu trong `.claude/agents/*.md` và `.claude/skills/*/SKILL.md` mỗi khi phát hiện lỗi lọt.
  - [ ] Xuất báo cáo benchmark HTML/Markdown độc lập (đồng bộ phong cách `docs/technical-research/`) so sánh Baseline v1 vs. Tuned v2 về độ trễ recall, phát hiện từ Phoenix trace, tỷ lệ bắt false-positive và tỷ lệ phải sửa lại code.
  - [ ] Cập nhật kiến trúc, lệnh CLI, hướng dẫn chạy Phoenix local và bảng điểm vào `README.md` và `docs/ARCHITECTURE.md`.
- **Tiêu chí hoàn thành (Exit Criteria):** Tỷ lệ trả về kịp 9s của LightRAG đạt >=80% không suy giảm độ chính xác, kết quả benchmark v2 vượt v1 qua `--compare`, và tài liệu/báo cáo được cập nhật hoàn chỉnh trong repo.

## 4. Bảng Mốc Tiến độ & Sản phẩm Bàn giao (Milestones & Deliverables)

| Tuần | Mốc tiến độ (Milestone) | Sản phẩm bàn giao chính | Tiêu chí nghiệm thu (Exit Gate) |
| :--- | :--- | :--- | :--- |
| Tuần 1 | Phoenix P1 + P0 Harness + Linter | Script chạy Phoenix P1 local + khung `scripts/agents/` + `scripts/lint-agents-and-skills.mjs` | Phoenix UI hiển thị span LightRAG local; `lint:agents` xanh với 0 lỗi lệch |
| Tuần 2 | P1 Reviewer + CI Gate | Convention Reviewer local + `.github/workflows/ai-qa-eval-gate.yml` | P1 review 5 diff thực tế; CI gate offline chạy <60s |
| Tuần 3 | Skill Golden Set v1 | `scripts/skill-eval-golden.json` (15–20 kịch bản + mẫu lỗi cấy sẵn) | Phủ 5 skills/agents trọng yếu trên UI, API/GraphQL và bảo mật |
| Tuần 4 | Skill Eval Runner + OTLP Export | `scripts/eval-skills.mjs` + kiểm định AST/mutation + xuất span OTLP lên Phoenix | Chạy 1 lệnh CLI; bắt >=90% lỗi false-positive; soi được trace trên Phoenix |
| Tuần 5 | Tối ưu Độ trễ & Prompt | Cấu hình LightRAG tối ưu + rule `.claude/agents/` & `.claude/skills/` | `--compare` xác nhận cải thiện có ý nghĩa; ngưỡng 9s đạt >=80% |
| Tuần 6 | Báo cáo & Tài liệu Repo | Báo cáo so sánh v1 vs. v2 + cập nhật `README.md` & `docs/ARCHITECTURE.md` | Quy trình CLI + Phoenix tái lập được, tài liệu hoàn chỉnh trong repo |

## 5. Chỉ số Thành công & Mục tiêu KPI (Success Metrics)

| Nhóm chỉ số | Chỉ số đo lường (Metric) | Mức nền hiện tại (Trong Repo) | Mục tiêu (Cuối Tuần 6) |
| :--- | :--- | :--- | :--- |
| Observability (Phoenix P1) | Độ phủ Trace End-to-End (LightRAG + P1 Agent + `eval:skills`) | Chỉ có `lightrag.log` Option D3 (chưa có UI / agent span) | 100% độ phủ trace OTel opt-in trên Phoenix local (<2 GiB RAM) |
| Chất lượng & Độ tin cậy AI | Tỷ lệ phát hiện False-Positive / Assertion yếu trên mẫu cấy sẵn | Chỉ review thủ công | >= 90% được bắt tự động ở Tầng 1/2 |
| Chất lượng & Độ tin cậy AI | Tỷ lệ Test Báo Pass Giả trên Playwright spec do AI sinh | Chưa đo | < 2% trên `skill-eval-golden.json` |
| Hiệu năng LightRAG | Tỷ lệ câu trả lời kịp ngưỡng recall 9s (`eval:lightrag`) | 54% (đúng 48/50, baseline 2026-09-28) | >= 80% kịp ngưỡng 9s, giữ độ chính xác >= 94% |
| Độ sạch Repo | Lỗi lệch `.claude/skills/` vs. `.agents/skills/` & lỗi hook Windows | Chưa kiểm tự động | 0 lỗi đồng bộ/frontmatter/hook trên mọi PR |
| Hiệu suất Cá nhân | Tỷ lệ phải sửa lại (Rework) trên spec do AI sinh | Ghi nhận mức nền ở Tuần 2 | Giảm >= 30% so với mức nền Tuần 2 |
| Hiệu suất Cá nhân | Thời gian viết & review test E2E mỗi tác vụ | Ghi nhận mức nền ở Tuần 2 | Nhanh hơn >= 25%, không giảm độ phủ assertion |
| Bảo mật & Riêng tư | Rò rỉ secret / host trong trace, SQLite DB hoặc commit public | Đã che host trong `lightrag-eval-judge.mjs` | 0 sự cố (100% local/ẩn danh; đã kiểm `OPENINFERENCE_HIDE_*`; gitignore DB) |

## 6. Rủi ro, Ràng buộc & Phương án Giảm thiểu

| Rủi ro / Ràng buộc | Tác động | Phương án giảm thiểu (Mitigation) |
| :--- | :--- | :--- |
| Cấu hình sai `OPENINFERENCE_HIDE_*` trong Phoenix | Giá trị không hợp lệ chỉ ghi cảnh báo rồi tự quay về mặc định (ghi toàn bộ nội dung nhạy cảm) | Chỉ dùng đúng `true`/`false` chữ thường trong `.lightrag.env` (gitignored), kiểm tra che dữ liệu trên 1 span mẫu trước khi chạy thật và gitignore file SQLite DB. |
| Tiêu thụ RAM / tiến trình nền trên Windows | Phoenix chạy nền chiếm ~1–2 GiB RAM; Docker VM chỉ có 0.9 GiB | Chạy Phoenix hoàn toàn ở dạng opt-in bằng Python + SQLite local (P1, không dùng Docker), chỉ bật khi profile/eval; giữ OTLP export ở chế độ no-op khi tắt Phoenix. |
| Chi phí / giới hạn quota LLM khi chạy trên CI | Gọi LLM trực tiếp trên mỗi commit tốn phí hoặc lộ token | Giữ `.github/workflows/ai-qa-eval-gate.yml` chạy 100% offline 0 đồng (`eval:lightrag:offline`, `lint:agents`, AST check); chỉ chạy `--judge` và P1 Reviewer ở local khi cần. |
| Giới hạn gói Free Bitbucket (50 phút/tháng) | Thêm eval job lên `bitbucket-pipelines.yml` sẽ cạn phút hàng tháng | Chạy toàn bộ PR eval gate trên GitHub Actions; giữ nguyên `bitbucket-pipelines.yml`. |
| Lỗi hook & subprocess đặc thù trên Windows | `spawnSync('npx')` hoặc backtick trong inline Node hook gây lỗi trên Windows | Tự động hóa kiểm tra 2 quy tắc trong vault (`hooks-never-spawn-npx.md`, `inline-node-hooks-no-backticks.md`) ngay trong `npm run lint:agents`. |
| Nhiễu từ môi trường ngoài / VPN làm lệch điểm | Lỗi mạng hoặc môi trường ngoài bị tính nhầm thành lỗi AI skill | Tách biệt hoàn toàn eval skill offline/mutation (`--offline`) khỏi các lượt chạy E2E trực tiếp. |
