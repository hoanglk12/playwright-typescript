// TEST-890 collector: a Click & Collect order for a size a nearby store holds. Looks up (read-only GraphQL,
// the PDP Find in Store query) the first in-stock size that a store within 50 km of the market's CBD postcode
// holds, adds it from its product page, checks out (guest with a reserved example.com address, or signed in
// with WISHLIST_USER=signed-in), chooses Click & Collect, searches the CBD postcode, picks the first store,
// fills the collection contact details with test values and continues to the payment step.
// The collector never touches the payment step. With CC_PAY=manual (and HEADED=1) it waits up to 20 minutes
// for the tester to pay and place the order themselves, then reads the confirmation page.
import { appendFileSync } from 'node:fs';
import { handlePopups, load, startAs } from './wishlist-add.mjs';
import { bagSays, miniCart, waitFor } from './plp-quick-add.mjs';

const MANUAL_PAY = process.env.CC_PAY === 'manual';
const GUEST_EMAIL = 'qa-automation@example.com';
const CBD = { au: '3000', nz: '1010' };
const CONTACT = { firstName: 'Test', lastName: 'Collector', au: '0412345678', nz: '0211234567' };
// The accent suite's sizedFootwear search terms (brands/*.ts).
const SEARCH_TERM = { platypus: 'dr martens 1461', skechers: 'slip-ins', vans: 'old skool', drmartens: '1461' };
const MAX_PRODUCTS = 12;
const CC_RE = /click & collect/i;
const SIZE = 'button.available';
const ROW_RE = /^\d+ of \d+ products? available$/;

const text = (s) => (s || '').replace(/\s+/g, ' ').trim();
const buyButton = (page) => page.getByRole('button', { name: 'Justify' }).filter({ hasText: /add to cart/i }).filter({ visible: true }).last();
const continueButton = (page) => page.getByRole('button', { name: 'CONTINUE TO PAYMENT' }).filter({ visible: true }).first();
const placeOrder = (page) => page.getByRole('button', { name: 'PLACE ORDER' }).filter({ visible: true }).first();

const SEARCH = `query S($search: String!, $pageSize: Int!) { products(search: $search, pageSize: $pageSize) { items { sku name url_key url_suffix stock_status ... on ConfigurableProduct { variants { product { sku stock_status } attributes { code label } } } } } }`;
const PICKUP = `query P($code: String!, $sku: String!, $radius: Int!, $store: String!) { pickupLocations(area: { radius: $radius, search_term: $code } filters: { country_id: { in: [$store] } } productsInfo: [{ sku: $sku }] pageSize: 100 currentPage: 1) { items { name extension_attributes { available_skus } } } }`;

async function gql(site, store, query, variables) {
  const r = await fetch(new URL('/graphql', site.url), { method: 'POST', headers: { 'Content-Type': 'application/json', Store: store }, body: JSON.stringify({ query, variables }) });
  const j = await r.json();
  if (j.errors) throw new Error(j.errors.map((e) => e.message).join('; '));
  return j.data;
}

// First in-stock size (in search order) that a store near the CBD holds.
async function pickHeld(site, store) {
  const brand = site.id.replace(/-(au|nz)$/, '');
  const items = (await gql(site, store, SEARCH, { search: SEARCH_TERM[brand], pageSize: 30 })).products.items.filter((i) => i.stock_status === 'IN_STOCK' && i.variants);
  for (const item of items.slice(0, MAX_PRODUCTS)) {
    for (const v of item.variants.filter((x) => x.product.stock_status === 'IN_STOCK')) {
      const holders = (await gql(site, store, PICKUP, { code: CBD[store], sku: v.product.sku, radius: 50, store })).pickupLocations.items
        .filter((s) => s.extension_attributes.available_skus.includes(v.product.sku)).map((s) => s.name);
      if (holders.length) return { path: `/${item.url_key}${item.url_suffix}`, name: item.name, size: v.attributes.find((a) => /size/i.test(a.code))?.label, sku: v.product.sku, holders };
    }
  }
  throw new Error(`no in-stock size held by a store near ${CBD[store]} in ${MAX_PRODUCTS} products`);
}

async function addFromPdp(ctx, pick) {
  const { page, site, shot } = ctx;
  await load(ctx, new URL(pick.path, site.url).href);
  const sizes = page.locator(SIZE).filter({ visible: true });
  await sizes.first().waitFor({ state: 'visible', timeout: 30000 });
  const button = sizes.filter({ hasText: new RegExp(`^\\s*${pick.size.replace(/[.]/g, '\\.')}\\s*$`) }).first();
  await button.scrollIntoViewIfNeeded();
  await button.click({ timeout: 10000 });
  await page.waitForTimeout(1500);
  const out = {
    findInStoreEnabled: await page.getByRole('button', { name: /find in store/i }).filter({ visible: true }).first().isEnabled().catch(() => null),
    availability: (await page.getByText(/^Available:/).filter({ visible: true }).allInnerTexts().catch(() => [])).map(text),
  };
  const buy = buyButton(page);
  await buy.scrollIntoViewIfNeeded();
  await buy.click({ timeout: 10000 });
  out.bagMs = await waitFor(() => bagSays(page, 1), 30000);
  await page.waitForTimeout(1500);
  await shot('added');
  return out;
}

const screenTexts = (page) =>
  page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden';
    };
    return [...document.querySelectorAll('main *, aside *')]
      // The store address under Click & Collect is one element with <br> line breaks.
      .filter((el) => [...el.children].every((c) => c.tagName === 'BR') && vis(el))
      .map((el) => (el.innerText || el.value || '').replace(/\s+/g, ' ').trim())
      .filter((s) => s && s.length < 200);
  });

const inputs = (page) =>
  page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth; };
    return [...document.querySelectorAll('main input, main select, main textarea')].filter(vis).map((i) => ({
      name: i.name, type: i.type, value: i.type === 'radio' || i.type === 'checkbox' ? i.checked : i.value, disabled: i.disabled,
      label: (i.labels?.[0]?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60),
    }));
  });

// Each store row: the smallest block around one "N of M products available" line.
const storeRows = (page) =>
  page.evaluate((re) => {
    const rx = new RegExp(re);
    const t = (el) => (el.innerText || '').replace(/\s+/g, ' ').trim();
    const vis = (el) => el.getBoundingClientRect().width > 0;
    const counts = [...document.querySelectorAll('main *')].filter((el) => !el.children.length && vis(el) && rx.test(t(el)));
    return counts.map((c) => {
      let row = c.parentElement;
      while (row.parentElement && [...row.parentElement.querySelectorAll('*')].filter((e) => !e.children.length && rx.test(t(e))).length === 1) row = row.parentElement;
      return {
        lines: [...row.querySelectorAll('*')].filter((e) => !e.children.length && vis(e)).map(t).filter(Boolean).slice(0, 12),
        radio: !!row.querySelector('input[type="radio"]'),
        checked: !!row.querySelector('input[type="radio"]:checked'),
      };
    });
  }, ROW_RE.source);

async function toCheckout(ctx, data) {
  const { page, shot } = ctx;
  await miniCart(page).getByRole('button', { name: 'CHECKOUT', exact: true }).filter({ visible: true }).first().click({ timeout: 15000 });
  const loginPanel = page.locator('aside').filter({ hasText: 'CONTINUE AS GUEST' });
  const guestBox = loginPanel.locator('input[name="email"]').last();
  const first = await Promise.race([
    guestBox.waitFor({ state: 'visible', timeout: 30000 }).then(() => 'guest-panel', () => null),
    waitFor(async () => /\/checkout$/.test(new URL(page.url()).pathname), 30000).then((ms) => (ms === null ? null : 'checkout')),
  ]);
  data.afterCheckoutClick = first;
  if (first === 'guest-panel') {
    data.guestPanel = (await loginPanel.first().evaluate((a) => [...a.querySelectorAll('*')].filter((e) => !e.children.length && e.getBoundingClientRect().width > 0).map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 20)));
    await shot('guest-panel');
    await guestBox.fill(GUEST_EMAIL);
    await loginPanel.getByRole('button', { name: /continue as guest/i }).click();
  }
  data.checkoutMs = await waitFor(async () => /\/checkout$/.test(new URL(page.url()).pathname), 60000);
  await page.getByText(CC_RE).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(2000);
  data.checkoutTitle = await page.title();
  data.checkoutTop = (await screenTexts(page)).slice(0, 8);
}

async function chooseStore(ctx, data, store) {
  const { page, shot } = ctx;
  const cc = page.getByText(CC_RE).filter({ visible: true }).first();
  data.options = (await page.getByText(/^(deliver my order|.*click & collect|express delivery)$/i).filter({ visible: true }).allInnerTexts()).map(text);
  await cc.click({ timeout: 15000 });
  const box = page.locator('input[name="zipCode"]').filter({ visible: true }).first();
  await box.waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(1500);
  data.ccPanel = (await screenTexts(page)).filter((t) => /postcode|suburb|pick up|find a store/i.test(t));
  data.continueBeforeSearch = await continueButton(page).isDisabled().catch(() => null);
  await shot('cc-chosen');

  await box.fill(CBD[store]);
  const t0 = Date.now();
  const res = page.waitForResponse((r) => /operationName=getClickAndCollectStores/.test(r.url()), { timeout: 60000 }).catch(() => null);
  await page.getByRole('button', { name: 'FIND A STORE' }).filter({ visible: true }).first().click({ timeout: 15000 });
  const response = await res;
  data.storesMs = response ? Date.now() - t0 : null;
  const body = response ? await response.json().catch(() => null) : null;
  const items = body?.data?.pickupLocations?.items ?? [];
  data.api = { total: body?.data?.pickupLocations?.total_count ?? null, holding: items.filter((s) => s.extension_attributes?.available_skus?.length).map((s) => s.name) };
  await waitFor(async () => (await page.getByText(ROW_RE).filter({ visible: true }).count()) > 0, 15000);
  await page.waitForTimeout(1500);
  data.heading = (await page.getByText(/^available in \d+ stores? near/i).filter({ visible: true }).allInnerTexts()).map(text);
  data.rows = await storeRows(page);
  data.continueAfterSearch = await continueButton(page).isDisabled().catch(() => null);
  await shot('cc-stores');

  const before = await screenTexts(page);
  await page.getByText(ROW_RE).filter({ visible: true }).first().click({ timeout: 10000 });
  await page.waitForTimeout(4000);
  data.afterStoreAdded = (await screenTexts(page)).filter((t) => !before.includes(t)).slice(0, 30);
  data.firstRowAfter = (await storeRows(page))[0] ?? null;
  data.contactBefore = (await inputs(page)).filter((i) => i.name !== 'zipCode');
  data.continueAfterStore = await continueButton(page).isDisabled().catch(() => null);
  await shot('cc-store');
}

async function fillContactAndContinue(ctx, data, store) {
  const { page, shot } = ctx;
  for (const f of data.contactBefore) {
    if (f.disabled || f.value || !['text', 'tel', 'email'].includes(f.type)) continue;
    const box = page.locator(`main input[name="${f.name}"]`).filter({ visible: true }).first();
    if (/first/i.test(f.name)) await box.fill(CONTACT.firstName);
    else if (/last/i.test(f.name)) await box.fill(CONTACT.lastName);
    else if (/phone|mobile|telephone/i.test(f.name)) await box.fill(CONTACT[store]);
  }
  data.contactFilled = (await inputs(page)).filter((i) => i.name !== 'zipCode').map((i) => `${i.name}=${i.value}`);
  await shot('cc-contact');
  const before = await screenTexts(page);
  await continueButton(page).click({ timeout: 15000 });
  data.paymentMs = await waitFor(async () => (await placeOrder(page).count()) > 0, 60000);
  await page.waitForTimeout(6000);
  data.paymentAdded = (await screenTexts(page)).filter((t) => !before.includes(t) && !/_gra$/.test(t)).slice(0, 60);
  // The delivery summary: from its DELIVERY heading to the PAYMENT heading.
  const all = await screenTexts(page);
  const from = all.findIndex((t) => /^delivery$/i.test(t));
  const to = all.findIndex((t, i) => i > from && /^payment$/i.test(t));
  data.deliverySummary = from >= 0 ? all.slice(from, to > from ? to : from + 12) : null;
  data.paymentMethods = await page.evaluate(() =>
    [...document.querySelectorAll('main input[type="radio"]')].filter((r) => r.closest('label, div')?.getBoundingClientRect().width > 0)
      .map((r) => ({ value: r.value, label: (r.closest('label')?.innerText || r.parentElement?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40), checked: r.checked })));
  data.placeOrderDisabled = await placeOrder(page).isDisabled().catch(() => null);
  await shot('payment');
}

// CC_PAY=manual: the tester pays and clicks PLACE ORDER in the open window; this only waits and reads.
async function awaitOrder(ctx, data) {
  const { page, shot } = ctx;
  console.log(`>>> ${ctx.site.name} ${ctx.viewport}: pay and click PLACE ORDER in the browser window (waiting up to 20 min)`);
  const start = new URL(page.url()).pathname;
  // Ends on a new page (the confirmation) or the tester closing the window. Error messages can show for only a
  // few seconds, so every one seen while waiting is kept, and the tester may retry PLACE ORDER after one.
  const declined = page.getByText(/unable to place order|could not process|declined|something went wrong|please try again/i).filter({ visible: true });
  const seen = new Set();
  data.orderMs = await waitFor(async () => {
    if (page.isClosed()) return true;
    for (const m of await declined.allInnerTexts().catch(() => [])) seen.add(text(m));
    return new URL(page.url()).pathname !== start;
  }, 20 * 60 * 1000);
  if (page.isClosed()) {
    data.confirmation = { closed: true, messages: [...seen] };
    if (process.env.CC_ORDER_LOG) appendFileSync(process.env.CC_ORDER_LOG, JSON.stringify({ site: ctx.site.id, viewport: ctx.viewport, user: data.user, ...data.confirmation }) + '\n');
    return;
  }
  await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(8000);
  data.confirmation = {
    url: new URL(page.url()).pathname,
    title: await page.title(),
    messages: [...seen],
    texts: (await screenTexts(page)).slice(0, 80),
  };
  await shot('confirmation');
  // Saved per site straight away, so a stopped run keeps the orders already placed.
  if (process.env.CC_ORDER_LOG) appendFileSync(process.env.CC_ORDER_LOG, JSON.stringify({ site: ctx.site.id, viewport: ctx.viewport, user: data.user, pick: data.pick, ...data.confirmation }) + '\n');
}

export default async function collect(ctx) {
  const { page, site, shot } = ctx;
  const store = site.id.endsWith('-nz') ? 'nz' : 'au';
  const data = {};
  await handlePopups(page);
  try {
    await startAs(ctx, data);
    data.pick = await pickHeld(site, store);
    data.add = await addFromPdp(ctx, data.pick);
    await toCheckout(ctx, data);
    await chooseStore(ctx, data, store);
    await fillContactAndContinue(ctx, data, store);
    if (MANUAL_PAY) await awaitOrder(ctx, data);
  } catch (e) {
    data.error = e.message.split('\n')[0];
    await shot('error');
  }
  return data;
}
