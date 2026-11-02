// TEST-874 collector: the search box hint and an empty search on the homepage, then the search
// results page and its women's filter (the count changes to the option's number).
// Platypus NZ sends "Nike" to its brand page, and "Go Walk" finds only 2 or 3 Skechers products.
const TERMS = { platypus: 'Court Vision', skechers: 'Uno', vans: 'Old Skool', drmartens: '1460' };
const BOX = /find products|what are you looking for/i;
const FILTER_OPENER = /^\s*filter\s*&\s*sort/i;
const SEE_RESULTS = /^\s*see results/i;

const text = (s) => (s || '').replace(/\s+/g, ' ').trim();
const searchBox = (page) => page.getByPlaceholder(BOX).filter({ visible: true }).first();

async function closePopups({ page, dismissPopups }) {
  await dismissPopups();
  // Vans AU's "Join The Crew" dialog only closes from its own button.
  await page.getByRole('dialog', { name: /join the crew|10% off/i }).getByRole('button', { name: 'Close popup' }).click({ timeout: 2000 }).catch(() => {});
}

async function home(ctx) {
  const { page, site } = ctx;
  await page.goto(site.url, { waitUntil: 'commit', timeout: 90000 });
  await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 });
  await page.waitForTimeout(3000);
  await closePopups(ctx);
}

const countLine = (page) =>
  page.evaluate(() => {
    for (const p of document.querySelectorAll('p, span, div')) {
      if (p.children.length) continue;
      const m = (p.textContent || '').trim().match(/^(\d+)\s+products?$/i);
      if (m && p.getBoundingClientRect().width > 0) return { n: Number(m[1]), shown: p.innerText.trim() };
    }
    return null;
  });

async function waitForCount(page, test, ms = 25000) {
  const end = Date.now() + ms;
  let last = null;
  while (Date.now() < end) {
    last = await countLine(page);
    if (last && test(last.n)) return last;
    await page.waitForTimeout(500);
  }
  return last;
}

async function openResults(ctx, term) {
  const { page } = ctx;
  await home(ctx);
  const box = searchBox(page);
  await box.click({ timeout: 15000 });
  await box.fill(term);
  const before = page.url();
  await box.press('Enter');
  await page.waitForURL((u) => u.href !== before, { timeout: 30000 }).catch(() => {});
  await page.locator('[data-product-id]').first().waitFor({ state: 'attached', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await closePopups(ctx);
  return { landed: new URL(page.url()).pathname + new URL(page.url()).search, count: await waitForCount(page, (n) => n > 0, 15000) };
}

// On phones the filters and Sort By sit in the "Filter & Sort" panel.
async function openPanel(ctx) {
  const { page } = ctx;
  if (ctx.viewport !== 'mobile') return null;
  const opener = page.getByText(FILTER_OPENER).filter({ visible: true }).first();
  const label = (await opener.count()) ? text(await opener.innerText()) : null;
  await opener.click({ timeout: 10000 }).catch(async () => {
    await closePopups(ctx);
    await opener.click({ timeout: 10000 });
  });
  await page.waitForTimeout(1500);
  return label;
}

async function closePanel(ctx, out) {
  const { page } = ctx;
  if (ctx.viewport !== 'mobile') return;
  const see = page.getByText(SEE_RESULTS).filter({ visible: true }).first();
  out.seeResults = (await see.count()) ? text(await see.innerText()) : null;
  if (out.seeResults) await see.click({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(2000);
}

export default async function collect(ctx) {
  const { page, site, viewport, shot } = ctx;
  const brand = site.id.replace(/-(au|nz)$/, '');
  const data = {};

  // Hint text and an empty search, from the homepage the probe already loaded.
  await closePopups(ctx);
  const box = searchBox(page);
  data.placeholder = await box.getAttribute('placeholder').catch(() => null);
  const urlBefore = page.url();
  await box.click({ timeout: 15000 });
  await box.fill('');
  await box.press('Enter');
  await page.waitForTimeout(4000);
  data.emptyEnterSameUrl = page.url() === urlBefore;
  await page.locator('div.search svg.icon').filter({ visible: true }).first().click({ timeout: 10000 }).catch((e) => (data.emptyIconError = e.message.split('\n')[0]));
  await page.waitForTimeout(4000);
  data.emptyIconSameUrl = page.url() === urlBefore;
  await shot('empty');

  data.term = TERMS[brand];
  data.results = await openResults(ctx, data.term);
  data.results.title = await page.title();
  data.results.heading = (await page.getByText(/^\s*search results for/i).filter({ visible: true }).allInnerTexts()).map(text).slice(0, 1);
  await shot('results');

  // Women's filter.
  try {
    await openResults(ctx, data.term);
    const f = { before: await countLine(page) };
    f.opener = await openPanel(ctx);
    const option = page.getByRole('checkbox', { name: /^(womens?|women's)\b/i }).first();
    f.found = (await option.count()) > 0;
    if (f.found) {
      f.label = text(await option.evaluate((i) => i.labels?.[0]?.innerText || ''));
      const label = option.locator('xpath=ancestor::label[1]');
      const target = (await label.count()) ? label : option;
      if (!(await target.isVisible())) {
        f.groupWasCollapsed = true;
        f.groupHeading = await option.evaluate((i) => {
          let n = i;
          for (let k = 0; k < 9 && n; k++) {
            n = n.parentElement;
            const h = n?.firstElementChild;
            if (h && !h.querySelector('input') && (h.textContent || '').trim().length < 30) return (h.textContent || '').replace(/\s+/g, ' ').trim();
          }
          return null;
        });
        if (f.groupHeading) await page.getByText(f.groupHeading, { exact: true }).filter({ visible: true }).first().click({ timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(800);
      }
      await target.scrollIntoViewIfNeeded().catch(() => {});
      f.clicked = await target.click({ timeout: 10000 }).then(() => true).catch(() => false);
      if (!f.clicked) await option.evaluate((el) => el.click());
      await page.waitForTimeout(2000);
      await closePanel(ctx, f);
      const expected = Number((f.label.match(/(\d+)$/) || [])[1]);
      f.after = await waitForCount(page, (n) => n === expected);
      f.matchesOption = f.after?.n === expected;
      f.url = new URL(page.url()).pathname + new URL(page.url()).search;
      f.tag = (await page.getByText(/^×\s*/).filter({ visible: true }).allInnerTexts()).map(text).slice(0, 3);
      f.openerAfter = viewport === 'mobile' ? await page.getByText(FILTER_OPENER).filter({ visible: true }).first().innerText().then(text).catch(() => null) : undefined;
    }
    data.filter = f;
    await shot('filtered');
  } catch (e) {
    data.filterError = e.message.split('\n')[0];
    await shot('filter-error');
  }

  return data;
}
