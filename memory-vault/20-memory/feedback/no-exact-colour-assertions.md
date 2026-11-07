---
name: no-exact-colour-assertions
description: "Never assert exact hex/RGB colours (colour pickers, toHaveCSS('background-color')) in GRA test steps or specs: seasonal campaign themes change them. Check visibility, position (sticky header) or enabled state instead (TEST-878, TEST-852, 2026-11-07)"
type: feedback
tags: [memory, feedback, xray, test-design, gra]
last_verified: 2026-11-07
---

Don't put exact colour values (hex such as `#222222`, RGB, "check with a colour picker") into proposed Xray steps or E2E assertions such as `toHaveCSS('background-color', ...)`.

**Why:** Marketing changes the storefront themes for seasonal campaigns, so colour assertions fail for no product reason. The user removed them from TEST-878 (header, top bar, MENS link and footer colours) and TEST-852 (the Email Address box's grey) on 2026-11-07.

**How to apply:**
- Assert what the colour stood for: the element is visible (`toBeVisible()`), where it sits (top bar and header pinned to the top while scrolling, `position: sticky` on all 8 sites), or its state (Email Address box `toBeDisabled()`; it is disabled, not read-only).
- The revise-xray-test-case skill enforces this: `check-card.mjs` fails a card with hex/RGB values, swatches or `<code>`, and SKILL.md lists exact colours among the checks to drop.
- The accent-group suite's `tests/gra/storefront/homepage.spec.ts` and `brands/*.ts` still assert these colours (not changed as of 2026-11-07).

Related: [[gra-checkout-click-collect-stock]], [[ecommerce-storefronts]].
