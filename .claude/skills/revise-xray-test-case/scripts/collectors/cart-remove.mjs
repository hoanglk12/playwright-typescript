// TEST-901 collector: Quick Add two different products from the listing (TEST-904's flow), open the full cart
// page at /cart, remove one product, then the other, and reload. WISHLIST_USER=signed-in runs it on a fresh
// GraphQL-created account. mini-cart-remove.mjs (TEST-889) reuses the helpers against the mini cart.
import { handlePopups, load, startAs, visibleTexts } from './wishlist-add.mjs';
import { MINI_CART_HEADING, OPENER, QUICK_ADD_PLP, TILE, bag, bagSays, miniCart, tryTile, waitFor } from './plp-quick-add.mjs';

const MAX_TILES = 8;
const EMPTY_RE = /your (shopping )?(cart|bag) is (currently |now )?empty|(cart|bag) is (currently |now )?empty|no items in (your )?(cart|bag)/i;
const REMOVE_NAME = /remove|delete/i;

const brandOf = (site) => site.id.replace(/-(au|nz)$/, '');

const tilePaths = (page) =>
  page.locator(TILE).evaluateAll((tiles, opener) =>
    [...new Set(tiles.filter((t) => t.querySelector(opener)).map((t) => t.querySelector('a[href$=".html"]')?.getAttribute('href')).filter(Boolean))],
  OPENER);

// `where` is "cart" for the cart page's <main> or "mini" for the mini cart panel.
const scopeOf = (page, where) => (where === 'mini' ? miniCart(page).first() : page.locator('main'));

async function removeControls(page, where) {
  const byName = scopeOf(page, where).getByRole('button', { name: REMOVE_NAME }).filter({ visible: true });
  if (await byName.count()) return { how: 'button name', loc: byName };
  const byText = scopeOf(page, where).getByText(/^\s*remove\s*$/i).filter({ visible: true });
  return { how: 'text', loc: byText };
}

// The lines (each is the nearest block around a remove control that holds a product link), totals and the
// empty-cart message inside the chosen scope.
export const readCart = (page, where = 'cart') =>
  page.evaluate(({ where, heading, emptySrc, removeSrc }) => {
    const txt = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
    const root = where === 'mini'
      ? [...document.querySelectorAll('aside')].find((a) => [...a.querySelectorAll('*')].some((e) => !e.children.length && txt(e) === heading))
      : document.querySelector('main');
    if (!root) return { missing: true, lines: [], emptyMessage: null, totals: [], texts: [] };
    const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    const leaves = (n) => [...n.querySelectorAll('*')].filter((e) => !e.children.length && shown(e)).map(txt).filter(Boolean);
    const removeRe = new RegExp(removeSrc, 'i');
    const controls = [...root.querySelectorAll('button, a, [role="button"]')].filter((b) => shown(b) && (removeRe.test(b.getAttribute('aria-label') || '') || /^\s*remove\s*$/i.test(txt(b))));
    const lines = controls.map((c) => {
      let n = c.parentElement;
      while (n && n !== root && !n.querySelector('a[href$=".html"]')) n = n.parentElement;
      const link = n && n.querySelector('a[href$=".html"]');
      return {
        control: { tag: c.tagName.toLowerCase(), text: txt(c).slice(0, 30), label: c.getAttribute('aria-label') },
        name: link ? txt(link) || link.getAttribute('title') || null : null,
        path: link ? new URL(link.href).pathname : null,
        texts: n ? leaves(n).slice(0, 14) : [],
      };
    });
    const all = leaves(root);
    return {
      url: location.pathname,
      title: document.title,
      headings: [...root.querySelectorAll('h1, h2, h3')].filter(shown).map(txt).filter(Boolean).slice(0, 8),
      lines,
      emptyMessage: (txt(root).match(new RegExp(emptySrc, 'i')) || [])[0] || null,
      totals: all.filter((t) => /subtotal|order total|\btotal\b|\d+ items?\b/i.test(t) && t.length < 60).slice(0, 12),
      buttons: [...root.querySelectorAll('button')].filter(shown).map((b) => ({ text: txt(b).slice(0, 30), label: b.getAttribute('aria-label') })).slice(0, 30),
      texts: all.slice(0, 70),
    };
  }, { where, heading: MINI_CART_HEADING, emptySrc: EMPTY_RE.source, removeSrc: REMOVE_NAME.source });

const compact = (a) => ({
  path: a.path,
  error: a.error,
  name: a.tileTexts?.[0] ?? null,
  size: a.size ?? null,
  sizesMs: a.sizesMs ?? null,
  bagMs: a.bagMs ?? null,
  confirmClick: a.confirmClick ?? null,
  miniCart: a.miniCart ? { inView: a.miniCart.inView, subtotal: a.miniCart.subtotal, variantLine: a.miniCart.variantLine, texts: a.miniCart.texts?.slice(0, 30) } : null,
  closeClick: a.closeClick ?? null,
});

// Two different products with Quick Add, ending on the listing with the mini cart closed, or left open after
// the second add with `keepOpen`.
export async function addTwo(ctx, data, { keepOpen = false } = {}) {
  const { page, site } = ctx;
  const plp = new URL(QUICK_ADD_PLP[brandOf(site)], site.url).href;
  data.plpPath = QUICK_ADD_PLP[brandOf(site)];
  data.attempts = [];
  data.added = [];
  const used = [];
  for (const want of [1, 2]) {
    let added = null;
    while (!added && used.length < MAX_TILES) {
      await load(ctx, plp);
      await page.locator(`${TILE} ${OPENER}`).first().waitFor({ state: 'attached', timeout: 45000 });
      const path = (await tilePaths(page)).find((p) => !used.includes(p));
      if (!path) break;
      used.push(path);
      const attempt = compact(await tryTile(ctx, path, want, { keepOpen: keepOpen && want === 2 }).catch((e) => ({ path, error: e.message.split('\n')[0] })));
      data.attempts.push(attempt);
      if (attempt.bagMs !== null) added = attempt;
    }
    if (!added) throw new Error(`could not add product ${want} after ${used.length} tiles`);
    data.added.push({ path: added.path, size: added.size, variantLine: added.miniCart?.variantLine, subtotal: added.miniCart?.subtotal });
  }
}

export async function removeOne(ctx, left, where = 'cart') {
  const { page, shot } = ctx;
  const out = { left };
  const { how, loc } = await removeControls(page, where);
  out.how = how;
  out.controlsBefore = await loc.count();
  const before = await visibleTexts(page);
  out.click = await loc.first().click({ timeout: 10000 }).then(() => true).catch((e) => e.message.split('\n')[0]);
  await page.waitForTimeout(1500);
  // A confirmation step, if the site asks for one.
  const dialog = page.getByRole('dialog').filter({ visible: true });
  out.dialogs = await dialog.count();
  if (out.dialogs) {
    out.dialogTexts = (await dialog.first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 300);
    await shot(`confirm-${where}-${left}`);
    const yes = dialog.first().getByRole('button', { name: /remove|yes|ok|confirm|delete/i }).filter({ visible: true }).first();
    out.confirmed = await yes.click({ timeout: 5000 }).then(() => true).catch((e) => e.message.split('\n')[0]);
  }
  out.bagMs = left
    ? await waitFor(() => bagSays(page, left), 30000)
    : await waitFor(async () => !(await bagSays(page, 1)) && !(await bagSays(page, 2)), 30000);
  out.linesMs = await waitFor(async () => (await readCart(page, where)).lines.length === left, 30000);
  if (!left) out.emptyMs = await waitFor(async () => !!(await readCart(page, where)).emptyMessage, 30000);
  await page.waitForTimeout(1500);
  out.textsAdded = (await visibleTexts(page)).filter((t) => !before.includes(t)).slice(0, 25);
  out.bag = await bag(page);
  return out;
}

export default async function collect(ctx) {
  const { page, site, shot } = ctx;
  const data = {};
  await handlePopups(page);
  try {
    await startAs(ctx, data);
    data.bagStart = await bag(page);
    await addTwo(ctx, data);
    data.bagAfterAdds = await bag(page);

    await load(ctx, new URL('/cart', site.url).href);
    data.cartMs = await waitFor(async () => (await readCart(page)).lines.length >= 2, 30000);
    data.cart = await readCart(page);
    data.bagOnCart = await bag(page);
    await shot('cart');

    data.remove1 = await removeOne(ctx, 1);
    data.cartAfter1 = await readCart(page);
    await shot('after-remove-1');

    data.remove2 = await removeOne(ctx, 0);
    data.cartAfter2 = await readCart(page);
    await shot('after-remove-2');

    await page.reload({ waitUntil: 'commit', timeout: 60000 });
    await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 });
    data.reloadEmptyMs = await waitFor(async () => !!(await readCart(page)).emptyMessage, 30000);
    await page.waitForTimeout(1500);
    data.cartAfterReload = await readCart(page);
    data.bagAfterReload = await bag(page);
    await shot('after-reload');
  } catch (e) {
    data.error = e.message.split('\n')[0];
    await shot('error');
  }
  return data;
}
