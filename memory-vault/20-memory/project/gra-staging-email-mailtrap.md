---
name: gra-staging-email-mailtrap
description: "GRA staging transactional email is NOT trapped in Mailtrap — Platypus AU staging delivered a password-reset email to an external yopmail inbox in under a minute (live-verified 2026-10-28); full forgot-password E2E (TEST-884) works with any real external inbox"
type: project
tags: [memory, project, email, staging]
last_verified: 2026-11-04
---

## GRA staging delivers transactional email to real external inboxes (live-verified 2026-10-28)

On Platypus AU staging, a fresh account at `qapla.reset<ts>@yopmail.com` asked for a password reset through the UI. The reset email reached the public yopmail inbox in under a minute, and the whole TEST-884 flow passed end to end: wrong-password error → forgot → email → link → new password → login.

**Correction:** earlier the same day this note said all GRA staging mail lands in a catch-all Mailtrap sandbox. That came from TUU-31 (Timberland UAT, 2024, webqem) and an answer the user gave before testing it. The live probe proved it wrong for Platypus AU. Mailtrap capture may still apply to Timberland, but don't assume it for GRA. The other 7 GRA storefronts are unverified, so probe one before relying on delivery there.

**Why:** It decides how any email-dependent test reads mail (forgot password, order confirmation, registration). External inbox services (yopmail, Mailinator, Mailosaur, MailSlurp, Gmail API) all receive staging mail. No Mailtrap token is needed.

**How to apply:**
- Facts from the probe, for automation:
  - Sender: `CustomerSupport <support@accentgra.com>`. Subject: "Reset your password".
  - The link expires in **30 minutes**, a customised value (Magento's default is 2 h).
  - Link format: `https://stag-platypus-au.accentgra.com/customer/account/createPassword/?token=<32 chars>`. It is token-only (no `id`/`email` params) and the host is correct.
- Forgot-password UI on Platypus AU:
  - "Forgot your password?" is a plain `generic` element, not a link or button, so use `getByText`.
  - The panel has heading "Forgot your password?" (h2) and buttons "Send" / "Cancel".
  - The email input has no accessible name.
  - After Send it shows the generic confirmation "If there is an account associated with {email} you will receive an email…". `requestPasswordResetEmail` goes as a POST and returned `true`, with no reCAPTCHA token sent.
- The wrong-password error includes an inline "reset your password" link.
- Reset page:
  - heading "Set a new password" (h1)
  - email input + `input[name="newPassword"]`
  - button "reset"
  - password rule: ≥8 characters, 1 uppercase, 1 digit
  - On success it shows "Your password has been updated." and redirects home with the login panel open.
- Yopmail and Mailinator inboxes are public, so anyone can read a reset link sent there. That is acceptable only for disposable accounts. Note that `createFreshAccountCredentials()` already uses `@mailinator.com`.
- Magento reset throttling was not probed (only one request was made); see [[gra-api-testing]].

## All 8 storefronts, TEST-884 probe (2026-11-03, desktop + iPhone 15, 2 passes, fresh account per run)
- **Platypus AU/NZ and Vans AU/NZ deliver the reset email to Mailinator** within 1 to 2 minutes, and the whole flow passed 8/8 per pass. Subject "Reset your password", from "CustomerSupport", button "RESET PASSWORD", expiry line "For your security, the link will expire in 30 minutes or after you reset your password." The reset page tab title is "Set a New Password | Platypus Shoes" or "| VANS Shoes".
- **Skechers AU/NZ and Dr. Martens AU/NZ first delivered nothing: the Magento "Email Blocker" was blocking it.** The module's settings are global and sit under General: "Enable Email Blocker" = Yes, plus "Exceptional Email Domains" (gmail.com, aol.com, outlook.com.au, accentgr.com.au, aligent.com.au, awaydigitalteams.com, ...) and "Exceptional Email Addresses". Mail to any other domain is dropped inside Magento, after the storefront shows its confirmation and GraphQL returns `true`. So the site looks fine but nothing reaches SendGrid. A 15-minute timed test showed the Vans AU control get both "Reset your password" and "Welcome to Vans Australia" within 54 s, while the Skechers and Dr. Martens inboxes got nothing at all, not even the welcome email.
- **Fix (2026-11-03, by the user):** `mailinator.com` was added to Exceptional Email Domains on the Skechers and Dr. Martens staging admins. Straight after that, the full flow passed on all 4 sites, desktop and mobile, twice each. **If staging email stops arriving, check this list before suspecting DNS or SendGrid.** DNS was healthy throughout: SPF, MX and DKIM for six SendGrid `em*.accentgra.com` senders, and DMARC `p=reject`. GRA-5971 (July to Sept) fixed SendGrid domain authentication for all brands.
- **Dr. Martens reset page tab title bug:** "Set a New Password | Platypus Shoes" on both AU and NZ, in 8 of 8 runs. Skechers shows "| Skechers", and the email greeting reads "You have asked to reset your Skechers password" or "...your Dr. Martens password".
- **Vans NZ template bug:** the email says "You have asked to reset your Dr. Martens password", is signed "Dr. Martens", and asks to add "abc@vans.com.au" (a placeholder sender address). Seen in 4 of 4 runs.
- **Re-probed 2026-11-04 (2 passes x 8 sites x desktop + iPhone 16, reset requested via `requestPasswordResetEmail`, 32/32 emails arrived):** both bugs above are still present, and Dr. Martens AU also asks to add "abc@drmartens.com.au". Platypus words the line differently from the other brands: "You are asked to have your Platypus password reset." (signed "Happy shopping, Platypus Shoes"); Skechers, Vans and Dr. Martens use "You have asked to reset your <brand> password." The TEST-884 card's "Expected brand" table lists the correct value per brand, so the Vans NZ email and the Dr. Martens reset tab title fail it until fixed.
- The forgot panel's CANCEL closes the whole account panel on all 8 sites; it doesn't return to the login form. The reset page has no Cancel, only RESET.
- Superseded yopmail try, 2026-11-03 11:06 (the blocker caused it; yopmail.com is not an exception domain either): resets were sent to `qaskxaurst816823`, `qaskxnzrst816823`, `qadrmaurst816823`, `qadrmnzrst816823` and the control `qaplaaurst816823` (all @yopmail.com). They were never read: yopmail shows an interactive Cloudflare checkbox even in a real browser, and the user chose to skip it. Open them by hand to settle whether Skechers and Dr. Martens send at all.
- Mailinator public inboxes delete messages after about an hour, so check an inbox within minutes. An empty inbox an hour later proves nothing.
- **Welcome email on sign-up (TEST-883, 2026-11-03, 2 passes x 8 sites x desktop + mobile, JOIN NOW with a fresh Mailinator address):** Vans and Dr. Martens send one from "Owner" within a minute. The subjects are "Welcome to Vans Australia", "Welcome to Vans" (NZ) and "Welcome to Dr. Martens" (AU and NZ). **Platypus AU/NZ and Skechers AU/NZ sent none** in 16 sign-ups, although their reset emails arrive. Unconfirmed whether that is intended (the welcome may come from Bloomreach or be switched off) or a bug.
- Sign-up form errors are the same on all 8 sites: "Enter your first name", "Enter your last name", "Please enter your email address.", "This is a required field." (password). A repeat email gives "A customer with the same email address already exists in an associated website."
