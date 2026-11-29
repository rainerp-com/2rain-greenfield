# X40-WAREHOUSE · From receiving dock to bin to customer

A receiver puts 12 filters on the dock. A worker shelves 8 and leaves 4 on the dock. A picker moves 5 from the shelf to staging.
The company still has 12. Only when 5 ship does on-hand fall to 7 and the customer's order for 9 show 4 backordered.
The promised date belongs to those 4. Posting another pick, assigning a worker or changing the date cannot ship them.

Lane D design against main `f46e7c993`. X40 is the warehouse part of audit A7 and the governed moves and reads in D9.
Purchase requisitions have a different outcome. The plan calls for contention, recovery and narrow-device evidence for warehouse work.
See `CROSS-BUSINESS-GAPS.md:134`, `MISSES-AUDIT.result.txt:13,58` in 2rain-missions, `docs/greenfield-north-star-erp-platform-plan.md:3861–3864`.

## Three declarations serve five businesses

| Business | Containing place → stock place | Instruction → physical move | Line with a remaining promise |
| --- | --- | --- | --- |
| Distribution | Warehouse → bin A3 | Receipt → put away 8. Order → pick 5. | Ship 5 of 9 filters. Promise the other 4 for Dec 3. |
| Logistics | Depot → inbound dock, outbound staging | Cross-dock 6 of 10 pallets directly to outbound staging. | Dispatch 6. The other 4 pallets are due Dec 4. |
| Fabrication | Rack → bay B2 | Stage 3 of 5 stock lengths for a job. Store a measured offcut in B2 under its own item. | Issue 3 against a job calling for 5. Two lengths remain due. |
| Rental and repair | Repair shop → unit shelf, parts shelf | Move one tracked unit to the bench and pick 2 seals for its repair. | Fit 2 of 3 seals. Promise the last seal for Dec 5. |
| Handyman | Van 7 → shelf 2 | Load 4 of 6 requested boxes from stores onto the van shelf. | A load request can count the 4 loaded. A customer's delivery still waits for handover. |

The same tree declaration can organize storage places, departments or equipment assemblies. A Record shows the parent and children, and a List can select a subtree.
Only places bound to inventory contribute stock. One parent per child gives every unit exactly one path to a warehouse total.
The instruction works for orders, receipts and tenant job requests. A worker opens its List, reads or prints the lines and confirms actual moves in a mobile Task.
The promise belongs on any quantity-bearing commitment with a fulfilment link. Its Record, exception List and agent query read the same remainder.
A tenant supplies labels, states, links and grants for all three blocks.
The compiler resolves stable IDs for both endpoints and each quantity, unit, state and progress link. Prove each block on unrelated tenant IDs.
No renderer, interpreter, verifier or SQL dispatcher switches on a business, module, entity, field name or location-type label.
This follows rules 16–20 in `charters/MIGRATION-RULE.md:66–96`. Money, serial identity, offcut manufacture and road routing have their own rules.

## A bin is an ordinary stock place

Main has code, name, type, inventory status, last reason and changed-at. The optional many-to-one parent points to the same record type.
Create can select an existing parent. A live child restricts parent archive. The Location layout entry enables form customization.
It supplies no containment rule. Keep the existing type choices for display and filtering. A van can already be a named place with shelves.
See `apps/web/release/app.authored.json:1` (location fields, operations and parent), `packages/domain/src/location/definition.ts:18–41,60–100,286–305`,
`packages/canonical-model/src/layout.ts:10–19`, `test/postgres/locations.test.ts:479–487,508–545`.

**Move location** takes the child revision and proposed parent. Use an explicit operation on a declared acyclic relation.
Retain create-only relations by default. The opt-in needs the narrow ADR-0052 amendment proposed in PR #35.
Serialize every graph write on one transaction lock per tenant, environment and relation, including creation, move, archive, restore and root admission edits.
After acquiring it, reread in a fresh statement. Check grants, live endpoints, company admission, revision and the complete ancestor chain.
Refuse self, an ancestor below its descendant, or an incomplete chain. If two users move A under B and B under A, at most one succeeds.
Moving a bin holding 7 from East to West changes current warehouse membership. Its 7 stay on the same place ID. No movement or hold is written.
Show current containment on the stock read. An as-of-warehouse report would need dated edges. Movement history already retains the posted place.
See `docs/decisions/ADR-0052-the-relation-input-reaches-the-form.md:202–226`, PR #35 `docs/execution/packets/LOCATIONS-2.md:8–23`.

**Stock by place** starts with the chosen root and visits each reachable place once. Sum direct balances by company, item and frozen base unit.
Include stock posted directly at an intermediate place. With 2 there, 7 in A and 3 in B, show 12. If B is quarantined, usable is 9.
If A holds a reservation for 4, available is 5. The status belongs to the place holding each balance. Parent labels confer no stock status.
Read tree, facts and holds at one snapshot. Scope before count, page, cursor and export. A changed root or access scope invalidates the cursor.
Only a complete authorized fact set can establish zero. Missing quantity, unit, required subtree coverage or permission withholds the affected figure
and any proposal using it. A hidden child cannot silently disappear from a published total. Use the same rule for totals on a phone or via the agent.
See `docs/decisions/ADR-0069-a-locations-inventory-status-is-a-location-attribute.md:25–42`, PR #35 `LOCATIONS-2.md:28–32`.

**Change status** is a governed update of status, nonblank reason and server-attributed change time. Audit the actor, old and new values.
Ordinary create uses the declared default. Ordinary edits cannot set any of the three. Use the declared writer for every entry point.
PR #35 stopped because the verifier tried the first generic update. Prove both enum refusal and acceptance through the pinned writable operation
with its other operands supplied. Arrange the search sentinel through a real write, observe it, then test its exclusion. Reconcile every planned probe.
ADR-0069 leaves kernel enforcement of unusable status on reserve/ship to L-C. Availability excludes it today. Do not claim a universal posting refusal.
See PR #35 `LOCATIONS-2-VERIFICATION.md:8–25`, `packages/postgres-provider/src/release-verification-service.ts:1856–1876,2784–2801`.
G4-s3 is parked. A shared CHECK widened for tenant A's Van rejects tenant B's divergent Truck. X40 needs neither choice for correctness.
Any release of private type choices waits for that fix and a two-tenant write and upgrade test. See `G4-S3-LOCATION-TYPE-CHOICES-review.result.txt:14–35`.

## Company scope, archive and posting locks

Item and place masters are tenant-shared. The same shelf can hold company A's 7 filters and B's 11. A lookup of the shelf UUID proves neither balance.
Use the document's stored company for writes, and an authorized explicit company for a stock read. Apply tenant, environment, stored ownership and read grants on each lookup, including parent labels and child rows.
For a restricted tree, declare which companies may use its root. Children inherit that set along the verified parent chain. A shared root may admit both.
This proves permission to use a place. The stock, task header, lines, work source and promise each retain their own stored company.
On enrollment require explicit coverage for every company with existing stock, live holds or open work. Legacy releases retain shared-master semantics.
After enrollment all writers, including legacy receipt, shipment, transfer and reserve, check root admission. Never infer membership from the first balance.
A move between roots must preserve the subtree's admitted company set. Reject an edit that strands a live fact or open work.
Only a steward authorized over the whole affected shared scope may change topology, admissions, status or archive. Check this before looking for balances.
Resolve child, ancestors, both transfer endpoints, item, source lines, worker and progress facts under the caller's grants in the stored company.
Foreign, hidden, archived and unknown targets get byte-identical status and body within the operation. No ID, quantity, count, path or label escapes.
Check scope before detailed stock errors and on replay. The warehouse picker filters a read. It never fills a write's company or endpoint.
See X9 `X9-DOCUMENT-STOCK-POSTING.md:48–53`, `X9-design-read.result.txt:57–60`, `prompts/lane-lead-common.txt:29–36`.

The stock lock key stays (company, item, location), qualified by tenant and environment. A base unit is validated for the item.
Migration 0015 freezes movements and protects the base unit after first movement. The dimension contract spells out the three members.
See `db/migrations/0015_inventory_storage_foundation.sql:118–133,198–205,244–265`, `packages/domain/src/inventory/contracts.ts:958–970`.
Discover both ends of **all** proposed lines before posting. After BEGIN the kernel locks the deduplicated identities by signed advisory key, then canonical
tuple on a collision. Keep the request key next, then X9 approval/release/policy locks, ordered source parents and X31 capacity lines, then master and period checks.
Re-read scope, frozen line set and proposed keys after locking. If they changed, abort and restage. Never add an endpoint lock late.
The kernel still checks position-ordered negative stock at each exact place under the company policy. Check the resulting live reservation coverage separately,
even under allow-with-flag or allow. With 7 on the shelf and 4 held, moving 4 away would leave 3 to back 4. Refuse the entire transfer.
See `stock-serializer.ts:24–35,43–76,80–89`, `inventory-posting-service.ts:1242–1258,1464–1489,4038–4094`, `fulfillment-lifecycle.ts:218–223,350–401`.

**Archive** must also refuse a leaf with stock. Check authoritative sums separately per company, item and base unit, across every admitted company,
including legacy balances even outside a proposed root assignment. If the steward or guard cannot prove completeness, refuse. A +5 and a −5 in different identities do not make an empty place. Refuse active children, outstanding holds and open work too.
A scan of today's stock keys cannot protect a first-ever receipt. Main's posting place lookup tests liveness without a row lock.
To close that race, fact and hold writers take the shared graph lock after existing business locks and before checking place membership or locking masters.
Graph writers take it exclusively before locking any place. They never request stock, document or item locks. Open-work creation takes the same shared fence.
Archive takes the exclusive fence and then checks authoritative facts in a fresh statement. Keep it through commit. A racing first post either stays on a
live place and defeats archive, or sees the archive and refuses. Recheck after waits on every path, including compensations and direct engine calls.
See `inventory-posting-service.ts:3653–3672,3714–3731`, `fulfillment-lifecycle.ts:804–831`, `docs/architecture/posting-kernel-guarantees.md:10–16,22–28`.

## A task instructs a move. A posted line proves the work.

X5 generates one company-owned instruction from a confirmed order or a posted receipt. A person reviews source lines, place suggestions, quantities and units.
Use its fenced source-line key and draft-target interface. Extend the latter to a declared work document with optional commercial roles.
A warehouse task has no invented price, customer or currency. Reuse one instruction line for the source and generation even after a partial completion.
Record separate terminal completion documents against that line. A staged draft, assignment, printout or scan creates no hold and moves no stock.
Generate a put-away line for 12 received. Complete 8 to A3 today and 4 to B1 tomorrow against the same line. A retry returns the first receipt.
Two workers can propose the last 4. Under the X31 source-line lock one completion wins. The other leaves both endpoints and progress untouched.
Recheck source gates, revision, unit and net receipt cap after corrections. Refuse an upstream reduction below live applied work until it is compensated.
A worker may be selected at instruction creation. Filter the worker's List by that governed link and complete work through the same confirmed Task.
Timed reassignment waits for PLANNER-1 S2, which binds a resource and interval to Schedule. Main has the S1 map. Exclusive worker or dock time uses Booking's hold/confirm.
Assigning Jo 09:00–09:30 to pick 5 consumes no filters. Ordinary planner overlap is advisory. Unit custody and spare-part quantity remain separate.
See X5 `X5-DOCUMENT-GENERATION.md:7–15,22–45,51–58,84–91`, `docs/decisions/ADR-0092-map-resource-assignment-and-planner-workspace.md:48–69`,
`docs/execution/packets/PLANNER-1.md:14–19,27–31`, `docs/execution/ledger.md:346`, `packages/canonical-model/src/booking.ts:42–65`, `booking-capability-executor.ts:179–196,230`. WAREHOUSE-MODE's floor launcher reuses Lists and Tasks (`WAREHOUSE-MODE.md:8–11,18–21`).

Bind each completion line's item, exact positive base quantity, unit, from-place, distinct to-place, instruction line and effective instant.
One confirmed X9 transfer writes the paired −8/+8 with distinct leg identities in one posting transaction. Record the stock source and both movement IDs.
X31 counts one designated leg (+8 inward) for this work link. Counting both absolute values gives 16. Adding signed legs gives zero.
Keep the two movements, X31 guard and progress evidence, terminal state, approval, receipt and audit atomic. Reconcile progress to the designated posted leg.
A retry with a lost reply returns the same pair. Another request key or a later document revision cannot post the same completion twice.
Undo by a separate confirmed inverse of the stored pair, once per original. Reverse its work progress in the same commit, subject to downstream caps and stock checks.
Both legs carry the same unit and absolute quantity. An internal move has zero company-wide quantity and value effect. A later job issue may consume and cost it through X9.
A dock-to-staging cross-dock takes one pair. For travel between sites that takes time, dispatch to a real in-transit place, then separately confirm arrival.
Picking into staging advances picked work. Shipping from staging advances the SO. Putting away a receipt leaves PO received unchanged.
See `inventory-posting-service.ts:962–972,2923–2928,3334–3353`, `docs/decisions/ADR-0027-inventory-transfer-command-family.md:103–109`,
X31 `X31-PROGRESS-QTY.md:15–27,48–55,90`. X9 S1a and S1b admit only issue (`X9-S1A-DECLARATION.md:2–5`, `X9-S1B-KERNEL.md:1–3`).
The X9 branch declares one place and a required cost object on an issue (`packages/canonical-model/src/inventory-document-posting.ts:61–92` on S1b).
Its six slices omit a two-end transfer binding and paired reversal. D4 adds that variant using the existing transfer planner. No synthetic job charge or second posting call.

## Backorders and promises

For each active, unclosed commitment line, X31 reads ordered quantity less net posted fulfilment in its frozen unit, by the declared fulfilment link.
A complete read finding no posted delivery can prove zero shipped. A missing cap, hidden movement or unreadable progress query withholds the remainder and generated quantity.
A positive remainder appears on the Backorders List and source Record. Drafts, holds, picks and put-away never fulfil a sales delivery.
Ship 5 units against 9 ordered and 4 remain. Reverse 2 shipped units and 6 remain. Closing short removes the active row and preserves the 6-unit shortfall in history.
Cancel removes the commitment from open demand. A valid reopen recomputes from facts. An amendment below net fulfilled refuses under the source-line lock.
Save one optional civil promise date on the source line through a revision-checked update. Show who changed Dec 3 to Dec 5 and when. An unset date reads “Unpromised”.
Changing it moves no units and creates no demand. Group or sort open lines by this date. Split dated quantities would need a declared schedule and cap.
For a shortage, calculate company-wide usable + incoming on placed/released PO lines − open demand, by item and base unit. For 3 usable, 2 incoming and 7 due,
projected is −2. A hold of 1 is already in demand. Do not deduct it twice. Show warehouse-scoped stock separately from company-wide incoming and demand.
If incoming is withheld, show the authorized line remainder and withhold projected shortage. No stored backorder balance, automatic purchase or inferred promise date.
See X31 `X31-PROGRESS-QTY.md:25–27,42–55,59,90`, `packages/domain/src/app/list-declarations.ts:1015–1027`, REPLENISHMENT `REPLENISHMENT.md:7–15`,
`packages/canonical-model/src/schemas.ts:471–475`. Compare saved instants for posting and status (`packages/canonical-model/src/date-time-field.ts:99–105`).

## Build order and handoffs

Each row is one fresh Codex lane. “Now” means it can start on the inspected main. Serialize changes to the same kernel, verifier or release mount.
Base tops are SQL 0086, operation 16, query 9 and surface 70. At each integration allocate **then-current top + 1** per affected ladder.
0087, O17, Q10 and S71 below are first-free examples, never reservations. Recompute after X9, X31, X39, X5 or another slice lands.
See `db/migrations/0086_stored_computation_row_probe.sql:1–9`, `packages/canonical-model/src/reader-rungs.ts:156–180,187–198`,
`packages/canonical-model/src/line-totals.ts:41–44`, `packages/canonical-model/src/unique-scope.ts:8`.

| Slice and first observable outcome | Requires on main | Migration and reader impact |
| --- | --- | --- |
| D1 · A steward scopes stock to a root, moves a bin, or gets a safe archive refusal | Now. Existing hierarchy, posting and reservation writers. Ratify the narrow move opt-in before exposing it. No X9/X31 code. | SQL top+1 for scoped root admission, fence and archive guard. O+1 for guarded move, Q+1 for recursive scope, S+1 for selector if new. |
| D2 · Change status with a reason and verify the release | Start the operation-aware verifier on main now. Mount the status task with D1's shared-scope checks. No X5/X9/X31/X39 wait. | No numbered SQL expected. O+1 for writable-field contract. Fence changed verification-plan bytes. |
| D3 · Generate and assign one pick or put-away instruction, with an open-work List | D1, X5 S1 (grant, gate, source key) and S3 (general draft-target interface), X31 S1 (authorized remainder), S2 (receipts) and S5 (SO picks after partial shipment). D3 admits work targets without financial roles. Timed assignments wait for PLANNER-1 S2. | Materialized header/lines/links. O+1 for the new X5 target shape. Migrate at SQL top+1 only if X5's source fence needs extending. |
| D4 · Confirm a partial move and undo it from the task | D1+D3, X9 S1a + S1b + S2 (source grant, kernel and compensation), X31 S1 + S2 + S6a (net posted receipt cap). D4 adds paired transfer/undo inside X9 in coordination with its lane. Legacy posted receipts suffice. | SQL top+1 for paired provenance and inverse uniqueness, O+1 for two-end transfer. Reuse X31 query and movement proof. No dependency on X9 valued issue or fresh receive. |
| D5 · See open lines by promise date, and distinguish shortage from a backorder | X31 S1 (any bound order), S5 (SO shipped), S2 (PO incoming). Independent of D3/D4, X5, X9 and X39 in base units. Use D1 only for an optional warehouse filter. | Authored date field and views. Existing date, list and X31 readers. No numbered SQL or new floor expected. |
| D6 · Enter cases on warehouse work | D3+D4 and X39 S1 (freeze and normalize), S2 (entry surfaces) and S3 (stock paths). No X39 S4 pricing for an internal transfer. | Use those rungs and stored evidence. No X40 migration or floor. |
| D7 · Pick against a named hold | D4 and X9 S5 **after its own locking read**. Require atomic, line-attributed relocation of covered stock or release/consume and re-hold at staging. | Any new reservation ownership/relocation SQL and operation rung are top+1 in the X9 contract. Definitions alone add none. |

The upstream slice plans are X9 `X9-DOCUMENT-STOCK-POSTING.md:114–133` and `X9-design-read.result.txt:78–90`, X31 `X31-PROGRESS-QTY.md:72–84`, X5 `X5-DOCUMENT-GENERATION.md:82–93`.
X5 S3 supplies the interface. D3 must make its counterparty/currency inputs conditional for a non-commercial target and keep existing financial targets strict.
D3 uses explicit base units from day one. In D6, 2 cases at 12 each move exactly 24 each. A later case size of 10 leaves the posted pair at 24.
Missing or inexact conversion refuses. Group sums by frozen base code. X39 `X39-UNITS.md:155–158`, `X39-design-read.result.txt:51–63,70–75`.
Until D7, D4 cannot move an existing hold. For an unreserved pick, reserve at staging using the sales operation before shipping (`inventory-posting-service.ts:5093`).
In D7, reserve 6 units at A3. Move 4 to staging against that hold. In the same commit, keep 2 held at A3 and 4 at staging for the same demand.
Shipping 4 consumes the staging hold. Cancelling the remaining work releases 2. Rebuild must agree for sales and custom lines after every exit, including archive.
X9 S5 needs its own locking read. Include that two-place handoff in the reviewed contract before admitting reserved picks. See `X9-design-read.result.txt:73–89`.
At compile, activation and request load derive reader floors from present declarations via the registry. Dispatch from the validated binding at any higher floor.

## Expected-red controls for silent harm

For concurrency controls use two database sessions and a barrier at the contested lock. Observe the blocked writer and the committed facts in a third session.

1. Remove graph serialization. Race opposite moves. Observe one committed edge change, an acyclic tree and identical per-place movement IDs and quantities.
2. Release the shared place fence early. Race archive against a first receipt of 5 and a new hold. No archived place may retain stock or a hold. Include B-only stock.
3. Drop company admission or a read grant on one endpoint. Compare foreign, hidden and unknown refusal bytes for read, generate and post. A's 7 and B's 11 stay separate.
4. Skip one transfer leg or the terminal-source uniqueness check. Complete 8 twice using different keys and retry a lost response. Expect one pair, +8 work, one receipt for the original post. Inject second-leg failure and assert zero committed effects.
5. Skip an endpoint lock or reservation check. Under reject race two moves of 4 from 6 to distinct bins. Exactly one pair commits. Under allow, 7 with 4 held still refuses a move of 4.
6. Count a pick as a shipment or sum both transfer legs. Pick 5 of 9. Observe 5 picked, 0 shipped, 9 open. Ship 5, then correct 2. Observe 6 open after rebuild.
7. Remove X31's source-line lock. Two completions from disjoint stock keys claim the last 4 on one instruction. Require one post, exactly 4 work and no loser movements.
8. Treat a missing operand as zero. Hide incoming supply or a subtree contributor. The affected total and dependent suggestion disappear from List, export and agent while permitted independent figures remain.
9. Reconvert at replay. Change the case factor from 12 to 10 after moving 2 cases. Both original legs and replay must still show 24 each.
10. Disconnect the dedicated status writer from verification. Activation must fail if the rejected value never reaches that writer or if a missing stored sentinel makes the exclusion probe pass.

## Decisions for the owner and first-tenant evidence

- **Who can redefine a shared warehouse?** Recommend a tenant steward over all affected companies, explicit company-to-root use and same-admission moves. A company clerk can post its own stock there.
- **What does a warehouse promise mean?** Recommend one editable civil delivery date for the active remainder. Multiple dates per line and automatic available-to-promise allocation need a later commitment schedule.
- **Can a clerk promise a picker exclusive stock?** Recommend a non-reserving assignment first. Enable the two-place hold handoff only when source, staging and cancellation reconcile under contention.
- **Which move ships first?** Recommend confirmed within-site transfers and dock-to-stage cross-docks first. For travel, show dispatched separately from received. Require a real in-transit place for the two confirmations.
- **Who owns the missing interfaces?** Recommend D3 extend X5's general target and D4 extend X9's inventory binding with the engine owners. Enable each action only once its full contract lands.
- **Before the first tenant**, record each deferred preceding-reader proof in `2rain-missions/FIRST-TENANT-OWED.md` at build time. Old binaries must serve old releases and refuse new features by name. Refuse rollback that would reopen an unguarded writer over enrolled roots or live paired facts. Drill rollback, forward migration, stock/progress/hold rebuild and retry after a lost reply.
- Run the locking skeleton and independent design read, cross-company and cross-tenant controls, two-worker contention and narrow-device receipt-to-shipment walkthrough. Restore strict name, grant and reader gates. Track L-C and the G4-s3 choice defect before promising those features.
- Builders exercise every writer including templates, workflow, agent and any admitted import. Compare stored date-time instants, repoint controls for replaced SQL, keep every bound parameter in mutations and run evidence for all consumers of changed refusal text. See `charters/MIGRATION-RULE.md:120–148,157–162` and `prompts/lane-lead-common.txt:29–37`.

Unqualified provider files are in `packages/postgres-provider/src/`. Branch packet filenames are in `docs/execution/packets/`.
Dependency notes are in `docs/design-notes/` on `origin/notes/X9-DOCUMENT-STOCK`, `origin/notes/X31-PROGRESS-QTY`, `origin/notes/X39-UNITS` and `origin/notes/DESIGN-CORE-WAVE-1` (X5).
X9 branch records are on `origin/packet/X9-S1A-DECLARATION` and `origin/packet/X9-S1B-KERNEL`. Read PR #35 on `origin/packet/LOCATIONS-2`,
and the October examples on `origin/packet/WAREHOUSE-MODE` and `origin/packet/REPLENISHMENT`. They supply behavior to verify on this lineage.
Review results, the audit and migration rules are in `2rain-missions/`.
