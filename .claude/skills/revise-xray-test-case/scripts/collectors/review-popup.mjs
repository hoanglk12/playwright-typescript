// TEST-844 collector: opens a rated product from the men's listing, taps a rating star in the
// reviews section and records the Bazaarvoice review pop-up: whether it stays on the same page,
// which rating comes pre-selected, and every field, checkbox and button in it. Nothing is
// submitted: the submit request is aborted, and the probe never presses Submit anyway.
const MEN_LISTING = { platypus: '/shop/mens', vans: '/shop/mens', skechers: '/shop/men', drmartens: '/shop/men' };
const MAX_PRODUCTS = 4;
const INLINE_RATING = '[data-product-id] [data-bv-show="inline_rating"]';
const RATED = /[1-9]\.\d out of 5 stars/i;
const REVIEWS = '[data-bv-show="reviews"]';
// Full name: "Select to rate the item with 5 stars. This action will open submission form."
const STAR = /^Select to rate the item with \d stars?\./i;
const SUBMIT_REQUEST = /progressiveSubmit|submitreview|submit\.json/i;

async function load({ page, dismissPopups }, url) {
  await page.goto(url, { waitUntil: 'commit', timeout: 90000 });
  await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 });
  await page.waitForTimeout(3000);
  await dismissPopups();
}

const waitFor = async (page, fn, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn().catch(() => false)) return true;
    await page.waitForTimeout(500);
  }
  return false;
};

// Inline ratings render as their cards scroll into view.
async function ratedProductLinks(page) {
  for (let i = 0; i < 12; i++) {
    if ((await page.locator(INLINE_RATING).filter({ hasText: RATED }).count()) >= MAX_PRODUCTS) break;
    await page.evaluate(() => window.scrollBy(0, 900));
    await page.waitForTimeout(700);
  }
  const rated = page.locator(INLINE_RATING).filter({ hasText: RATED });
  const links = [];
  for (let i = 0; i < Math.min(await rated.count(), MAX_PRODUCTS); i++) {
    const href = await rated.nth(i).evaluate((el) => el.closest('[data-product-id]')?.querySelector('a[href$=".html"]')?.href);
    if (href && !links.includes(href)) links.push(href);
  }
  return links;
}

// Centre the control and check it is what a tap there would hit. Bazaarvoice lives in a shadow
// root, so hit-test from that root rather than the document.
const reachable = (locator) =>
  locator
    .evaluate((el) => {
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const root = el.getRootNode();
      const hit = (root.elementFromPoint ? root : document).elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return hit === el || el.contains(hit);
    })
    .catch(() => false);

async function tap({ page, dismissPopups }, locator) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await locator.click({ timeout: 8000 });
      return attempt === 1 ? 'click' : 'click-after-popup';
    } catch {
      // Vans AU's "Join The Crew" sign-up dialog can open late, and only its own button closes it.
      await page
        .getByRole('dialog', { name: /join the crew|10% off/i })
        .getByRole('button', { name: 'Close popup' })
        .click({ timeout: 3000 })
        .catch(() => {});
      await dismissPopups();
      await page.waitForTimeout(1500);
    }
  }
  return 'blocked';
}

// Opens a rated product from the men's listing and taps its fifth review star. Returns what it
// recorded on the way, plus the pop-up when it opened. The TEST-843 collector reuses this.
export async function openPopup(ctx) {
  const { page, site, shot } = ctx;
  const origin = new URL(site.url).origin;
  const brand = new URL(site.url).hostname.split('.')[0].replace(/^stag-/, '').replace(/-(au|nz)$/, '');
  const data = { listing: MEN_LISTING[brand], tried: [] };

  await load(ctx, new URL(MEN_LISTING[brand], origin).href);
  const links = await ratedProductLinks(page);
  data.ratedOnListing = links.length;
  if (!links.length) return { data: { ...data, error: 'no rated product on the listing' }, dialog: null };

  let stars = null;
  for (const href of links) {
    await load(ctx, href);
    const reviews = page.locator(REVIEWS).filter({ hasText: /overall rating/i });
    const ready = await waitFor(page, async () => (await reviews.count()) > 0, 30000);
    const candidate = page.getByRole('button', { name: STAR });
    const count = ready ? await candidate.count() : 0;
    data.tried.push({ path: new URL(href).pathname, reviews: ready, stars: count });
    if (count >= 5) {
      stars = candidate;
      break;
    }
  }
  if (!stars) return { data: { ...data, error: 'no PDP with rating stars in the reviews section' }, dialog: null };

  data.pdp = { path: new URL(page.url()).pathname, title: await page.title() };
  data.starLabels = await stars.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || e.textContent.trim()));
  data.writeAReview = await page.getByText(/^write a review$/i).filter({ visible: true }).count();

  // "1 review with 5 stars." in Rating Snapshot is a filter button, so match the full prefix.
  const fifth = page.getByRole('button', { name: /^Select to rate the item with 5 stars\./i }).first();
  data.starsReachableOnLoad = await reachable(fifth);
  if (!data.starsReachableOnLoad) {
    // Mobile folds the reviews into a collapsed accordion row. Its content keeps a size,
    // so isVisible() says yes while a tap lands on something else.
    // Bazaarvoice's own "Reviews" heading sits inside the folded section, so take the match a tap reaches.
    const matches = page.getByText(/^\s*reviews\s*$/i).filter({ visible: true });
    let toggle = matches.last();
    for (let i = 0; i < (await matches.count()); i++) {
      if (await reachable(matches.nth(i))) {
        toggle = matches.nth(i);
        break;
      }
    }
    data.reviewsToggle = {
      label: (await toggle.innerText().catch(() => null))?.trim() ?? null,
      tag: await toggle.evaluate((e) => `${e.tagName.toLowerCase()} ${e.getAttribute('role') ?? ''}`).catch(() => null),
    };
    await shot('reviews-closed');
    data.reviewsToggle.tap = await tap(ctx, toggle);
    data.reviewsToggle.starsReachable = await waitFor(page, () => reachable(fifth), 15000);
  }
  await fifth.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(1000);
  await shot('reviews');

  const urlBefore = page.url();
  const pagesBefore = page.context().pages().length;
  data.starTap = await tap(ctx, fifth);

  const dialog = page.getByRole('dialog').filter({ hasText: /my review/i });
  const nickname = dialog.getByRole('textbox', { name: /nickname/i });
  data.opened = await waitFor(page, async () => (await nickname.count()) > 0 && (await nickname.first().isVisible()), 20000);
  await page.waitForTimeout(1500);
  data.samePage = page.url() === urlBefore;
  data.newTabs = page.context().pages().length - pagesBefore;
  if (!data.opened) {
    await shot('no-dialog');
    return { data, dialog: null };
  }
  return { data, dialog: dialog.first() };
}

export default async function collect(ctx) {
  const { page, shot } = ctx;
  const blocked = [];
  await page.route(SUBMIT_REQUEST, (route) => {
    if (/initiateSubmit/i.test(route.request().url())) return route.continue();
    blocked.push(route.request().url().split('?')[0]);
    return route.abort();
  });

  const { data, dialog } = await openPopup(ctx);
  if (!dialog) return data;

  data.dialog = await dialog.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      box: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      viewport: { w: innerWidth, h: innerHeight },
      iframes: el.querySelectorAll('iframe').length,
    };
  });
  data.aria = await dialog.ariaSnapshot();
  data.text = (await dialog.innerText()).replace(/\n{2,}/g, '\n').split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 60);
  data.textboxes = await dialog.getByRole('textbox').evaluateAll((els) =>
    els.map((e) => ({ label: e.getAttribute('aria-label'), name: e.name, type: e.type, required: e.required || e.getAttribute('aria-required') })),
  );
  data.radiosChecked = await dialog.getByRole('radio').evaluateAll((els) => els.filter((e) => e.checked).map((e) => e.id || e.value));
  data.checkboxes = await dialog.getByRole('checkbox').evaluateAll((els) => els.map((e) => ({ id: e.id, label: e.labels?.[0]?.innerText?.trim().slice(0, 120) })));
  data.buttons = await dialog.getByRole('button').evaluateAll((els) =>
    els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 60)),
  );
  await shot('dialog');

  const submit = dialog.getByRole('button', { name: /^submit\b/i });
  if (await submit.count()) {
    await submit.first().scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(800);
    await shot('dialog-bottom');
  }
  data.blocked = blocked;
  return data;
}
