---
name: gra-checkout-click-collect-stock
description: "GRA checkout Click & Collect (TEST-890, 2026-11-07): in-stock order flow on all 8 sites, guest orders placed on 7 (Platypus NZ card declined twice), signed-in phone not prefilled; plus stock-shortage behaviour seen on Platypus AU (no-store message, remote postcodes, '1 of 2 products available' with CONTINUE turning active)"
type: project
tags: [memory, project, click-collect, checkout, staging, test-890]
last_verified: 2026-11-07
---

## Checkout Click & Collect with missing stock (TEST-890)

**Card decision (2026-11-07):** the user reworked TEST-890 into the in-stock Click & Collect order flow only (guest and signed in), so the stock-shortage findings below are reference, not card steps. The collector `.claude/skills/revise-xray-test-case/scripts/collectors/click-collect-checkout.mjs` now covers only the in-stock flow; the `CC_MODE` none/partial code described here was removed.

## In-stock flow, all 8 sites (2026-11-07, 2 passes x desktop/mobile x guest/signed in, all matched)

- Picking a nearby store opens "In store now" and COLLECTION CONTACT DETAILS (First Name, Last Name, Phone). Signed in, First/Last Name are prefilled from the account but **Phone is empty** although the account has one. CONTINUE TO PAYMENT turns active as soon as a store is picked.
- Delivery summary on the payment step: name, phone, "Click & Collect $0.00", "From <store address>" (signed in, the address ends with the country). Payment options: AU Afterpay, Credit or Debit Card, PayPal, PayPal Pay in 4; NZ has no Pay in 4.
- **Guest orders placed by the user** (desktop, card 4111..., headed `CC_PAY=manual` run): Platypus AU PLAAUST002011501, Skechers AU SKXAUST001566646, Skechers NZ SKXNZST000226948, Vans AU VANAUST000011861, Vans NZ VANNZST000006158, Dr. Martens AU DRMAUST000011101 (first attempt declined: "Unable to place order: We are sorry, but we could not process your order at this time.", the Forter message from [[gra-card-checkout-forter-decline-rca]]), Dr. Martens NZ DRMNZST000006649. **Platypus NZ declined twice:** "Unable to place order: Sorry, it appears that we couldn't take your payment! We recommend trying again or using a different payment method. Any issues? Contact our Customer Experience team." Confirmation: `/ordersuccess`, tab title "Checkout", "NICE WORK, YOU DID IT!" (Skechers AU "NICE WORK, WE'VE GOT YOUR ORDER!"), "ORDER NUMBER ...", the "ready for collection" email line. Signed-in and mobile orders were not placed.
- Staging data: Dr. Martens AU "AVAILABLE IN 1 STORES"; Skechers The Boundary address ends "Henderson 612"; Vans Queen Street ends "Auckland 2022".

## Stock shortage (explored on Platypus AU only)

Explored on Platypus AU desktop and mobile as a guest (guest email `qa-automation@example.com`), stopping on the delivery step.

- Choosing "CLICK & COLLECT" shows "Order now and pick up within an hour...", "ENTER YOUR POSTCODE OR SUBURB", a postcode box (`input[name="zipCode"]`) and FIND A STORE. CONTINUE TO PAYMENT stays disabled.
- **No store within 50 km holds the size:** "Your order isn't available in any stores near your location. Please select delivery to proceed." and CONTINUE TO PAYMENT disabled. The API still returns stores (20 of 29), none holding the SKU.
- **Remote postcode:** AU 4825 / 6725 / 7330 / 0870 and NZ 4010 / 7825 / 0410 return 0 stores within 50 km on all 8 sites (read-only `pickupLocations`, 2026-11-07). The same message appears whatever the stock, so it is the stock-independent way to test the message. NZ 9300 (Queenstown) has stores on some brands.
- **Partial cart (store holds 1 of 2):** heading "AVAILABLE IN N STORES NEAR 3000", rows "1 of 2 products available". Picking a store shows "This item is not available now" on the missing line and "Not all of your items are available. To receive your order in full please select another store or have it delivered.", opens COLLECTION CONTACT DETAILS, and **CONTINUE TO PAYMENT turns active**. The user confirmed this is intended (2026-11-07): a shopper may continue with a store that holds only part of the order, so it is not a bug to raise.
- **The checkout's `getClickAndCollectStores` (zipcode + country_id, SKUs only, no quantity) is the oracle, not the PDP `pickupLocations` query.** For size 4 the PDP query listed 3 holders and checkout showed 2. Quantity is not sent, so raising quantity cannot create "not enough stock".
- **Finding a size no nearby store holds:** within 8 products of the accent suite's search terms there was one on 7 of 8 sites. Skechers NZ had none; the accent suite needed 10 products (1716054 size 11.5). The PDP is no guide for a manual tester: Platypus showed "Available: In Store & Online" for such a size, and Dr. Martens disables FIND IN STORE for them.

Related: [[gra-find-in-store-location-bug]], [[ecommerce-checkout-payment-flow]].
