// TEST-883 collector: the JOIN NOW form. An empty SIGN UP, a real sign-up with a fresh Mailinator
// address, the welcome email, then the same email again from a second, signed-out browser.
import { closePopups, openAccount, text } from './forgot-password.mjs';

const PASSWORD = 'Signup123';
const SIGN_UP = /^\s*sign up\s*$/i;
const form = (page) => page.getByRole('complementary').filter({ has: page.locator('input[name="customer.firstname"]') }).first();

async function openJoin(ctx) {
  const { page } = ctx;
  await openAccount(ctx);
  await page.getByRole('complementary').getByRole('button', { name: /^\s*join now\s*$/i }).first().click({ timeout: 10000 });
  await form(page).locator('input[name="customer.firstname"]').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(1500);
}

// Visible leaf texts in the form, so errors show up as the difference after a submit.
const formTexts = (page) =>
  form(page).evaluate((root) =>
    [...root.querySelectorAll('p,span,label,div,small,li')]
      .filter((el) => el.getBoundingClientRect().width > 0 && !el.children.length)
      .map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim())
      .filter((s) => s && s.length < 200),
  );

async function submit(page) {
  const button = form(page).getByRole('button', { name: SIGN_UP }).first();
  await button.scrollIntoViewIfNeeded().catch(() => {});
  await button.click({ timeout: 10000 });
}

async function fill(page, data) {
  const f = form(page);
  for (const [name, value] of Object.entries(data)) await f.locator(`input[name="${name}"]`).first().fill(value);
}

async function readInbox(context, inbox) {
  // Mailinator's phone layout has no inbox table, so read mail in a desktop-sized browser.
  const desktop = await context.browser().newContext({ viewport: { width: 1400, height: 900 } });
  const mail = await desktop.newPage();
  try {
    const end = Date.now() + 180000;
    while (Date.now() < end) {
      await mail.goto(`https://www.mailinator.com/v4/public/inboxes.jsp?to=${inbox}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await mail.waitForTimeout(6000);
      const rows = (await mail.locator('table tbody tr').allInnerTexts()).map(text).filter((r) => !/^From Subject/.test(r));
      if (rows.length) {
        await mail.locator('table tbody tr').filter({ hasText: /welcome/i }).first().click({ timeout: 5000 }).catch(() => mail.locator('table tbody tr').nth(1).click());
        await mail.waitForTimeout(4000);
        const body = text(await mail.frameLocator('#html_msg_body').locator('body').innerText({ timeout: 20000 }).catch(() => ''));
        return { rows, body: body.slice(0, 900) };
      }
      await mail.waitForTimeout(10000);
    }
    return { rows: [], error: 'no email within 3 minutes' };
  } finally {
    await desktop.close();
  }
}

export default async function collect(ctx) {
  const { page, site, shot } = ctx;
  const inbox = `qa.${site.id.replace('-', '')}.join${Date.now()}`;
  const email = `${inbox}@mailinator.com`;
  const data = { account: email };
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
    await stage('empty', async () => {
      await openJoin(ctx);
      const before = await formTexts(page);
      await submit(page);
      await page.waitForTimeout(2500);
      const after = await formTexts(page);
      await shot('empty-submit');
      return { heading: before[0], errors: after.filter((t) => !before.includes(t)) };
    });

    await stage('signUp', async () => {
      await fill(page, { 'customer.firstname': 'Qa', 'customer.lastname': 'Join', 'customer.email': email, password: PASSWORD });
      // After the empty submit, the first SIGN UP click on a refilled form can do nothing (Vans AU).
      const panel = page.getByRole('complementary').filter({ hasText: /sign out|log ?out/i }).first();
      let ok = false;
      let clicks = 0;
      while (!ok && clicks < 3) {
        await page.keyboard.press('Tab');
        await submit(page);
        clicks++;
        ok = await panel.waitFor({ state: 'visible', timeout: 20000 }).then(() => true).catch(() => false);
      }
      await page.waitForTimeout(2000);
      await shot('signed-up');
      return {
        signedIn: ok,
        clicks,
        panel: ok ? text(await panel.innerText()).slice(0, 300) : null,
        formStillOpen: await form(page).isVisible().catch(() => false),
        formErrors: ok ? null : (await formTexts(page).catch(() => [])).slice(0, 40),
        url: new URL(page.url()).pathname,
      };
    });

    await stage('mail', () => readInbox(page.context(), inbox));

    await stage('duplicate', async () => {
      const other = await page.context().browser().newContext({ viewport: page.viewportSize(), userAgent: await page.evaluate(() => navigator.userAgent), isMobile: ctx.viewport === 'mobile', hasTouch: ctx.viewport === 'mobile', locale: 'en-AU' });
      const p2 = await other.newPage();
      try {
        await p2.goto(site.url, { waitUntil: 'commit', timeout: 90000 });
        await p2.locator('main').first().waitFor({ state: 'visible', timeout: 60000 });
        await p2.waitForTimeout(4000);
        const ctx2 = { ...ctx, page: p2, dismissPopups: async () => { await p2.keyboard.press('Escape'); } };
        await closePopups(ctx2);
        await openJoin(ctx2);
        const before = await formTexts(p2);
        await fill(p2, { 'customer.firstname': 'Qa', 'customer.lastname': 'Join', 'customer.email': email, password: PASSWORD });
        await submit(p2);
        await p2.waitForTimeout(6000);
        const after = await formTexts(p2).catch(() => []);
        await p2.screenshot({ path: undefined }).catch(() => {});
        const signedIn = await p2.getByRole('complementary').filter({ hasText: /sign out|log ?out/i }).first().isVisible().catch(() => false);
        return { errors: after.filter((t) => !before.includes(t)), signedIn };
      } finally {
        await other.close();
      }
    });
  } catch {
    // The failing stage already recorded its error and a screenshot.
  }
  return data;
}
