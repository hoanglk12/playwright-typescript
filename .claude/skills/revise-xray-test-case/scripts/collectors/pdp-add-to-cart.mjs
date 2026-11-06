// TEST-903 collector: open a shoe from the men's listing, pick a size in stock, ADD TO CART, then read the
// header bag and the mini cart, close it with Continue Shopping and reload, as the accent suite's cart.spec.ts
// TEST-903 does. WISHLIST_USER=signed-in runs it on a fresh GraphQL-created account.
import { MEN_LISTING, handlePopups, load, productLinks, startAs, visibleTexts } from './wishlist-add.mjs';
import { BAG, bag, bagSays, miniCart, readMiniCart, waitFor } from './plp-quick-add.mjs';

const MAX_PRODUCTS = 6;
const SIZE = 'button.available';
const CHOOSE_SIZE = /^\s*choose size\s*$/i;

const text = (s) => (s || '').replace(/\s+/g, ' ').trim();
// Phones render two buy buttons; the last is the one in the product form (the accent suite's buyButton).
const buyButton = (page) => page.getByRole('button', { name: 'Justify' }).filter({ hasText: /add to cart/i }).filter({ visible: true }).last();

const bagOnTop = (page) =>
  page.locator(BAG).evaluateAll((els) =>
    els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => {
      const r = e.getBoundingClientRect();
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return { text: (e.innerText || '').replace(/\s+/g, ' ').trim(), label: e.getAttribute('aria-label'), onTop: !!hit && (e.contains(hit) || hit.contains(e)) };
    }));

const buttonState = (b) =>
  b.evaluate((el) => {
    let pinned = false;
    for (let n = el; n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).position === 'fixed') pinned = true;
    const r = el.getBoundingClientRect();
    return { text: (el.innerText || '').trim(), disabled: el.disabled, pinned, top: Math.round(r.top), vh: innerHeight };
  }).catch(() => null);

async function openBuyable(ctx, data) {
  const { page, site } = ctx;
  await load(ctx, new URL(MEN_LISTING[site.id.replace(/-(au|nz)$/, '')], site.url).href);
  let links = [];
  for (let i = 0; i < 45 && !links.length; i++) {
    links = (await productLinks(page)).slice(0, MAX_PRODUCTS);
    if (!links.length) await page.waitForTimeout(1000);
  }
  data.tried = [];
  for (const p of links) {
    await load(ctx, new URL(p, site.url).href);
    const sized = await page.locator(SIZE).filter({ visible: true }).first().waitFor({ timeout: 20000 }).then(() => true, () => false);
    // Shoes only: Dr. Martens' listing opens with insoles and laces, which have sizes but no CHOOSE SIZE heading.
    const shoe = sized && (await page.getByText(CHOOSE_SIZE).filter({ visible: true }).count()) > 0;
    const buy = shoe && (await buyButton(page).waitFor({ timeout: 10000 }).then(() => true, () => false));
    data.tried.push({ path: p, sized, shoe, buy });
    if (buy) return p;
  }
  throw new Error(`no product page with a size in stock and ADD TO CART: ${JSON.stringify(data.tried)}`);
}

export default async function collect(ctx) {
  const { page, shot } = ctx;
  const data = {};
  await handlePopups(page);
  try {
    await startAs(ctx, data);
    const path = await openBuyable(ctx, data);
    data.product = {
      path,
      url: page.url(),
      title: await page.title(),
      name: await page.locator('h1').filter({ visible: true }).first().innerText().then(text, () => null),
      sizeSystem: await page.getByText(CHOOSE_SIZE).filter({ visible: true }).first().locator('xpath=..').innerText().then(text, () => null),
    };
    data.bagBefore = await bag(page);
    data.miniCartBefore = (await readMiniCart(page)).inView;
    data.buyButtons = await page.getByRole('button', { name: 'Justify' }).filter({ hasText: /add to cart/i }).evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().width > 0).length);
    await shot('pdp');

    const size = page.locator(SIZE).filter({ visible: true }).first();
    await size.scrollIntoViewIfNeeded();
    data.size = text(await size.innerText());
    await size.click({ timeout: 10000 });
    await page.waitForTimeout(1500);
    data.sizeClass = await size.evaluate((b) => (b.className || '').toString().slice(0, 80)).catch(() => null);
    data.bagAfterSize = await bag(page);
    const buy = buyButton(page);
    data.buyAfterSize = await buttonState(buy);

    const before = await visibleTexts(page);
    await buy.scrollIntoViewIfNeeded();
    const t0 = Date.now();
    data.buyClick = await buy.click({ timeout: 10000 }).then(() => true).catch((e) => e.message.split('\n')[0]);
    data.bagMs = await waitFor(() => bagSays(page, 1), 30000);
    data.totalMs = Date.now() - t0;
    await page.waitForTimeout(2000);
    data.textsAdded = (await visibleTexts(page)).filter((t) => !before.includes(t)).slice(0, 30);
    data.bagAfter = await bag(page);
    data.miniCart = await readMiniCart(page);
    data.lineNameShown = data.product.name
      ? await miniCart(page).getByRole('link', { name: data.product.name, exact: true }).filter({ hasText: data.product.name }).filter({ visible: true }).count()
      : null;
    await shot('after-add');
    if (data.bagMs === null) return data;

    data.closeClick = await miniCart(page).getByRole('button', { name: 'Continue Shopping' }).filter({ visible: true }).first().click({ timeout: 10000 }).then(() => true).catch((e) => e.message.split('\n')[0]);
    data.closeMs = await waitFor(async () => !(await readMiniCart(page)).inView, 10000);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1000);
    data.bagAfterClose = await bagOnTop(page);
    data.urlAfterClose = new URL(page.url()).pathname;
    await shot('after-close');

    // The cart outlives a reload: the count comes back from the stored cart.
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    data.bagAfterReloadMs = await waitFor(() => bagSays(page, 1), 30000);
    data.bagAfterReload = await bagOnTop(page);
    await shot('after-reload');
  } catch (e) {
    data.error = e.message.split('\n')[0];
    await shot('error');
  }
  return data;
}
