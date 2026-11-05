// GRA-3409 collector: add two products from their pages, remove one with the heart on its wishlist tile,
// reload, then Delete All Items, the way the accent suite's wishlist.spec.ts does it.
// WISHLIST_USER=signed-in runs the same flow on a fresh GraphQL-created account instead of a guest.
import { ADD_RE, HEADER_WISH, MEN_LISTING, handlePopups, headerCount, load, productLinks, startAs, visibleTexts } from './wishlist-add.mjs';

const EMPTY = 'You have no items in your list.';
const DELETE_ALL = 'Delete All Items';
const MAX_PRODUCTS = 8;

const pathOf = (page) => new URL(page.url()).pathname;
const productLink = (page, p) => page.locator(`a[href="${p.path}"]`);
// The innermost element holding the product link and its Quick Add button, as the accent suite finds a tile.
const tileOf = (page, p) =>
  page.getByRole('main').locator('div').filter({ has: productLink(page, p) }).filter({ has: page.locator('.quick-add-button') }).last();

async function waitFor(check, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await check()) return Date.now() - t0;
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

async function listState(page, products) {
  const texts = await visibleTexts(page);
  const listed = [];
  for (const p of products) listed.push({ name: p.name, tiles: await tileOf(page, p).count(), nameShown: texts.some((t) => t.toLowerCase() === (p.name || '').toLowerCase()) });
  return {
    path: pathOf(page),
    title: await page.title(),
    headingRow: await page.getByRole('heading', { name: /my wishlist/i }).first().evaluate((h) => (h.parentElement?.innerText || '').replace(/\s+/g, ' ').trim()).catch(() => null),
    counter: await headerCount(page),
    listed,
    empty: texts.includes(EMPTY),
    deleteAll: texts.includes(DELETE_ALL),
    signInPrompt: texts.find((t) => /please sign in or register/i.test(t)) ?? null,
  };
}

async function clickAndDiff(page, click, done) {
  const before = await visibleTexts(page);
  await click();
  const ms = await waitFor(done, 30000);
  await page.waitForTimeout(1500);
  const after = await visibleTexts(page);
  return { ms, added: after.filter((t) => !before.includes(t)), removed: before.filter((t) => !after.includes(t)).slice(0, 12) };
}

export default async function collect(ctx) {
  const { page, site, shot } = ctx;
  const data = { dialogs: [] };
  page.on('dialog', async (d) => {
    data.dialogs.push({ type: d.type(), message: d.message() });
    await d.accept();
  });
  await handlePopups(page);
  try {
    await startAs(ctx, data);
    data.counterStart = await headerCount(page);

    // 1. Two products from the men's listing, each added from its own page.
    await load(ctx, new URL(MEN_LISTING[site.id.replace(/-(au|nz)$/, '')], site.url).href);
    let links = [];
    for (let i = 0; i < 45 && !links.length; i++) {
      links = (await productLinks(page)).slice(0, MAX_PRODUCTS);
      if (!links.length) await page.waitForTimeout(1000);
    }
    data.products = [];
    for (const path of links) {
      if (data.products.length === 2) break;
      await load(ctx, new URL(path, site.url).href);
      const add = page.getByRole('button', { name: ADD_RE }).filter({ visible: true }).first();
      if (!(await add.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false))) continue;
      const expected = String(data.products.length + 1);
      const product = {
        path,
        url: page.url(),
        name: await page.locator('h1').filter({ visible: true }).first().innerText().then((t) => t.trim(), () => null),
        label: (await add.innerText()).trim(),
      };
      await add.scrollIntoViewIfNeeded();
      await add.click({ timeout: 10000 });
      product.counterMs = await waitFor(async () => (await headerCount(page)).includes(expected));
      product.counterAfter = await headerCount(page);
      data.products.push(product);
      await shot(`added-${expected}`);
    }
    if (data.products.length < 2) throw new Error(`only ${data.products.length} product page(s) showed an Add to Wishlist button`);
    const [first, second] = data.products;

    // 2. The wishlist, opened from the header heart.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: HEADER_WISH, exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
    await page.waitForURL(/\/wishlist/, { timeout: 30000 }).catch(() => {});
    data.iconLeadsTo = pathOf(page);
    if (!data.iconLeadsTo.startsWith('/wishlist')) await load(ctx, new URL('/wishlist', site.url).href);
    await waitFor(async () => (await tileOf(page, first).count()) > 0 && (await tileOf(page, second).count()) > 0, 30000);
    await page.waitForTimeout(2000);
    data.twoItems = await listState(page, data.products);
    await shot('two-items');

    // 3. Remove the first product with the heart on its tile.
    const tile = tileOf(page, first);
    data.tileButtons = await tile.evaluate((t) =>
      [...t.querySelectorAll('button, [role="button"]')].map((b) => {
        const r = b.getBoundingClientRect();
        const img = t.querySelector('img')?.getBoundingClientRect();
        return {
          name: b.getAttribute('aria-label') || (b.innerText || '').trim() || b.getAttribute('title'),
          text: (b.innerText || '').trim(),
          hasSvg: !!b.querySelector('svg'),
          quickAdd: b.classList.contains('quick-add-button'),
          shown: r.width > 0,
          // Where it sits on the photo, as a tester would describe it.
          onPhoto: img ? { right: Math.round(img.right - r.right), top: Math.round(r.top - img.top) } : null,
        };
      }),
    );
    const remove = tile.getByRole('button', { name: 'Justify' }).filter({ has: page.locator('svg') }).first();
    data.removeButtonFound = (await remove.count()) > 0;
    data.remove = await clickAndDiff(page, () => remove.click({ timeout: 10000 }), async () => (await tileOf(page, first).count()) === 0 && (await headerCount(page)).includes('1'));
    data.afterRemove = await listState(page, data.products);
    await shot('after-remove');

    // 4. The removal survives a reload.
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitFor(async () => (await tileOf(page, second).count()) > 0, 30000);
    await tileOf(page, second).getByText(second.name, { exact: true }).first().waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2000);
    data.afterReload = await listState(page, data.products);
    await shot('after-reload');

    // 5. Delete All Items empties the list.
    const deleteAll = page.getByText(DELETE_ALL, { exact: true }).filter({ visible: true }).first();
    data.deleteAllControl = await deleteAll.evaluate((e) => ({ tag: e.tagName.toLowerCase(), role: e.getAttribute('role'), closestButton: !!e.closest('button'), closestLink: !!e.closest('a') })).catch(() => null);
    data.deleteAll = await clickAndDiff(page, () => deleteAll.click({ timeout: 10000 }), async () => (await page.getByText(EMPTY).filter({ visible: true }).count()) > 0);
    data.afterDeleteAll = await listState(page, data.products);
    await shot('after-delete-all');

    // 6. Still empty after another reload.
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.getByRole('heading', { name: /my wishlist/i }).first().waitFor({ timeout: 30000 }).catch(() => {});
    await waitFor(async () => (await page.getByText(EMPTY).filter({ visible: true }).count()) > 0, 20000);
    await page.waitForTimeout(1500);
    data.emptyAfterReload = await listState(page, data.products);
  } catch (e) {
    data.error = e.message.split('\n')[0];
    await shot('error');
  }
  return data;
}
