// TEST-885 collector: the login panel from the header icon, an empty LOGIN, a real login with a fresh
// GraphQL-created account, then MY ACCOUNT from the signed-in panel.
import { createAccount, openAccount, panel, panelState, text } from './forgot-password.mjs';

const PASSWORD = process.env.GRA_TEST_PASSWORD || 'Johncena5';
const LOGIN = /^\s*(login|log in|sign in)\s*$/i;
const accountPanel = (page) => page.getByRole('complementary').filter({ hasText: /sign out|log ?out/i }).first();

// A closed account panel stays full size with opacity 0 (and others sit off screen), so Playwright
// still calls it visible.
const onScreen = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    for (let e = el; e; e = e.parentElement) if (getComputedStyle(e).opacity === '0') return false;
    return r.width > 0 && r.left < innerWidth - 10 && r.right > 10;
  }).catch(() => false);

// Visible leaf texts in the login panel, so errors show up as the difference after a submit.
const panelTexts = (page) =>
  panel(page).evaluate((root) =>
    [...root.querySelectorAll('p,span,label,div,small,li')]
      .filter((el) => el.getBoundingClientRect().width > 0 && !el.children.length)
      .map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim())
      .filter((s) => s && s.length < 200),
  );

export default async function collect(ctx) {
  const { page, site, shot } = ctx;
  const data = {};
  const stage = async (name, fn) => {
    try {
      data[name] = await fn();
    } catch (e) {
      data[name] = { error: e.message.split('\n')[0] };
      await shot(`${name}-error`);
      throw e;
    }
  };

  try {
    const account = await createAccount(page, site);
    data.account = account.email;

    await stage('panel', async () => {
      await openAccount(ctx);
      await page.waitForTimeout(2000);
      await shot('login-panel');
      return panelState(page);
    });

    await stage('empty', async () => {
      const before = await panelTexts(page);
      await panel(page).getByRole('button', { name: LOGIN }).first().click({ timeout: 10000 });
      await page.waitForTimeout(2500);
      const after = await panelTexts(page);
      await shot('empty-login');
      return { errors: after.filter((t) => !before.includes(t)), panelOpen: await panel(page).isVisible() };
    });

    await stage('login', async () => {
      const p = panel(page);
      await p.locator('input[name="email"], input[type="email"]').first().fill(account.email);
      await p.locator('input[type="password"]').first().fill(PASSWORD);
      await p.getByRole('button', { name: LOGIN }).first().click();
      // Login closes the panel on Vans, and the header icon turns into the account's initials.
      await page.waitForFunction(() => !/qa\.[a-z]+\./.test(document.querySelector('input[name="email"]')?.value || '') || !document.querySelector('input[name="email"]')?.offsetWidth, null, { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(3000);
      await shot('logged-in');
      const toggle = page.getByRole('button', { name: /toggle my account/i }).filter({ visible: true }).first();
      return {
        panelOnScreen: await onScreen(accountPanel(page)),
        headerButtons: await page.locator('header button[aria-label], header a[aria-label]').evaluateAll((els) =>
          els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => `${e.getAttribute('aria-label')}=${e.innerText.trim()}`)),
        icon: text(await toggle.innerText().catch(() => '')),
        url: new URL(page.url()).pathname,
      };
    });

    await stage('accountPanel', async () => {
      const signedIn = accountPanel(page);
      const toggle = page.getByRole('button', { name: /toggle my account/i }).filter({ visible: true }).first();
      const home = page.url();
      // On phones the signed-in icon goes straight to the account page instead of opening the panel.
      for (let i = 0; i < 3 && !(await onScreen(signedIn)) && page.url() === home; i++) {
        await toggle.click({ timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(3000);
      }
      const open = await onScreen(signedIn);
      // Platypus shows "Loading..." before the greeting.
      if (open) await signedIn.getByText(/^\s*hi\b/i).first().waitFor({ timeout: 15000 }).catch(() => {});
      await shot('account-panel');
      return { open, url: new URL(page.url()).pathname, panel: open ? text(await signedIn.innerText()).slice(0, 300) : null };
    });

    await stage('myAccount', async () => {
      const signedIn = accountPanel(page);
      let link = null;
      if (data.accountPanel.open) {
        const el = signedIn.getByText(/^\s*my account\s*$/i).first();
        link = await el.evaluate((e) => (e.closest('a') ? `a ${e.closest('a').getAttribute('href')}` : e.tagName));
        const from = page.url();
        await el.click({ timeout: 10000 });
        await page.waitForURL((u) => u.href !== from, { timeout: 30000 }).catch(() => {});
      }
      await page.locator('main').first().waitFor({ state: 'visible', timeout: 30000 });
      await page.getByText(account.email).first().waitFor({ timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(2000);
      await shot('my-account');
      return {
        link,
        ...(await page.evaluate((email) => {
          const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left < innerWidth && r.right > 0; };
          const t = (el) => (el.innerText || '').replace(/\s+/g, ' ').trim();
          const main = document.querySelector('main') || document.body;
          return {
            url: location.pathname,
            title: document.title,
            texts: [...main.querySelectorAll('a,button,h1,h2,h3,h4,p,span,li,div')]
              .filter((el) => vis(el) && !el.children.length).map(t).filter((s) => s && s.length < 60).slice(0, 30),
            emailShown: main.innerText.includes(email),
          };
        }, account.email)),
        panelStillOpen: await onScreen(signedIn),
      };
    });
  } catch {
    // The failing stage already recorded its error and a screenshot.
  }
  return data;
}
