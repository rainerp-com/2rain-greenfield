# CROSS-BUSINESS-GAPS: what the five target businesses still need (2026-11-28)

Sources read: the five gap-discovery notes on `origin/notes/GAP-DISCOVERY{,-fabrication,-logistics,-field-repair,-repair-shop}`
(five branches exist; "six" in the brief counted the rental and distributor halves of the first note separately), plus the
2026-11-28 entries in `ORCHESTRATOR-HANDOFF.md`. Main is `3a4a20f63`. TRAIN-AH (BOOKING-2, LINE-ROWS-1, TAX-2 s2, s3b and G12 s1)
was still landing, so its items read **merging**, not closed. The goal: each of the five gets an app built by the in-app AI from
general blocks. rent_soft is a benchmark only. **Owner direction (2026-11-28):** distributors are first-class, and buying and
selling inventory applies to all five, both through big contracts and to cash/walk-in customers. Those blocks are scored as needed
by all five. Rows the notes never probed are marked *owner direction, not probed*.

**IDs.** G1-G19 keep the first note's meaning. The four later notes each reused G20-G32 for different things, so every new gap
here is an X-id, and the alias column traces it back (fab = fabrication, log = logistics, fld = field repair, rep = repair shop).
**Needs:** R rental+repair, D distribution, F fabrication, L logistics, H handyman. Each set is the union of the notes' own columns.
**Blocks = yes** when some note classed a step GAP: refused, with no workaround that compiles. When a compiling workaround
exists (a text code, a child record, a typed number), it is no. **Crit** covers money, ledger, tax, authority and isolation.

## 1. Deduplicated gaps

| id | General block | Aliases | Needs | Blocks | Size | Crit | Status |
|---|---|---|---|---|---|---|---|
| G1 | Engine roles bind to links, logical date-times and header fields | — | all | yes | M | yes | closed |
| G8 | One plan: time + meter + percent + advance time | — | R F H | yes | M | yes | closed (s3a-ii-c) |
| G17 | Credit notes, void, unapply | — | all | yes | — | yes | closed (OPEN-ITEM s2) |
| G3/G6/G7 | Line row is a full record: links, date-times, lifecycle (up to 12 states, add-only `extendLifecycle`); crash is now a typed refusal | fab 2, log G3/G7w, rep G6 | all | yes | M | no | merging (LINE-ROWS-1) |
| G9 | Period charges become invoice draft lines on a declared open-item type | — | R H | yes | L | yes | merging (s3b) |
| G10 | Document tax per component at the tax point | all notes | all | yes | M-L | yes | merging (TAX-2 s2) |
| G11 | Availability over any bookable resource | — | R F L H | yes | M | no | merging (BOOKING-2) |
| G12a | Untaxed receivable posts to the ledger at issue; void mirrors it | — | all | yes | L | yes | merging (G12 s1) |
| G19 | Reserve a class now, assign the unit at dispatch | fab 12 | R F L H | yes | M-L | yes (locking) | designed (skeleton + read F1-F6) |
| G2 | Every engine role is a Customize member: booking set, derived/rollups, numbering, billing binding with advance timing, posting | log 1, fld G2 | all | yes | L (S-M each) | yes | open (open-item members in fix, `declareDocumentTax` merging) |
| G12b | Posting slices 2-4: taxed, payables, Customize member | rep G12 | all | yes | L | yes | designed (G12 note) |
| X1 | Supplied draft lines carry a posting role and a tax code (BILLING-SUPPLY-SEAM); gates G12 s4 and taxed billing drafts | G12 amend 5 | all | yes | S-M | yes | queued |
| X2 | A posting transition can also start workflows | rep G27 | all | yes | S-M | yes | open |
| G16 | Rules, derived values and views read a field through a to-one link, in the reader's company scope | fab 4, log G16w, rep G23/G25 | all | yes | M | yes (isolation) | open |
| X3 | A rule, required evidence or a related record's state gates a lifecycle move (QC, proof of delivery, checklist) | fab 4, log G26, rep G25 | all | yes | M | no | open |
| G13 | Aggregate over a to-many reference link, filtered and windowed, usable as a gate | fab 3, log G13w, fld G13 | all | yes | M | no | open |
| X4 | Workflow fires when a date is reached or a condition turns true (meter, stock level) | log G27, fld G26, rep G24 | all | yes | M | no | open |
| G4 | Built-in types take tenant fields, choices and links that their engine ignores | fab 1, fld G4 | all | yes | M-L | partly | open |
| X5 | Generate a downstream document (job/WO/quote to invoice, claim to credit) under a grant, with a person confirming | log G9w, fld G9w, rep G26 | all | yes | M-L | yes | open |
| X6 | Workers: a signed-in person is a record others link to; "me" views; now + actor stamped at a move; dated cost rate | fab GF4, log G28, rep G29 | all | yes | M-L | yes (identity) | open |
| X9 | Stock posts from any declared document: issue, receive or reserve against a cost object, at valued cost, emitting a fact | fab GF1, fld G24, rep G21 | all (D kitting) | yes | L | yes | open |
| X7 | Date-time maths: compare, duration, date + N | fab GF4, log G24, fld G27, rep G23 | R F L H | yes | M | yes | open |
| X8 | Contract billing schedule: milestone or percent complete, deposit, retainage, less prior billed | fab GF3 | R F L H | yes | M-L | yes | open |
| X20 | Booking refuses a resource whose status blocks it (down unit) | rep G25 | R F L H | yes | S-M | yes (locking) | open |
| X10 | Over 4 links / 16 columns: a display rule, not a storage rule | log G20, fld G20 | all | no | S-M | no | open |
| X11 | Several line tables on one record type | log G21, fld G21, rep G20 | all | no | M | no | open |
| X12 | A derived value reads other derived values and totals, in dependency order | log G22 | all | no | S-M | yes | open |
| X13 | A field is unique within a scope (serial, VIN, plate) | fld G28 | all | no | S-M | no | open |
| G18 | Customize compile throughput (21.7 s per step, 90 s replay timeout) | — | all | no | S-M | no | open |
| G5 | Stock and shipment engine facts as triggers (booking facts shipped in WORKFLOW-3 s1b) | fab 11, rep S5c | all | no | M | no | open (part) |
| X14 | Outside party acts on one record by a scoped, expiring, audited link: intake, approve, sign, POD | fld G22, log G29 | all | no if photo POD is accepted (Q8) | L | yes | open |
| X15 | Payment provider settles a receipt (card at the counter or by pay link); no card data stored | fld G23 | all | yes (counter card) | L | yes | open |
| G15 | Price lists per customer, contract or segment: effective dates, volume tiers, rate pick by attributes (D3a refused) | log G23 | all | yes (contract selling) | L | yes | open |
| X26 | Purchasing completeness: supplier bill against the PO/receipt, returns to the supplier (PO, receive, reserve and value are first-party NOW) | D1; *returns: owner direction, not probed* | all | yes | M-L | yes | open (bill = G12 s3 + `packet/PAYABLES`) |
| X27 | Customer contract or agreement: negotiated price list, credit terms, account billing, blanket order with scheduled releases | *owner direction, not probed* | all | yes | L | yes | open |
| X28 | Counter/cash sale: walk-in, no account, tax at the counter, cash or card taken at once, receipt, same-day stock issue | *owner direction, not probed* | all | yes | L | yes | open |
| X16 | Governed outward message (SMS/email) with a standing approval | fld G31 | all | no | M | no | in flight (COMMS/CONNECT) |
| X17 | One job, several resources on one timeline | log G31 | R F L H | no | M | no | open |
| X18 | Resource eligibility (skill, zone, class) joined with availability | fld G29 | R F L H | no | M-L | no | open |
| X19 | Replenishment: min/max per location, suggested transfer or PO | fld G25 | all | no | M | no | open |
| X21 | Ledger lines carry a cost-object dimension (job, unit) | rep Q4 | R F L H | no | M | yes | open |
| X22 | Stock movements post to the ledger (INVENTORY-POST-BIND) | — | all | no | L | yes | open |
| G14 | Lots, serials, expiry, FIFO, valued offcut pieces | fab GF8 | R D F H | no | L | yes | deferred (owner ruling) |
| X24 | Map grouped by a to-one link | log G25 | R L H | no | S | no | open |
| X23 | Line residuals: Address fields on lines, links editable after create | log L6b2, LINE-ROWS-1 rule 17c | R L | no | S | no | open |
| X25 | Capacity in several dimensions (kg, pallets, cube) | log G30 | D L | no | M | no | open |

**Not blocks:** hours of service (ELD connector), cut-list nesting (CAD/CSV import), an open-item review lifecycle (two records, Q12), offline technicians (own charter, Q11). Buy/sell already first-party NOW: PO, approval, receipt, stock, reservations, moving-average value, sales order, shipment, invoice, payment, credit limit, price lists with quantity breaks per party (distributor note).

## 2. Build queue (score = businesses x (blocks ? 2 : 1); ties: smaller first)

1 X1 (10,S-M) · 2 X2 (10,S-M) · 3 G16 (10,M) · 4 X3 (10,M) · 5 G13 (10,M) · 6 X4 (10,M) · 7 G4 (10,M-L) · 8 X5 (10,M-L) · 9 X6 (10,M-L) · 10 X26 (10,M-L) · 11 G15 · 12 X27 · 13 X28 · 14 X15 (10,L; owner weighting puts the buy/sell L items before) · 15 G2 · 16 G12b · 17 X9 (10,L) · 18 X20 (8,S-M) · 19 X7 (8,M) · 20 X8 · 21 G19 (8,M-L) · 22 X10 · 23 X12 · 24 X13 · 25 G18 (5,S-M) · 26 X11 · 27 G5 · 28 X16 · 29 X19 (5,M) · 30 X14 · 31 X22 (5,L) · 32 X17 · 33 X21 (4,M) · 34 X18 (4,M-L) · 35 X24 · 36 X23 · 37 X25. G14 deferred.

**Lanes by owning file** (refusal strings grepped on main). Parallel across lanes, serial inside one.
- **P posting kernel (Critical):** X1 → G12 s2 → G12 s3 supplier bills (waits for TAX-2 ride-along f) → X2 → G12 s4 → X9 → X22 → X21. From `notes/G12-DOCUMENT-POST` + `G12-design-read.result.txt` (amendments 1-8), `packet/PAYABLES`. X9/X22/X21: no design yet.
- **D document generation (Critical; after X1, shares the s3b supply API):** X5 → X8. From the s3b billing-drafts path.
- **A Customize authoring** (`customization/src/apply.ts`: link cap, multiple line tables, built-in refusals incl. `price_list_entry`, line addresses): X10 → X13 → X11 → G4 → X23. Serial unless HOT-FILES-1 splits apply.ts.
- **L derivations/totals** (`canonical-model/src/line-totals.ts` + date-time refusal in `normalize.ts`): X12 → X7 → G13 → G16 derived half. From `packet/LINE-TOTALS-s1`.
- **V validations** (`canonical-model/src/formula-validation-bindings.ts`): G16 rule half → X3. No design.
- **W workflow triggers:** X4 date → X4 condition → G5. From `notes/WORKFLOW-3-s1b` (no s2 design).
- **B booking/planner:** G19 → X20 → X18 → X17 → X24. From `packet/G19-CLASS-RESERVATION` + read, then `packet/PLANNER-1` (ADR-0092 s2).
- **I identity (design first):** X6 → X14. From `packet/SIGNIN-1`.
- **S commercial engines** (first-party price list, sales, purchasing): G15 engine half → X27 → X28 (needs X15, TAX-2) → X26 returns. No design; probe first.
- **Anywhere:** G18; X15 (CONNECT-1 provider-worker pattern; X28 needs it); later X19, X25; X16 finishes in COMMS-1/2 + CONNECT-1.
- **G2 is not a lane:** each lane's last slice is its Customize member + drafter + eval (rule 12); members share the registry, so one per train.

**Waves** (~7-8 lanes each, laptop + cloud):
- **Wave 1 (now):** P X1 · L X12 · V G16 rule · W X4 date · A X10 · B G19 · G18. Docs only: a GAP-DISCOVERY run probing contract and counter selling on main; design notes X5, X6, X9, X21, G15, X27, X28, X15.
- **Wave 2:** P G12 s2, s3 · D X5 · L X7 · V X3 · W X4 condition · A X13, X11 · B X20 · I X6 · S G15 · X15.
- **Wave 3:** P X2, G12 s4, X9 · D X8 · L G13, G16 derived · W G5 · A G4 · B X18, X17 · I X14 · S X27 (releases via X5), X28.
- **Wave 4:** P X22, X21 · S X26 returns · X19 · X23 · X24 · X25.

## 3. Design read first, or start as code

- **Design read first:** posting kernel X1, G12b (done), X2, X9, X21, X22; money copies X5, X8; identity X6, X14; outside money X15; buy/sell X26, X27, X28 (probe first: contract pricing, credit, one sale that posts stock + tax + payment at once); price selection G15; cross-company reads G16; booking lock X20 (SECURITY DEFINER like BOOKING-2); G19 (done); G4 (prove no engine reads an extension); X16 (changes ADR-0088).
- **Light read** (one page, Fable after the build): X7, X12 (feed charged amounts); X4 condition (evaluation vs commit).
- **Start as code:** X10, X11, X13, G13, X4 date, G5, X17, X18, X19, X23, X24, X25, G18.

## 4. Owner questions (recommended answer; adopted unless the owner overrides)

Already ruled: billing on built records; no lots/FIFO v1; extension fields on built-ins; sign-in item 1 is a first-tenant gate (runner on); 12 states add-only; invoices on the declared open-item core.
1. Stock consumed by any document (job, WO, van)? **Yes (X9):** inventory is the second posting engine, issue to a cost object at average cost; never reason-code adjustments. (fab Q1, rep Q3)
2. Offcuts valued? **No:** tenant records, written off at the cut; with G14. (fab Q2)
3. Progress/deposit billing? **Separate schedule (X8)** drafting through X5; rate plans stay for time and meter. (fab Q3)
4. Freight and per-job charges? **Document lines** (derived values + rate lookup), not the billing engine. (log Q1)
5. **OWNER-ONLY, worker identity:** worker role on the party, 1:1 with a sign-in user, dated cost rate; server time + actor stamped at a move; "me" filters views now, row access later under its own ADR. (rep Q1, log Q3, fab Q4)
6. Guards reading linked records? **Yes**, one guard kind (X3); a down unit refuses at the booking engine via a resource predicate (X20). (fab Q5, rep Q6)
7. Link/column caps? **Display rule**; storage unlimited, sections + "More". (log Q2, fld Q4)
8. **Signatures (notes disagree):** field repair wants link signing in v1, logistics accepts a photo. **Recommend** photo POD gated by X3 for v1; X14 after X6 (a png is evidence, not authority).
9. **OWNER-ONLY, card provider:** one provider, pay links + tap-to-pay in the provider's app, no card data, settled only by a verified callback. Now needed for counter sales (X28) in every business, so it moves to wave 2. (fld Q2)
10. **OWNER-ONLY, outward messages:** standing approval per message type (template + trigger approved once); amends ADR-0088, Fable read. (fld Q3)
11. Offline technicians? Read-only day's jobs, photos queued; separate charter. (fld Q5)
12. Warranty claims? **Two records**; the approved claim generates a receivable via X5. (rep Q5)
13. Fleet repair? **Expense** with the unit as cost object (X21); overhauls by manual journal. (rep Q4)
14. Meter PM in v1? **Date triggers first, then condition** (X4); daily overdue list as stopgap. (rep Q7)
15. **Counter sale:** a default "walk-in" party per company (no account); issue + pay in one step, receipt applied at once, stock out same day; cash-drawer/till sessions later. (owner direction)
16. **Blanket orders:** releases are sales orders generated from the blanket via X5, consumed quantity tracked on it; contract prices from the contract's price list (G15). (owner direction)
17. Van = location (fld Q6); carrier bills on the open-item core (log Q5); HOS by ELD import (log Q4); nesting by CAD import (fab Q6).

## 5. Honest estimate

37 open items: roughly 65-75 merged packets plus ~10 design/probe notes, with a fix round on most Critical ones. Buying and selling (X26-X28, X15, G15: ~12 packets) now sits on every business's path. Cumulative packets to a self-buildable main loop: **distributor ~30** (G4, G13, G16, G5, X10/X11, G12 s2-s3, G15, X26-X28, X15, G2 members; wave 3); **logistics ~40** (adds X3, X5, X4, X6, G12 s4); **rental+repair ~48** (adds G19, X20, X7, X9); **fabrication ~52** (adds X8); **handyman ~52** (adds X9 van stock; X14 only if Q8 flips). Lanes do not raise the 0.8-1.2/h merge rate (it already includes them); the binding chain is lane P (~11 serial Critical packets, 2-3 h each, ~25-35 h) with lane S behind X15/TAX-2. Running continuously: distributor ~1.5-2 days, logistics ~2.5, rental+repair ~3, fabrication and handyman ~3.5-4.5. Caveats: usage burns ~2%/h of the weekly budget vs ~0.6%/h sustainable, so at a sustainable pace this is 2-3 weeks of calendar time; no loop has run end to end on PostgreSQL, and contract/counter selling are unprobed, so budget 3-5 more packets per business for what the first live runs find.
