---
name: revise-xray-test-case
description: Revise one test card in the GRA-3859 E2E traceability report (Guideline/GRA-3859-e2e-traceability.html, which also holds every GRA-5621 test) into automation-ready Xray manual steps, the way TEST-878 (Desktop - Homepage) was done. Automated scenarios are kept and Planned ones skipped, every value is confirmed on all 8 GRA staging sites on desktop and mobile, the steps are written in plain language with key text in bold, and the result is spliced into the card as a "Proposed Xray steps" block. Use this whenever the user asks to revise, rewrite, redo, clean up or update the Xray steps of a TEST-xxx or GRA-xxxx card in that report, says "do the same as TEST-878" or "next test case", or wants a card's steps made automation friendly or human readable. It edits the HTML report only; it doesn't push to Xray or Jira.
---

# Revise an Xray test card in the GRA-3859 traceability report

The finished TEST-878 card is the standard. Read `references/test-878-example.html` before writing anything. It shows the exact markup, tone, level of detail and bolding the user signed off on after several rounds of corrections.

The report is about 230 KB and each card is one or two very long lines. Don't Read the whole file. Find a card with `grep -n "id='KEY'"` and print that line, or let the scripts below work on it.

## Workflow

### 1. Read the card

From `<article class='test' id='KEY'>` take the title, the scenario table (ID, title, sites, Status in report, spec), the gap note and the transcribed Xray steps. Note the area (homepage, PLP, PDP, cart, account, checkout), because it decides which page the exploration loads.

### 2. Decide the scope

- Keep scenarios whose status is **Automated**. Skip **Planned**, Blocked and Retired ones. This was the user's first rule for TEST-878.
- Add the new checks the user names (for TEST-878: the header and footer are visible and the header stays pinned to the top while scrolling). If they name none, propose 2 to 4 checks that fit the card's title and gap note, and confirm before exploring.
- If the card needs something a guest can't do safely on staging (placing an order, paying, signing in, Magento admin, the Forter portal, AP21), stop and ask. While exploring, never enter credentials, submit a payment, place an order or sign up to a newsletter. For signed-in cards, follow the gra-storefront-investigation skill: the user signs in themselves.

### 3. Explore all 8 staging sites on desktop and mobile

Every expected value in the card has to come from what the sites show today, not from memory or from the report.

1. Write a collector for the card. `scripts/collectors/header-footer-theme.mjs` (the TEST-878 one) is the pattern.
2. Run it in the background (16 page loads take a few minutes):
   ```
   node .claude/skills/revise-xray-test-case/scripts/probe-sites.mjs <collector.mjs> --out <scratchpad>/<KEY>.json --shots <scratchpad>/<KEY>-shots [--path /some/page]
   ```
   It reads the storefronts from `src/data/ecommerce/storefronts.ts`, loads each one at Desktop 1440 × 900 and iPhone 16 (in Chromium), and passes the collector `styles()`, `scrollToFooter()`, `dismissPopups()` and `shot()` helpers. `collectors/main-navigation.mjs` (TEST-887) shows how to walk through menus and retry a tap that a pop-up blocks.
3. Look at screenshots, at least one per brand, before trusting the numbers.
4. Run it twice. Keep a check only when every site gives the same answer both times.

### 4. Keep only what's easy to automate

Keep a check when it has a stable anchor (a button's accessible name, a stable class such as `.top-header-mobile`, consistent link text) and a fixed expected value per site or per brand.

Drop the following, and say so in chat rather than in the card:
- CMS or campaign content: promo wording and thresholds, hero banners, campaign-coloured nav links (SALE, OUTLET, BLACK FRIDAY), footer columns, social icons, copyright lines, newsletter forms.
- Visual-only judgements, such as whether the logo looks right.
- Exact colours (hex or RGB values read with a colour picker). Seasonal campaign themes change them, so a test that asserts them fails for no product reason. Check that the element is visible, where it sits, or whether it is enabled instead. This was the user's correction on TEST-878 and TEST-852 (2026-11-07).
- Anything another card in the report already covers (search is TEST-886, navigation TEST-887, newsletter TEST-892).

A short list of steps a test can run reliably is the goal. TEST-878 went from 12 proposed steps to 7.

### 5. Write the block

Follow the shape of `references/test-878-example.html`:
- `<details class='xsteps proposed' open>`, with the summary `Proposed Xray steps · N steps, each run on Desktop and Mobile · drafted YYYY-MM-DD, trimmed for automation · not yet in Xray`.
- A precondition that ends with this sentence, word for word: "Run every step twice: once on Desktop (browser window 1440 × 900) and once on Mobile (iPhone 16 emulation)." The user chose "iPhone 16", so keep that wording. Guest cards start with "Use a guest session (not signed in)."
- An "Expected ..." reference table, only when values differ per brand or site (labels, hint text, postcodes).
- A steps table with the columns `#`, `Action`, `Data`, `Expected Result`, one check per step. Each step covers both views. Where desktop and mobile differ, the Expected Result says "On desktop, ..." and "On mobile, ...".

Writing rules (these are the user's corrections on TEST-878):
- Plain language a manual tester can follow. No selectors, class names, config or file names, function names, CSS property names, regexes or scenario IDs, and no "Automated" or "New" labels. Don't use `<code>`.
- Describe what's on screen using real staging values: full URLs, browser tab titles, link and button labels, hint text and messages in straight quotes.
- The block holds the precondition, the reference table and the steps, nothing else. No "replaces ..." or "dropped ..." notes, no "seen while drafting" bug lists, no notes about cookie banners or pop-ups.
- Run the text past the humanizer skill: no em or en dashes, straight quotes, short direct sentences.
- Bold what a tester has to check: "guest session", "every step twice", "Desktop", "Mobile", site names in the Data column, the pass or fail phrases in the Expected Result, exact on-screen text, and "On desktop," / "On mobile,". Leave explanations and examples unbolded.

### 6. Splice it into the card and check it

```
python .claude/skills/revise-xray-test-case/scripts/splice-card.py Guideline/GRA-3859-e2e-traceability.html KEY <block.html>
node .claude/skills/revise-xray-test-case/scripts/check-card.mjs Guideline/GRA-3859-e2e-traceability.html KEY --shots <scratchpad>
```

`splice-card.py` inserts the block above the transcribed steps and renames them "Current Xray steps". If the card already has a proposed block, it replaces it, so re-running is safe. `check-card.mjs` lints the block against the writing rules and renders the card at desktop (light) and phone (dark) widths. Fix every FAIL, then look at the screenshot yourself.

When the user asks for the Excel workbook, rebuild it from every proposed block in the report (close the workbook in Excel first, or the save fails):

```
python .claude/skills/revise-xray-test-case/scripts/export-proposed-xlsx.py Guideline/GRA-3859-e2e-traceability.html Guideline/GRA-3859-proposed-xray-steps.xlsx
```

It needs openpyxl 3.1 or newer (`pip install openpyxl`).

### 7. Report, then stop

In chat, tell the user which steps were kept, what was dropped and why, any site bugs noticed (to raise separately), and any automation gap found, for example a page-object method that only reads the desktop layout. Don't push to Xray, change test code or commit unless the user asks. Pushing to Xray is the create-xray-test-web skill's job.

If the user asks whether a step can really be automated, prove it with a real test run: see `references/proof-run.md`.

### Standalone kit

The QA team runs this skill from a standalone kit instead of the repo: a folder with `kit-manifest.json` next to `package.json`, built from the repo with `python .claude/skills/revise-xray-test-case/scripts/pack-kit.py` (it writes `dist/xray-revision-kit-YYYY-MM-DD-HHMM.zip`). The kit holds only the skill, the report, the Excel workbook and `storefronts.ts`, so in the kit:
- When the card passes `check-card.mjs` and the user is happy with it, run `python .claude/skills/revise-xray-test-case/scripts/handoff.py KEY` and tell the user to send `handoff/KEY.zip` to Lincoln. There's no git to commit to.
- Proof runs and automation gaps that need page objects or specs can't be checked. Say so instead of trying.

## Gotchas seen on GRA staging

- Desktop renders `.top-header-desktop` and phones render `.top-header-mobile`, never both. Code that reads only one of them fails on the other view.
- Footers render lazily, so scroll to the bottom before reading them (`scrollToFooter()` does this).
- The top bar rotates its messages every few seconds. Wait or poll for a message instead of reading once.
- Vans AU on mobile opens a "Join The Crew" sign-up pop-up. Escape doesn't close it, and it blocks every tap, including the logo. Call `dismissPopups()` after each page load and before retrying a tap. It clicks the same close buttons as the framework's overlay helper.
- Mobile menus differ by brand. The category entries (WOMEN, MEN, KIDS, SALE) are buttons that open a section of the menu, not links, and the sections hold CMS tiles that differ even between the AU and NZ sites of one brand. Don't build a step around a path through them. What stays stable: the category is listed, and tapping it keeps you on the homepage.
- Off-canvas panels have a size but sit off screen. When comparing what's visible before and after a tap, count only elements inside the viewport.
- Listing pages (`collectors/plp.mjs`, TEST-879): on phones the filters sit behind a "Filter & Sort (0)" bar, which is a paragraph, not a button, and the panel closes with "SEE RESULTS (N)". Skechers' SEE RESULTS number lags one update, so check the count after closing the panel instead. A filter option's label carries its product count ("Footwear 162"), and ticking it gives exactly that count, which makes a pass check that doesn't depend on stock.
- Product card images are looping carousels with off-card clone slides, so clicking the first image times out. Click the slide whose centre is inside the card.
- Quick Add sizes are per product, and some products show none (the first Vans AU product, and the Converse one on Platypus AU). Platypus's "Most popular" order also changes between loads, so don't assume which product comes first.
- Review submits (`collectors/review-submit.mjs`, TEST-843): only `SUBMIT_REVIEWS=1` lets the request through, and it posts a real review on staging, so dry-run every site first. The Submit button's name is "Submit Your reviews.". Bazaarvoice often leaves the typed review text or title out of the request, yet still answers "Completed" where those fields are optional. Vans desktop can stall for over 20 seconds or show "An unexpected error occurred" and then pass on a retry.
- Search (`collectors/search.mjs`, TEST-886): the search "button" is the magnifier icon inside the box, not a real button. Platypus NZ sends "Nike" to its Nike brand page (`/shop/nike`) instead of a results page. Stock wording ("Available: In Store & Online" or "Available: Online Only") only appears under FIND IN STORE after a size is picked. Product pages have a hidden twin heading on phones, so wait for the size buttons, not a visible heading.
- Forgot password (`collectors/forgot-password.mjs`, TEST-884): each run creates a fresh Mailinator account through GraphQL, so the suite's fixed test accounts keep their passwords. Vans AU and Skechers NZ often ignore the first click on the account icon; click again only while the panel is still shut. The forgot panel's CANCEL closes the whole account panel, and after SEND the form is replaced, so a locator that needs the email box no longer finds the panel. If no email arrives, check the staging admin's Email Blocker "Exceptional Email Domains" list for mailinator.com first. Skechers and Dr. Martens staging blocked it until 2026-11-03, while the site still showed its confirmation. Mailinator deletes public mail after about an hour. Yopmail shows a Cloudflare challenge, so don't use it.
- Sign-up (`collectors/sign-up.mjs`, TEST-883): after an empty SIGN UP, the first click on the refilled form can do nothing, so press Tab and click again while the account panel stays signed out. Test "email already exists" from a second, signed-out browser context. Read Mailinator from a desktop-sized context, because its phone layout has no inbox table and a phone-sized reader reports "no email".
- Login (`collectors/login.mjs`, TEST-885): login closes the panel. The closed signed-in panel keeps its full size at opacity 0, so Playwright still calls it visible; check opacity before deciding whether to click the icon. On phones the signed-in account icon goes straight to `/my-account` instead of opening the panel. The initials in the icon can take several seconds to appear.
- My Details (`collectors/my-details.mjs`, TEST-881): SAVE in EDIT MY DETAILS needs the current password. The AU State box is a custom list of short codes (VIC, NSW, ...), not a select, and its options sit outside the drawer. The address card renders after the page, so wait for its Remove link before clicking Edit, or you hit the MY DETAILS EDIT button. A login followed straight away by a jump to `/my-details` can land as a guest (sent home with the login panel open), because the panel closes before the site stores the login. `signIn()` waits for a localStorage key ending in `signin_token` first, which made 32 of 32 logins work first time, and logs in again (up to 3 times) only when the page has left `/my-details`. Don't detect the bounce by the login panel: the EDIT MY DETAILS drawer has an email box too.
- Email Address lock (`collectors/email-locked.mjs`, TEST-852): the Email Address box in EDIT MY DETAILS is disabled on every site, so a normal click times out and the collector forces it. First Name, Last Name and Phone stay editable.
- Wishlist (`collectors/wishlist-add.mjs`, GRA-3214): guests can save items, and no stock or size is needed. The PDP button reads "ADD TO WISHLIST" ("Add to Wishlist" on Skechers) and keeps that label after the click. The header heart is a "Toggle Wishlist" button inside a link to `/wishlist`, and its text is the item count, empty when there are none. The `/wishlist` page carries CMS banners that can belong to another brand (a Skechers Street banner on Vans, 2026-11-04), so never build a step on them. Its "Please Sign in or Register" prompt is sometimes missing. Skechers NZ desktop listings can still show a spinner after the page settles, so wait for product links. The accent-group suite (`tests/gra/storefront/` in `accent-group-automation-e2e`, at `E:\OLDDATA\DATA\TESTING\AI\Accent\` on the ACER machine) already automates several of these cards. The user may point you to its steps, but most have only been run on Platypus, and its exact-match labels can miss other brands (its "ADD TO WISHLIST" locator finds nothing on Skechers).
- Wishlist page (`collectors/wishlist-view.mjs`, GRA-3403): a tile's Quick Add button (`.quick-add-button`) shows only "+" on desktop until the tile is hovered, then widens to "+ Quick Add" (Platypus) or "+ Add To Cart"; phones always show the label. The tile's heart (remove) button is named "Justify", an accessibility defect. Its photo is a looping carousel whose slides all sit inside the product link. When you find a tile with `filter({ has })`, write the inner locator without `main` in front, because it is matched inside each candidate.
- Wishlist user type: `WISHLIST_USER=signed-in` makes every collector that calls `startAs()` (the three wishlist ones and `plp-quick-add.mjs`) sign in on a fresh GraphQL account first (`startAs()` in `wishlist-add.mjs`, through TEST-881's `signIn()`), so run the guest and signed-in probes as separate processes. The footer only renders after a scroll, so a wishlist page shorter than the window never shows one, and a mouse wheel doesn't help. The signed-in pages have no sign-in box and are short enough to hit this on Platypus AU desktop, Skechers AU desktop and mobile, and Skechers NZ desktop (empty list), and Platypus NZ desktop (one item); guests hit it on Platypus AU desktop and sometimes Skechers AU desktop (2026-11-05). `scrollToFooter()` then times out, so read the footer with a fallback rather than letting the run fail.
- Wishlist remove (`collectors/wishlist-remove.mjs`, GRA-3409): The tile's remove heart sits in the photo's top right corner on desktop and to the right of the Quick Add button on phones. "Delete All Items" is a plain div, not a button or link, and asks for no confirmation. Clicked while the page is still filling in after a reload (footer, review stars, the guest sign-in box or the signed-in mini cart), it deletes the items on the server but the page keeps showing them until the next reload (3 of 39 runs, 2026-11-05), so let the page settle first. With three probes running at once, the men's listing sometimes shows no product cards within 45 seconds; rerun that site instead of trusting the result.
- PLP Quick Add (`collectors/plp-quick-add.mjs`, TEST-904): follows the accent suite's `plp-cart.spec.ts`, Kids listing on Platypus, Vans and Dr. Martens and the men's listing on Skechers (its Kids listing has no stock on staging). The size panel opens inside the tile on desktop and as a bottom sheet on phones; sizes not in stock are disabled and crossed out with a diagonal line, and some tiles offer none (Skechers' SKX 2 Elite on AU, Vans NZ's first Old Skool V), so try the next tile. Skechers' men's listing also holds women's shoes, whose panel and cart read "US WOMENS". ADD TO CART opens the mini cart ("YOUR CART", "Added to Cart", a "<colour> | <size> <unit>" line, "Subtotal 1 Item"); the mini cart `aside` spans the window even when shut, so judge it open by `elementFromPoint` on its heading. "Continue Shopping" closes it but leaves the size panel open. In 1 of 74 adds (Vans AU mobile, 2026-11-05) the item was added and the mini cart never opened; TEST-903 saw the same once on Skechers AU mobile. In Git Bash, `--path /shop/kids` is rewritten to a Windows path unless `MSYS_NO_PATHCONV=1` is set.
- PDP add to cart (`collectors/pdp-add-to-cart.mjs`, TEST-903): reuses the mini cart helpers exported from `plp-quick-add.mjs`. TEST-882's proposed steps already cover Add to Cart for a guest, so TEST-903 adds the signed-in run, Continue Shopping and a reload (the header keeps its count). Men's listings open with things that aren't shoes (Dr. Martens insoles and laces, Platypus NZ socks): they have size buttons but no CHOOSE SIZE heading, which is how the collector skips them. The size system follows the product, not the brand: Platypus NZ's first shoe is a Dr. Martens loafer in "UK" and Skechers AU's a women's shoe in "US WOMENS", and the cart line repeats it ("5 UK", "5 US Womens").
- Cart page (`collectors/cart-remove.mjs`, TEST-901): adds two products with TEST-904's Quick Add (`tryTile(ctx, path, count)` waits for the bag to reach `count`), then opens `/cart`. Every site shows the tab title "Cart", the heading "YOUR CART", each line with "COLOUR", "SIZE", its price and a "Remove" button (no confirmation), and a summary with "Subtotal" and "N Items". The last Remove shows "Your Shopping Cart is empty" with "CONTINUE SHOPPING", and the header bag's label reads "You have 0 items in your cart" with no number. After the first Remove the page adds a free-shipping line and "CHECK THESE OUT" recommendations, which are campaign content.
- Mini cart (`collectors/mini-cart-remove.mjs`, TEST-889): on phones the Quick Add size panel stays open behind the cart panel after Continue Shopping, and its backdrop covers the header cart icon (`elementFromPoint` hits a `swiper-root`) and its X has no accessible name. So remove items from the panel the second add opens (`addTwo(ctx, data, { keepOpen: true })`) instead of reopening it. The panel stays open on "Your Shopping Cart is empty" after the last Remove. After a reload the header cart icon is unreliable: phones ignore the first tap and open on the second, and desktop opened at once in one trial but not in two taps on 7 of 8 sites in the next, so the card checks only the header count after a reload. In 2 of 34 signed-in mobile runs (Skechers AU, Vans AU, 2026-11-06) the first Quick Add added the item but the cart panel never opened, the glitch TEST-904 and TEST-903 also saw; a second pass was clean.
- Find in Store (`collectors/find-in-store.mjs`, TEST-891): the distance "(0 km)" is its own element, so the store title is its parent. Pick sizes until the button is enabled (Dr. Martens keeps it disabled for sizes no store holds). Run USE CURRENT LOCATION on a freshly opened panel, because after LOAD MORE it keeps page 2. Grant geolocation on the context and set the CBD coordinates first. The location search itself is broken on staging, so compare it with the postcode search rather than trusting it.
- Click & Collect checkout (`collectors/click-collect-checkout.mjs`, TEST-890): pick the size through the PDP's `pickupLocations` query, but trust the checkout's own `getClickAndCollectStores` answer, which can list fewer stores. The guest panel's headings differ by brand; only "LOG IN & CONTINUE" and "CONTINUE AS GUEST" are on every site. Dr. Martens labels the options "EXPRESS DELIVERY" and "FREE CLICK & COLLECT". The store address under the delivery summary is one element with `<br>` breaks, so a leaf-only text reader misses it. Payment options can take over 6 seconds to load. You may not pay or place orders on staging: `HEADED=1 CC_PAY=manual` opens a window per site at the payment step for the user to pay, and `CC_ORDER_LOG=<file>.jsonl` saves each confirmation straight away. Card orders are sometimes declined with an "Unable to place order: ..." message that shows for only a few seconds (Dr. Martens AU passed on a retry, Platypus NZ failed twice, 2026-11-07), and a window left alone waits 20 minutes before the next site opens. openpyxl for the workbook export is in `.lightrag-venv`, not the system Python 3.14.
- Some header controls have a hidden twin with the same label (the desktop mini cart button). Check whether any match is visible, not just the first one, or the probe reports a visible icon as missing.
- The AU and NZ sites of a brand share a theme, but labels differ per site (MENS or MEN; "Contact Us", "Contact us" or "CONTACT US"). `storefronts.ts` already holds many of them.
- Five sites have generic tab titles on staging ("Home page", "Homepage", "Home page nz").
- Playwright's `iPhone 16` device defaults to WebKit. The scripts drop `defaultBrowserType` and run it in Chromium.
- The report uses CRLF line endings. The scripts keep them.
