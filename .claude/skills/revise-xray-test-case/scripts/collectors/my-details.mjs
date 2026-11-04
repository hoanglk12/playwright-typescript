// TEST-881 collector: /my-details for a fresh GraphQL-created account. Edit the name and phone in the
// EDIT MY DETAILS drawer, then add an address by hand and edit it, checking each change after a reload.
import { createAccount, openAccount, panel, text } from './forgot-password.mjs';

const PASSWORD = process.env.GRA_TEST_PASSWORD || 'Johncena5';
const NEW_NAME = { firstname: 'Qb', lastname: 'Edited', phone_number: '0498765432' };
const ADDRESS = {
  au: { city: 'Sydney', postcode: '2000', state: 'NSW' },
  nz: { city: 'Auckland', postcode: '1010' },
};

// Visible leaf texts on the whole page, so saved messages and new values show up as a difference.
export const pageTexts = (page) =>
  page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.left < innerWidth && r.right > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    return [...new Set([...document.body.querySelectorAll('a,button,h1,h2,h3,h4,p,span,label,li,div,small,strong')]
      .filter((el) => vis(el) && !el.children.length)
      .map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim())
      .filter((s) => s && s.length < 200))];
  });

// The MY DETAILS and ADDRESS BOOK sections of the page, read in order.
export const section = (texts, from, to) => {
  const a = texts.indexOf(from);
  const b = texts.indexOf(to, a + 1);
  return a < 0 ? null : texts.slice(a, b < 0 ? a + 15 : b);
};

export const drawer = (page, field) => page.getByRole('complementary').filter({ has: page.locator(`input[name="${field}"]`) }).first();

export const drawerState = (loc) =>
  loc.evaluate((root) => {
    const vis = (el) => el.getBoundingClientRect().width > 0;
    const t = (el) => (el.innerText || '').replace(/\s+/g, ' ').trim();
    return {
      headings: [...root.querySelectorAll('h1,h2,h3,h4,p,span,div')].filter((el) => vis(el) && !el.children.length).map(t).filter(Boolean).slice(0, 3),
      fields: [...root.querySelectorAll('input,select')].filter(vis).map((i) => ({
        name: i.name,
        label: (i.labels?.[0]?.innerText || i.getAttribute('aria-label') || i.placeholder || '').trim(),
        value: i.value,
      })),
      buttons: [...root.querySelectorAll('button,a')].filter(vis).map(t).filter(Boolean),
    };
  });

export async function openDetails(page, site, email) {
  await page.goto(new URL('/my-details', site.url).href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.getByText(email).first().waitFor({ timeout: 45000 });
  await page.waitForTimeout(2500);
}

async function logIn(page, email) {
  const p = panel(page);
  await p.locator('input[name="email"], input[type="email"]').first().fill(email);
  await p.locator('input[type="password"]').first().fill(PASSWORD);
  await p.getByRole('button', { name: /^\s*(login|log in|sign in)\s*$/i }).first().click();
  await p.waitFor({ state: 'hidden', timeout: 30000 });
  // The panel shuts before the token is stored, and a page load in that gap lands as a guest.
  const tokenSeen = await page
    .waitForFunction(() => Object.keys(localStorage).some((k) => k.endsWith('signin_token')), null, { timeout: 30000 })
    .then(() => true, () => false);
  await page.waitForTimeout(2000);
  return tokenSeen;
}

// A guest opening /my-details is sent home with the login panel open, so log in again, up to 3 times.
// Returns the account with how many logins it took and whether each one stored a sign-in token.
export async function signIn(ctx) {
  const { page, site } = ctx;
  const account = await createAccount(page, site);
  await openAccount(ctx);
  account.tokenSeen = [];
  for (account.logins = 1; ; account.logins++) {
    account.tokenSeen.push(await logIn(page, account.email));
    try {
      await openDetails(page, site, account.email);
      return account;
    } catch (e) {
      if (account.logins >= 3 || new URL(page.url()).pathname.startsWith('/my-details')) throw e;
    }
    await panel(page).locator('input[name="email"], input[type="email"]').first().waitFor({ state: 'visible', timeout: 15000 });
  }
}

// The AU State box is a custom dropdown of short codes (VIC, NSW, ...), not a select. Returns the codes listed.
async function pickState(page, d, value) {
  await d.getByText(/^\s*state\s*$/i).last().click({ timeout: 10000 });
  await page.waitForTimeout(1000);
  const codes = (await pageTexts(page)).filter((t) => /^[A-Z]{2,3}$/.test(t));
  await page.getByText(value, { exact: true }).filter({ visible: true }).last().click({ timeout: 10000 });
  await page.waitForTimeout(800);
  return codes;
}

async function clickAndDiff(page, click, settle = 5000) {
  const before = await pageTexts(page);
  await click();
  await page.waitForTimeout(settle);
  const after = await pageTexts(page);
  return { added: after.filter((t) => !before.includes(t)), removed: before.filter((t) => !after.includes(t)), after };
}

export default async function collect(ctx) {
  const { page, site, shot } = ctx;
  const region = site.id.endsWith('-nz') ? 'nz' : 'au';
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
    const account = await signIn(ctx);
    data.account = account.email;
    data.logins = account.logins;
    const anon = (list) => list?.map((s) => s.split(account.email).join('<email>'));

    await stage('details', async () => {
      await openDetails(page, site, account.email);
      await shot('details');
      const texts = await pageTexts(page);
      return { url: new URL(page.url()).pathname, title: await page.title(), details: anon(section(texts, 'MY DETAILS', 'EDIT') || section(texts, 'My Details', 'Edit')) };
    });

    await stage('editDrawer', async () => {
      await page.getByRole('button', { name: /^\s*edit\s*$/i }).filter({ visible: true }).first().click({ timeout: 10000 });
      const d = drawer(page, 'phone_number');
      await d.locator('input[name="firstname"]').waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(1500);
      await shot('edit-drawer');
      const state = await drawerState(d);
      return { ...state, fields: state.fields.map((f) => ({ ...f, value: f.value.split(account.email).join('<email>') })) };
    });

    await stage('editSave', async () => {
      const d = drawer(page, 'phone_number');
      for (const [name, value] of Object.entries(NEW_NAME)) await d.locator(`input[name="${name}"]`).fill(value);
      const save = () => d.getByRole('button', { name: /^\s*save\s*$/i }).first().click({ timeout: 10000 });
      const first = await clickAndDiff(page, save);
      const out = { withoutPassword: { added: anon(first.added), drawerOpen: await d.locator('input[name="firstname"]').isVisible().catch(() => false) } };
      // Record whether SAVE needs the current password before trying again with it.
      if (out.withoutPassword.drawerOpen) {
        await d.locator('input[name="password"]').fill(PASSWORD);
        const second = await clickAndDiff(page, save);
        out.withPassword = { added: anon(second.added), drawerOpen: await d.locator('input[name="firstname"]').isVisible().catch(() => false) };
      }
      await shot('edit-saved');
      await openDetails(page, site, account.email);
      const texts = await pageTexts(page);
      out.afterReload = anon(section(texts, 'MY DETAILS', 'EDIT') || section(texts, 'My Details', 'Edit'));
      return out;
    });

    await stage('addDrawer', async () => {
      await page.getByRole('button', { name: /add new address/i }).filter({ visible: true }).first().click({ timeout: 10000 });
      const d = drawer(page, 'addressName');
      await d.locator('input[name="addressName"]').waitFor({ state: 'visible', timeout: 15000 });
      await d.getByText(/enter address manually/i).first().click({ timeout: 10000 });
      await d.locator('input[name="postcode"]').waitFor({ state: 'visible', timeout: 10000 });
      await page.waitForTimeout(1000);
      await shot('add-drawer');
      return drawerState(d);
    });

    await stage('addSave', async () => {
      const d = drawer(page, 'addressName');
      const a = ADDRESS[region];
      const fill = { addressName: 'Home', firstname: 'Qa', lastname: 'Reset', street: '1 Test Street', city: a.city, postcode: a.postcode, telephone: '0412345678' };
      for (const [name, value] of Object.entries(fill)) await d.locator(`input[name="${name}"]`).fill(value);
      const stateOptions = a.state ? await pickState(page, d, a.state) : null;
      const add = d.getByRole('button', { name: /^\s*add\s*$/i }).first();
      const enabled = await add.isEnabled();
      const res = await clickAndDiff(page, () => add.click({ timeout: 10000 }), 6000);
      await shot('address-added');
      const drawerOpen = await d.locator('input[name="addressName"]').isVisible().catch(() => false);
      await openDetails(page, site, account.email);
      const texts = await pageTexts(page);
      return { stateOptions, addEnabled: enabled, added: res.added, drawerOpen, afterReload: section(texts, 'ADDRESS BOOK', '+ ADD NEW ADDRESS') || section(texts, 'Address Book', '+ ADD NEW ADDRESS') };
    });

    await stage('editAddress', async () => {
      // The address card renders after the page, and its Edit link comes after the MY DETAILS EDIT button.
      await page.getByText(/^\s*remove\s*$/i).filter({ visible: true }).first().waitFor({ timeout: 20000 });
      const edits = page.getByText(/^\s*edit\s*$/i).filter({ visible: true });
      const n = await edits.count();
      await edits.nth(n - 1).click({ timeout: 10000 });
      const d = drawer(page, 'addressName');
      await d.locator('input[name="addressName"]').waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(1500);
      await shot('address-edit-drawer');
      const drawerBefore = await drawerState(d);
      await d.locator('input[name="addressName"]').fill('Work');
      const saveButton = d.getByRole('button', { name: /^\s*(save|update)\s*$/i }).last();
      const saveLabel = text(await saveButton.innerText());
      const saveEnabled = await saveButton.isEnabled();
      const res = await clickAndDiff(page, () => saveButton.click({ timeout: 10000 }), 6000);
      await shot('address-edited');
      const drawerOpen = await d.locator('input[name="addressName"]').isVisible().catch(() => false);
      await openDetails(page, site, account.email);
      const texts = await pageTexts(page);
      return { editLinks: n, drawerBefore, saveLabel, saveEnabled, added: res.added, drawerOpen, afterReload: section(texts, 'ADDRESS BOOK', '+ ADD NEW ADDRESS') || section(texts, 'Address Book', '+ ADD NEW ADDRESS') };
    });

    // Not a card step: on Platypus NZ, "Enter address manually" in the edit drawer comes up with City and
    // Postcode empty. Record what each site shows, then cancel.
    await stage('manualEdit', async () => {
      await page.getByText(/^\s*remove\s*$/i).filter({ visible: true }).first().waitFor({ timeout: 20000 });
      const edits = page.getByText(/^\s*edit\s*$/i).filter({ visible: true });
      await edits.nth((await edits.count()) - 1).click({ timeout: 10000 });
      const d = drawer(page, 'addressName');
      await d.locator('input[name="addressName"]').waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(1500);
      const manual = d.getByText(/enter address manually/i).first();
      if (await manual.isVisible().catch(() => false)) await manual.click();
      await page.waitForTimeout(1500);
      await shot('address-manual-edit');
      const values = {};
      for (const name of ['street', 'city', 'postcode', 'region']) values[name] = await d.locator(`input[name="${name}"]`).inputValue({ timeout: 2000 }).catch(() => null);
      values.state = (await pageTexts(page)).find((t) => /^(State|[A-Z]{2,3})$/.test(t)) ?? null;
      await d.getByRole('button', { name: /^\s*cancel\s*$/i }).first().click({ timeout: 10000 }).catch(() => {});
      return values;
    });
  } catch {
    // The failing stage already recorded its error and a screenshot.
  }
  return data;
}
