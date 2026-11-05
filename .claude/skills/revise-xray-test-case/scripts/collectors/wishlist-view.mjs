// GRA-3403 collector, guest session: read the empty /wishlist page, add one product from its page, then read
// the wishlist tile (image, name, price, buttons), the header and footer, and where the tile's image leads.
import { HEADER_WISH, handlePopups, headerCount, load, openProduct, startAs, visibleTexts } from './wishlist-add.mjs';

const EMPTY = 'You have no items in your list.';
const SIGN_IN = /please sign in or register/i;
const PRICE_SRC = '^\\$[\\d,]+(\\.\\d{2})?$';
const MINI_CART = /^toggle mini cart/i;

const pathOf = (page) => new URL(page.url()).pathname;

// Header controls a tester can see, the heading line and the page messages.
async function pageState(ctx) {
  const { page, scrollToFooter } = ctx;
  const texts = await visibleTexts(page);
  const seen = async (loc) => {
    const n = await loc.count();
    for (let i = 0; i < n; i++) if (await loc.nth(i).isVisible()) return true;
    return false;
  };
  const state = {
    path: pathOf(page),
    title: await page.title(),
    headingRow: await page.getByRole('heading', { name: /my wishlist/i }).first().evaluate((h) => (h.parentElement?.innerText || '').replace(/\s+/g, ' ').trim()).catch(() => null),
    breadcrumb: texts.slice(0, 40).filter((t) => /^(home|wishlist)$/i.test(t)),
    empty: texts.includes(EMPTY),
    signIn: texts.some((t) => SIGN_IN.test(t)),
    deleteAll: texts.includes('Delete All Items'),
    continueShopping: await page.getByRole('link', { name: /^\s*continue shopping\s*$/i }).or(page.getByRole('button', { name: /^\s*continue shopping\s*$/i })).filter({ visible: true }).first().evaluate((e) => ({ tag: e.tagName.toLowerCase(), text: (e.innerText || '').trim(), href: e.getAttribute('href') })).catch(() => null),
    header: {
      logoLink: await seen(page.locator('header a[href="/"]')),
      heart: await seen(page.getByRole('button', { name: HEADER_WISH, exact: true })),
      miniCart: await seen(page.getByRole('button', { name: MINI_CART })),
      account: await seen(page.getByRole('button', { name: /account/i })),
      search: await seen(page.getByRole('textbox').or(page.getByRole('searchbox')).or(page.getByRole('combobox'))),
    },
  };
  // The footer renders on the first scroll, so a page shorter than the window never shows it.
  const footerShown = await scrollToFooter().then(() => true, () => false);
  state.footer = footerShown
    ? await page.locator('footer').first().evaluate((f) => {
      const r = f.getBoundingClientRect();
      const links = [...f.querySelectorAll('a')].filter((a) => a.getBoundingClientRect().width > 0);
      return { height: Math.round(r.height), onScreen: r.top < innerHeight && r.bottom > 0, links: links.length, first: links.slice(0, 4).map((a) => (a.innerText || '').trim()) };
    }).catch((e) => ({ error: e.message.split('\n')[0] }))
    : { missing: true, scrollable: await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1) };
  if (!footerShown) {
    await page.mouse.move(700, 400);
    await page.mouse.wheel(0, 1500);
    await page.waitForTimeout(3000);
    state.footer.afterWheel = await page.locator('footer').count();
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(800);
  return state;
}

// The price under the product page's heading, read upwards from the heading the way the PDP collector does.
const pdpPrice = (page) =>
  page.evaluate((src) => {
    const re = new RegExp(src);
    const shown = (e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
    let box = [...document.querySelectorAll('h1')].find(shown);
    while (box && box !== document.body) {
      box = box.parentElement;
      const found = [...box.querySelectorAll('*')].filter((e) => !e.children.length && re.test((e.textContent || '').trim()) && shown(e));
      if (found.length) return found.map((e) => ({ text: e.textContent.trim(), struck: getComputedStyle(e).textDecorationLine.includes('line-through') || !!e.closest('s, del') }));
    }
    return [];
  }, PRICE_SRC);

// Everything inside one wishlist tile: images, texts and buttons.
const readTile = (tile, productPath) =>
  tile.evaluate(
    (t, { path, src }) => {
      const re = new RegExp(src);
      const box = (e) => e.getBoundingClientRect();
      const shown = (e) => box(e).width > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0';
      const text = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
      // The photo on screen: the carousel's clone slides sit outside the tile, so take the widest image inside it.
      const tr = box(t);
      const photo = [...t.querySelectorAll('img')]
        .map(box)
        .filter((r) => r.width > 0 && r.left >= tr.left - 2 && r.right <= tr.right + 2)
        .sort((a, b) => b.width - a.width)[0];
      const place = (b) => {
        const r = box(b);
        if (!photo || !r.width) return null;
        return {
          belowPhoto: r.top >= photo.bottom - 4,
          nearTop: r.top - photo.top < 60,
          nearRight: photo.right - r.right < 60,
          nearBottom: photo.bottom - r.bottom < 60 && r.top < photo.bottom,
        };
      };
      return {
        size: { w: Math.round(box(t).width), h: Math.round(box(t).height) },
        images: [...t.querySelectorAll('img')].filter((i) => box(i).width > 0).map((i) => ({
          alt: i.alt,
          w: Math.round(box(i).width),
          loaded: i.complete && i.naturalWidth > 0,
          inProductLink: !!i.closest(`a[href="${path}"]`),
        })),
        links: [...t.querySelectorAll('a')].map((a) => ({ href: a.getAttribute('href'), text: text(a), shown: shown(a) })),
        texts: [...t.querySelectorAll('*')].filter((e) => !e.children.length && shown(e)).map(text).filter(Boolean),
        prices: [...t.querySelectorAll('*')].filter((e) => !e.children.length && re.test((e.textContent || '').trim()) && shown(e)).map((e) => ({
          text: e.textContent.trim(),
          struck: getComputedStyle(e).textDecorationLine.includes('line-through') || !!e.closest('s, del'),
        })),
        buttons: [...t.querySelectorAll('button, [role="button"]')].map((b) => ({
          text: text(b),
          // What a tester can read: only the parts with a size, since the desktop label stays collapsed until hover.
          visibleText: [...b.querySelectorAll('*'), b].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && box(e).width > 0).map(text).join(' '),
          label: b.getAttribute('aria-label'),
          quickAdd: b.classList.contains('quick-add-button'),
          hasSvg: !!b.querySelector('svg'),
          place: place(b),
          shown: shown(b),
          onScreen: box(b).width > 0 && box(b).top < innerHeight && box(b).bottom > 0,
        })),
      };
    },
    { path: productPath, src: PRICE_SRC },
  );

export default async function collect(ctx) {
  const { page, site, shot } = ctx;
  const data = {};
  await handlePopups(page);
  try {
    await startAs(ctx, data);
    // 1. An empty wishlist: a new guest's, or a new account's.
    await load(ctx, new URL('/wishlist', site.url).href);
    await page.getByRole('heading', { name: /my wishlist/i }).first().waitFor({ timeout: 30000 });
    await page.getByText(EMPTY).first().waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await shot('empty');
    data.emptyPage = await pageState(ctx);

    // 2. One product, added from its page.
    const add = await openProduct(ctx, data);
    data.product.name = await page.locator('h1').filter({ visible: true }).first().innerText().then((t) => t.trim(), () => null);
    data.product.prices = await pdpPrice(page);
    await add.click({ timeout: 10000 });
    for (let i = 0; i < 30 && !(await headerCount(page)).includes('1'); i++) await page.waitForTimeout(500);
    data.counterAfterAdd = await headerCount(page);

    // 3. The wishlist with that product.
    await page.getByRole('button', { name: HEADER_WISH, exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
    await page.waitForURL(/\/wishlist/, { timeout: 30000 }).catch(() => {});
    if (!pathOf(page).startsWith('/wishlist')) await load(ctx, new URL('/wishlist', site.url).href);
    const path = data.product.path;
    // Relative to each candidate tile, so no "main" in front: a has-filter looks inside the candidate.
    const productLink = page.locator(`a[href="${path}"]`);
    await page.getByRole('main').locator(`a[href="${path}"]`).first().waitFor({ state: 'attached', timeout: 30000 });
    await page.waitForTimeout(2500);
    await shot('wishlist');
    data.listPage = await pageState(ctx);

    // The innermost element holding both the product link and a Quick Add button, as the accent suite finds it.
    const tile = page.getByRole('main').locator('div').filter({ has: productLink }).filter({ has: page.locator('.quick-add-button') }).last();
    data.tileFound = (await tile.count()) > 0;
    data.tile = await readTile(data.tileFound ? tile : page.getByRole('main').locator('div').filter({ has: productLink }).last(), path);
    data.tile.nameMatches = data.tile.texts.some((t) => t.toLowerCase() === (data.product.name || '').toLowerCase());
    if (ctx.viewport === 'desktop') {
      await tile.hover().catch(() => {});
      await page.waitForTimeout(1000);
      data.tileButtonsOnHover = (await readTile(tile, path)).buttons;
      await shot('tile-hover');
    }

    // 4. The tile's image leads back to the product page.
    const imageLink = tile.locator(`a[href="${path}"]`).filter({ has: page.locator('img') }).first();
    await imageLink.scrollIntoViewIfNeeded();
    await imageLink.click({ timeout: 10000 });
    await page.waitForURL((u) => u.pathname === path, { timeout: 30000 }).catch(() => {});
    await page.locator('h1').filter({ visible: true }).first().waitFor({ timeout: 30000 }).catch(() => {});
    data.afterImageClick = {
      path: pathOf(page),
      sameProduct: pathOf(page) === path,
      heading: await page.locator('h1').filter({ visible: true }).first().innerText().then((t) => t.trim(), () => null),
    };
    await shot('after-image-click');
  } catch (e) {
    data.error = e.message.split('\n')[0];
    data.errorAt = (e.message.match(/waiting for (.*)/) || [])[1] ?? null;
    // What covers the page: open dialogs and fixed layers spanning most of the viewport.
    data.covering = await page.evaluate(() => [...document.querySelectorAll('body *')]
      .filter((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return (cs.position === 'fixed' && r.width > innerWidth * 0.8 && r.height > innerHeight * 0.8 && cs.visibility !== 'hidden' && cs.opacity !== '0')
          || (el.getAttribute('aria-modal') === 'true' || el.tagName === 'DIALOG');
      })
      .slice(0, 6)
      .map((el) => ({ tag: el.tagName.toLowerCase(), id: el.id, cls: (el.className?.baseVal ?? el.className ?? '').slice(0, 80), role: el.getAttribute('role'), modal: el.getAttribute('aria-modal'), text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120) })))
      .catch(() => null);
    await shot('error');
  }
  return data;
}
