// TEST-904 collector: Quick Add a product from a listing page the way the accent suite's plp-cart.spec.ts does
// (Kids listing, Men on Skechers; hover the tile on desktop, "+" opener, a size, ADD TO CART), then read the
// header bag and the mini cart. WISHLIST_USER=signed-in runs it on a fresh GraphQL-created account.
import { handlePopups, load, startAs, visibleTexts } from './wishlist-add.mjs';

export const QUICK_ADD_PLP = { platypus: '/shop/kids', vans: '/shop/kids', drmartens: '/shop/kids', skechers: '/shop/men' };
const MAX_TILES = 6;
export const TILE = '.productCard';
export const OPENER = '.quick-add-button';
const SIZE = 'button.available';
export const BAG = '[aria-label^="Toggle mini cart"]';
export const MINI_CART_HEADING = 'YOUR CART';

const text = (s) => (s || '').replace(/\s+/g, ' ').trim();
const tileOf = (page, path) => page.locator(TILE).filter({ has: page.locator(`a[href="${path}"]`) }).first();
// The panel's confirm button is named "Justify" (the accent suite matches it by text the same way).
const confirmOf = (tile) => tile.getByRole('button', { name: 'Justify' }).filter({ hasText: /add to cart/i }).filter({ visible: true }).first();

export async function waitFor(check, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await check()) return Date.now() - t0;
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

// Every visible header bag button: its label carries the count, its text is the number a tester sees.
export const bag = (page) =>
  page.locator(BAG).evaluateAll((els) =>
    els
      .filter((e) => e.getBoundingClientRect().width > 0)
      .map((e) => ({ label: e.getAttribute('aria-label'), text: (e.innerText || '').replace(/\s+/g, ' ').trim() })),
  );
export const bagSays = async (page, n) => (await bag(page)).some((b) => new RegExp(`You have ${n} items? in your cart`).test(b.label || ''));

// The open Quick Add panel: the smallest box around the size buttons that also holds the confirm button.
const readPanel = (tile) =>
  tile.evaluate((t, { size }) => {
    const shown = (e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
    const txt = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
    const holdsConfirm = (n) => [...n.querySelectorAll('button')].some((b) => /add to cart/i.test(txt(b)) && b.getAttribute('aria-label') === 'Justify' && shown(b));
    let panel = t.querySelector(size);
    while (panel && panel !== t && !holdsConfirm(panel)) panel = panel.parentElement;
    panel = panel || t;
    const r = panel.getBoundingClientRect();
    const tr = t.getBoundingClientRect();
    const buttons = [...panel.querySelectorAll('button')].filter(shown);
    return {
      box: { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), w: Math.round(r.width), vw: innerWidth, vh: innerHeight, tileTop: Math.round(tr.top), tileBottom: Math.round(tr.bottom) },
      sizeHint: [...panel.querySelectorAll('*')].filter((e) => !e.children.length && shown(e) && /what'?s my size/i.test(txt(e))).map(txt)[0] ?? null,
      sizes: buttons.filter((b) => /^[\d.]+(\s*\/\s*[\d.]+)?$|^[A-Z]{1,3}$/.test(txt(b))).map((b) => ({
        text: txt(b),
        offered: b.matches(size),
        disabled: b.disabled,
        struck: getComputedStyle(b).textDecorationLine.includes('line-through') || !!b.querySelector('s, del'),
        cls: (b.className || '').toString().slice(0, 60),
      })),
      texts: [...panel.querySelectorAll('*')].filter((e) => !e.children.length && shown(e)).map(txt).filter(Boolean).slice(0, 25),
      buttons: buttons.map((b) => ({ text: txt(b), label: b.getAttribute('aria-label'), disabled: b.disabled })).slice(0, 30),
    };
  }, { size: SIZE });

export const miniCart = (page) => page.locator('aside').filter({ hasText: MINI_CART_HEADING });
// The aside spans the window even when shut, so "open" is judged by where its YOUR CART heading sits.
export const readMiniCart = (page) =>
  miniCart(page)
    .first()
    .evaluate((a, heading) => {
      const shown = (e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
      const txt = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
      const head = [...a.querySelectorAll('*')].find((e) => !e.children.length && txt(e) === heading);
      const r = head ? head.getBoundingClientRect() : { left: -1, right: -1, top: -1, bottom: -1, width: 0 };
      // On top at its centre: a shut panel is either off screen or hidden under the page.
      const top = r.width > 0 ? document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) : null;
      const inView = !!top && a.contains(top);
      const panel = head ? head.closest('[class*="mini-cart"], aside > div') : null;
      const pr = panel ? panel.getBoundingClientRect() : null;
      return {
        inView,
        box: pr ? { left: Math.round(pr.left), w: Math.round(pr.width), vw: innerWidth } : null,
        addedToCart: [...a.querySelectorAll('*')].some((e) => shown(e) && txt(e) === 'Added to Cart'),
        variantLine: [...a.querySelectorAll('*')].filter((e) => !e.children.length && shown(e) && / \| /.test(txt(e))).map(txt).slice(0, 3),
        subtotal: [...a.querySelectorAll('*')].filter((e) => shown(e) && /^subtotal\b/i.test(txt(e)) && txt(e).length < 40).map(txt).slice(-1)[0] ?? null,
        texts: [...a.querySelectorAll('*')].filter((e) => !e.children.length && shown(e)).map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 40),
        lineLinks: [...a.querySelectorAll('a')].filter((l) => shown(l) && !l.closest('.cmsBlock-root')).map((l) => (l.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 6),
        removeButtons: [...a.querySelectorAll('button')].filter((b) => shown(b) && /^remove$/i.test((b.innerText || b.getAttribute('aria-label') || '').trim())).length,
      };
    }, MINI_CART_HEADING)
    .catch((e) => ({ error: e.message.split('\n')[0] }));

// `count` is the bag total expected once this add lands (TEST-901 adds a second product on top of a first).
// `keepOpen` leaves the mini cart open after the add (TEST-889 removes products straight from it).
export async function tryTile(ctx, path, count = 1, { keepOpen = false } = {}) {
  const { page, viewport, dismissPopups, shot } = ctx;
  const tile = tileOf(page, path);
  const out = { path };
  await tile.scrollIntoViewIfNeeded();
  out.tileTexts = (await tile.evaluate((t) => [...t.querySelectorAll('*')].filter((e) => !e.children.length && e.getBoundingClientRect().width > 0).map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean))).slice(0, 8);
  const opener = tile.locator(OPENER).first();
  if (viewport === 'desktop') {
    out.openerBeforeHover = text(await opener.innerText().catch(() => ''));
    await tile.hover();
    await page.waitForTimeout(800);
  }
  out.opener = text(await opener.innerText().catch(() => ''));
  // Where the opener sits against the tile's photo (the widest image inside the tile).
  out.openerPlace = await opener.evaluate((b, tileSel) => {
    const t = b.closest(tileSel);
    const tr = t.getBoundingClientRect();
    const photo = [...t.querySelectorAll('img')].map((i) => i.getBoundingClientRect()).filter((r) => r.width > 0 && r.left >= tr.left - 2 && r.right <= tr.right + 2).sort((x, y) => y.width - x.width)[0];
    const r = b.getBoundingClientRect();
    return photo ? { belowPhoto: r.top >= photo.bottom - 4, nearRight: photo.right - r.right < 60, nearBottom: photo.bottom - r.bottom < 60 && r.top < photo.bottom, w: Math.round(r.width) } : null;
  }, TILE).catch(() => null);
  out.openerClick = await opener.click({ timeout: 10000 }).then(() => true).catch(async () => {
    await dismissPopups();
    if (viewport === 'desktop') await tile.hover().catch(() => {});
    return opener.click({ timeout: 10000 }).then(() => true).catch((e) => e.message.split('\n')[0]);
  });
  out.sizesMs = await waitFor(async () => (await tile.locator(SIZE).filter({ visible: true }).count()) > 0, 15000);
  await page.waitForTimeout(1000);
  out.panel = await readPanel(tile);
  const confirm = confirmOf(tile);
  out.confirmBeforeSize = await confirm.evaluate((b) => ({ text: (b.innerText || '').trim(), disabled: b.disabled })).catch(() => null);
  await shot(`panel-${path.replace(/\W+/g, '_').slice(1, 30)}`);
  if (out.sizesMs === null) return out;

  const size = tile.locator(SIZE).filter({ visible: true }).first();
  out.size = text(await size.innerText());
  await size.click({ timeout: 10000 });
  await page.waitForTimeout(1200);
  out.bagAfterSize = await bag(page);
  out.sizeClass = await size.evaluate((b) => (b.className || '').toString().slice(0, 80)).catch(() => null);
  out.confirmAfterSize = await confirm.evaluate((b) => ({ text: (b.innerText || '').trim(), disabled: b.disabled })).catch(() => null);

  const before = await visibleTexts(page);
  const t0 = Date.now();
  out.confirmClick = await confirm.click({ timeout: 10000 }).then(() => true).catch((e) => e.message.split('\n')[0]);
  out.bagMs = await waitFor(() => bagSays(page, count), 30000);
  out.totalMs = Date.now() - t0;
  await page.waitForTimeout(2000);
  const after = await visibleTexts(page);
  out.textsAdded = after.filter((t) => !before.includes(t)).slice(0, 30);
  out.bagAfter = await bag(page);
  out.miniCart = await readMiniCart(page);
  out.dialogs = await page.getByRole('dialog').filter({ visible: true }).count();
  await shot(`after-add-${path.replace(/\W+/g, '_').slice(1, 30)}`);
  if (out.bagMs === null || keepOpen) return out;

  // Continue Shopping closes the panel (the accent suite's closeMiniCart), uncovering the header bag on phones.
  out.closeClick = await miniCart(page).getByRole('button', { name: 'Continue Shopping' }).filter({ visible: true }).first().click({ timeout: 10000 }).then(() => true).catch((e) => e.message.split('\n')[0]);
  out.closeMs = await waitFor(async () => !(await readMiniCart(page)).inView, 10000);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1000);
  out.bagAfterClose = await page.locator(BAG).evaluateAll((els) =>
    els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => {
      const r = e.getBoundingClientRect();
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return { text: (e.innerText || '').replace(/\s+/g, ' ').trim(), label: e.getAttribute('aria-label'), onTop: !!hit && (e.contains(hit) || hit.contains(e)) };
    }));
  await shot(`after-close-${path.replace(/\W+/g, '_').slice(1, 30)}`);
  return out;
}

export default async function collect(ctx) {
  const { page, site, shot } = ctx;
  const data = {};
  await handlePopups(page);
  try {
    await startAs(ctx, data);
    data.plpPath = QUICK_ADD_PLP[site.id.replace(/-(au|nz)$/, '')];
    const url = new URL(data.plpPath, site.url).href;
    await load(ctx, url);
    data.gridMs = await waitFor(async () => (await page.locator(`${TILE} ${OPENER}`).count()) > 0, 45000);
    data.title = await page.title();
    data.h1 = (await page.locator('h1').filter({ visible: true }).allInnerTexts()).map(text);
    data.bagBefore = await bag(page);
    data.miniCartBefore = await readMiniCart(page);
    await shot('plp');
    const paths = await page.locator(TILE).evaluateAll((tiles, opener) =>
      [...new Set(tiles.filter((t) => t.querySelector(opener)).map((t) => t.querySelector('a[href$=".html"]')?.getAttribute('href')).filter(Boolean))],
    OPENER);
    data.attempts = [];
    for (const path of paths.slice(0, MAX_TILES)) {
      if (data.attempts.length) await load(ctx, url);
      await page.locator(`${TILE} ${OPENER}`).first().waitFor({ state: 'attached', timeout: 45000 });
      const attempt = await tryTile(ctx, path).catch((e) => ({ path, error: e.message.split('\n')[0] }));
      data.attempts.push(attempt);
      if (attempt.bagMs !== null && attempt.bagMs !== undefined) break;
    }
  } catch (e) {
    data.error = e.message.split('\n')[0];
    await shot('error');
  }
  return data;
}
