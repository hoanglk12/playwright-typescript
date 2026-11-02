---
name: gra-bazaarvoice-review-dom-contract
description: GRA Bazaarvoice review widgets (PLP inline rating, PDP review section, write-a-review form) — stable hooks, unrated-product traps, and the fill() trap that silently drops review text on submit
metadata:
  type: project
type: project
tags: [memory, project, ecommerce, bazaarvoice, reviews]
last_verified: 2026-11-02
---

Live-verified 2026-10-16 while implementing E2E-REV-002 (`tests/ecommerce/smoke/pdp-review-smoke.spec.ts`).
PDP probe covered Platypus AU, Skechers AU, Vans NZ, Dr. Martens NZ; the "0.0" PLP widget finding
came from the healer's failing run on Platypus NZ + Skechers AU/NZ.

## PDP review section (E2E-REV-002)
- Host: `[data-bv-show="reviews"]` (DIV, `id="bv-reviews"`, carries `data-bv-product-id`). Same on all 4 brand platforms.
- **Not** under an `aria-hidden` ancestor — unlike `[data-bv-show="rating_summary"]` next to the title, which is.
- Renders without scrolling. Latency observed: ~6s Vans NZ, ~10s DM NZ, ~16s Skechers AU → poll with `TIMEOUTS.PAGE_LOAD_SLOW`.
- Rated product text includes "Rating Snapshot" and "Overall Rating" (case varies by brand CSS → use `/i`).

## Trap 1 — `data-bv-ready="true"` is set on unrated products too
Unrated PDP (Platypus AU `/classic-clog-10001-83a-org.html`): the reviews host has `data-bv-ready="true"`
but is **0px tall with empty text**. Any assertion keyed on the attribute alone passes with no reviews on screen.
Key on rendered text via `.filter({ hasText })`, and make sure the test lands on a rated product.

## Trap 2 — unrated PLP cards can say "0.0 out of 5 stars"
Platypus NZ, Skechers AU and Skechers NZ render an inline rating widget on **unrated** cards reading
"0.0 out of 5 stars. 0 reviews". Platypus AU renders nothing for unrated cards. So filtering on
`'out of 5 stars'` picks unrated products on 3/8 sites. **Update 2026-11-02:** the men's listing on all 8 sites,
desktop and mobile, now has unrated cards whose widget text says "0.0 out of 5 stars" (4 to 22 per page), so the
plain filter is wrong everywhere, not just on 3 sites. Rated-only filter: `/[1-9]\.\d out of 5 stars/i`
(`EcommercePLPPage.nonZeroRatingPattern`, used by `getRatedInlineRatingCount()` / `clickFirstRatedProductCard()`).

E2E-REV-001 (`plp-rating-smoke.spec.ts`) still uses the plain `'out of 5 stars'` filter and a 0–5 range check,
so a "0.0" widget satisfies it — it proves a widget rendered, not that a rated product exists. Left as-is pending a team decision.

## Shadow DOM — `textContent()` vs `hasText`
Bazaarvoice content is in an open shadow root. `locator.textContent()` on the `#bv-reviews` host returned
**empty** on Skechers/Vans/DM (it reads DOM `textContent`, which doesn't pierce shadow roots), while
`locator.filter({ hasText })` matched (Playwright's text engine pierces). Never parse review text via
`textContent()`/`innerText`/`evaluate`; never assert on review body text (shared BV data holds test reviews).

## PLP card anchors
A rated Platypus AU card holds 2 anchors (promo badge "USE: KBC30" + product link), same PDP href.
`clickProductCard(index)` indexes `[data-product-id] a` (anchors, not cards), so a card index ≠ anchor index —
use the card-scoped `clickFirstRatedProductCard()` instead.

## Write-a-review form (E2E-REV-008)
Live-verified 2026-10-26 (Platypus AU and Vans AU submitted; DM AU and Skechers AU checked without submitting). The user approved
automating real submits on BV staging that day, overriding the discovery report's "manual only" status.
- **Entry:** on rated PDPs, the reviews section has five `role="button"` divs, "Select to rate the item with N stars".
  Clicking one opens the form with that rating pre-selected (seen on Vans, DM and Skechers AU). The other entry, "Write a review"
  (`button.bv_war_button`), sits under the `aria-hidden` `role="button"` rating-summary wrapper, so `getByRole` can't find it
  and `getByText` can. Vans has no working "Write a review", so try the star buttons first.
- **Dialog:** `getByRole('dialog')` filtered by "My Review". Its close button renders seconds before the fields, so wait on a field.
- **Fields:** textboxes named "Review." / "Review Title." / "Nickname." / "Email."; rating radios `#bv-ips-star-rating-1..5`.
  The terms checkbox only toggles by clicking `label[for="sps-termsAndConditions-checkbox"]`. Clicking the styled div does nothing.
- **Trap: `fill()` is not seen by BV on review text and title.** The DOM holds the value, but BV submits without it.
  Platypus accepted a rating-only review. Vans (title required) blocked submit with "Required: Review Title."
  `clear()` + `pressSequentially()` works. Nickname and email take `fill()`, but type every field anyway.
- **Network:** a POST to `apps-stg.bazaarvoice.com/.../initiateSubmit.json` fires when the form opens, then
  `progressiveSubmit.json` fires on Submit. Its body has `submissionFields.{rating, reviewtext, title, usernickname,
  hostedauthentication_authenticationemail, agreedtotermsandconditions}`. On success the response is
  `{response:{hasErrors:false, response:{submissionId, isFormComplete:true}}}`. These give a deterministic pass/fail.
  Assert on the request payload, because a DOM check misses the `fill()` trap.
- **Limits** (from the response `fields`): reviewtext min 50, title max 50, nickname min 4. Required fields are rating, nickname,
  email and terms; Vans also requires title.
- **UI after submit:** an `aria-live` span says "Your response was submitted successfully for Your reviews." Step 1 then
  shows Completed, and the optional steps (images, personal info, product rating) follow. The review is final at step 1.
- **Pop-up per brand (TEST-844 probe, 2026-11-02, 8 sites × desktop + iPhone 15, two passes, no submit):**
  star buttons are named "Select to rate the item with N stars. This action will open submission form." Match the
  full prefix, because Rating Snapshot's "1 review with 5 stars." buttons are filters and also contain "with 5 stars".
  The pop-up always opens on the same page with no iframe or new tab: a centred ~780px panel on desktop, full screen on
  mobile. The tapped star is pre-checked ("5 out of 5 stars selected. Product is Excellent."). The heading is
  "My Review" plus the product name on Skechers AU, Vans AU and DM AU only. Fields: Platypus Review / Review Title
  (max 50) / Nickname* (min 4) / Email*; Skechers Review / **Review Headline** (max 120) / Nickname* (min 3) / Email*;
  Vans Review* / Review Title* (max 120) / Nickname* (min 3) / Email*; DM Review / Review Title (max 120) / Nickname* (min 4) / Email*.
  The AI review topics box (Vans AU, DM AU) is unreliable: DM NZ showed "Error generating topics" once.
- **Mobile: the reviews sit in a collapsed "REVIEWS" accordion** on every brand. The star buttons still pass `isVisible()`
  while it's closed, but taps land elsewhere. Hit-test with the shadow root's `elementFromPoint`, then tap the REVIEWS
  span a finger can reach (BV's own "Reviews" heading inside the folded panel also matches the text).
- **Typed text still goes missing with `pressSequentially()` (TEST-843 probe, 2026-11-02).** The boxes show the text and
  the title counter updates ("22/50 maximum"), yet the `progressiveSubmit.json` body often lacks `reviewtext`, `title` or
  both. Nickname and email always arrive. Dry runs: 6/16 incomplete, then 2/16 after a 3s wait plus Tab after each field.
  Real submits the same afternoon: 16/18 and then 8/16 incomplete. Waiting for `initiateSubmit.json` doesn't help (it
  already returned ~2s before the form was ready). Root cause unknown. BV still accepts an incomplete request with 200
  and shows "Completed" on Platypus, Skechers and Dr. Martens (title and review text are optional there), so a UI-only
  check passes on a rating-only review. Vans (both required) never lost a field. The user decided on 2026-11-02 that
  TEST-843 only needs the submit to succeed on staging, not the review content to land in BV.
- **After a successful submit** (TEST-843, all 8 sites × desktop + iPhone 15, 2026-11-02): the pop-up stays open on the same
  page, step 1 "Your reviews" shows a green tick, a green "Completed" label and EDIT, and the next optional step opens
  "In progress": "Add images" (Platypus), "Add Images/Videos" (Vans), "Personal/Product Information" (Skechers, Dr. Martens).
  An `aria-live` span says "Your response was submitted successfully for Your reviews." It isn't visible.
- **Vans desktop submit can fail or stall.** Vans NZ desktop once got a 400 `ERROR_NOT_FOUND` "Unrecognized display code:
  27976_1_0-en_nz" (the working code is `227976_1`) and showed "An unexpected error occurred". Vans AU desktop once took
  over 20s. Both submitted fine on a retry, so wait up to ~45s and treat the error box as a fail.
- **Recon submissions:** `r212868-en_17930215LxkoV0cLQK` (Platypus AU, rating-only) and `r227976_1__17930218mkKLR0xsd5`
  (Vans AU) on 2026-10-26. The TEST-843 probe posted 18 more on 2026-11-02 with "qatest…" nicknames and
  "qa.review.…@mailinator.com" emails. The user said they don't need tracking in BV.

Related: [[gra-storefront-tech-notes]], [[gra-third-party-recon-2026-10]], [[ecommerce-pdp-page-gotchas]], [[gra-search-dom-contract]], [[gra-braintree-payment]]
