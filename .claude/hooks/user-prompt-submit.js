'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------------------
// LightRAG recall — queries the local KG for memories relevant to the prompt
// ---------------------------------------------------------------------------

// Shared with scripts/eval-lightrag.mjs so the eval measures exactly what recall sends.
// Falls back to defaults so a missing or broken config never costs a prompt its context.
let RECALL;
try {
  RECALL = require('./lightrag-recall-config.json');
} catch {
  RECALL = {
    mode: 'hybrid',
    enable_rerank: false,
    timeoutMs: 9000,
    minChars: 80,
    maxInjectChars: 1500,
    user_prompt: 'Answer in at most 4 sentences. Do not add a References section.',
    noInfoPattern:
      "^(i (do not|don['’]?t) have|i['’]?m sorry|could you (please )?clarify|no information|there is no|unable to|cannot provide|(the )?(provided )?context does not (contain|include|mention|provide|document|specify|cover|state|describe|explain|address)|(based on|in) the provided context, there is no|i have (reviewed|checked|searched) the provided context[^.]{0,40}\\bbut there is no|i (can['’]?t|cannot|am unable to|['’]m unable to|am not able to) (commit|push|merge|run|execute|access|open|browse|deploy)\\b|(understood|noted|acknowledged|got it)[.!,])",
  };
}
const RECALL_LOG = path.join(__dirname, '..', '.state', 'lightrag-recall-log.jsonl');

// Pasted text is material the user is showing, not their request — a file path or ticket key
// inside a pasted log must not drive routing. Matching the id means a closing tag forged inside
// the paste can't end the block early.
const PASTED_CONTENT_RE = /<pasted_content id="([^"]*)">[\s\S]*?<\/pasted_content id="\1">/g;

async function queryLightRAG(prompt) {
  if (typeof fetch === 'undefined') return { outcome: 'error', ms: 0, text: null };
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RECALL.timeoutMs);
  try {
    const res = await fetch('http://localhost:9621/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: prompt,
        mode: RECALL.mode,
        enable_rerank: RECALL.enable_rerank,
        // Most answers ran past maxInjectChars and were cut anyway; the cap halves them.
        ...(RECALL.user_prompt && { user_prompt: RECALL.user_prompt }),
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { outcome: `http_${res.status}`, ms: Date.now() - started, text: null };
    const data = await res.json();
    const text = typeof data.response === 'string' ? data.response.trim() : null;
    return { outcome: 'ok', ms: Date.now() - started, text };
  } catch (e) {
    const outcome =
      e.name === 'AbortError' ? 'timeout' : e.cause?.code === 'ECONNREFUSED' ? 'unreachable' : 'error';
    return { outcome, ms: Date.now() - started, text: null };
  } finally {
    clearTimeout(timer);
  }
}

// Prompt text is never logged — only its length — since prompts can carry secrets.
function logRecall(entry) {
  try {
    fs.mkdirSync(path.dirname(RECALL_LOG), { recursive: true });
    fs.appendFileSync(RECALL_LOG, JSON.stringify(entry) + '\n');
  } catch {}
}

let raw = '';
process.stdin.on('data', chunk => (raw += chunk));
process.stdin.on('end', async () => {
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    process.exit(0);
  }

  const prompt = (input.prompt || '').trim();
  const ownWords = prompt.replace(PASTED_CONTENT_RE, '').trim();
  const cwd = input.cwd || process.cwd();

  // Background-task notification turns aren't user prompts: querying them wastes a 9s LLM
  // call, and logging them would skew the real recall hit rate.
  const isNotification = prompt.includes('<task-notification>');
  // Neither is a compaction summary. Automated turns quote files and keywords the user never asked
  // about, so only a real user message gets routed or starts a new advisor-nudge episode.
  const isContinuation = prompt.startsWith('This session is being continued from a previous conversation');
  const isUserMessage = !isNotification && !isContinuation;
  if (isUserMessage) resetAdvisorNudge(input.session_id);
  pruneSessionState();

  // Fire LightRAG query immediately so it runs in parallel with git/section work below
  const lrQueryPromise =
    prompt.length >= 10 && !isNotification ? queryLightRAG(prompt) : Promise.resolve(null);

  const codingIntentRe = /\b(write|create|add|implement|generate|fix)\b/i;
  const existingSpecRe = /[\w\-./]+\.spec\.ts/i;

  // Jira URL always wins — unambiguous signal regardless of document presence
  const JIRA_URL_RE =
    /https?:\/\/[\w.-]+\.atlassian\.net\/browse\/([A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*-\d+)/i;

  // Bare ticket: 2-segment only (PROJECT-123).
  // (?<!-) rejects sub-matches inside 3-part IDs: in E2E-SRCH-001, \b fires before SRCH
  // but the lookbehind sees the preceding '-' and rejects SRCH-001.
  const JIRA_BARE_RE = /(?<!-)\b([A-Z][A-Z0-9]+-\d+)\b/;

  const hasCodingIntent = codingIntentRe.test(ownWords);
  const hasExistingSpec = existingSpecRe.test(ownWords);

  const jiraUrlMatch = JIRA_URL_RE.exec(ownWords);
  const jiraBareMatch = !jiraUrlMatch ? JIRA_BARE_RE.exec(ownWords) : null;
  const jiraFromUrl = jiraUrlMatch?.[1] ?? null;
  const jiraFromBare = jiraBareMatch?.[1] ?? null;

  const sections = [];

  // Step 1 — Always: live git state + last test run
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);
  const log = git(['log', '--oneline', '-3'], cwd);
  // A plain `git status` rewrites the index under .git/index.lock; killed by the hook timeout,
  // it leaves the lock behind and every later `git add` fails.
  const statusOut = git(['--no-optional-locks', 'status', '--short'], cwd);
  const dirtyCount =
    statusOut === null ? 'unknown (git status failed)' : statusOut.split('\n').filter(l => l.trim()).length;

  let liveState = '## Live Project State\n';
  liveState += `- Branch: ${branch || 'unknown'}\n`;
  if (log) liveState += `- Recent commits:\n${log.split('\n').map(l => `  ${l}`).join('\n')}\n`;
  liveState += `- Changed files: ${dirtyCount}\n`;

  const summaryFile = path.join(cwd, 'test-summary.txt');
  if (fs.existsSync(summaryFile)) {
    try {
      const lines = fs.readFileSync(summaryFile, 'utf8').trim().split('\n').slice(0, 5);
      liveState += `- Last test run:\n${lines.map(l => `  ${l}`).join('\n')}\n`;
    } catch {}
  }
  sections.push(liveState);

  // Step 1b — LightRAG recall (await parallel query started above)
  const recall = await lrQueryPromise;
  const noInfoRe = new RegExp(RECALL.noInfoPattern, 'i');
  let recallOutcome = recall
    ? recall.outcome
    : isNotification
      ? 'skipped_notification'
      : 'skipped_short_prompt';
  if (recallOutcome === 'ok') {
    const text = recall.text || '';
    if (text.length > RECALL.minChars && !noInfoRe.test(text)) {
      const max = RECALL.maxInjectChars ?? 1500;
      const trimmed = text.length > max ? text.slice(0, max) + '\n…[truncated]' : text;
      sections.push(`## Relevant Memory (LightRAG)\n${trimmed}`);
      recallOutcome = 'injected';
    } else {
      recallOutcome = 'no_info';
    }
  }
  logRecall({
    ts: new Date().toISOString(),
    outcome: recallOutcome,
    ms: recall ? recall.ms : 0,
    chars: recall?.text?.length ?? 0,
    promptChars: prompt.length,
    mode: RECALL.mode,
    timeoutMs: RECALL.timeoutMs,
  });

  // Step 2 — Coding intent: inject compact ruleset
  if (hasCodingIntent) {
    sections.push(`## Active Rules
QA RULES:
- Tag tests: @smoke, @regression, @critical in test.describe() name string
- Never hardcode test data — use src/data/ modules
- Each test must be independently runnable (no shared state between tests)
- Use page.getByRole() / page.getByText() over raw CSS selectors (CSS only for StyleHelper)

CODING STANDARDS:
- Import from @config/base-test, never from @playwright/test directly (UI tests only)
- Extend BasePage — never call page.locator() or page.click() directly in page classes
- Use TIMEOUTS constants from src/constants/timeouts.ts — never magic numbers
- No comments unless the WHY is non-obvious
- Any comment you write or edit must pass the AI-comment-smell checklist (qa-code-reviewer.md §16); for a comments-cleanup task on an existing file, invoke /code-humanizer instead of reviewing ad hoc

SOFT ASSERTION RULES (apply every time you write an assertion):
- Multiple independent checks in one test → use softAssert fixture (inject via { myPage, softAssert })
- Preconditions that guard the next step → keep hard (expect)
- Playwright locator assertions (toHaveCSS, toBeInViewport, toContainText) → keep hard (no SoftAssertHelper equivalent)
- expect.poll() → keep hard (has own retry logic)
- Single-assertion test → keep hard (soft adds no value)
- Do NOT call logger.verify() before softAssert.* — softAssert logs internally with 🔵 [SOFT]

PLAYWRIGHT RULES:
- Locator priority: getByRole > getByLabel > getByText > CSS
- Banned: hierarchical structural selectors (e.g. div > span > ul > li:nth-child(2)) — use semantic locators instead
- Retries only for network-dependent steps, not UI assertions
- Register every new page object as a fixture in src/config/base-test.ts

API TESTING RULES (when writing tests/api/ files):
- Import (GRA specs: gra-*.spec.ts, security-posture.spec.ts): import { graTest as test, expect, softExpect } from './gra-test' — adds the per-brand site/siteState fixtures
- Import (other API specs): import { apiTest as test, expect } from '../../src/api/ApiTest' — NEVER from @config/base-test in any API spec
- No serial mode: never add test.describe.configure({ mode: 'serial' }) — fullyParallel: false already keeps file order, serial only cascade-skips; shared setup goes in beforeAll
- Use ApiResponseWrapper chain: await response.assertStatus(200); await response.assertJsonPath('field', value)
- GraphQL happy path: always call await response.assertNoErrors() before any data assertions
- No page objects in API tests — use service/client fixtures (bookingService, graphqlClient, apiClientExt)
- GraphQL variables: pass as second arg to queryWrapped/mutateWrapped — NEVER string-interpolate into query body
- Prefer apiClientExt.getWithWrapper/postWithWrapper over raw apiClient for automatic assertion chaining`);
  }

  // Step 3 — Intelligent routing (no blocking)
  const routingSection = isUserMessage
    ? buildRoutingSection(ownWords, cwd, jiraFromUrl, jiraFromBare, hasExistingSpec)
    : null;
  if (routingSection) sections.push(routingSection);

  // Step 4 — Emit context + session title
  emit({
    hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      additionalContext: sections.join('\n\n'),
      sessionTitle: toTitle(prompt),
    },
  });
});

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

const ROUTING_RULES = [
  {
    type: 'agent',
    name: 'devops-cicd-specialist',
    reason: 'CI/CD or pipeline failure investigation detected',
    keywords: [
      '\\bCI\\b',
      'pipeline',
      'build fail',
      'github actions',
      'red build',
      'circleci',
      'yml workflow',
      'bitbucket pipeline',
      'deployment',
    ],
  },
  {
    type: 'agent',
    name: 'playwright-test-healer',
    reason: 'failing or broken test detected — needs diagnosis and repair',
    // fix/debug/broken/failing route here only next to a test noun — on their own they also
    // describe hooks, scripts and CI, which aren't the healer's job
    keywords: [
      '\\b(fix|debug)\\b[^!?\\n]{0,60}\\b(tests?|specs?|E2E-\\w+-\\d+|TC_\\d+)\\b',
      '\\b(tests?|specs?|E2E-\\w+-\\d+|TC_\\d+)\\b[^!?\\n]{0,60}\\b(broken|failing)\\b',
      '\\b(broken|failing)\\s+(tests?|specs?)\\b',
      'flaky',
      '\\bheal\\b',
      'not passing',
      'test fail',
    ],
  },
  {
    type: 'agent',
    name: 'qa-code-reviewer',
    reason: 'code review or audit requested',
    keywords: ['\\breview\\b', '\\baudit\\b', 'quality check', 'code review', 'before merge', 'check this file', 'check my test'],
  },
  {
    type: 'agent',
    name: 'playwright-test-planner',
    reason: 'test planning or coverage exploration requested',
    keywords: ['\\bplan\\b', '\\bexplore\\b', 'discover', 'map flow', 'what to test', 'test coverage for', 'no tests yet', 'from scratch'],
  },
  {
    type: 'agent',
    name: 'playwright-test-generator',
    reason: 'browser recording or codegen requested',
    keywords: ['\\brecord\\b', 'codegen', 'watch me', 'capture from browser', 'record this flow'],
  },
  {
    type: 'agent',
    name: 'qa-orchestrator',
    reason: 'test creation or automation task detected',
    keywords: ['write test', 'create test', '\\bautomate\\b', 'generate test', 'write spec', 'create spec', 'add test', 'implement test'],
  },
  {
    type: 'skill',
    name: '/accessibility',
    reason: 'accessibility or WCAG concern detected',
    keywords: ['\\ba11y\\b', 'accessibility', 'wcag', '\\baria\\b', 'screen reader', 'keyboard nav'],
  },
  {
    type: 'skill',
    name: '/api-mocking',
    reason: 'API mocking or request interception detected',
    keywords: ['\\bmock\\b', 'intercept', 'route request', 'stub api', 'api mock', 'network mock', 'ApiMockService', 'mockSuccess', 'mockError'],
  },
  {
    type: 'skill',
    name: '/graphql-testing',
    reason: 'GraphQL query, mutation, or schema testing detected',
    keywords: ['graphql', '\\bgql\\b', 'graphql schema', 'introspect', 'queryWrapped', 'mutateWrapped', 'assertNoErrors'],
  },
  {
    type: 'skill',
    name: '/ts-strict-mode',
    reason: 'TypeScript strict mode patterns requested',
    // "strict mode violation" is Playwright's locator error, not TypeScript's strict mode
    keywords: ['strict mode(?! violation)', 'typescript strict', 'no any', 'strict null'],
  },
  {
    type: 'skill',
    name: '/playwright-best-practices',
    reason: 'architecture or pattern review requested',
    keywords: ['architecture review', 'pattern review', 'best practice', 'pom pattern'],
  },
  {
    type: 'skill',
    name: '/playwright-expert',
    reason: 'Playwright API guidance requested',
    keywords: ['page object', '\\blocator\\b', '\\bfixture\\b', 'base-test', '\\bselector\\b'],
  },
  {
    type: 'skill',
    name: '/seo',
    reason: 'SEO or structured data concern detected',
    keywords: ['\\bseo\\b', 'meta tag', 'structured data', '\\bsitemap\\b'],
  },
  {
    type: 'skill',
    name: '/cicd-pipeline',
    reason: 'CI/CD pipeline configuration requested',
    keywords: ['pipeline config', 'cache artifact', 'parallel test'],
  },
  {
    type: 'skill',
    name: '/test-case-generator',
    reason: 'test case generation from specs or user stories detected',
    keywords: ['generate test case', 'test cases from', 'user story to test'],
  },
  {
    type: 'skill',
    name: '/documentation-writer',
    reason: 'documentation generation requested',
    keywords: ['write docs', 'jsdoc', '\\breadme\\b', 'generate documentation', 'documentation'],
  },
  {
    type: 'skill',
    name: '/error-debugger',
    reason: 'error, exception, or crash detected',
    // A bare "error" also describes git, hooks and CI ("git push, check error"): 3 of 3 real prompts
    // it routed here on 2026-10-26 were not test failures. Only next to a test noun, and not as
    // part of a hyphenated name such as error-handling-smoke.spec.ts.
    keywords: [
      '\\b\\w*errors?\\b(?!-)[^!?\\n]{0,60}\\b(tests?|specs?|E2E-\\w+-\\d+|TC_\\d+)\\b',
      '\\b(tests?|specs?|E2E-\\w+-\\d+|TC_\\d+)\\b[^!?\\n]{0,60}\\b\\w*errors?\\b(?!-)',
      'TimeoutError',
      'Test timeout of \\d+ms exceeded',
      'strict mode violation',
      'exception',
      'stack trace',
      '\\bcrash\\b',
    ],
  },
];

// A /skill name in a prompt is either a command the harness already ran or a skill being talked
// about ("troubleshoot /error-debugger"); neither should route by the words in its name.
const SLASH_COMMAND_RE = /(^|\s)\/[a-z][\w:-]*(?=$|[\s,.;:!?)])/gi;

function routingText(prompt) {
  return prompt.replace(SLASH_COMMAND_RE, '$1');
}

function resolveRoutingTarget(prompt) {
  const text = routingText(prompt);
  for (const rule of ROUTING_RULES) {
    for (const kw of rule.keywords) {
      if (new RegExp(kw, 'i').test(text)) {
        return { type: rule.type, name: rule.name, reason: rule.reason };
      }
    }
  }
  return { type: 'fallback', name: null, reason: 'No specific skill or agent matched.' };
}

function buildDocumentRoutingSection(docPath) {
  const docName = path.basename(docPath);
  return (
    `## Referenced Document\n` +
    `Document **${docName}** was referenced as the source for this request.\n` +
    `Delegate to the **qa-orchestrator** agent. Instruct it to:\n` +
    `1. Read the document at \`${docPath}\`\n` +
    `2. Use it as the source of test scenarios and acceptance criteria\n` +
    `3. Run the full plan → build → review pipeline`
  );
}

function buildRoutingSection(prompt, cwd, jiraFromUrl, jiraFromBare, hasExistingSpec) {
  // 1. Document detection (skip if prompt already references a spec file)
  let planResult = { found: false, isPlan: false, docPath: null };
  if (!hasExistingSpec) {
    planResult = findPlan(cwd, prompt, jiraFromUrl ?? jiraFromBare);
  }

  // 2. Resolve Jira ticket — bare ID is suppressed when a document is found
  //    (the ID is a section reference inside that document, not a Jira ticket)
  const jiraTicket = jiraFromUrl ?? (planResult.found ? null : jiraFromBare);
  const hasJira = jiraTicket !== null;

  // 3. Non-plan document found and the user wants tests from it → document routing wins over
  //    everything else. Without test intent the doc is being edited or discussed, not used as a
  //    test source (e.g. "/humanizer pass on Guideline/E2E_DISCOVERY_REPORT.md").
  if (planResult.found && !planResult.isPlan && TEST_INTENT_RE.test(prompt)) {
    return buildDocumentRoutingSection(planResult.docPath);
  }

  // 4. Resolve routing target
  const target = resolveRoutingTarget(prompt);

  const parts = [];

  // 5. Jira enrichment block (only when a real Jira ticket is confirmed)
  if (hasJira) {
    parts.push(
      `## Jira Enrichment\n` +
        `Ticket **${jiraTicket}** was detected.\n` +
        `Use \`mcp__atlassian__getJiraIssue\` with \`issueIdOrKey: "${jiraTicket}"\`.\n` +
        `Extract: summary, description, acceptance criteria, labels, linked issues.`
    );
  }

  // 6. Routing instruction block
  if (target.type === 'fallback') {
    parts.push(
      `## Routing Instruction\n` +
        `No specific skill or agent matched this prompt.\n` +
        `Consider entering **plan mode** first: explore the codebase, understand the existing structure,\n` +
        `then identify the correct approach. Useful starting points: invoke \`playwright-test-planner\`\n` +
        `to map the feature area, or ask which skill best fits your goal.`
    );
  } else {
    const invokeKind = target.type === 'agent' ? 'agent' : 'skill';
    let routingText =
      `## Routing Instruction\n` +
      `Invoke the **${target.name}** ${invokeKind} — ${target.reason}.`;
    if (hasJira) {
      routingText += `\nIncorporate the Jira context from **${jiraTicket}** when planning or building.`;
    }
    parts.push(routingText);
  }

  return parts.join('\n\n');
}

// ---------------------------------------------------------------------------
// Helpers (unchanged)
// ---------------------------------------------------------------------------

// null rather than '' on failure — a timed-out `git status` must not read as a clean tree
function git(args, cwd) {
  try {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 5000 });
    return r.status === 0 ? (r.stdout || '').trim() : null;
  } catch {
    return null;
  }
}

// DOC_EXTS covers all common document/spreadsheet/data formats that may contain test specs
const DOC_EXTS = ['.md', '.txt', '.pdf', '.docx', '.doc', '.xlsx', '.xls', '.csv'];

// The only folders that hold test-source documents (relative to cwd). A document named anywhere
// else — CLAUDE.md, README.md, TECH_DEBT_REPORT.md, a vault note — is something the user is talking
// about, not a spec to build tests from, so it must not trigger the document route.
const DOC_DIRS = ['Guideline', 'docs', 'documentation', 'specs', '.claude/plans'];

const TEST_INTENT_RE = /\b(tests?|scenarios?|specs?|automate|automation|coverage|cover)\b/i;

// A new user message ends any stuck-loop episode: a loop is Claude retrying on its own within one
// turn, and the user replying is itself the check. Name must match stateFile() in advisor-nudge.js.
function resetAdvisorNudge(sessionId) {
  try {
    fs.unlinkSync(path.join(__dirname, '..', '.state', `advisor-nudge-${sessionId || 'default'}.json`));
  } catch {}
}

// Nothing deletes a session's state file when the session ends, so they piled up (107 by 2026-10-26).
const SESSION_STATE_RE = /^(advisor-nudge|vault-capture-nudge)-.+\.json$/;
const SESSION_STATE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function pruneSessionState() {
  const dir = path.join(__dirname, '..', '.state');
  const cutoff = Date.now() - SESSION_STATE_MAX_AGE_MS;
  try {
    for (const name of fs.readdirSync(dir)) {
      if (!SESSION_STATE_RE.test(name)) continue;
      const file = path.join(dir, name);
      if (fs.statSync(file).mtimeMs < cutoff) fs.unlinkSync(file);
    }
  } catch {}
}

function findPlan(cwd, prompt, jiraTicket) {
  // 1. Explicit references with a recognised document extension
  const docExtRe = new RegExp(`[\\w\\-./]+\\.(${DOC_EXTS.map(e => e.slice(1)).join('|')})\\b`, 'gi');
  for (const ref of prompt.match(docExtRe) || []) {
    const result = resolveDocPath(cwd, ref);
    if (result) return result;
  }

  // 2. Bare names — ALL_CAPS_WITH_UNDERSCORE identifiers (e.g. E2E_DISCOVERY_REPORT)
  //    Must contain at least one underscore to avoid matching short acronyms.
  const bareNameRe = /\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\b/g;
  let m;
  while ((m = bareNameRe.exec(prompt)) !== null) {
    for (const dir of DOC_DIRS) {
      for (const ext of DOC_EXTS) {
        const filePath = path.join(cwd, dir, m[1] + ext);
        if (fs.existsSync(filePath)) {
          return { found: true, isPlan: isInPlansDir(cwd, filePath), docPath: filePath };
        }
      }
    }
  }

  // 3. Scan .claude/plans/ for filename or Jira ID matches
  const plansDir = path.join(cwd, '.claude', 'plans');
  if (!fs.existsSync(plansDir)) return { found: false, isPlan: false, docPath: null };

  let files;
  try {
    files = fs.readdirSync(plansDir).filter(f => f.endsWith('.md'));
  } catch {
    return { found: false, isPlan: false, docPath: null };
  }

  for (const f of files) {
    if (prompt.includes(f) || prompt.includes(f.replace(/\.md$/, ''))) {
      return { found: true, isPlan: true, docPath: path.join(plansDir, f) };
    }
  }

  if (jiraTicket) {
    for (const f of files) {
      try {
        if (fs.readFileSync(path.join(plansDir, f), 'utf8').includes(jiraTicket)) {
          return { found: true, isPlan: true, docPath: path.join(plansDir, f) };
        }
      } catch {}
    }
  }

  return { found: false, isPlan: false, docPath: null };
}

function resolveDocPath(cwd, ref) {
  const resolved = path.isAbsolute(ref) ? ref : path.join(cwd, ref);
  if (fs.existsSync(resolved) && isInDocDir(cwd, resolved)) {
    return { found: true, isPlan: isInPlansDir(cwd, resolved), docPath: resolved };
  }
  // Also check directly inside .claude/plans/
  const inPlans = path.join(cwd, '.claude', 'plans', path.basename(ref));
  if (fs.existsSync(inPlans)) {
    return { found: true, isPlan: true, docPath: inPlans };
  }
  return null;
}

function isInDocDir(cwd, filePath) {
  const rel = path.relative(cwd, filePath).split(path.sep).join('/').toLowerCase();
  return DOC_DIRS.some(d => rel.startsWith(d.toLowerCase() + '/'));
}

function isInPlansDir(cwd, filePath) {
  const plansDir = path.normalize(path.join(cwd, '.claude', 'plans'));
  return path.normalize(filePath).startsWith(plansDir);
}

function toTitle(prompt) {
  return prompt.replace(/\s+/g, ' ').trim().slice(0, 50);
}

function emit(obj) {
  process.stdout.write(JSON.stringify(obj));
  process.exit(0);
}
