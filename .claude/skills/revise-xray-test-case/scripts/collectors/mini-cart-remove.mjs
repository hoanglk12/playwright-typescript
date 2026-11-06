// TEST-889 collector: Quick Add two different products from the listing, open the mini cart from the header cart
// icon, remove one product, then the other, then reload and open it again. WISHLIST_USER=signed-in runs it on a
// fresh GraphQL-created account.
import { handlePopups, startAs } from './wishlist-add.mjs';
import { BAG, OPENER, TILE, bag, readMiniCart, waitFor } from './plp-quick-add.mjs';
import { addTwo, readCart, removeOne } from './cart-remove.mjs';

const bagOnTop = (page) =>
  page.locator(BAG).evaluateAll((els) =>
    els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => {
      const r = e.getBoundingClientRect();
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return { text: (e.innerText || '').replace(/\s+/g, ' ').trim(), label: e.getAttribute('aria-label'), onTop: !!hit && (e.contains(hit) || hit.contains(e)) };
    }));

// On phones the Quick Add size panel stays open after Continue Shopping, and its backdrop covers the header,
// so a tester closes it with its X first. The X is the visible close-like button inside the bottom sheet.
async function closeSizePanel(page) {
  const found = await page.evaluate(() => {
    const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    const bag = [...document.querySelectorAll('[aria-label^="Toggle mini cart"]')].find(shown);
    const r = bag ? bag.getBoundingClientRect() : null;
    const hit = r ? document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) : null;
    const candidates = [...document.querySelectorAll('button')].filter((b) => shown(b) && b.getBoundingClientRect().top > innerHeight / 3)
      .filter((b) => /close/i.test(b.getAttribute('aria-label') || '') || /^\s*[x×✕]\s*$/i.test(b.innerText || ''));
    return {
      cover: hit ? { tag: hit.tagName.toLowerCase(), cls: (hit.className || '').toString().slice(0, 60), label: hit.getAttribute('aria-label') } : null,
      candidates: candidates.map((b) => ({ label: b.getAttribute('aria-label'), text: (b.innerText || '').trim().slice(0, 10), top: Math.round(b.getBoundingClientRect().top) })),
    };
  });
  const first = found.candidates[0];
  if (first) {
    const loc = first.label ? page.getByRole('button', { name: first.label, exact: true }).filter({ visible: true }).last() : page.getByRole('button', { name: /^\s*[x×✕]\s*$/i }).filter({ visible: true }).last();
    found.click = await loc.click({ timeout: 5000 }).then(() => true).catch((e) => e.message.split('\n')[0]);
    await page.waitForTimeout(1200);
  }
  return found;
}

async function openMiniCart(ctx) {
  const { page, dismissPopups } = ctx;
  const out = {};
  await page.evaluate(() => window.scrollTo(0, 0));
  out.bag = await bagOnTop(page);
  if (out.bag.length && !out.bag.some((b) => b.onTop)) {
    out.closedPanel = await closeSizePanel(page);
    out.bagAfterClose = await bagOnTop(page);
  }
  const icon = page.locator(BAG).filter({ visible: true }).first();
  const tap = () => icon.click({ timeout: 10000 }).then(() => true).catch(async () => {
    await dismissPopups();
    return icon.click({ timeout: 10000 }).then(() => true).catch((e) => e.message.split('\n')[0]);
  });
  // Straight after a reload the first tap can be ignored, so tap again only while it's shut. The timeline records
  // whether the panel is open each second after a tap, so a tap that opens and then shuts it shows up.
  out.taps = 0;
  out.timeline = [];
  for (let i = 0; i < 2 && !out.openMs; i++) {
    out.click = await tap();
    out.taps++;
    const t0 = Date.now();
    const seen = [];
    for (let s = 0; s < 8; s++) {
      await page.waitForTimeout(1000);
      const open = (await readMiniCart(page)).inView;
      seen.push(open ? 1 : 0);
      if (open && !out.openMs) out.openMs = Date.now() - t0;
    }
    out.timeline.push(seen.join(''));
  }
  out.url = new URL(page.url()).pathname;
  return out;
}

const panelState = async (page) => {
  const m = await readMiniCart(page);
  return { inView: m.inView, box: m.box, subtotal: m.subtotal, variantLine: m.variantLine, lineLinks: m.lineLinks };
};

export default async function collect(ctx) {
  const { page, shot } = ctx;
  const data = {};
  await handlePopups(page);
  try {
    await startAs(ctx, data);
    data.bagStart = await bag(page);
    // The second ADD TO CART leaves the mini cart open with both products, which is where a tester removes them.
    await addTwo(ctx, data, { keepOpen: true });
    data.bagAfterAdds = await bag(page);
    data.panel = await panelState(page);
    if (!data.panel.inView) {
      data.open = await openMiniCart(ctx);
      data.panel = await panelState(page);
    }
    data.mini = await readCart(page, 'mini');
    await shot('mini-open');
    if (!data.panel.inView) throw new Error('mini cart is not open after the second add');

    data.remove1 = await removeOne(ctx, 1, 'mini');
    data.panelAfter1 = await panelState(page);
    data.miniAfter1 = await readCart(page, 'mini');
    await shot('after-remove-1');

    data.remove2 = await removeOne(ctx, 0, 'mini');
    data.panelAfter2 = await panelState(page);
    data.miniAfter2 = await readCart(page, 'mini');
    data.urlAfter2 = new URL(page.url()).pathname;
    await shot('after-remove-2');

    await page.reload({ waitUntil: 'commit', timeout: 60000 });
    await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 });
    // Let the listing finish rendering before tapping the cart icon, as a tester would.
    data.gridAfterReloadMs = await waitFor(async () => (await page.locator(`${TILE} ${OPENER}`).count()) > 0, 45000);
    await page.waitForTimeout(3000);
    data.bagAfterReload = await bag(page);
    data.reopen = await openMiniCart(ctx);
    data.reloadEmptyMs = await waitFor(async () => !!(await readCart(page, 'mini')).emptyMessage, 20000);
    data.panelAfterReload = await panelState(page);
    data.miniAfterReload = await readCart(page, 'mini');
    await shot('after-reload');
  } catch (e) {
    data.error = e.message.split('\n')[0];
    await shot('error');
  }
  return data;
}
