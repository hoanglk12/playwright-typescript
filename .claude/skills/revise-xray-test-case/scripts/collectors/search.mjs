// TEST-886 collector: types the site's search term into the header search box, records the
// suggestion list, submits with Enter and then with the search icon, and looks for every place
// the site says a product is in stock (results filters, product cards, the product page).
const TERMS = { platypus: 'Nike', skechers: 'Go Walk', vans: 'Old Skool', drmartens: '1460' };
const BOX = /find products|what are you looking for/i;
// Scoped to the header search: other homepage blocks reuse the suggestion class.
const SUGGESTION = 'div.search a.product-suggestion';
const STOCK = /\bstock\b|availab/i;
const FILTER_OPENER = /^\s*filter\s*&\s*sort/i;

const text = (s) => (s || '').replace(/\s+/g, ' ').trim();
const lines = (s) => (s || '').split('\n').map(text).filter(Boolean);

const waitFor = async (page, fn, ms) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn().catch(() => false)) return true;
    await page.waitForTimeout(500);
  }
  return false;
};

const searchBox = (page) => page.getByPlaceholder(BOX).filter({ visible: true }).first();

async function home({ page, site, dismissPopups }) {
  await page.goto(site.url, { waitUntil: 'commit', timeout: 90000 });
  await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 });
  await page.waitForTimeout(3000);
  await dismissPopups();
}

// Short visible texts that mention stock, with what kind of element holds them.
const stockTexts = (page) =>
  page.evaluate((src) => {
    const re = new RegExp(src, 'i');
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.children.length > 2) continue;
      const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
      if (!t || t.length > 80 || !re.test(t)) continue;
      const r = el.getBoundingClientRect();
      const input = el.querySelector('input') || el.closest('label')?.querySelector('input');
      out.push({ text: t, tag: el.tagName.toLowerCase(), shown: r.width > 0 && r.height > 0, input: input?.type ?? null, inCard: !!el.closest('[data-product-id]') });
    }
    const seen = new Set();
    return out.filter((o) => !seen.has(o.text + o.tag) && seen.add(o.text + o.tag)).slice(0, 25);
  }, STOCK.source);

const countLine = (page) =>
  page.evaluate(() => {
    for (const p of document.querySelectorAll('p, span, div')) {
      if (p.children.length) continue;
      const m = (p.textContent || '').trim().match(/^(\d+)\s+(products?|results?|items?)$/i);
      if (m) return { n: Number(m[1]), shown: p.innerText.trim() };
    }
    return null;
  });

async function results(page) {
  await page.locator('[data-product-id]').first().waitFor({ state: 'attached', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);
  return {
    url: new URL(page.url()).pathname + new URL(page.url()).search,
    title: await page.title(),
    h1: (await page.locator('h1:visible').allInnerTexts()).map(text),
    heading: (await page.getByText(/^\s*search results for/i).filter({ visible: true }).allInnerTexts()).map(text).slice(0, 2),
    breadcrumb: text(await page.getByText(/^\s*search results\s*$/i).filter({ visible: true }).first().innerText().catch(() => '')),
    count: await countLine(page),
    cards: await page.locator('[data-product-id]').count(),
    boxValue: await searchBox(page).inputValue().catch(() => null),
  };
}

export default async function collect(ctx) {
  const { page, site, viewport, shot, dismissPopups } = ctx;
  const brand = site.id.replace(/-(au|nz)$/, '');
  const term = TERMS[brand];
  const data = { term };

  // The box, and what opens when it is clicked before typing.
  const box = searchBox(page);
  data.box = {
    found: (await box.count()) > 0,
    placeholder: await box.getAttribute('placeholder').catch(() => null),
    role: await box.evaluate((e) => `${e.tagName.toLowerCase()} type=${e.type} role=${e.getAttribute('role') ?? ''} aria=${e.getAttribute('aria-label') ?? ''}`).catch(() => null),
  };
  if (!data.box.found) {
    await shot('no-box');
    return data;
  }
  await box.click();
  await page.waitForTimeout(2500);
  data.onFocus = {
    suggestions: await page.locator(SUGGESTION).count(),
    text: lines(await page.locator('div.search').first().innerText().catch(() => '')).slice(0, 20),
  };
  await shot('focus');

  // Suggestions while typing.
  await box.fill(term);
  const started = Date.now();
  data.suggestionsShown = await waitFor(page, async () => (await page.locator(`${SUGGESTION}:visible`).count()) > 0, 30000);
  data.suggestionMs = Date.now() - started;
  await page.waitForTimeout(1500);
  const sugg = page.locator(`${SUGGESTION}:visible`);
  data.suggestions = {
    count: await sugg.count(),
    first: (await sugg.allInnerTexts()).slice(0, 3).map(text),
    hrefs: (await sugg.evaluateAll((els) => els.slice(0, 3).map((a) => new URL(a.href).pathname))),
    dropdown: lines(await page.locator('div.search').first().innerText().catch(() => '')).slice(0, 40),
    seeAll: (await page.getByText(/^\s*see all results\s*$/i).filter({ visible: true }).allInnerTexts()).map(text),
  };
  await shot('suggestions');

  // Enter submits the search.
  const before = page.url();
  await box.press('Enter');
  data.enterNavigated = await page.waitForURL((u) => u.href !== before, { timeout: 30000 }).then(() => true).catch(() => false);
  data.enter = await results(page);
  await shot('results-enter');

  // Where the results page mentions stock. On phones the filters are behind "Filter & Sort".
  data.stockOnResults = await stockTexts(page);
  if (viewport === 'mobile') {
    const opener = page.getByText(FILTER_OPENER).filter({ visible: true }).first();
    if (await opener.count()) {
      await opener.click({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);
      data.stockInFilterPanel = await stockTexts(page);
      await shot('filter-panel');
      await page.keyboard.press('Escape');
    }
  }
  data.filterGroups = await page.evaluate(() =>
    [...document.querySelectorAll('input[type=checkbox], input[type=radio]')]
      .map((i) => (i.labels?.[0]?.innerText || '').replace(/\s+/g, ' ').trim())
      .filter((t) => /stock|availab|deliver|collect|store/i.test(t))
      .slice(0, 10),
  );

  // The first result's product page.
  try {
    // Cards on phones don't always wrap their image in a link, so take the first product link anywhere in a card.
    const href = await page.evaluate(() => document.querySelector('[data-product-id] a[href*=".html"]')?.getAttribute('href'));
    await page.goto(new URL(href, site.url).href, { waitUntil: 'commit', timeout: 90000 });
    // Product pages carry a hidden twin h1, so wait for the sizes rather than a visible heading.
    await page.locator('button.available').first().waitFor({ state: 'attached', timeout: 60000 });
    await page.waitForTimeout(3000);
    await dismissPopups();
    data.pdp = { path: new URL(page.url()).pathname, h1: (await page.locator('h1:visible').allInnerTexts()).map(text) };
    data.stockOnPdp = await stockTexts(page);
    await shot('pdp');
    // Stock wording may only appear once a size is picked. In-stock sizes carry the "available" class.
    const size = page.locator('button.available:visible').first();
    data.sizePicked = (await size.count()) ? text(await size.innerText()) : null;
    if (data.sizePicked) {
      await size.click({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(2000);
      data.stockAfterSize = await stockTexts(page);
      data.findInStore = await page.getByRole('button', { name: /find in store/i }).filter({ visible: true }).first().isEnabled().catch(() => null);
      await shot('pdp-size');
    }
  } catch (e) {
    data.pdpError = e.message.split('\n')[0];
  }

  // The search icon submits the search too.
  try {
    await home(ctx);
    const box2 = searchBox(page);
    await box2.click();
    await box2.fill(term);
    await page.waitForTimeout(1500);
    // The magnifier inside the box, the same element the E2E-SRCH-006 test clicks.
    const icon = page.locator('div.search svg.icon').filter({ visible: true }).first();
    data.iconFound = await icon.count();
    data.iconBox = await icon.boundingBox().catch(() => null);
    data.iconInButton = await icon.evaluate((e) => !!e.closest('button, a, [role=button]')).catch(() => null);
    const before2 = page.url();
    await icon.click({ timeout: 10000 });
    data.iconNavigated = await page.waitForURL((u) => u.href !== before2, { timeout: 30000 }).then(() => true).catch(() => false);
    data.icon = await results(page);
    await shot('results-icon');
  } catch (e) {
    data.iconError = e.message.split('\n')[0];
    await shot('icon-error');
  }
  return data;
}
