// TEST-884 collector: wrong-password error, the "Forgot your password?" panel and its Cancel, then the
// whole reset: Send, read the email from a public Mailinator inbox, open the link, set a new password
// and log in with it. Each run creates its own disposable account through GraphQL, so the suite's
// fixed test accounts keep their passwords.
const PASSWORD = process.env.GRA_TEST_PASSWORD || 'Johncena5';
const WRONG_PASSWORD = 'InvalidPass_00!';
const NEW_PASSWORD = 'Resetpass9';

export const text = (s) => (s || '').replace(/\s+/g, ' ').trim();

const CREATE_CUSTOMER = `mutation ($email: String!, $firstname: String!, $lastname: String!, $password: String!, $phone_number: String!) {
  createCustomer(input: { email: $email, firstname: $firstname, lastname: $lastname, password: $password,
    phone_number: $phone_number, is_subscribed: false, loyalty_program_status: false }) { customer { email } } }`;

export async function createAccount(page, site) {
  const inbox = `qa.${site.id.replace('-', '')}.reset${Date.now()}`;
  const email = `${inbox}@mailinator.com`;
  const headers = { 'Content-Type': 'application/json' };
  if (site.id.endsWith('-nz')) headers.Store = 'nz';
  const res = await page.request.post(new URL('/graphql', site.url).href, {
    headers,
    data: { query: CREATE_CUSTOMER, variables: { email, firstname: 'Qa', lastname: 'Reset', password: PASSWORD, phone_number: '0412345678' } },
  });
  const body = await res.json();
  if (body.errors?.length) throw new Error(`createCustomer: ${body.errors[0].message}`);
  return { inbox, email };
}

export async function closePopups({ page, dismissPopups }) {
  await dismissPopups();
  await page.getByRole('dialog', { name: /join the crew|10% off/i }).getByRole('button', { name: 'Close popup' }).click({ timeout: 2000 }).catch(() => {});
}

export const panel = (page) => page.getByRole('complementary').filter({ has: page.locator('input[name="email"], input[type="email"]') }).first();

export async function openAccount(ctx) {
  const { page } = ctx;
  await closePopups(ctx);
  const toggle = page.getByRole('button', { name: /toggle my account/i }).filter({ visible: true }).first();
  const emailBox = panel(page).locator('input[name="email"], input[type="email"]').first();
  // Vans AU and Skechers NZ often ignore the first click, as the account page object's openModal() notes.
  // Re-click only while the panel is still shut, or the click closes it again.
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt === 0) await toggle.hover({ timeout: 15000 }).catch(() => {});
    await toggle.click({ timeout: 15000 }).catch(async () => {
      await closePopups(ctx);
      await toggle.click({ timeout: 15000 });
    });
    if (await emailBox.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false)) break;
    await closePopups(ctx);
  }
  await emailBox.waitFor({ state: 'visible', timeout: 5000 });
  await page.waitForTimeout(1000);
}

// Visible headings and buttons in the account panel.
export const panelState = (page) =>
  panel(page).evaluate((root) => {
    const vis = (el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden';
    const t = (el) => (el.innerText || el.value || '').replace(/\s+/g, ' ').trim();
    return {
      headings: [...root.querySelectorAll('h1,h2,h3,h4')].filter(vis).map(t).filter(Boolean),
      buttons: [...root.querySelectorAll('button, input[type=submit]')].filter(vis).map(t).filter(Boolean),
      inputs: [...root.querySelectorAll('input')].filter(vis).map((i) => ({ name: i.name, type: i.type, placeholder: i.placeholder, value: i.value })),
      labels: [...root.querySelectorAll('label, p, span, div')].filter((el) => vis(el) && !el.children.length).map(t).filter((s) => s && s.length < 120).slice(0, 25),
    };
  });

const panelText = (page) => panel(page).innerText().then(text).catch(() => '');

export async function waitForText(locator, re, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const m = (await locator.innerText().catch(() => '')).match(re);
    if (m) return text(m[0]);
    await locator.page().waitForTimeout(500);
  }
  return null;
}

async function readResetEmail(context, inbox) {
  const mail = await context.newPage();
  try {
    const end = Date.now() + 180000;
    while (Date.now() < end) {
      await mail.goto(`https://www.mailinator.com/v4/public/inboxes.jsp?to=${inbox}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const row = mail.getByText(/reset your password/i).first();
      if (await row.waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false)) {
        const rowText = text(await row.locator('xpath=ancestor::tr[1]').innerText().catch(() => ''));
        await row.click();
        const frame = mail.frameLocator('#html_msg_body');
        const link = frame.locator('a[href*="createPassword"], a[href*="resetpassword" i]').first();
        await link.waitFor({ state: 'attached', timeout: 30000 });
        return {
          rowText,
          href: await link.getAttribute('href'),
          linkText: text(await link.innerText().catch(() => '')),
          body: text(await frame.locator('body').innerText().catch(() => '')).slice(0, 800),
        };
      }
      await mail.waitForTimeout(10000);
    }
    return { error: 'no reset email within 3 minutes' };
  } finally {
    await mail.close();
  }
}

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

    await stage('login', async () => {
      await openAccount(ctx);
      const p = panel(page);
      const before = await panelState(page);
      await p.locator('input[name="email"], input[type="email"]').first().fill(account.email);
      await p.locator('input[type="password"]').first().fill(WRONG_PASSWORD);
      await p.getByRole('button', { name: /^\s*(login|log in|sign in)\s*$/i }).first().click();
      const error = await waitForText(p, /[^.\n]*(doesn't match|do not match|incorrect|disabled temporarily)[^\n]*/i);
      await shot('wrong-password');
      const resetLink = await p.getByRole('link', { name: /reset your password/i }).count();
      return { before, error, resetLinkInError: resetLink > 0 };
    });

    await stage('forgotPanel', async () => {
      await panel(page).getByText(/^\s*forgot your password\??\s*$/i).first().click({ timeout: 10000 });
      await page.waitForTimeout(1500);
      const state = await panelState(page);
      await shot('forgot-panel');
      return state;
    });

    await stage('cancel', async () => {
      await panel(page).getByRole('button', { name: /^\s*cancel\s*$/i }).first().click({ timeout: 10000 });
      await page.waitForTimeout(1500);
      await shot('after-cancel');
      // On Platypus AU Cancel closes the whole account panel instead of going back to the login form.
      const open = await panel(page).isVisible().catch(() => false);
      return { panelOpen: open, state: open ? await panelState(page) : null };
    });

    await stage('send', async () => {
      if (!(await panel(page).isVisible().catch(() => false))) await openAccount(ctx);
      await panel(page).getByText(/^\s*forgot your password\??\s*$/i).first().click({ timeout: 10000 });
      await page.waitForTimeout(1500);
      const p = panel(page);
      const emailBox = p.locator('input[name="email"], input[type="email"]').filter({ visible: true }).first();
      const prefilled = await emailBox.inputValue().catch(() => null);
      await emailBox.fill(account.email);
      await p.getByRole('button', { name: /^\s*send\s*$/i }).first().click({ timeout: 10000 });
      // The form is replaced by the confirmation, so the email-input panel locator no longer matches.
      const done = page.getByRole('complementary').filter({ hasText: /associated with|you will receive/i }).first();
      await done.waitFor({ state: 'visible', timeout: 30000 });
      await shot('sent');
      return { prefilled, confirmation: text(await done.innerText()) };
    });

    await stage('mail', () => readResetEmail(page.context(), account.inbox));
    if (!data.mail?.href) return data;

    await stage('resetPage', async () => {
      await page.goto(data.mail.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.locator('input[name="newPassword"], input[type="password"]').first().waitFor({ state: 'visible', timeout: 45000 });
      await page.waitForTimeout(2000);
      await closePopups(ctx);
      await shot('reset-page');
      return page.evaluate(() => {
        const vis = (el) => el.getBoundingClientRect().width > 0;
        const t = (el) => (el.innerText || el.value || '').replace(/\s+/g, ' ').trim();
        const main = document.querySelector('main') || document.body;
        return {
          url: location.pathname + location.search.replace(/token=[^&]+/, 'token=…'),
          title: document.title,
          headings: [...main.querySelectorAll('h1,h2,h3')].filter(vis).map(t).filter(Boolean),
          buttons: [...main.querySelectorAll('button, input[type=submit], a.button')].filter(vis).map(t).filter(Boolean),
          inputs: [...main.querySelectorAll('input')].filter(vis).map((i) => ({ name: i.name, type: i.type, placeholder: i.placeholder, value: i.value })),
          texts: [...main.querySelectorAll('p, span, label, div')].filter((el) => vis(el) && !el.children.length).map(t).filter((s) => s && s.length < 160).slice(0, 30),
        };
      });
    });

    await stage('reset', async () => {
      const pw = page.locator('input[name="newPassword"], input[type="password"]').filter({ visible: true });
      const n = await pw.count();
      for (let i = 0; i < n; i++) await pw.nth(i).fill(NEW_PASSWORD);
      const email = page.locator('main input[name="email"], main input[type="email"]').filter({ visible: true }).first();
      if ((await email.count()) && !(await email.inputValue())) await email.fill(account.email);
      await page.locator('main').getByRole('button', { name: /reset|submit|save|set/i }).first().click({ timeout: 10000 });
      const message = await waitForText(page.locator('body'), /[^\n]*password has been (updated|changed|reset)[^\n]*/i, 30000);
      await page.waitForTimeout(3000);
      await shot('after-reset');
      return { message, url: new URL(page.url()).pathname, panelOpen: await panel(page).isVisible().catch(() => false) };
    });

    await stage('newLogin', async () => {
      if (!(await panel(page).isVisible().catch(() => false))) await openAccount(ctx);
      const p = panel(page);
      await p.locator('input[name="email"], input[type="email"]').first().fill(account.email);
      await p.locator('input[type="password"]').first().fill(NEW_PASSWORD);
      await p.getByRole('button', { name: /^\s*(login|log in|sign in)\s*$/i }).first().click();
      const signedIn = await waitForText(page.getByRole('complementary').first(), /[^\n]*(logout|log out|sign out|my account|hi |welcome)[^\n]*/i, 30000);
      await shot('new-login');
      return { signedIn, panel: text(await page.getByRole('complementary').first().innerText().catch(() => '')).slice(0, 300) };
    });
  } catch {
    // The failing stage already recorded its error and a screenshot.
  }
  return data;
}
