---
name: gra-find-in-store-location-bug
description: "GRA PDP Find in Store: 'USE CURRENT LOCATION' searches around the text 'au'/'nz' instead of the shopper's coordinates, so AU lists far stores and NZ lists none; postcode search is correct, 4 stores per page plus LOAD MORE, no open/closed status (TEST-891, verified 2026-11-04)"
type: project
tags: [memory, project, find-in-store, staging, bug]
last_verified: 2026-11-04
---

## Find in Store on the PDP (TEST-891), all 8 GRA staging sites

Verified 2026-11-04 in two passes on desktop and mobile with the `find-in-store.mjs` collector.

**Postcode search works.** The panel ("FIND PRODUCT IN STORE") sends `findInStore` with `area: {radius: 50, search_term: <postcode>}`, `pageSize: 4`. It shows the 4 nearest stores within 50 km and a LOAD MORE button for the next 4. Stores holding the picked size are grouped first, so the 4 shown are the nearest set but not always in distance order. Each store shows address, phone and "Store Hours" (Monday to Sunday). There is **no open/closed status** anywhere. The Xray card's "first 5 stores" never matched: the PWA asks for 4 per page by design.

**"USE CURRENT LOCATION" is a product bug.** Its query sends the browser's `latitude`/`longitude` but keeps `area: {search_term: $store}`, i.e. the market code "au" or "nz". The backend applies the 50 km radius and the ordering around wherever it geocodes "au"/"nz"; the coordinates only feed the displayed distance (returned in metres, the panel divides by 1000).
- Platypus AU, Melbourne CBD: the API returns all 29 Melbourne stores unordered, 31 km first and the 0.2 km store near the end; the panel shows Bundoora 17 km, Epping 18, Craigieburn 24, Chirnside Park 31.
- Every NZ site, Auckland CBD: 0 stores within 50 km; with radius 500 all 11 Platypus NZ stores come back.
- Skechers AU: 0 stores. Vans AU: a wrong mix. Dr. Martens AU happens to return the right 4.
- Also: after LOAD MORE, the next USE CURRENT LOCATION search keeps `currentPage: 2`.

**Staging data junk** (not the feature): Vans NZ "VANS MANAWA BAY" has no hours and phone 0412345678; Dr. Martens phones contain "editxyz"/"xyz edit"; Dr. Martens AU lists "Dr. Martens AUS Concept Test".

The accent-group-automation-e2e framework's TEST-891 failures (4 not 5, no open/closed, location) are these; it already uses `FIND_IN_STORE_PAGE_SIZE = 4`. Related: [[gra-pdp-live-behaviour-2026-10]], [[ecommerce-storefronts]].
