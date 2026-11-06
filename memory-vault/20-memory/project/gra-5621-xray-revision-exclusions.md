---
name: gra-5621-xray-revision-exclusions
description: GRA-5621 traceability cards the user excluded from the revise-xray-test-case "next test" sequence (21 keys set 2026-11-02, plus duplicates marked since)
metadata:
  type: project
type: project
tags: [memory, project, xray, gra-5621, revise-xray-test-case]
last_verified: 2026-11-06
---

When running `/revise-xray-test-case` for "next test", skip these cards in `Guideline/GRA-3859-e2e-traceability.html` (renamed from `GRA-5621-e2e-traceability.html` on 2026-11-04).
The user listed them on 2026-11-02:

TEST-873, TEST-880, TEST-897, GRA-498, GRA-1041, GRA-383, GRA-382, GRA-343, GRA-336, GRA-3165, GRA-381,
GRA-3188, GRA-3194, GRA-3192, GRA-3191, GRA-3190, GRA-3189, GRA-2629, GRA-2623, GRA-2611, GRA-4478

**Why:** the user's instruction. They cover returns, order history, tax invoice email, PayIn4, Apple Pay, Qantas earn and burn,
Forter pre-auth, the sizing matrix and the free-shipping promotion. Most need a placed order, a payment, a signed-in account
or admin-side config, which the skill can't explore safely as a guest on staging.

**Duplicates** (also skipped; each card carries a "Duplicate" badge and a "Duplicate:" note naming the card that covers it):

- TEST-902 (Add Multiple Products to Cart from PLP), duplicate of TEST-904 (Add to Cart from PLP Quick Add Feature). The user said "skip, mark as duplicated" on 2026-11-06 when offered multi-product checks.

**How to apply:** "next test" means the first card in report order that has no `xsteps proposed` block and isn't in either list.
On 2026-11-02 that was TEST-843, after TEST-878, TEST-887, TEST-879, TEST-882 and TEST-844 were done.

Related: [[gra-bazaarvoice-review-dom-contract]], [[gra-pdp-live-behaviour-2026-10]]
