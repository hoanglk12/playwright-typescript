// TEST-843 collector: opens the review pop-up the way TEST-844 does, types a test review into it,
// ticks the terms and presses Submit. Only SUBMIT_REVIEWS=1 lets the submit request through and
// writes a real review into Bazaarvoice staging. Without it the request is aborted, so a dry run
// writes nothing. Every real submission ID is recorded for rejecting in BV moderation.
import { openPopup } from './review-popup.mjs';

const SUBMIT = process.env.SUBMIT_REVIEWS === '1';
const SUBMIT_REQUEST = /progressiveSubmit/i;
const REVIEW_TEXT = 'Automation test review on staging. Please reject this review in moderation.';
const TITLE = 'Automation test review';
const FIELDS = {
  review: /^Review\.$/,
  title: /^Review (Title|Headline)\.$/,
  nickname: /^Nickname\.$/,
  email: /^Email\.$/,
};

const lines = (s) => s.replace(/\n{2,}/g, '\n').split('\n').map((t) => t.trim()).filter(Boolean);

export default async function collect(ctx) {
  const { page, shot } = ctx;
  const stamp = Date.now().toString(36);
  const values = {
    review: REVIEW_TEXT,
    title: TITLE,
    nickname: `qatest${stamp}`,
    email: `qa.review.${stamp}@mailinator.com`,
  };
  const sent = [];
  // Bazaarvoice sometimes drops typed review text and title from the request even when the boxes
  // show them. "complete" records whether this one carried every field.
  await page.route(SUBMIT_REQUEST, (route) => {
    const req = route.request();
    if (req.method() !== 'POST') return route.continue();
    let fields = null;
    try {
      fields = JSON.parse(req.postData() || '').submissionFields;
    } catch {}
    const body = fields
      ? Object.fromEntries(Object.entries(fields).filter(([k]) => /rating|reviewtext|title|nickname|email|agreed/i.test(k)))
      : (req.postData() || '').slice(0, 400);
    const complete = !!fields && ['rating', 'reviewtext', 'title', 'usernickname', 'hostedauthentication_authenticationemail'].every((k) => fields[k]) && fields.agreedtotermsandconditions === true;
    sent.push({ body, complete, sent: SUBMIT });
    return SUBMIT ? route.continue() : route.abort();
  });
  page.on('response', async (res) => {
    if (!SUBMIT_REQUEST.test(res.url()) || res.request().method() !== 'POST') return;
    const json = await res.json().catch(() => null);
    const inner = json?.response?.response ?? json?.response ?? json;
    const entry = sent.at(-1);
    entry.status = res.status();
    entry.hasErrors = json?.response?.hasErrors ?? json?.hasErrors;
    entry.submissionId = inner?.submissionId;
    entry.isFormComplete = inner?.isFormComplete;
    entry.errors = JSON.stringify(json?.response?.errors ?? json?.errors ?? json?.response?.formErrors ?? null).slice(0, 400);
    // Printed straight away so the ID survives even if the rest of the run fails.
    console.log(`SUBMITTED ${ctx.site.id} ${ctx.viewport} status=${entry.status} hasErrors=${entry.hasErrors} id=${entry.submissionId}`);
  });

  // The form starts a submission session when it opens. Text typed before that call returns can
  // stay in the boxes but never reach Bazaarvoice.
  const initiated = page
    .waitForResponse((r) => /initiateSubmit/i.test(r.url()), { timeout: 60000 })
    .then(() => Date.now())
    .catch(() => null);
  const { data, dialog } = await openPopup(ctx);
  data.mode = SUBMIT ? 'submit' : 'dry-run';
  data.values = values;
  if (!dialog) return data;
  const openedAt = Date.now();
  const initiatedAt = await initiated;
  data.initiateSubmitMs = initiatedAt ? initiatedAt - openedAt : null;
  await page.waitForTimeout(3000);

  // Bazaarvoice ignores fill() on the review text and title, so type every field key by key.
  data.typed = {};
  for (const [key, name] of Object.entries(FIELDS)) {
    const box = dialog.getByRole('textbox', { name });
    if (!(await box.count())) {
      data.typed[key] = 'missing';
      continue;
    }
    try {
      await box.first().click({ timeout: 10000 });
      await box.first().clear();
      await box.first().pressSequentially(values[key], { delay: 25 });
      await box.first().press('Tab');
      data.typed[key] = (await box.first().inputValue()) === values[key] ? 'ok' : 'mismatch';
    } catch (e) {
      data.typed[key] = e.message.split('\n')[0];
    }
  }
  await page.waitForTimeout(800);
  data.afterTyping = lines(await dialog.innerText()).filter((t) => /\d+\/\d+|characters|required/i.test(t));

  // Only the label toggles the terms checkbox. Clicking the styled box does nothing.
  const terms = dialog.getByRole('checkbox', { name: /terms/i });
  const label = dialog.locator('label[for="sps-termsAndConditions-checkbox"]');
  data.termsLabel = { count: await label.count(), box: await label.first().boundingBox().catch(() => null) };
  data.termsClick = await label
    .first()
    .click({ timeout: 10000 })
    .then(() => 'ok')
    .catch((e) => e.message.split('\n').slice(0, 6).join(' | '));
  await page.waitForTimeout(500);
  data.termsTicked = await terms.isChecked().catch(() => null);
  await shot('filled');
  if (!data.termsTicked) {
    data.requests = sent;
    return data;
  }

  // Anything after Submit is caught, so a failure here can't lose the recorded submission.
  try {
    const urlBefore = page.url();
    // Named "Submit Your reviews." on every site.
    await dialog.getByRole('button', { name: /^submit\b/i }).click({ timeout: 15000 });
    data.confirmation = await page
      .getByText(/submitted successfully|thank you/i)
      .first()
      // Vans AU took over 20s to answer once.
      .waitFor({ state: 'attached', timeout: 45000 })
      .then(() => true)
      .catch(() => false);
    await page.waitForTimeout(2500);
    data.samePageAfter = page.url() === urlBefore;
    data.dialogOpenAfter = await dialog.isVisible().catch(() => false);
    data.after = data.dialogOpenAfter ? lines(await dialog.innerText()).slice(0, 50) : null;
    data.afterAria = data.dialogOpenAfter ? await dialog.ariaSnapshot().catch(() => null) : null;
    data.live = await page.locator('[aria-live]').filter({ hasText: /submitted/i }).allInnerTexts().catch(() => []);
    await shot('after-submit');
  } catch (e) {
    data.afterSubmitError = e.message.split('\n')[0];
  }
  data.requests = sent;
  return data;
}
