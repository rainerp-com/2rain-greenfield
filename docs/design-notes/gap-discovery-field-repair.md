# GAP-DISCOVERY (field repair): a handyman / appliance-repair app authored as a tenant on main

Base: `main` at `7ba1873` (COUNT-PINS-1). Branch `notes/GAP-DISCOVERY-field-repair`. Method and harness
reused from `notes/GAP-DISCOVERY` (`docs/design-notes/gap-discovery.md`, gaps G1-G19). The new steps file is
`gap-discovery/field-repair.steps.ts`, and the raw verdicts are in `field-repair.results.txt`.
Re-run it with `node --import tsx docs/design-notes/gap-discovery/run.ts field-repair`. It took 16 s and needs no PostgreSQL.
The harness gained `patchesFrom` so that Board and Map members are drafted through Customize's own
`draftBoardRevision` and `draftMapRevision` against the accepted package. The rental results are the originals.
The rental and distributor numbers moved after G1 and G8 landed, and are not re-baselined here.

**Layers.** Layer A is the Customize patches a person or the in-app AI can author. Layer B is definition-file
edits that no customer can make (counted under G2). Workflow probes compile only the trigger and the grants.
No guest code ran.

**Headline.** There are 12 loop steps and 45 probes: 29 compiled and 16 were refused. The record shapes, the
dispatch Board, the route Map, photos, booking and billing all compile. G1 (engine roles on links and date-times)
holds for a second business: B8 binds a yearly plan fee to a customer link and logical date-times. The loop breaks on
**record-shape limits**: four links per record type, one line table, no link from a line. It also breaks on the
**four things a field visit is about**: the customer signs, parts leave the van, the card is charged and tax is
added. None of those four has a block.

## The loop

1. A customer calls or books online. Create or find the customer, the service location (address) and the appliance (brand, model, serial, warranty).
2. Open a job with the problem, priority, required skill and arrival window.
3. Schedule a technician into a time slot by skill and zone, from a dispatch board and a route map.
4. Travel and visit: on-my-way and arrival, visit times.
5. Diagnose, quote on site; the customer approves and signs.
6. Use parts from van stock, or order them (purchase order) and reschedule.
7. Clock labour (technician, in/out, hours × rate).
8. Take before/after photos and complete the checklist for the job type.
9. Invoice on site with tax, take a card payment, and post to the books.
10. Track warranty and callbacks: link a callback to the original job, with no charge under warranty.
11. Run recurring maintenance plans: a yearly fee, and a visit job created when it falls due.
12. Replenish van stock: a min/max per van, then a transfer from the warehouse.

## Step table

NOW = expressible now. NOW-B = only through definition files (G2). GUEST = a workflow (trigger and grants compile). GAP = a gap.

| # | Class | Compiled / refused (exact code or message) |
|---|---|---|
| 1 | NOW, with a gap | F1a: the service location (address, zone, customer link) and the appliance compile. F1b: appliance → item (model) compiles. F1c: a unique serial is `invalid` "Unrecognized key: unique" (G28). Online booking: no public-intake member exists (G22, from reading the code). |
| 2 | NOW | F2a: the job (3 links, an 8-state lifecycle, two arrival-window date-times) compiles. F2c: a job address compiles. F2b: a 10-state lifecycle (+En route, Callback) is `invalid` "states: Too big … <=8" (G6). |
| 3 | NOW-B, with gaps | F3a (technician with van link, skill join record), F3b (dispatch Board) and F3c (route Map by address, by day) compile. B1 (booking hold/confirm/start/return, job → technician) compiles in layer B only (G2). F3d: a 4th link (job → technician) is `unsupported` "additional links on this record type" (G20); the workaround is the F3e text code. Filtering technicians by skill and zone has no member (G29). |
| 4 | GUEST | F4a: the visit date-times and a Scheduled-state workflow compile. B2: an `engineFactChanged` workflow on booking In use → job On site compiles (it needs the B1 binding). "Text the customer" has no send operation to grant (G31). |
| 5 | NOW-B, with a gap | F5a: quote lines plus a signature image (files field, png category) compile. B3: line amount and an on-read quote total compile in layer B. F5b: quote line → item is `unsupported` "links on this source record type" (G3). A customer approval bound to the quote has no block (G22). |
| 6 | GAP | F6a: a second line table (parts) is `unsupported` "multiple line tables" (G21). F6a2: a part-usage record (job, item, from location) compiles. F6b: a "Van" choice on the location type is refused with `CUSTOMIZE_CHOICE_PLATFORM_OWNED` (G4). F6c (job → Awaiting parts creates a PO) and F6f (draft a stock transaction) compile as GUEST. F6d: PO → job link is `unsupported` "links on this source record type" (G4). F6e: a workflow posting stock is refused with `COMPILER_TYPE_INVALID $.workflows inventory_transaction_post`. That refusal is correct, because stock posting is not guest work (G24). |
| 7 | NOW-B, with gaps | F7a: a labour entry with clock-in/out date-times compiles. B5: amount = hours × rate compiles in layer B. B4: hours = out − in is refused with `CANON_DATE_TIME_CONSUMER_UNSUPPORTED` (G27). F7b: labour as job lines is `unsupported` "multiple line tables" (G21). |
| 8 | NOW, with gaps | F8a: photos (jpeg/png, 20 files) compile. F8a2: checklist lines are refused "multiple line tables" (G21); the F8c checklist record compiles. F8b: a `recordCreated` workflow that seeds the checklist compiles (GUEST). B9: "count of checks not done" is refused with `CANON_SCHEMA_INVALID $.rollups operator` (G13), so a Complete gate cannot be written. |
| 9 | GAP | F9a, B6 and B7: the invoice and payment as open items, the application, per-company numbering and line amounts compile (NOW-B, G2). F9b: a Completed → draft invoice workflow compiles, but it writes money (G9 widened). Not probed because no block exists: tax (G10), card capture (G23), and ledger posting from a tenant invoice (G12). |
| 10 | NOW, with a gap | F10a: job → original job (a 5th link) is `unsupported` "additional links" (G20). F10b: a self link on a type with room (appliance → replaced by) compiles. "No charge under warranty" is a money rule (G9). |
| 11 | NOW-B, with gaps | F11a: the plan record and a yearly arrears fee compile. B8: billing bound to the plan (customer link, logical date-times) compiles. F11c: the same fee in advance is `invalid` "Advance billing requires an interval or service-use source", because Customize cannot say the binding first (G2). F11b: a visit-due date trigger is `invalid` "workflow.trigger: Invalid input" (G26). |
| 12 | GAP | F12a: a van-stock-level record (van, part, min, max) compiles. F12b: a decimal on the item is `unsupported` "decimal … on built-in record types" (G4). A warehouse-to-van transfer is first-party NOW (`inventory_transaction` type transfer). Nothing fires below the minimum (G25). |

## Gap list, ranked by (businesses needing it, of 5) × (blocking: 2 = a step cannot be done, 1 = a workaround exists)

Businesses: **Fab** fabrication, **Ren** rental and repair, **Dis** distributor, **Log** logistics, **Fix** handyman. Crit = money, ledger, tax, authority or isolation.

| Rank | Gap (most general form) | Needs | Size | Crit | Covered by |
|---|---|---|---|---|---|
| 1 | **G22 An outside party acts on one record** through a scoped, expiring, audited link: submit a request (intake), approve a quote, sign a document (signature bound to the record's digest), confirm a delivery (proof of delivery). | all 5 | L | yes (authority, identity) | none; new |
| 2 | **G10 Document tax** on any declared document (on-site invoice). | all 5 | M-L | yes | G10 (TAX s2) |
| 3 | **G23 A payment provider settles a receipt open item**: card present or a pay link, provider-verified, refunds, with no card data stored. | all 5 | L | yes (money) | none; CONNECT-1 has the provider-worker pattern for messages only |
| 4 | **G2 Every engine role is a Customize member**: booking (B1), derived/rollups (B3, B5), open items (B6), billing binding, plus advance timing declared before the binding (F11c). | all 5 | L | yes | G2 |
| 5 | **G9 widened: a document's draft lines are generated by rule from other records** (quote, part usage, labour, billing charges, warranty zero-rating); a person issues it. | all 5 | L | yes | G9 (BILLING s3b), widened |
| 6 | **G21 A record type holds several line tables** (parts, labour, checklist; fab materials and operations; logistics stops and charges). | all 5 | M | no | none; new |
| 7 | **G20 A record type holds more than four links** (the link budget is the record page's display, not storage). | all 5 | S-M | no | none; new |
| 8 | **G12 A tenant document posts to the ledger by rule.** | all 5 | L | yes | G12 (DOCUMENT-POSTING s1 landed; tenant bindings open) |
| 9 | **G24 A tenant record moves stock**: issue or consume from a location (van, job, WIP) through the posting kernel, with a consumption transaction type. | Fab, Ren, Log, Fix | L | yes (stock, value) | partly the queue's INVENTORY-POST-BIND |
| 10 | **G3 A line row links to any record** (F5b). | all 5 | M | no | G3 |
| 11 | **G4 Built-in types take tenant extensions**: choices (F6b), links (F6d), decimals (F12b). | all 5 | M-L | partly | G4 |
| 12 | **G26 A workflow starts when a date or date-time on a record is reached** (maintenance due, return due, follow-up). | all 5 | M | no | the queue's WORKFLOW-3 s2 (not a G-number) |
| 13 | **G31 A workflow or person sends a governed message** (SMS or email "on my way", reminders) as a grantable operation. | all 5 | M | no (outward, approved) | COMMS-1 / CONNECT-1, in flight |
| 14 | **G29 Resource eligibility**: offer only resources whose attributes or child records (skill, certification, zone, vehicle class) match the work, combined with availability. | Fab, Ren, Log, Fix | M-L | no | adjacent to G11 (BOOKING s2) |
| 15 | **G13 A conditional aggregate over a to-many link** (count of checks not done), usable as a gate. | all 5 | M | no | G13 |
| 16 | **G27 A derived decimal reads a date-time difference** (hours, days on rent, transit time). | Fab, Ren, Log, Fix | S-M | yes (feeds amounts) | none; new |
| 17 | **G25 Replenishment**: a per-location min/max and a suggested transfer or purchase below the minimum (a stock-level fact or a read model). | Fab, Ren, Dis, Fix | M | no | none; new |
| 18 | **G28 A tenant field is unique within a scope** (serial, VIN, plate). | all 5 | S-M | no | none; new |
| 19 | **G6 More than 8 states; add-only lifecycle edits.** | all 5 | M | no | G6 |

## Owner questions (recommended answer first)

1. **Is customer approval or signature through a link in v1 (G22)?** Recommend yes, as one general "outside party acts on one record" block. Quote approval, rental contracts and proof of delivery all need it. A png of a signature (F5a works today) is evidence, not authority.
2. **Which card provider, and is card-present in v1 (G23)?** Recommend one provider, pay links and tap-to-pay through the provider's own app, no card data on the platform, and the receipt open item settled only by a verified callback.
3. **May "on my way" and appointment reminders send without a person approving each one?** ADR-0088 requires approval for every outward send. Recommend: a person approves the template and the trigger once, as an opt-in standing approval per message type. Otherwise field service cannot notify.
4. **Is the four-link limit a display rule or a storage rule (G20)?** Recommend: keep storage unlimited, and let the page show up to four links with the rest in a "More" section. It is small and unblocks every business.
5. **Do technicians work offline?** Not probed here (ADR-0036). Recommend: in v1, read-only offline for the day's jobs, with photos and signatures queued. Charter it separately.
6. **Van stock: is each van a location (today's model) or a new kind of holder?** Recommend: a location. F6a2 and F12a compile against the location today. The gaps are G24 (consumption) and G25 (min/max), not a new stock owner.
