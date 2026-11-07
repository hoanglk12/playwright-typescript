// TEST-878 collector: top bar and header visibility, header layout, whether both bars stay pinned to the top while
// scrolling to the footer, and the footer's Contact Us link. Colours are not read: campaign themes change them.
// Copy this file as the starting point for another card's collector.
export default async function collect({ page, viewport, scrollToFooter, shot }) {
  const desktop = viewport === 'desktop';
  const header = page.locator('header').first();
  const topBar = page.locator(desktop ? '.top-header-desktop' : '.top-header-mobile').first();
  // Some controls have a hidden twin with the same label (desktop mini cart), so any visible match counts.
  const visible = (name) =>
    header.evaluate(
      (h, n) =>
        [...h.querySelectorAll('[aria-label]')].some((e) => {
          const r = e.getBoundingClientRect();
          return e.getAttribute('aria-label').startsWith(n) && r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
        }),
      name,
    );
  // Where a bar sits on screen, and how it is pinned: the nearest ancestor with position sticky or fixed.
  const place = (loc) =>
    loc.evaluate((el) => {
      const r = el.getBoundingClientRect();
      let pin = null;
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        const p = getComputedStyle(n).position;
        if (p === 'sticky' || p === 'fixed') {
          pin = p;
          break;
        }
      }
      return {
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        width: Math.round(r.width),
        vw: innerWidth,
        shown: r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight,
        pin,
      };
    });
  const bars = async () => ({ scrollY: await page.evaluate(() => Math.round(scrollY)), topBar: await place(topBar), header: await place(header) });
  await shot('top');

  const data = {
    title: await page.title(),
    ...(await bars()),
    menuButton: await visible('Toggle navigation panel'),
    wishlist: await visible('Toggle Wishlist'),
    account: await visible('Toggle My Account'),
    cart: await visible('Toggle mini cart'),
    searchInHeader: (await header.getByPlaceholder(/looking for|find products/i).count()) > 0,
  };
  if (desktop) {
    const men = header.getByRole('link', { name: /^MENS?$/i }).first();
    data.mensLink = { label: (await men.innerText().catch(() => '')).trim(), visible: await men.isVisible().catch(() => false) };
  }

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
  await page.waitForTimeout(1500);
  data.midScroll = await bars();
  await shot('mid');

  await scrollToFooter();
  data.atFooter = await bars();
  const contact = page.locator('footer').getByRole('link', { name: /^contact us$/i }).filter({ visible: true }).first();
  data.footerVisible = await page.locator('footer').first().isVisible().catch(() => false);
  data.contactUs = {
    visible: await contact.isVisible().catch(() => false),
    text: (await contact.innerText().catch(() => '')).trim(),
  };
  await shot('footer');
  return data;
}
