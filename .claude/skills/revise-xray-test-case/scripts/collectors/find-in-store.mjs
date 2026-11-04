// TEST-891 collector: from a men's PDP, pick a size whose Find in Store button is enabled, search stores
// near the market's CBD postcode, then search again with "use Current location" and the browser placed
// in the same CBD. Records the panel, each store result and any paging control.
import { closePopups, text } from './forgot-password.mjs';

const MEN_LISTING = { platypus: '/shop/mens', vans: '/shop/mens', skechers: '/shop/men', drmartens: '/shop/men' };
const MARKET = {
  au: { postcode: '3000', location: { latitude: -37.8136, longitude: 144.9631 } },
  nz: { postcode: '1010', location: { latitude: -36.8485, longitude: 174.7633 } },
};
const MAX_PRODUCTS = 8;
const MAX_SIZES = 6;
// Result titles end with the distance, e.g. "Platypus Shoes Swanston St(0 km)".
const STORE_TITLE = /\(\d+(\.\d+)? km\)$/;
const FIND_IN_STORE = /find in store/i;

const findButton = (page) => page.getByRole('button', { name: FIND_IN_STORE }).filter({ visible: true }).first();
const findSubmit = (page) => panelRoot(page).getByRole('button', { name: /^\s*find\s*$/i }).first();
const postcodeBox = (page) => page.locator('input[name="code"]').filter({ visible: true }).first();

async function load(ctx, url) {
  const { page } = ctx;
  await page.goto(url, { waitUntil: 'commit', timeout: 90000 });
  await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 });
  await page.waitForTimeout(3000);
  await closePopups(ctx);
}

// Walks the men's listing until a product has a size whose Find in Store button is enabled.
async function pickProduct(ctx) {
  const { page, site } = ctx;
  await load(ctx, new URL(MEN_LISTING[site.id.split('-')[0]], site.url).href);
  const links = await page.evaluate(() => [
    ...new Set([...document.querySelectorAll('main a[href$=".html"]')].filter((a) => a.getBoundingClientRect().width > 0).map((a) => a.href)),
  ]);
  const tried = [];
  for (const href of links.slice(0, MAX_PRODUCTS)) {
    await load(ctx, href);
    const sizes = page.locator('button.available:visible');
    if (!(await sizes.first().waitFor({ state: 'visible', timeout: 20000 }).then(() => true).catch(() => false))) {
      tried.push(`${new URL(href).pathname}: no size`);
      continue;
    }
    const n = Math.min(await sizes.count(), MAX_SIZES);
    for (let i = 0; i < n; i++) {
      await sizes.nth(i).click({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);
      if (await findButton(page).isEnabled().catch(() => false)) {
        return { path: new URL(page.url()).pathname, size: text(await sizes.nth(i).innerText()), tried };
      }
    }
    tried.push(`${new URL(href).pathname}: Find in Store disabled for ${n} sizes`);
  }
  throw new Error(`no product with an enabled Find in Store: ${tried.join('; ')}`);
}

// The open panel: the innermost element holding both the postcode box and the "... in store" heading.
const panelRoot = (page) =>
  page.locator('aside, section, div').filter({ has: page.locator('input[name="code"]:visible') }).filter({ hasText: /in store/i }).last();

const panelState = (page) =>
  panelRoot(page).evaluate((root) => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left < innerWidth && r.right > 0; };
    const t = (el) => (el.innerText || el.value || '').replace(/\s+/g, ' ').trim();
    return {
      texts: [...root.querySelectorAll('h1,h2,h3,h4,p,span,label,div,a,button,li,strong,small')]
        .filter((el) => vis(el) && !el.children.length).map(t).filter((s) => s && s.length < 160).slice(0, 120),
      inputs: [...root.querySelectorAll('input')].filter(vis).map((i) => ({ name: i.name, placeholder: i.placeholder, label: (i.labels?.[0]?.innerText || '').trim(), value: i.value })),
      buttons: [...root.querySelectorAll('button')].filter(vis).map(t).filter(Boolean),
    };
  });

// Each result: the distance "(0 km)" is its own element, so its parent is the title "<name> (<distance> km)".
// The block is the widest ancestor that still holds only that one distance.
const results = (page) =>
  page.evaluate(() => {
    const t = (el) => (el.innerText || '').replace(/\s+/g, ' ').trim();
    const isDistance = (el) => !el.children.length && /^\(\d+(\.\d+)? km\)$/.test(t(el)) && el.getBoundingClientRect().width > 0;
    const distances = [...document.querySelectorAll('span,small,em,div,p')].filter(isDistance);
    return distances.map((d) => {
      let block = d.parentElement;
      while (block.parentElement && [...block.parentElement.querySelectorAll('*')].filter(isDistance).length === 1) block = block.parentElement;
      return {
        title: t(d.parentElement),
        lines: [...block.querySelectorAll('*')].filter((el) => !el.children.length && el.getBoundingClientRect().width > 0).map(t).filter(Boolean).slice(0, 25),
      };
    });
  });

async function search(ctx, click, shotName) {
  const { page, shot } = ctx;
  const titles = page.getByText(/^\(\d+(\.\d+)? km\)$/);
  const before = await titles.count();
  const res = page.waitForResponse((r) => /operationName=findInStore/.test(r.url()), { timeout: 45000 }).catch(() => null);
  await click();
  const response = await res;
  let variables = null;
  if (response) variables = JSON.parse(new URL(response.url()).searchParams.get('variables') || '{}');
  await titles.first().waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await shot(shotName);
  const stores = await results(page);
  return {
    status: response?.status() ?? null,
    variables,
    hadResultsBefore: before,
    stores,
    openClosed: (await panelState(page).catch(() => ({ texts: [] }))).texts.filter((s) => /\b(open now|closed now|opens|closes|open today|closed today|open until)\b/i.test(s)),
    empty: (await panelState(page).catch(() => ({ texts: [] }))).texts.filter((s) => /no store|not currently available|could not|unable|error/i.test(s)),
    paging: (await panelState(page).catch(() => ({ buttons: [] }))).buttons.filter((b) => /more|next|load|show/i.test(b)),
  };
}

export default async function collect(ctx) {
  const { page, site, shot } = ctx;
  const market = MARKET[site.id.endsWith('-nz') ? 'nz' : 'au'];
  const data = {};
  const stage = async (name, fn) => {
    try {
      data[name] = await fn();
    } catch (e) {
      data[name] = { error: e.message.split('\n')[0] };
      await shot(`${name}-error`);
      throw e;
    }
  };

  try {
    await stage('product', () => pickProduct(ctx));

    await stage('panel', async () => {
      await findButton(page).click({ timeout: 10000 });
      await postcodeBox(page).waitFor({ state: 'visible', timeout: 20000 });
      await page.waitForTimeout(1500);
      await shot('panel');
      return { buttonLabel: data.product && text(await page.getByRole('button', { name: FIND_IN_STORE }).filter({ visible: true }).first().innerText().catch(() => '')), ...(await panelState(page)) };
    });

    // Location first, on a freshly opened panel, so no earlier search or LOAD MORE can affect it.
    await stage('location', async () => {
      await page.context().grantPermissions(['geolocation'], { origin: new URL(site.url).origin });
      await page.context().setGeolocation(market.location);
      const button = panelRoot(page).getByRole('button', { name: /current location/i }).first();
      const label = text(await button.innerText().catch(() => ''));
      return { label, ...(await search(ctx, () => button.click({ timeout: 10000 }), 'location-results')) };
    });

    await stage('postcode', async () => {
      await postcodeBox(page).fill(market.postcode);
      const out = await search(ctx, () => findSubmit(page).click({ timeout: 10000 }), 'postcode-results');
      out.panelTexts = (await panelState(page)).texts;
      return out;
    });

    await stage('loadMore', async () => {
      const more = panelRoot(page).getByRole('button', { name: /load more/i }).first();
      if (!(await more.isVisible().catch(() => false))) return { shown: false };
      return { shown: true, label: text(await more.innerText()), ...(await search(ctx, () => more.click({ timeout: 10000 }), 'load-more')) };
    });

    // A new FIND after LOAD MORE: does it start again from the nearest stores?
    await stage('searchAgain', () => search(ctx, () => findSubmit(page).click({ timeout: 10000 }), 'search-again'));
  } catch {
    // The failing stage already recorded its error and a screenshot.
  }
  return data;
}
