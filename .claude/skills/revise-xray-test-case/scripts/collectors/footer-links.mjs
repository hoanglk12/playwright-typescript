// TEST-888 collector: the core footer links on every site, and where the internal ones land.
// Mobile footers don't collapse, so every link is readable without opening a section.
const CORE = {
  findStore: /^find a store$/i,
  returns: /^returns$/i,
  sizeGuide: /^size guide$/i,
  helpFaq: /^help (&|and) faq/i,
  contactUs: /^contact us$/i,
};
const CLICK = ['findStore', 'returns', 'sizeGuide'];

export default async function collect({ page, site, scrollToFooter, dismissPopups, shot }) {
  const coreLink = (name) => page.locator('footer').first().getByRole('link', { name: CORE[name] }).filter({ visible: true }).first();

  await scrollToFooter();
  await shot('footer');
  const links = {};
  for (const name of Object.keys(CORE)) {
    const link = coreLink(name);
    if (!(await link.count())) {
      links[name] = null;
      continue;
    }
    links[name] = await link.evaluate((a) => {
      let col = a.parentElement;
      while (col && !col.querySelector('h1,h2,h3,h4,h5,h6,[role=heading]')) col = col.parentElement;
      const head = col?.querySelector('h1,h2,h3,h4,h5,h6,[role=heading]');
      return { text: a.innerText.trim(), href: a.getAttribute('href'), target: a.target, column: head?.innerText.trim() ?? null };
    });
  }

  const landed = {};
  for (const name of CLICK) {
    if (!links[name]) continue;
    await page.goto(site.url, { waitUntil: 'commit', timeout: 90000 });
    await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 });
    await page.waitForTimeout(2000);
    await scrollToFooter();
    await dismissPopups();
    const before = page.url();
    try {
      await coreLink(name).click({ timeout: 15000 });
    } catch {
      await dismissPopups();
      await coreLink(name).click({ timeout: 15000 });
    }
    await page.waitForURL((u) => u.href !== before, { timeout: 30000 });
    await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 });
    await page.waitForTimeout(3000);
    await shot(`landed-${name}`);
    landed[name] = await page.evaluate(() => {
      const vis = (e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
      };
      const main = document.querySelector('main');
      // The landing pages have no visible h1, so take the first short line of text in main above the footer.
      const footerTop = document.querySelector('footer')?.getBoundingClientRect().top ?? Infinity;
      const lines = [...(main?.querySelectorAll('h1,h2,h3,h4,p,span,div,button,a') ?? [])]
        .filter((e) => vis(e) && e.children.length === 0 && e.getBoundingClientRect().top < footerTop)
        .map((e) => e.innerText.trim())
        .filter((t) => t.length > 2 && t.length < 40);
      return {
        url: location.href,
        title: document.title,
        h1: [...document.querySelectorAll('h1')].filter(vis).map((h) => h.innerText.trim()).filter(Boolean),
        firstLines: lines.slice(0, 8),
        storeLocator: /store locator/i.test(main?.innerText ?? ''),
        returnTabs: ['return in store', 'return by post'].map((t) => lines.some((l) => l.toLowerCase() === t)),
        sizeHeading: lines.find((l) => /size/i.test(l) && /guide|chart/i.test(l)) ?? null,
        notFound: /page not found|404|we can.t find/i.test(main?.innerText ?? ''),
        mainChars: (main?.innerText ?? '').length,
      };
    });
  }
  return { links, landed };
}
