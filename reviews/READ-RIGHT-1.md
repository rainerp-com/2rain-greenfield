Verdict: REVISE
68e2f6c6fad365b828edac364da9904976f14638

READ-RIGHT-1, round 1. Own commits only, after packet/ONE-DOOR-1 d391197d1. The sight and approval part is right.
One defect blocks: the same change in the compiler makes the program refuse applications that are already live.

## Blocking defect
1. An application that is live today stops opening after this packet is installed.
   Where: packages/canonical-model/src/ledger-cost-object.ts:36, ledger-dimension.ts:37, line-fill.ts:350.
   These functions are not only used to compile. The loader runs them again on the live release and compares the
   answer with the stored one: request-runtime-view-service.ts:1079 (line fills) and :1298 (cost objects,
   dimensions, through documentPostingReleaseProblem in document-posting-admission.ts:411-428). The new pick
   differs from the stored one, so the load throws "document-posting operations disagree with the released
   declarations". Every page needs that load, Customize too, so the owner cannot repair it by clicking.
   Shown by script: I compiled the Visit with a calendar as a journal cost object (`declareJournalCostObject`, the
   design of the packet's own unit test) with the BASE code. The base code admits that release. The packet's code
   answers `{ operationId: 'northstar.app:package.application', reason: 'costObjectCatalog' }`. Stored:
   custom_visit_booking_detail / custom_visit_bookings. Recomputed: custom_visit_get / custom_visit_read.
   The other way round fails too: the base code refuses a release compiled by the packet. So "an older runtime
   reads these releases as before" and "182 not used" are not true for this kind (rolling install, going back).
   Who is hit: any booked type that is also a cost object (a repair job with a calendar and costs on it) or a
   dimension; and a line fill whose source type has a second q0 get (see 2: it needs no calendar).
   Fix: a release keeps the pick it was compiled with. Either the loader and the registration accept the earlier
   pick for a release that carries it and only new compiles write the new one, or the new pick goes behind a
   reader rung. Simply taking the ledger, dimension and line-fill picks out of this packet is also enough.
   Test that would catch it: a stored release of the old compiler (booked cost object, booked dimension, line fill
   from a type with two q0 gets) loads and serves under this code; and what an older reader does with a new one.
2. Same cause, and the named exception is too narrow. "Compiled bytes change only for a type with a calendar" is
   false. formula-validation-path.ts and line-fill.ts never excluded composed reads, and party, sales_order,
   purchase_order, vendor_bill, item, shipment and customer_invoice each have one with tier q0. In the combined
   rental, repair and distribution design every rule that reads a field of a linked CUSTOMER moves from
   party_credit_get to party_get (15 fields on each customer link), with no calendar anywhere. The permission is
   the same, so nobody's right changes, but the bytes do. Registration compares them
   (release-repository.ts:1482, FORMULA_PROJECTION_CONTRACT_MISMATCH), so a change compiled before the install and
   registered after it is refused (by reading). Fix with 1, and correct the record.

## The questions
1. Does anybody see or approve more? Only people who hold the type's own read. Compared old and new by script:
   all 21 shipped releases, the combined business (86 types), and the booked Visit, linked step, linked return and
   supply designs. Every type has an answer, every single-record operation reads back that same query, and the
   answers differ only here:
   - booked types (rental order, job, visit): bookings right -> read right. The leak closes; a person with the read
     but not the bookings right can now approve (R3). Intended.
   - booked units (truck, van, technician, equipment): availability right -> read right. Same.
   - company: a report right -> the company's read. Party, item, orders, bills: a composed read -> the plain one
     with the SAME permission; the composed one may ask its parts' rights too. Say so.
   - Company: always the record's own; no crossing found.
2. Places: I searched packages, apps and the SQL. No remaining place gives sight or a decision by the wrong query.
   Missing from the record's list: SQL 0063 (communication_exact_query), 0106 (ledger_visible_source: a booked
   source is withheld from everybody, the owner too), 0116 (contact_record_caption: any granted get that shows the
   title, so the bookings right shows the title it shows anyway), 0178, 0048/0060 (through the record page);
   and booking-task.ts resourceGet, booking-slot-stock.ts, compiler documents.ts and address.ts, targets.ts,
   guard-move.ts, progress.ts (narrowed by permission, page or ID: fine).
3. Too strict:
   - reservation-line-read, reservation-line-figures, published-stock-access: nothing in the running program calls
     them, only tests. No dead end today; fix them before they are wired.
   - record-labels.ts: with two plain gets that show the title it answers "a record with no title". On a booked job
     or rental order that is untrue, for the owner too. Display only and older than this packet, but ordinary in
     repair (stock and supplier credit reviews). One-line follow-up with recordReadQuery.
   - `#authorizeLinkTargetRead`: the type's own read is right. Its own comment says "exactly as a direct get of the
     target would be", and the bookings right protects nothing here: the same person may set the same link when
     creating the record. Today a person who may read the rental order but not its bookings is told the target is
     not available when setting the link later. The change shows nobody anything new, but lets people who may edit
     the one record and read the other set the link: a small widening, so a decision and an own control. Not a
     dead end: the owner can give the bookings right. It need not wait in this packet.
4. "No answer" cannot be reached by a live design. Customize only makes a create through the one record expansion
   (read back = `<type>_get`), never a second one, and never retires a create or a get. The sentence is true, but
   its way out is not: moveApprovalTargets leaves out a type with no read, so the owner cannot "take the approval
   off" on that form. Note only.
5. An approver who lost sight reads why, who can change it, and that it waits; they can decline; a direct approve
   gives readRequired and nothing is written. There is no "withdraw" for these requests: only a decline ends one.
   With a NAMED approver who lost sight, an owner who asked cannot approve alone (0236 counts the role's holder,
   not their read), and the page still says "Waiting for <that person>". Way out: add the read, or a decline.
   And the next publish of ANY change is refused until that role has the read; the sentence says what to add.
6. Charge so far: the new test is a subset of the old one (get or list -> the type's own get). In every design I
   ran the scoped get and list of an invoice or line type share one permission, so no page gains or loses amounts;
   only a booked invoice type loses them for people with bookings alone. The company is still the page's.
7. Bytes: see the blocking defect. Waiting approvals keep their digest: the compiled step is not touched.

## Non-blocking notes
1. staff-approval-draft.ts:138: the new "role without read" sentences skip the `readable` filter two lines above.
   An author sees the name of a record type they may not read, that it has an approval, and its permissions; the
   control `form-only-readable-types` says they do not. The roles page already names such things, so not blocking.
   Filter it, and add the case to that test.
2. The same sentence says "people in it cannot approve"; somebody who has the read through another role can.
3. Workflow approvals say "you may not read", but not who can change it.
4. guardMoveRefusal states the record's own title to whoever may press, unread or not. Older. On a booked type the
   title could be missing before and is now found.

## Controls
All five are genuine by reading: each names its own sentence, and four mutate the one function. The two re-pointed
older controls keep their mutation. Missing: a control or test for the charge so far on an invoice type with a
second get, and for the defect above.

## Join notes for BATCH-261
Trial merges (text only). Conflicts beside ci.yml, package.json and reachability-producers.ts:
- TOTALS-SHOWN-1 and BATCH-260: move-approval-draft.ts, imports only. Keep both.
- STEPS-1: runtime approval-linked-step.ts, the interface: keep `undeclared` AND `whenRefused`.
- BOOKING-EDGES-1, GREEN-TAG-1, FACTS-1: their conflicts are with ONE-DOOR-1 (see its review), not with this.
Silently wrong after a clean merge:
- booking-task.ts `name()` in BOOKING-EDGES-1, GREEN-TAG-1 and FACTS-1 takes the FIRST plain get of the record that
  holds a unit. On a rental order that is the bookings query. Use pinnedRecordReadQuery.
- MERGE-RECORDS-1 record-merge.ts:630 names records with readRecordLabels: a booked job or rental order is "a
  record with no title" on the merge page. Fix record-labels.ts at the join.
- booking-exchanges.ts (259) spells `<type>_get`: right by claim 1, add it to the list.
- recordReadState no longer takes readBackQueryId: any new caller must drop it (the type check says so).
- HAPPENED-1, COST-HIDDEN-1, BILL-LINES-STAGE-1: no new pick found. COST-HIDDEN-1 uses the page's own query.
- Whatever fixes the blocking defect must be run on the joined tree with a stored release of BATCH-260.

## What the record must say
Gates with real counts, the controls by name, the "CI tier" line. The true list of designs whose bytes change
(composed reads too), and what an older and a newer runtime do with each other's releases. The two groups that gain
an approval (read without bookings; plain read without the composed read's parts). The SQL places above. That a
named approver without the read stops the next publish. That "Status: BUILT" is not yet true.

## Not verified
- No PostgreSQL, browser or control was run. The packet's unit file passes here, 10 of 10.
- The refusal at load was run on the pure check with real compiled catalogs, not on a served application.
- A line fill or a dimension on such a type was not compiled: same code path, by reading.
- Interpreter and assistant changes were read, not played through.
