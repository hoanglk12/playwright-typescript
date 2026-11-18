---
name: gra-qantas-burn-requires-vpn
description: GRA staging Qantas Points Plus Pay button is a Qantas iframe that only renders on the Accent VPN; the acgproxy browser proxy is not needed
type: project
tags: [memory, project, qantas, checkout, vpn]
last_verified: 2026-11-16
---

On GRA AU staging checkout (Platypus, Skechers, Vans, Dr. Martens AU), the **USE QANTAS POINTS** button under the "Qantas Points Plus Pay" accordion is not GRA markup. It is a cross-origin iframe, `https://checkout.qlstg.qantas.com/points-redemption/index.html#/button`, injected into `#qantas-points-pay-container` only after the accordion is expanded. Main-page locators never match it; use `page.frameLocator('#qantas-points-pay-container iframe')`.

Verified 2026-11-16 (GRA-3165 manual spec, guest checkout):
- **VPN on** (proxy on, or proxy off): iframe renders, button is a real enabled `<button>` (bg `rgb(228,0,0)`), and clicking it opens a popup to `accounts-stg.qantas.com/auth/web/qff-secure-login` ("Login to Qantas Frequent Flyer") on all 4 AU sites.
- **VPN off**: accordion, copy and FREQUENT FLYER logo still render, but no iframe is injected, so there is no button. `checkout.qlstg.qantas.com` returns 403 off-VPN.
- The `acgproxy:3128` Firefox/browser proxy in the proposed Xray precondition is unnecessary. The Ivanti VPN connection alone is what matters.
- Guests see 3 accordions (promo code, gift card, Qantas), with no "Apply rewards", which conflicts with the 4-item order in the GRA-3165 proposed Xray step 1.

**Why:** Qantas staging (qlstg) is IP-restricted to the Accent network.
**How to apply:** Any Qantas Burn test (GRA-3165, TEST-876 step 2, GRA-6135) must run on the VPN. It cannot run in GitHub Actions CI as it stands. Assert only the accordion/copy/logo off-VPN. Related: [[ecommerce-storefronts]].
