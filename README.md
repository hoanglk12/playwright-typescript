# Playwright TypeScript Automation Framework

A production-grade test automation framework built with Playwright and TypeScript for the **Accent Group GRA e-commerce platform**. It covers UI smoke, regression, integration and accessibility testing across 8 brand/region storefronts, plus a GraphQL API suite that runs once per GRA brand+region (4 AU + 4 NZ) concurrently.

---

## Features

- **Composition-based Page Object Model**: `BasePage` owns 11 helper classes (elements, waits, style, frames, files, storage, network, tables, tabs, DOM scan, overlays)
- **Ecommerce UI suite**: 19 spec files (smoke, regression, integration, accessibility) driven across 8 storefronts from `src/data/ecommerce/storefronts.ts`
- **GRA multi-brand API testing**: 16 `gra-*.spec.ts` GraphQL specs fanned out over 8 Playwright projects (pla/skx/drm/van × AU/NZ), with Zod response schemas
- **Separate configs**: `playwright.config.ts` (UI), `api.config.ts` (API, no browser), `security-patch.config.ts` (security regression pack), `manual.config.ts` (one-off manual-assist specs)
- **Soft assertions**: `softAssert` fixture (logger-integrated) and `softExpect` (bare drop-in)
- **Failure context**: redacted console/page-error capture for UI failures and buffered request/response logs for API failures, attached only when a test fails
- **Accessibility**: axe-core scanning via the `makeAxeBuilder` fixture
- **Visual regression**: Percy integration via the `percyHelper` fixture
- **Performance**: Lighthouse CI (desktop + mobile) for 10 storefronts, with a New Relic real-user INP table on the dashboard
- **Reporters**: HTML, JSON, JUnit, list/line, and monocart (interactive grid, trend history, CI step summary, Slack)
- **Security gate**: `npm audit` + Semgrep on every push and PR
- **Docker**: containerised execution for all browsers and API
- **CI/CD**: 8 GitHub Actions workflows, plus a Platypus-only Lighthouse pipeline on the Bitbucket mirror

---

## Project Structure

```
playwright-typescript/
├── src/
│   ├── api/                          # API testing infrastructure
│   │   ├── ApiTest.ts                # apiTest fixtures (base for every API spec)
│   │   ├── ApiClient.ts              # Raw HTTP client + static token store
│   │   ├── ApiClientExt.ts           # *WithWrapper methods → ApiResponseWrapper
│   │   ├── ApiResponse.ts            # ApiResponseWrapper assertion chain (REST)
│   │   ├── GraphQLClient.ts          # Queries/mutations, introspection, batching
│   │   ├── GraphQLResponse.ts        # GraphQLResponseWrapper assertion chain
│   │   ├── config/environment.ts     # API environment loader
│   │   └── services/                 # Service clients, models live alongside
│   │       ├── dummyjson/
│   │       ├── restful-booker/
│   │       └── restful-device/
│   │
│   ├── pages/
│   │   ├── base-page.ts              # BasePage, owns 11 helper instances
│   │   ├── ecommerce/                # 13 page objects (one class backs all 8 storefronts)
│   │   │   ├── home-page.ts          nav-page.ts          search-page.ts
│   │   │   ├── plp-page.ts           pdp-page.ts          cart-overlay-page.ts
│   │   │   ├── account-modal.ts      checkout-page.ts     error-page.ts
│   │   │   ├── track-order-page.ts   help-support-page.ts wishlist-page.ts
│   │   │   └── my-details-page.ts
│   │   └── helpers/                  # element, wait, style, frame, file, storage, network,
│   │                                 # table, tab, dom-scan, overlay, percy, console
│   │
│   ├── config/
│   │   ├── base-test.ts              # Extended test with all UI fixtures
│   │   ├── environment.ts            # UI environment loader (.env.{NODE_ENV})
│   │   ├── global-setup.ts
│   │   └── global-teardown.ts
│   │
│   ├── constants/timeouts.ts         # CI-aware TIMEOUTS constants
│   │
│   ├── data/                         # Typed test data modules
│   │   ├── ecommerce/                # storefronts, test accounts, promo codes, payments, reviews...
│   │   ├── api/                      # One file per GRA domain + sites.ts brand registry
│   │   │   ├── gra-graphql-operations.ts  # Operations shared by 2+ specs
│   │   │   └── schemas/              # Zod response schemas
│   │   └── faker.ts
│   │
│   └── utils/
│       ├── test-logger.ts            # createTestLogger → step/action/verify/error
│       ├── soft-assert-helper.ts
│       ├── redact.ts                 # Denylist redaction for logs and attachments
│       └── verbose-log-buffer.ts     # Buffer-then-flush-on-failure API logs
│
├── tests/
│   ├── ecommerce/
│   │   ├── smoke/                    # 13 specs: homepage, navigation, search, PLP, PDP, cart,
│   │   │                             # auth, error handling, localization, reviews, ratings,
│   │   │                             # utilities, checkout address prefill
│   │   ├── regression/               # checkout, credit card, PayPal, search
│   │   ├── integration/              # add-to-cart
│   │   └── accessibility/            # axe-core smoke
│   ├── api/
│   │   ├── gra-test.ts               # graTest fixture (apiTest + site + siteState)
│   │   ├── shared-state.ts           # Per-brand token/cart/address state
│   │   ├── api-test-helpers.ts       # signInAndStoreToken, cart/checkout helpers
│   │   ├── gra-*.spec.ts             # 16 GRA GraphQL specs
│   │   ├── security-posture.spec.ts  # Security-patch pack only (not in the daily suite)
│   │   ├── dummyjson-*.spec.ts       # DummyJSON auth/products/carts/users
│   │   ├── restful-booker.spec.ts
│   │   └── objects-crud.spec.ts
│   └── manual/                       # Gitignored manual-assist specs (never in CI)
│
├── scripts/
│   ├── dom-inspector.mjs             # Ranked locator candidates for a live page
│   ├── generate-lhci-index.js        # Lighthouse dashboard landing page
│   ├── fetch-newrelic-inp.js         # New Relic INP data for the dashboard
│   ├── bulk-ingest-jira.mjs          # Bulk-ingest GRA Jira Stories + Epics → vault
│   ├── sync-vault-to-lightrag.mjs    # Sync vault notes to LightRAG
│   ├── eval-lightrag.mjs             # LightRAG retrieval eval
│   └── init-memory-from-vault.mjs    # Bootstrap Claude Code memory (new machine)
│
├── .claude/                          # Agents, slash commands, skills for Claude Code
├── memory-vault/                     # Obsidian vault, authoritative project memory
├── Guideline/                        # QA guides, GRA-3859 traceability report, Xray workbooks
├── docs/                             # Architecture, research and study notes
├── postman/                          # PLA GraphQL Postman collection
│
├── playwright.config.ts              # UI config (chromium + firefox)
├── api.config.ts                     # API config (8 GRA projects + misc-api)
├── security-patch.config.ts          # Security-patch regression pack
├── manual.config.ts                  # Manual-assist specs (headed, paused)
├── lighthouserc.js / lighthouserc.mobile.js
├── bitbucket-pipelines.yml           # Platypus-only Lighthouse + Teams + Firebase
├── docker-compose.yml / Dockerfile
├── package.json
└── tsconfig.json
```

---

## Setup

### Prerequisites

- Node.js 22 (matches CI)
- Git

### Installation

```bash
npm install
npx playwright install

# Or install browsers with system dependencies (Linux/CI)
npm run install:browsers:deps
```

### Environment files

```bash
# Copy the template and fill in real values (all .env.* files are gitignored)
cp .env.example .env.testing
```

Set `NODE_ENV` to pick the file: `testing` loads `.env.testing`, `staging` loads `.env.staging`, and so on.

Key variables:

```bash
API_BASE_URL=                 # REST API base URL
GRAPHQL_BASE_URL=             # GRA GraphQL host
GRAPHQL_ENDPOINT=/graphql
GRA_TEST_PASSWORD=            # GRA staging test-account password
PAYPAL_SANDBOX_PASSWORD=
PERCY_TOKEN=                  # Visual regression only; snapshots skip when unset

# Optional overrides (defaults live in src/config/environment.ts)
HEADLESS=true
WORKERS=50%
TRACE_MODE=on-first-retry
SCREENSHOT_MODE=only-on-failure
VIDEO_MODE=retain-on-failure
VERBOSE_LOGS=true             # false/0 disables buffered API failure logs
```

In CI these come from GitHub Environment secrets and variables.

---

## Running Tests

### UI Tests

```bash
npm test                         # Headless, chromium + firefox, 50% workers
npm run test:headed              # Visible browser
npm run test:debug               # Playwright inspector
npm run test:ui                  # Interactive UI mode
npm run test:simple              # Chromium only, 1 worker
npm run test:serial              # 1 worker (flaky investigation)

npm run test:parallel            # 50% workers
npm run test:parallel:max        # 100% workers
npm run test:parallel:all        # chromium + firefox + webkit

npm run test:testing             # Against the testing environment
npm run test:staging
npm run test:production

npx playwright test tests/ecommerce/smoke/homepage-smoke.spec.ts
npx playwright test --grep "E2E-HOME-001"
npx playwright test --grep "@smoke"
```

In CI, Firefox skips every `tests/ecommerce/**` suite; those run on Chromium only. For headed local runs of the ecommerce suites, 2 workers is the most stable setting.

### API Tests

```bash
npm run test:api                 # Everything: 8 GRA projects + misc-api
npm run test:api:gra             # GRA projects only (pla/skx/drm/van × au/nz)
npm run test:api:misc            # restful-booker, objects-crud, dummyjson
npm run test:api:testing         # Against the testing environment
npm run test:api:serial          # 1 worker
npm run test:api:debug
npm run test:api:ui

npx playwright test --config=api.config.ts --project=pla-au   # One brand
```

### Security-Patch Regression Pack

```bash
npx playwright test --config=security-patch.config.ts
```

Runs `security-posture.spec.ts` once per GRA brand+region. It is deliberately not named `gra-*.spec.ts`, so it never joins the daily API suite.

### Manual-Assist Specs

```bash
npx playwright test --config=manual.config.ts tests/manual/<file>.spec.ts
```

One-off, headed specs that pause for a tester. They are gitignored and never run in CI. Scaffold one with `/new-manual-test GRA-XXXX` in Claude Code; the rules are in `tests/manual/CLAUDE.md`.

### Visual Regression (Percy)

```bash
npm run test:percy               # Full run against testing env
npm run test:percy:staging
npm run test:percy:smoke         # Ecommerce smoke only
```

### Performance (Lighthouse CI)

```bash
npm run lhci:run                 # Collect + upload + assert (desktop)
npm run lhci:run:mobile          # Mobile profile
npm run lhci:collect / lhci:assert / lhci:upload
npm run lhci:inp                 # Fetch New Relic INP (needs NEW_RELIC_API_KEY)
npm run lhci:index               # Build the dashboard landing page
```

All Lighthouse assertions are warn-only. Never compare performance scores from the GitHub (VM) and Bitbucket (container) pipelines.

### Reports

```bash
npm run report                   # HTML report
npm run report:open              # HTML report on port 9323
npm run report:api               # API report on port 9324
npm run report:monocart          # Monocart grid (UI)
npm run report:monocart:api      # Monocart grid (API)
```

### Docker

```bash
npm run docker:build
npm run docker:test              # All services
npm run docker:test:chromium     # Or :firefox / :webkit / :api
npm run docker:test:parallel     # All browsers in parallel
npm run docker:dev               # Dev container (docker:dev:shell, docker:dev:stop)
npm run docker:clean
```

### Utilities

```bash
npm run lint                     # TypeScript type check (no emit)
npm run audit:ci                 # npm audit, critical and above
npm run clean                    # Remove test output and report dirs
npm run clean:install            # Clean + npm ci + install browsers
npm run codegen                  # Playwright recorder
npm run sync:vault               # Sync memory-vault notes → LightRAG
npm run eval:lightrag            # LightRAG retrieval eval (:recall, :offline)
```

### Knowledge Base: Jira Ingestion

Bulk-ingest GRA Jira Stories and Epics into the memory vault so requirements can be searched through LightRAG inside Claude Code.

**Step 1: Create a Jira API token** at `https://id.atlassian.com/manage-profile/security/api-tokens`.

**Step 2: Export credentials and run**

```powershell
$env:JIRA_EMAIL = "your-email@accentgroup.com.au"
$env:JIRA_API_TOKEN = "your-api-token"

npm run ingest:jira:probe        # Preview 5 issues, no writes (connectivity check)
npm run ingest:jira:dry          # Preview every matching issue, no writes
npm run ingest:jira              # Write new issues, skip existing
npm run ingest:jira:force        # Overwrite existing notes
```

**Step 3: Sync to LightRAG**

```bash
npm run sync:vault
```

Each issue is written to `memory-vault/20-memory/project/jira/jira-GRA-NNN.md` with frontmatter (key, status, priority, assignee, labels) and the full description, including Acceptance Criteria. Re-run `npm run ingest:jira` any time to pick up new issues.

After syncing, you can ask Claude Code questions such as "What are the acceptance criteria for the PayPal checkout story?" or "Which GRA stories cover cart behaviour?".

---

## Architecture

### Page Object Model

All page classes extend `BasePage`, which owns 11 helper instances. Never call `page.locator()` or `page.click()` directly inside a page class; use the helpers:

| Property | Class | Purpose |
|---|---|---|
| `this.waits` | `WaitHelper` | Page/element/network synchronisation |
| `this.elements` | `ElementHelper` | Clicks, text input, queries, scroll, drag-drop |
| `this.style` | `StyleHelper` | Computed colour, dimensions, CSS reads |
| `this.frames` | `FrameHelper` | iframe operations |
| `this.files` | `FileHelper` | File upload / drag-and-drop |
| `this.storage` | `StorageHelper` | Cookies, localStorage, sessionStorage, clipboard |
| `this.network` | `NetworkHelper` | Route mocking, request interception, performance |
| `this.tables` | `TableHelper` | HTML table interactions |
| `this.tabs` | `TabHelper` | Window/tab switching, dialog accept/dismiss |
| `this.dom` | `DomScanHelper` | Non-throwing DOM inspection queries |
| `this.overlays` | `OverlayHelper` | Cookie banner / popup / modal dismissal |

`PercyHelper` and `ConsoleHelper` are fixtures (`percyHelper`, `consoleHelper`), not `BasePage` fields. New browser interactions go into the matching helper in `src/pages/helpers/`, not into `BasePage`.

#### Page class template

```ts
import { Page } from '@playwright/test';
import { BasePage } from '../base-page';

export class MyPage extends BasePage {
  // Locators are private readonly class fields, never inline in methods
  private readonly submitBtn = this.page.getByRole('button', { name: 'Submit' });
  private readonly submitSelector = '[data-testid="submit"]';
  private readonly titleSelector = '[data-testid="page-title"]';

  constructor(page: Page) { super(page); }

  async clickSubmit(): Promise<void> {
    await this.elements.clickElement(this.submitSelector);
  }

  async isSubmitVisible(): Promise<boolean> {
    return this.submitBtn.isVisible();
  }

  async getTitle(): Promise<string> {
    return this.elements.getText(this.titleSelector);
  }
}
```

Place it under `src/pages/ecommerce/` and register it as a fixture in `src/config/base-test.ts`. Ecommerce fixtures navigate to `about:blank` before teardown on Firefox to stop a `context.close()` hang; keep that in any new fixture.

### Fixtures (`@config/base-test`)

| Fixture | Purpose |
|---|---|
| `ecommerceHomePage`, `ecommerceNavPage`, `ecommerceSearchPage`, `ecommercePLPPage`, `ecommercePDPPage`, `ecommerceCartOverlayPage`, `ecommerceAccountModalPage`, `ecommerceErrorPage`, `ecommerceCheckoutPage`, `ecommerceTrackOrderPage`, `ecommerceHelpSupportPage`, `ecommerceWishlistPage`, `ecommerceMyDetailsPage` | Ecommerce page objects |
| `percyHelper` | Percy snapshots |
| `softAssert` | Soft assertions with logger integration |
| `consoleHelper` | Auto-fixture; attaches `console-failure-context.log` on failure |
| `makeAxeBuilder` | axe-core accessibility scanning |

### Import Rules

```ts
// UI tests: always this, never @playwright/test directly
import { test, expect, softExpect } from '@config/base-test';

// GRA API specs (and any spec run once per brand+region)
import { graTest as test, expect, softExpect } from './gra-test';

// Other API specs (dummyjson, restful-booker, objects-crud)
import { apiTest as test, expect } from '../../src/api/ApiTest';
```

### Path Aliases (tsconfig)

```
@pages/*   → src/pages/*
@tests/*   → tests/*
@utils/*   → src/utils/*
@config/*  → src/config/*
@data/*    → src/data/*
```

There is no `@constants` alias; import timeouts with `@config/../constants/timeouts`.

---

## Writing Tests

### Ecommerce UI Test

```ts
import { test } from '@config/base-test';
import { storefronts } from '@data/ecommerce/storefronts';
import { createTestLogger } from '@utils/test-logger';

test.describe('Ecommerce Feature @ecommerce @smoke', () => {
  for (const site of storefronts) {
    test(`E2E-HOME-099 - ${site.name} main content renders`, async ({ ecommerceHomePage }) => {
      const logger = createTestLogger(`${site.name} - Main content`);

      logger.step('Step 1 - Navigate');
      await ecommerceHomePage.navigate(site.url);

      logger.step('Step 2 - Assert');
      await ecommerceHomePage.assertMainContentVisible();
    });
  }
});
```

Tags go in the `test.describe()` name string: `@ecommerce`, `@smoke`, `@regression`.

### Soft Assertions

```ts
// Pattern A: bare, no logger
test('TC_01 - Multi-check', async () => {
  softExpect(title).toContain('Expected');   // continues on failure
  softExpect(count).toBe(12);
});

// Pattern B: fixture with logger integration (recommended)
test('TC_02 - Multi-check', async ({ ecommerceHomePage, softAssert }) => {
  softAssert.toBe(count, 12, 'Item count');
  await softAssert.toBeVisible(header, 'Header visible');
});
```

Use soft assertions for several independent checks. Keep hard assertions for preconditions that guard later steps, for Playwright locator assertions, and for `expect.poll()`.

### GRA GraphQL API Test

```ts
import { graTest as test, expect } from './gra-test';
import { signInAndStoreToken } from './api-test-helpers';
import { createTestLogger } from '../../src/utils/test-logger';

const GET_CUSTOMER_QUERY = `query GetCustomer { customer { email firstname } }`;

test.describe('GRA GraphQL API - Customer @api @graphql', () => {
  test.beforeAll(async ({ createGraphQLClient, site, siteState }) => {
    const logger = createTestLogger('beforeAll - sign in');
    const client = await createGraphQLClient();
    await signInAndStoreToken(client, logger, site, siteState);
  });

  test('TC_01 - Returns the signed-in customer', async ({ graphqlClient, site }) => {
    const logger = createTestLogger('TC_01 Returns the signed-in customer');

    logger.step('Step 1 - Execute query');
    const response = await graphqlClient.queryWrapped(GET_CUSTOMER_QUERY);

    logger.step('Step 2 - Assert');
    await response.assertNoErrors();
    await response.assertDataField('customer.email', site.testData.validCredentials.email);
  });
});
```

Operation strings are module-level `const`s. Move one into `src/data/api/gra-graphql-operations.ts` only when 2+ spec files use it. Always pass values through the variables argument, never by string interpolation.

GRA specs run sequentially within a file (`fullyParallel: false`) while the 8 brand projects run concurrently. Do **not** add `test.describe.configure({ mode: 'serial' })`; put setup that later tests depend on in `beforeAll`.

---

## GRA Multi-Brand API Architecture

Each `gra-*.spec.ts` file runs once per project in `api.config.ts`:

| Region | Projects |
|---|---|
| AU | `pla-au` (Platypus), `skx-au` (Skechers), `drm-au` (Dr. Martens), `van-au` (Vans) |
| NZ | `pla-nz`, `skx-nz`, `drm-nz`, `van-nz` |

Staging hosts follow `stag-{brand}-{region}.accentgra.com/graphql`. `gra-loyalty-rewards.spec.ts` runs on Platypus and Skechers AU only, and `gra-loyalty-rewards-nz.spec.ts` on Platypus and Skechers NZ only.

`gra-test.ts` reads `testInfo.project.metadata.siteCode` and resolves it to a `SiteContext` (baseURL, testData, currency, etc.) from `src/data/api/sites.ts`. Tests read brand-specific credentials and expected values from `site.testData`.

### ApiResponseWrapper chain (REST)

```ts
const response = await apiClientExt.getWithWrapper('/resource/1');
await response.assertStatus(200);
await response.assertJsonPath('id', 1);
await response.assertJsonPathContains('tags', 'active');
const value = await response.extract('data.name');
```

### GraphQLResponseWrapper chain

```ts
const response = await graphqlClient.queryWrapped(query, variables);
await response.assertNoErrors();          // always first on happy-path
await response.assertDataField('user.id', '1');
await response.assertListSize('products.items', 10);
```

### Failure-only verbose logs

Every `apiClientExt` and `graphqlClient` call buffers a redacted request/response entry. When a test fails, the buffer is flushed into an `api-verbose-failure-context.json` attachment; passing tests get nothing. Redaction (`src/utils/redact.ts`) is a denylist, so extend `SENSITIVE_KEYS` there before sending any new field that could carry a token or PII.

---

## Reporting

| Reporter | Output (UI / API) | Purpose |
|---|---|---|
| `html` | `playwright-report/` / `api-report/` | Interactive Playwright report |
| `json` | `test-results/results.json` / `api-results/results.json` | CI artifact parsing |
| `junit` | `test-results/results.xml` / `api-results/results.xml` | Test management integration |
| `list` / `line` | stdout | Console progress |
| `monocart-reporter` | `monocart-report/` / `monocart-api-report/` | Grid view, trend history, Slack summary |

Every test also gets a `test-steps.log` attachment from its logger. In CI, monocart appends a test count table to `$GITHUB_STEP_SUMMARY`.

---

## CI/CD

### GitHub Actions

| Workflow | Trigger | Purpose |
|---|---|---|
| `playwright-with-slack.yml` | Push / PR / manual | UI tests across OS matrix, GRA + misc API tests, Slack summary |
| `playwright.yml` | Manual | Legacy UI run, no notifications |
| `api-restful-tests-with-slack.yml` | Push / PR on API paths, manual | GRA + misc API tests, Slack summary |
| `api-restful-tests.yml` | Push / PR on API paths, manual | Legacy API run, no notifications |
| `percy-visual-tests.yml` | Push / PR on `src/`, `tests/`, configs | Percy visual regression |
| `lighthouse-ci.yml` | Push to main/develop, manual | Lighthouse audit of 10 storefronts, deployed to Cloudflare Pages |
| `security.yml` | Push / PR / manual | `npm audit` (high+) and Semgrep |
| `bitbucket-mirror.yml` | Push to main | Force-pushes `HEAD` to the Bitbucket mirror |

### Bitbucket

`bitbucket-pipelines.yml` runs a manual-trigger, Platypus AU/NZ-only Lighthouse audit that posts to Microsoft Teams and deploys to Firebase Hosting. GitHub Actions remains the source of truth for the full audit. See `CLAUDE.md` for its constraints (build-minute budget, mirrored config copies, Teams payload rules).

---

## Claude Code Tooling

The repo ships a Claude Code setup under `.claude/`: sub-agents, slash commands (`/new-ui-test`, `/new-api-test`, `/new-page-object`, `/new-manual-test`, `/fix-test`, `/review`, `/check-ci`, `/security-audit`, `/research`, `/implement`, `/fix-debt`, `/run-ui`, `/run-api`, `/write-tests`, `/sync-vault`, `/code-simplifier`) and project skills. `CLAUDE.md` holds the rules every agent follows.

### Xray test-case revision

The `revise-xray-test-case` skill rewrites one card of `Guideline/GRA-3859-e2e-traceability.html` into automation-ready Xray manual steps, checking every value on all 8 staging sites on desktop and mobile. Its `scripts/` folder has the per-feature site collectors, the HTML card splicer, an Excel exporter (`export-proposed-xlsx.py`, needs `openpyxl`) and `pack-kit.py`, which bundles the skill into a standalone zip under `dist/` for QA teammates who don't have this repo.

### Specialized Agents

`.claude/agents/` holds 14 sub-agents. `qa-orchestrator` is the default entry point: give it a goal and it picks the right agent, or sequence of agents, and coordinates the handoffs. Each agent can also be invoked directly when you already know which specialist a task needs.

| Agent | Purpose |
|---|---|
| `qa-orchestrator` | Single entry point for multi-step QA work. Reads the request and dispatches the right sub-agent pipeline. |
| `playwright-test-healer` | Debugs and fixes failing Playwright tests. |
| `automation-test-architect` | Converts manual test cases, requirements, or a saved test plan into Playwright TypeScript scripts. |
| `playwright-test-generator` | Records real user interactions against the live app and writes a raw spec file. |
| `playwright-test-planner` | Navigates the live app and writes a structured markdown test plan. |
| `qa-code-reviewer` | Audits test code for quality, correctness, security, and framework-convention adherence. |
| `devops-cicd-specialist` | Parses build reports and CI logs, classifies test failures into 8 categories. |
| `security-reviewer` | Scans for committed secrets, vulnerable dependencies, unsafe `page.evaluate()` calls, and workflow permission issues. |
| `technical-debt-agent` | Audits the codebase for architecture violations and pattern drift, writes `TECH_DEBT_REPORT.md`. |
| `technical-debt-fixer` | Applies targeted fixes for specific items from that report. |
| `technical-research-agent` | Researches integrations, SDK/Playwright upgrades, and architecture options. Produces a report only, no code changes. |
| `technical-implementation-agent` | Implements a technical change once its research report is approved. |
| `memory-vault-curator` | Adds cross-note wikilinks and topical tags to the Obsidian memory vault. |
| `vault-updater` | Fetches a Jira issue or Confluence page and writes a formatted vault note. |

Research never flows into implementation on its own: the user must approve the research report before `technical-implementation-agent` runs.

#### playwright-test-healer

Debugs and fixes failing Playwright tests, dev-time only, invoked either directly or as a step in a `qa-orchestrator` pipeline (typically after `devops-cicd-specialist` has classified a CI failure). It edits page objects and spec files but never commits: `git commit`, `git push`, and opening a pull request are off-limits by its own instructions, so every fix stays in the working tree for a human to review.

**Declared tools:** `Glob`, `Grep`, `Read`, `LS`, `Edit`, `MultiEdit`, `Write`, `Bash`, `advisor`, plus five `mcp__playwright-test__*` tools (`browser_verify_element_visible`, `browser_verify_text_visible`, `browser_verify_list_visible`, `browser_verify_value`, `browser_wait_for`) and five `mcp__codebase-memory-mcp__*` tools (`index_status`, `search_graph`, `trace_path`, `get_code_snippet`, `search_code`).

**Diagnostic sequence:**

1. Reads `test-results/results.json` (UI) or `api-results/results.json` (API) through a `Bash` + `node -e` one-liner instead of parsing raw stdout, pulling structured failure data (test name, error, project) for roughly 200 tokens.
2. Classifies the failure from the error message text against six categories: `SELECTOR_STALE`, `TIMEOUT`, `ASSERTION`, `NETWORK`, `AUTH`, `FLAKY`.
3. Reruns the failing spec via `Bash` (`npx playwright test <spec-file> --project=chromium`), then can attach to a CLI debug session (`playwright-cli attach tw-XXXX`) to pause at the failure point. `playwright-cli` is an external CLI invoked through `Bash`, not one of its declared MCP tools.
4. For `SELECTOR_STALE` failures, shells out to `scripts/dom-inspector.mjs` through `Bash` (`--url`/`--env`/`--storefront` plus `--description`) and reads back ranked locator candidates as JSON. This is a standalone, non-LLM scoring script, not an MCP tool. The agent's own rule: treat a candidate as safe to hoist only when its score is 0.90 or higher **and** it is `stable: true` (`count === 1`); a high score with more than one match is a strict-mode violation waiting to happen.
5. For other failure types, runs targeted `playwright-cli` commands through `Bash` (`console`, `requests`, `eval`, `generate-locator`).
6. Before falling back to `Grep`, traces the call chain with `mcp__codebase-memory-mcp__trace_path` and locates symbols with `search_graph`, `get_code_snippet`, and `search_code`.
7. Edits the page object's locator field and/or the spec file with `Edit`/`MultiEdit`, following the framework's composition-based POM rules: locators as `private readonly` class fields, the 11 `BasePage` helpers instead of direct `page.*` calls, `TIMEOUTS.*` constants instead of magic numbers, no `page.waitForTimeout()`, and `@config/base-test` as the only import source.
8. Reruns the spec via `Bash` after each fix and repeats until it passes, using the lightweight `mcp__playwright-test__browser_verify_*` tools for post-fix confirmation rather than locator discovery.

**Extra rule for shared ecommerce page objects:** a change under `src/pages/ecommerce/` affects all 8 storefronts defined in `src/data/ecommerce/storefronts.ts`, since one class backs all of them. Before reporting a fix there, the agent must produce a per-brand table (`brand | evidence checked | verdict`) built from either a `dom-inspector.mjs --storefront <slug>` run showing `count === 1` or a spec run scoped to that brand. Any brand it could not verify is named as `unverified`, never left out or claimed as covered.

**Reporting contract for selector changes:** every selector fix must state the old selector, the new one, the DOM evidence for why the old one broke (an actual cause, such as a removed attribute or renamed class, not just "it didn't match"), and the `dom-inspector.mjs` score/stability for the replacement.

---

## Test Naming Conventions

| Suite | Pattern | Example |
|---|---|---|
| API (dummyjson, GRA) | `TC_XX - Description` | `TC_01 - User can log in with valid credentials` |
| Ecommerce UI | `E2E-{DOMAIN}-{NNN}-{site}` | `E2E-CART-001-pla-au` |
| Older GRA specs | `GRA_OperationName - description` | `GRA_GetItemCount - ...` |

Do not rename existing tests; renaming breaks CI tag filtering and monocart trend history.

---

## Contributing

- Extend `BasePage` and use its helpers; never call `this.page.*` actions directly in page classes
- Declare all locators as `private readonly` class fields, never inline in method bodies
- Prefer `getByRole` / `getByLabel` / `getByText`; hierarchical structural CSS selectors are banned
- Never import from `@playwright/test` in test files: use `@config/base-test` (UI), `./gra-test` (GRA API) or `../../src/api/ApiTest` (other API)
- Use `TIMEOUTS` constants from `src/constants/timeouts.ts`, never magic numbers
- Never hardcode test data; use typed modules with named interfaces in `src/data/`
- Run `npm run lint` before pushing

---

## Author

Hoang Pham, Senior Quality Engineer  
hoanglk12@gmail.com
