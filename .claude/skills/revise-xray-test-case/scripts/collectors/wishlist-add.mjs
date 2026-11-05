// GRA-3214 collector, guest session: open a product from the men's listing, click its wishlist button and watch
// the header wishlist count, then open the wishlist from the header icon and look for the product.
import { signIn } from './my-details.mjs';

// WISHLIST_USER=signed-in makes the wishlist collectors sign in on a fresh GraphQL-created account first.
export const WISHLIST_USER = process.env.WISHLIST_USER === 'signed-in' ? 'signed-in' : 'guest';

export async function startAs(ctx, data) {
  data.user = WISHLIST_USER;
  if (WISHLIST_USER !== 'signed-in') return;
  const account = await signIn(ctx);
  data.signIn = { logins: account.logins, tokenSeen: account.tokenSeen };
}

export const MEN_LISTING = { platypus: '/shop/mens', vans: '/shop/mens', skechers: '/shop/men', drmartens: '/shop/men' };
const MAX_PRODUCTS = 6;
const WISH_RE = /wish\s*list/i;
export const ADD_RE = /^\s*add to wish\s*list\s*$/i;
export const HEADER_WISH = 'Toggle Wishlist';
const EXIT_SURVEY = 'Why did you decide to leave today?';
const ACQUISITION_POPUP = '#popup[role="dialog"]';

export async function load({ page, dismissPopups }, url) {
  await page.goto(url, { waitUntil: 'commit', timeout: 90000 });
  await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 });
  await page.waitForTimeout(3000);
  await dismissPopups();
}

export const productLinks = (page) =>
  page.evaluate(() => [
    ...new Set(
      [...document.querySelectorAll('main a[href$=".html"]')]
        .filter((a) => a.getBoundingClientRect().width > 0)
        .map((a) => new URL(a.href).pathname),
    ),
  ]);

// Every element whose label or text mentions the wishlist, with where it sits and whether it shows.
const wishControls = (page) =>
  page.evaluate((src) => {
    const re = new RegExp(src, 'i');
    const text = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
    return [...document.querySelectorAll('button, a, [role="button"]')]
      .filter((e) => re.test(e.getAttribute('aria-label') || '') || re.test(text(e)) || re.test(e.getAttribute('href') || ''))
      .map((e) => {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        return {
          tag: e.tagName.toLowerCase(),
          label: e.getAttribute('aria-label'),
          text: text(e),
          href: e.getAttribute('href'),
          inHeader: !!e.closest('header'),
          shown: r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0',
          onScreen: r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
          pressed: e.getAttribute('aria-pressed'),
          disabled: e.disabled ?? null,
        };
      })
      .filter((c) => c.shown);
  }, WISH_RE.source);

export const visibleTexts = (page) =>
  page.evaluate(() =>
    [...new Set([...document.body.querySelectorAll('a,button,h1,h2,h3,h4,p,span,label,li,div,small,strong')]
      .filter((el) => !el.children.length && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden')
      .map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim())
      .filter((s) => s && s.length < 200))],
  );

export const headerCount = async (page) => {
  const all = page.getByRole('button', { name: HEADER_WISH, exact: true });
  const out = [];
  for (let i = 0; i < (await all.count()); i++) {
    const b = all.nth(i);
    if (await b.isVisible()) out.push((await b.innerText()).replace(/\s+/g, ' ').trim());
  }
  return out;
};

export async function handlePopups(page) {
  await page.addLocatorHandler(page.getByRole('heading', { name: EXIT_SURVEY }), async () => {
    await page.getByRole('button', { name: 'Close popup' }).click();
  });
  // Vans AU's sign-up pop-up: removed rather than closed, the same way the accent suite handles it.
  const popup = page.locator(ACQUISITION_POPUP).filter({ visible: true });
  await page.addLocatorHandler(popup, async () => {
    await popup.evaluate((d) => {
      (d.closest('[class*="bloomreach"]') ?? d).remove();
      document.querySelectorAll('[class*="bloomreach-acquisition-popup"], #overlay.visible').forEach((e) => e.remove());
    });
  });
}

// Opens the first product on the men's listing that shows a wishlist button. Records the paths tried in
// data.tried and the product in data.product, and returns the button.
export async function openProduct(ctx, data) {
  const { page, site } = ctx;
  await load(ctx, new URL(MEN_LISTING[site.id.replace(/-(au|nz)$/, '')], site.url).href);
  // Skechers NZ desktop can still show its loading spinner here, so wait for the product cards.
  let links = [];
  for (let i = 0; i < 45 && !links.length; i++) {
    links = (await productLinks(page)).slice(0, MAX_PRODUCTS);
    if (!links.length) await page.waitForTimeout(1000);
  }
  data.tried = [];
  for (const p of links) {
    await load(ctx, new URL(p, site.url).href);
    const candidate = page.getByRole('button', { name: ADD_RE }).filter({ visible: true }).first();
    const found = await candidate.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false);
    data.tried.push({ path: p, found });
    if (found) {
      data.product = { path: p, title: await page.title() };
      return candidate;
    }
  }
  throw new Error('no product page showed an Add to Wishlist button');
}

export default async function collect(ctx) {
  const { page, site, shot } = ctx;
  const data = {};
  await handlePopups(page);

  try {
    await startAs(ctx, data);
    data.homeHeader = { count: await headerCount(page), controls: (await wishControls(page)).filter((c) => c.inHeader) };
    const add = await openProduct(ctx, data);
    data.product.name = await page.locator('h1').filter({ visible: true }).first().innerText().then((t) => t.trim(), () => null);
    data.pdpControls = await wishControls(page);
    data.counterBefore = await headerCount(page);
    data.addButton = await add.evaluate((e) => {
      let fixed = null;
      for (let n = e; n && n !== document.body; n = n.parentElement) {
        const p = getComputedStyle(n).position;
        if (p === 'fixed' || p === 'sticky') { fixed = p; break; }
      }
      return { text: (e.innerText || '').trim(), label: e.getAttribute('aria-label'), fixed, color: getComputedStyle(e).color, background: getComputedStyle(e).backgroundColor };
    });
    await shot('pdp');

    const before = await visibleTexts(page);
    await add.scrollIntoViewIfNeeded();
    const t0 = Date.now();
    await add.click({ timeout: 10000 });
    let counter = [];
    for (let i = 0; i < 30; i++) {
      counter = await headerCount(page);
      if (counter.includes('1')) break;
      await page.waitForTimeout(500);
    }
    data.counterAfter = counter;
    data.counterMs = Date.now() - t0;
    await page.waitForTimeout(1500);
    const after = await visibleTexts(page);
    data.textsAdded = after.filter((t) => !before.includes(t));
    data.textsRemoved = before.filter((t) => !after.includes(t));
    data.pdpControlsAfter = await wishControls(page);
    data.dialogs = await page.getByRole('dialog').filter({ visible: true }).count();
    await shot('after-add');

    // A tester would use the header icon, so record where it leads before falling back to the URL.
    const icon = page.getByRole('button', { name: HEADER_WISH, exact: true }).filter({ visible: true }).first();
    await icon.click({ timeout: 10000 });
    await page.waitForURL(/\/wishlist/, { timeout: 30000 }).catch(() => {});
    data.iconLeadsTo = new URL(page.url()).pathname;
    if (!data.iconLeadsTo.startsWith('/wishlist')) await load(ctx, new URL('/wishlist', site.url).href);
    const name = data.product.name || '';
    await page.getByText(name, { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(2000);
    const texts = await visibleTexts(page);
    data.wishlist = {
      url: new URL(page.url()).href,
      title: await page.title(),
      headings: await page.getByRole('heading').filter({ visible: true }).allInnerTexts().then((h) => h.map((t) => t.trim()).filter(Boolean).slice(0, 6)),
      headingRow: await page.getByRole('heading', { name: /my wishlist/i }).first().evaluate((h) => (h.parentElement?.innerText || '').replace(/\s+/g, ' ').trim()).catch(() => null),
      breadcrumb: texts.slice(0, 40).filter((t) => /^(home|wishlist|\/)$/i.test(t)),
      nameShown: texts.some((t) => t.toLowerCase() === name.toLowerCase()),
      nameIn: texts.filter((t) => name && t.toLowerCase().includes(name.toLowerCase())).slice(0, 4),
      prices: texts.filter((t) => /^\$[\d,]+(\.\d{2})?$/.test(t)).slice(0, 4),
      empty: texts.includes('You have no items in your list.'),
      signInPrompt: texts.find((t) => /please sign in or register/i.test(t)) ?? null,
      counter: await headerCount(page),
      controls: (await wishControls(page)).filter((c) => !c.inHeader).map((c) => c.text || c.label).slice(0, 6),
    };
    await shot('wishlist');
  } catch (e) {
    data.error = e.message.split('\n')[0];
    await shot('error');
  }
  return data;
}
