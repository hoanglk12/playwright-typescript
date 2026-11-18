---
name: gra-paypal-pay-in-4-no-vpn
description: GRA staging PayPal Pay in 4 button only renders on the Accent VPN (Platypus AU); Platypus NZ doesn't offer Pay in 4 at all
type: project
tags: [memory, project, paypal, checkout, vpn]
last_verified: 2026-11-17
---

GRA-498 experiment, 2026-11-17 (Platypus AU staging, guest, $151.99 total, temp spec `tests/manual/gra-498-paypal-pay-in-4-vpn.spec.ts`):

- **VPN on** (Juniper/Ivanti adapter up): selecting Pay in 4 (`braintree_paypal_pay_in_4_gra`) requests `www.sandbox.paypal.com/smart/buttons` and renders a black **Pay in 4** button below "By placing an order…". The button is a `link "Pay in 4"` inside its own iframe (frame URL contains `smart/buttons` and `fundingSource=paylater`), not `iframe[title="PayPal"]`. Clicking it opens a popup that starts at `about:blank` with a PayPal spinner and then loads `www.sandbox.paypal.com/pay` ("Pay with PayPal").
- **VPN off** (two runs): Pay in 4 is still listed and selectable, and the "Pay in 4 payments of $38.00" message renders, but `smart/buttons` is never requested. A Platypus spinner sits where the button should be. No PayPal/Braintree request failed or returned 4xx, so the block comes from something earlier that the logged hosts don't show (probably a storefront/staging call).
- Plain PayPal (`braintree_paypal_gra`) renders its button with the VPN on or off.
- **Platypus NZ** doesn't offer Pay in 4 with the VPN on or off. Only Afterpay, Card and PayPal are listed. NZ's PayPal button loads from `www.paypal.com/smart/button`, while AU's loads from `www.sandbox.paypal.com`. Unverified whether NZ staging uses a live PayPal client.
- `checkout.qlstg.qantas.com` returned 200 from Playwright with the VPN off, so it is no longer a reliable VPN probe (contrast [[gra-qantas-burn-requires-vpn]]). Check the adapter instead: `Get-NetAdapter` shows "Juniper Networks Virtual Adapter" Up when the VPN is on.

- All brands, VPN on (2026-11-17): Vans AU and Dr. Martens AU behave the same as Platypus AU (button renders, popup reaches `www.sandbox.paypal.com/pay`). Skechers NZ, Vans NZ and Dr. Martens NZ don't offer Pay in 4. Skechers AU failed twice at the guest address autocomplete (fields left empty). The 3rd run reached PAYMENT ($159.99 total) and showed **no Pay in 4**, only Afterpay, Card and PayPal. That contradicts the GRA-3859 traceability report, which says Skechers AU offers it.

**Why:** the Pay in 4 button only appears on the VPN. The off-VPN evidence (no `smart/buttons` request, spinner on screen) came from runs before the selector fix. Re-run the fixed spec with the VPN off once to confirm.
**How to apply:** GRA-498 needs the VPN as a precondition, the same as Qantas Burn. It is AU-only.
