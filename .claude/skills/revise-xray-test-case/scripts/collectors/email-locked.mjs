// TEST-852 collector: sign in with a fresh account, open EDIT MY DETAILS and try to type into the Email
// Address box. Nothing is saved; the drawer is closed with CANCEL.
import { drawer, openDetails, pageTexts, section, signIn } from './my-details.mjs';

const EMAIL_BOX = 'input[name="email"], input[type="email"]';

export default async function collect(ctx) {
  const { page, site, shot } = ctx;
  const data = {};
  try {
    const account = await signIn(ctx);
    const anon = (s) => (typeof s === 'string' ? s.split(account.email).join('<email>') : s);
    data.logins = account.logins;
    data.tokenSeen = account.tokenSeen;

    await openDetails(page, site, account.email);
    const texts = await pageTexts(page);
    data.details = (section(texts, 'MY DETAILS', 'EDIT') || section(texts, 'My Details', 'Edit'))?.map(anon);

    await page.getByRole('button', { name: /^\s*edit\s*$/i }).filter({ visible: true }).first().click({ timeout: 10000 });
    const d = drawer(page, 'phone_number');
    await d.locator('input[name="firstname"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(1500);
    const box = d.locator(EMAIL_BOX).filter({ visible: true }).first();

    data.box = await box.evaluate((el) => {
      const cs = getComputedStyle(el);
      const wrap = el.closest('div');
      return {
        name: el.name,
        type: el.type,
        label: (el.labels?.[0]?.innerText || el.getAttribute('aria-label') || el.placeholder || '').trim(),
        disabled: el.disabled,
        readOnly: el.readOnly,
        ariaDisabled: el.getAttribute('aria-disabled'),
        tabIndex: el.tabIndex,
        color: cs.color,
        background: cs.backgroundColor,
        wrapBackground: wrap ? getComputedStyle(wrap).backgroundColor : null,
        cursor: cs.cursor,
        opacity: cs.opacity,
        pointerEvents: cs.pointerEvents,
        nearby: (el.parentElement?.parentElement?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160),
      };
    });
    data.box.nearby = anon(data.box.nearby);
    // An editable box to compare with, so "greyed out" means different from its neighbours.
    data.firstNameBox = await d.locator('input[name="firstname"]').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { background: cs.backgroundColor, color: cs.color, disabled: el.disabled };
    });
    data.box.valueIsAccountEmail = (await box.inputValue()) === account.email;
    await shot('edit-drawer');

    // Click into the box the way a tester would, then try typing over the address.
    const clicked = await box.click({ timeout: 3000 }).then(() => 'ok').catch(() => box.click({ force: true, timeout: 3000 }).then(() => 'forced').catch((e) => e.message.split('\n')[0]));
    const focused = await box.evaluate((el) => document.activeElement === el);
    await page.keyboard.press('End');
    await page.keyboard.type('x');
    await page.keyboard.press('Control+A');
    await page.keyboard.type('changed@example.com');
    await page.waitForTimeout(500);
    const after = await box.inputValue();
    data.typing = { clicked, focused, valueAfter: anon(after), unchanged: after === account.email };
    await shot('after-typing');

    await d.getByRole('button', { name: /^\s*cancel\s*$/i }).first().click({ timeout: 10000 }).catch(() => {});
  } catch (e) {
    data.error = e.message.split('\n')[0];
    await shot('error');
  }
  return data;
}
