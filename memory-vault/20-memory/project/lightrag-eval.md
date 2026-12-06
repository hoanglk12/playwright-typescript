---
name: lightrag-eval
description: "How to measure LightRAG recall quality (npm run eval:lightrag: golden set, index freshness, saved runs with rescore/compare/diagnose) and real-world recall (npm run eval:lightrag:recall); 2026-12-06 baseline: 85% of answers correct but only 22% delivered inside the 9s recall budget, with the answer LLM as the main cost"
type: project
tags: [memory, project, lightrag]
last_verified: 2026-12-06
---

## Tools (added 2026-09-28, extended 2026-10-06)

- **`npm run eval:lightrag`** (`scripts/eval-lightrag.mjs`) runs in three steps:
  1. It checks the golden set against the vault. Every fact regex must still appear in its note, and every "unanswerable" term must appear in no note. A fact that matches its own question is INVALID, because an answer that repeats the question would pass. A question whose every fact matches 30% or more of all notes is flagged WEAK.
  2. It checks the index: which vault notes are processed, missing, failed, still indexing or orphaned in LightRAG, and whether the indexed text still matches the note (STALE). The API only reports `content_length`, so the content check compares md5 of the trimmed note with `content_hash` in `.lightrag/kv_store_doc_status.json`.
  3. It asks every golden question, one at a time, with the same request the recall hook sends. Facts are checked against the first `maxInjectChars` of the answer, because that is all the hook injects.
- **`npm run eval:lightrag:offline`** (`--offline`) runs only steps 1 and 2. It makes no LightRAG calls and costs nothing.
- **Live-run flags:** `--mode`, `--timeout`, `--param key=value` (any `/query` field, such as `top_k`), `--repeat N`, `--only <regex>`, `--diagnose` and `--no-save`. A run whose settings differ from the hook config is labelled EXPERIMENT.
- **Saved runs.** Every live run is written to `.claude/.state/lightrag-eval-runs/<runId>.json` (gitignored). It holds the settings, git commit, LightRAG version, vault and golden fingerprints, and every answer. `--rescore latest` scores a saved run again with the current golden set and config, without querying, so loosening a fact pattern or trying another `--timeout` is free. `--compare prev` pairs two runs question by question and reports which questions flipped, with an exact McNemar p-value. Headline rates carry a 95% Wilson interval.
- **`--diagnose`** follows each `/query` with `/query/data` on the same text. LightRAG reuses the keywords it just extracted, so this returns the context the answer was generated from, for the cost of one embedding call. Each miss then gets a cause: `retrieval` (a fact was not in the context), `generation` (the context had it, the answer dropped it), `truncated` (the fact came after the injection cut), `declined`, `slow` or `error`.
- **Server phases.** After a live run the eval reads `lightrag.log` and splits each query into keyword LLM, embedding, retrieval and answer LLM time. This is the Option D3 join from the Phoenix tracing research. Windows with overlapping traffic are flagged and left out.
- **`npm run eval:lightrag:recall`** summarises `.claude/.state/lightrag-recall-log.jsonl`, grouped by mode and time limit, including timeouts by prompt size. `user-prompt-submit.js` appends one line per prompt with the outcome (`injected`, `timeout`, `no_info`, `unreachable`, `skipped_short_prompt`), latency and lengths. It never logs prompt text, because prompts can carry secrets.
- **One shared config file.** `.claude/hooks/lightrag-recall-config.json` holds the mode, `enable_rerank`, `timeoutMs`, `minChars`, `maxInjectChars` and `noInfoPattern`. Both the hook and the eval read it, so the eval always measures what recall actually sends.
- **Golden set:** `scripts/lightrag-eval-golden.json`. An answerable entry has `note`, `question` and `facts`. `"style": "task"` marks an instruction-style prompt, which is what the hook really receives, instead of a question. An unanswerable entry has `"note": null` and `absent` terms. `"style": "near-miss"` marks one that looks like a real vault topic, such as a ticket or test ID next to existing ones, or a storefront region that doesn't exist. Never name an absent topic in a vault note: that makes it answerable, and the offline check flags it as STALE. This note did exactly that on its first draft. `pla-api-testing.md` is skipped because it's only a deprecated pointer.
- **Task-notification turns** (prompts containing `<task-notification>`) aren't queried. They're logged as `skipped_notification` and left out of the hit rate.
- **`--judge [run]`** (added 2026-11-11, `scripts/lightrag-eval-judge.mjs`, plain fetch, no npm packages). Works from a saved run like `--rescore`, so it never touches the live query loop. It grades each injected answer (`answer.slice(0, maxInjectChars)`, injectable rows only) against its source vault note, and prints where the judge and the fact regexes disagree. A judge error is recorded as an error, never as incorrect; it stops after 3 errors in a row or a 401/403. Verdicts go to `.claude/.state/lightrag-eval-runs/judge/` (a subdirectory, because `listRuns()` takes every top-level `*.json` as a run).
- **Judge credentials:** `JUDGE_BASE_URL`, `JUDGE_API_KEY` and `JUDGE_MODEL` come from the shell, never from `.lightrag.env`. There is no default model: the answerer is `gpt-4.1-mini` and should not grade itself. The endpoint host (ShopAIKey) is never printed.
- **Status:** tested only against a mock chat-completions server. Not yet run against a real ShopAIKey judge. The judge prompt is `v1` (`JUDGE_PROMPT_VERSION`); a judge file name carries run id, model and prompt version.

## Baseline, 2026-09-28 (hybrid mode, 9000ms time limit, 54 questions)

- Expected note retrieved: 49/50. Answer contains the key facts: 48/50.
- Declined all 4 unanswerable questions.
- **Answered within the 9s time limit: 32/54 (59%).** Median 8.9s, p90 10.6s.
- **Delivered by recall, meaning right facts and in time: 27/50 (54%).**
- Footnote: one of the two fact misses (`technical_debt_phase1.md`) was a pattern that was too strict. The answer said "a grade of A", and the pattern required "grade A". The pattern was loosened, and a single recheck query passed. The measured numbers above are left as they were, so the next run can be compared honestly.
- An earlier 12-question run on 2026-09-27 delivered only 2/10, with a median of 9.8s. Latency swings with ShopAIKey load, so compare runs made close together, or repeat them.
- This baseline predates the 2026-10-06 changes (truncation-aware scoring, task-style and near-miss questions, fixed fact patterns), so new runs are not directly comparable with it.

## Baseline, 2026-12-06 (hybrid, 9000ms, 78 questions x 2, gpt-4.1-mini)

- Saved run: `2026-12-06T10-36-35-hybrid`, the first run comparable with later ones (it postdates the 2026-10-06 scoring changes).
- Expected note retrieved: 131/133 (98%). Answer contains the key facts: 113/133 (85%, CI 75-92%).
- **Delivered by recall: 30/138 (22%, CI 14-33%).** Answered within 9s: 27%. Median 12.6s, p90 37s. Budgets of 12s, 15s and 20s would have delivered 39%, 52% and 60%.
- Server phases (p50 / p90): answer LLM 5.4s / 11.1s, keyword LLM 1.4s / 2.2s, embedding 1.5s / 2.2s, retrieval 0.14s / 0.31s. The answer LLM is the cost to cut.
- Declined unanswerable questions: 15/18 after the `noInfoPattern` fix below (6/18 as first scored). One real hallucination: the infrastructure-workspace question was answered with the Bitbucket `Accentgr` workspace.
- Run only once the pipeline is idle and a probe query answers in about 15s. The same morning, ShopAIKey embedding timeouts and an indexing job in progress made 5 of the first 6 queries fail. A branch switch also makes the vault sync re-index every note that differs between branches.

## Findings

- **2026-12-06: `noInfoPattern` let most refusals through.** gpt-4.1-mini usually opens a refusal with "The provided context does not contain…", "Based on the provided context, there is no…" or "I have reviewed the provided context, but there is no…". The hook injected those as memory, and the eval scored them as answers. The pattern in `lightrag-recall-config.json` (and the fallback copy in `user-prompt-submit.js`) now also matches those openers, the curly apostrophe, "I'm sorry" and "Could you please clarify". `--rescore` on the saved baseline: declines went from 6/18 to 15/18, and no answerable answer was newly filtered. Validate any future pattern change the same way, because rescoring is free. This skipped the week-of-recall-output tuning rule below, because it is a filter fix rather than a latency or retrieval change. Because of it, `injected` and `no_info` rates in `eval:lightrag:recall` are not comparable across 2026-12-06.

- **The bottleneck is speed, not knowledge.** Hybrid mode makes two AI calls per query, and that alone lands near the 9s limit.
- **Repeated queries come from LightRAG's LLM cache.** An exact repeat took about 2s instead of about 10s, and a trailing space still counted as a repeat. The eval appends a unique run of zero-width characters to each question, or a second run would look five times faster than real recall. It used to append a visible `(eval <runId>)`, which put the word "eval" into keyword extraction and the query embedding. Every run also adds entries to that cache.
- **Catch-all notes are retrieved poorly.** `feedback_preferences.md` (about 22 unrelated rules, 6.5 KB against a 3.9 KB median) was the only note not retrieved for its question. One topic per note retrieves better.
- **The eval can't catch wrong or outdated notes.** Answers faithfully repeat whatever a note says. For example, on 2026-09-27 recall repeated a note that had been saved from a misreading. Checking note correctness is a curation job.

- **2026-10-06: three notes were stale in the index, and the sync can't see why.** `sync-vault-to-lightrag.mjs` treats a note as unchanged when its length is within 2 chars of LightRAG's `content_length`. Edits that keep the length, such as a `last_verified` date, a status word or a swapped pattern, are never re-synced. `gra-search-dom-contract.md` was serving a superseded no-results check. **Fixed 2026-10-26:** the sync now compares content hashes through `scripts/lightrag-doc-status.mjs`, the same helper the eval uses. A STALE line now just means "run `npm run sync:vault`". The 5 notes stale that day re-synced, and the offline check reads 60/60 matching. See [[lightrag-sync-lifecycle]].
- **2026-10-06: an outage scored as perfect abstention.** The eval did not check the HTTP status, so a 500 counted as "declined" on every unanswerable question. It now stops after the first 5xx or three errors in a row. ShopAIKey returned 401 (invalid token) on 2026-10-02, which left `fixture-registry.md` failed in the index, and 403 (quota) on 2026-10-06. Once the key works, `POST /documents/reprocess_failed` retries failed docs.
- **Delivered-rate swings are mostly latency noise.** The median answer time sits right at the 9s budget, so a question flips between delivered and late on jitter alone. A few points of difference between two single runs means nothing. Use `--repeat` and `--compare`, and act only on changes McNemar calls real.

- **2026-10-26: no evidence yet that LightRAG speeds up test writing.** Transcripts on the ACER machine (26 Sep to 26 Oct; older ones are pruned after 30 days) show:
  - **One test run queried it.** Only the E2E-AUTH-009 orchestrator run on 22 Oct called LightRAG. The query took 35s and the answer said it had nothing on that ID; a brand-new test ID can't have a note yet. The general sign-in gotchas it returned never reached the architect's handoff.
  - **Two runs skipped it.** The E2E-REV-002 and INT-001 orchestrator runs on 16 Oct never called LightRAG, even though the check is mandatory.
  - **Recall injections were mostly filler.** Of the 12 recall injections from 2 to 24 Oct, 2 were useful, 1 partly relevant, 1 wrong and 8 filler ("Could you please clarify…") added to prompts like "yes, commit it".
  - **The filter has gaps.** `noInfoPattern` misses the curly apostrophe in "don’t", "I'm sorry", "Could you please clarify" and "Based on the provided context, there is no". Fixed 2026-12-06 (see below).
  - **The eval doesn't answer this.** The golden-set eval measures answers to well-formed questions, not whether real prompts get useful recall.

- **2026-10-26: recall still times out after the server restart, so a restart isn't the fix.** The LLM had been moved to the Claude endpoint, which rejects LightRAG's `json_object` keyword-extraction call (HTTP 400), so `.lightrag.env` went back to ShopAIKey `gpt-4.1-mini`. The 9621 server was restarted at 17:09, and `/health` confirmed that config. All 6 recalls that queried it over the next 3.3 hours still timed out at 9s. One real question measured 11.2s for the full answer and 4.9s for `only_need_context`. The cause is latency against the 9s budget, not configuration. `lightrag-recall-config.json` was left unchanged, per the tuning rule below.

**How to apply:**
- Don't claim LightRAG makes agents faster until a with/without trial shows it.
- After adding a vault note, add a golden question for it, plus a task-style prompt if the note says how to do something. The eval lists uncovered notes as `NO QUESTION`.
- To tune recall, change one setting with `--param`, `--mode` or `--timeout`, run with `--compare prev`, then confirm with a week of `eval:lightrag:recall` output. Change `lightrag-recall-config.json` only after that.

Related: [[lightrag-sync-lifecycle]], [[memory-vault-authority]]
