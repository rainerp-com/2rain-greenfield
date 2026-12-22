# NEXT-GAPS-1 — one list of what is still missing, and eight packets that can be built side by side

Read on 2026-12-22, by reading only; nothing was run. Branch letters used below, all `origin/packet/…`:
**L** BATCH-251L `cacd284d7` · **R** OWNER-REPAIR-1 `48aeaf807` · **D** OWNER-DISTRIBUTION-1 `6eb7d0592` · **U** UNIT-STOCK-2 `2d908bb89` · **F** RENTAL-FORMS-1 `61146fa4a` · **H** DEPOSIT-HOLD-1 `6de53f897` · **S** STORAGE-ON-1 `c69724ebd` · **G** GO-LIVE-WAIT-1 `66a6ca0d3` · **A** APPROVAL-FORM-1 `db197b75b`.
Paths: `pp/` = packages/postgres-provider/src, `cz/` = packages/customization/src, `cm/` = packages/canonical-model/src, `co/` = packages/compiler/src, `web/` = apps/web/src, `api/` = apps/api/src.
Journeys: trade = buying and selling, distr = distribution, repair, rental. Size: S under a day, M one lane, L several slices.

## 1. What exists today

Purchase and sale by clicking are on main. Repair, distribution, rental billing, units as stock and held money are built on the branches above.

### 1a. Already taken, so not proposed again
- **By the other designs of this wave:** an approval sent to review (APPROVAL-ADMIT-1); stock accounting switched off by every go-live, and "Access denied" for it (STOCK-BOOKS-CARRY-1); bill what shipped, take a quantity, owed per order line, put back part, credit part of a bill (BILL-SHIPPED-1); shared items, contacts and places for a role in one company, and home (SHARED-LISTS-1); the whole rental and e-signature journey (RENTAL-JOURNEY-1).
- **By lanes briefed on `claude/lane-briefs` tonight** (eight of the nine branches exist; none had product code when I looked): when a hand-over happened and past holds (BOOKING-TIMES-1); time notes (TIME-NOTES-1); names instead of IDs and the sign-in wait (STAFF-PICKERS-1); override and customer prices, raw proposal text (PRICE-FORMS-2); fee blocking time after a rollback, raw quantity errors (BILLING-FOLLOWUPS-1); deposit journey and one-step release (OWNER-DEPOSIT-1); several designs in one review (STAFF-PUBLISH-SET-1); the boxes on an existing record type (BUILDER-EXISTING-1); the assistant drafting a whole record (AI-NEW-RECORD-1).
- **By the review of D** (`claude/review-OWNER-DISTRIBUTION-1`, REVISE): two faults in the Inventory value page. Fix them on D first; row 15 below waits for that.

### 1b. Closed since it was written down (dropped from the list)
Inventory value showed owner-built stock as "unvalued" (250B; D reads the posted costs, subject to that review) · an approval waited up to 30 s, a failed read emptied the request list, no reason logged (250; G) · one company's undecided review stopped every other company, and storage drafting off by default (250C 1-5, 9; S, except rows 3 and 4) · an overtaken change said "goes live" for ever (251; S claim 6) · approval on a move for a new record type (G09; R).

### 1c. Still open: the one list
"Seen" = I found the cause in the code named. "Record" = only the packet record says it.

| # | Gap in plain words | Stops | Evidence | Generic block | Size | Risk | Files |
|---|---|---|---|---|---|---|---|
| 1 | With two active accounts of one kind (the starter chart has Cash on hand and Bank) a refund or a hold is refused. The engine can store a choice; no page offers it, so the owner must switch an account off | trade, distr, repair, rental | Seen: starter 1000 and 1010, D db/migrations/0074:202-203; refusal 0093:222; `ledger_map_put` exists (0093) but only tests declare its operation | Choose the account a role uses | S-M | money, permission | packages/domain/src/bookkeeping |
| 2 | After Roll back, an ordinary new field can be refused (`CATALOG_DRIFT`) | all | Seen on S, so not fixed by it: a release that was once live is skipped (`pp/module-storage-materializer.ts:4759`) and does not count among the plans that may explain leftovers (`:3657`). 251 reproduced it on main | A once-live design explains what it left | M | release | materializer |
| 3 | A failed go-live that wrote default values, or a rule on a live column, still stops every company until an operator acts | all | Seen S `:4759-4785`; S follow-up 1 | Heal or name leftovers | L | release | materializer |
| 4 | Steps inside a go-live, except the search key, wait for table locks without limit | all | Seen S: `lock_timeout` set only at `:337` and `:8816` | Bounded wait | S | release | materializer |
| 5 | Only one owner-built record type can collect costs; a second is not offered | repair, distr, rental | Seen R `cz/apply/ledger-cost-object.ts:27`, `cz/targets.ts:488`, `cz/linked-document-draft.ts:1025` | Declare a cost-collecting type without taking the journal's one line link | M | money | cz (5) |
| 6 | The job's margin leaves out its own invoice | repair, rental | Seen R `cm/document-generation.ts:1220-1267`: billed lines copy fields only, and a required link is refused | Billed lines name the record they came from | M | money | docgen (7) |
| 7 | Take and Put back are offered at steps where they can only be refused; the sentence does not name the steps | repair, distr | Seen R `web/surface-composition.ts:590` knows booking limits only; `pp/line-stock-draft.ts:275-277` | Offer an action only where its declared steps allow | S | none | those 2 |
| 8 | Taking costed stock needs seven more views; without them the person reads "Access denied", and the role screen never says so | repair, distr | Seen R `cm/stock-cost-inputs.json` (7 sources), `co/document-stock-dependencies.ts:88`; `cz/apply/staff-role.ts:58` checks only the record's own view | A role screen that says what an action needs | M | permission (OWNER) | role files (4) |
| 9 | The role preview tells a sole owner "Another person must approve it" | all | Seen R `web/component-registry.ts:2235`, fixed text | Same words as other previews | S | none | with 8 |
| 10 | A record type made earlier with optional links can never be linked to stock | rental | Seen U `cz/booking-slot-stock.ts:135`; the engine requires it (`cm/inventory-document-posting.ts`, transfer roles) | Accept optional links, refuse an empty one at hand-over | M | stock | 5 files |
| 11 | A dropped idle database connection ends the document scanner or the receipt sealer | trade, distr, repair, rental (files, signatures) | Seen L `api/staged-scanner-worker.ts:25`, `api/receipt-sealer.ts:571`: no error listener; the other pools have `survivePoolClientErrors` | Same listener | S | none | those 2 |
| 12 | A linked step on another record cannot carry a stock hand-over | rental | Seen U `co/linked-step-admission.ts:105`; ruling slice 4 | Linked step through the kernel | L | stock | compiler, kernel |
| 13 | Sets, classes and pools of units do not move stock | rental, distr | Seen U `cz/booking-slot-stock.ts` sentences `set`, `reservable` | Unit transfer for many | L | stock | kernel, booking |
| 14 | No signed-in form changes or removes a stock link; the assistant cannot press Hand over | rental | Record U | Staff form over the same change | M | stock | web, cz |
| 15 | Built-in shipments, orders and invoices show owner-built stock as "unvalued" | trade, distr | Seen D `pp/inventory-valuation-read-model.ts:411` (item page only) and `:615` (no database pool) | Same cost read for all pages | S | permission | that file, serving-gateways |
| 16 | Built-in receipts and shipments post no journal and are not offered on the stock accounts page; the built-in invoice does not reach the ledger (G04, G05) | trade | Seen R: `cz/published-posting-requirements.ts:210` needs a `stockBinding`; nothing in packages/domain declares one | Declare the binding on the built-ins, or retire them for owner-built ones | L | money (OWNER) | packages/domain, ledger |
| 17 | Money we leave with a supplier cannot be held against a record | trade, rental | Seen H `cz/customer-credit-refund.ts:116`, customers only | Mirror of the hold | M | money | cz, web |
| 18 | A hold may name another customer's record; closing a record with held money only warns | rental, repair | Record H | Same-customer check; optional rule | S | money | after OWNER-DEPOSIT-1 |
| 19 | Held money sits in an account a manual journal can also reach | rental | Record H | Protected deposits account | M | money (OWNER) | ledger migration |
| 20 | Clocked hours are not priced onto the invoice from the repair design (G08) | repair | Record; the collect block with calculated prices exists (RATED-SOURCES-2), no click path seen | Staff form for collect | M | money | web, cz |
| 21 | One pay rate per person: no rate by kind of work, no withdrawal; the rates list has no paging | repair | Seen L 0220: `labour_rates_for_record` takes only a record. Rest: record | Work type on time; paging | M | pay data | migration |
| 22 | Drafted charge lines carry amounts, no words; prices are reached only from a record | rental | Record F | Line text; price list page | S-M | money | billing |
| 23 | An AI-saved price rule cannot be opened again in its form | rental | Record F | Reopen saved choices | S | none | cz, web |
| 24 | No clicked form for approval of edits or of a line's own moves | repair, trade | Record A | Widen A's form after APPROVAL-ADMIT-1 | M | permission | A's files |
| 25 | An approval waits up to about 45 s while the worker prepares another review; checking a design is 60% scenarios | all | Seen G `api/staff-main.ts` one loop; G's times | Separate pass for go-lives | M | release | staff-main, staff-decisions |
| 26 | The Decisions list holds a share lock on the live pointer while it reads up to 64 terms | all | Seen L 0208 `staff_review_choices`, one transaction | Release per row | S | release | migration |
| 27 | A drafting server that loses only its lock connection may finish without the lock | all | Record 250 | Check the lock before commit | S | release | drafting |
| 28 | Technical words: Void's review names a capability; "onto an Customer bill"; "Child read coverage…"; the move the platform makes itself; no way back from a refusal | all | Seen D `cz/apply/document-generation.ts:309` (stored in designs, so a change must not alter replays), L packages/domain/src/app/capability-children.ts:108. Rest: record | Sentence sweep | S | none | several shared |
| 29 | Test gaps: request list's pause, three pools, a control for the journal refusal | none | Record 250, 250B, 251 | Tests | S | none | tests |

Rows 3, 12, 13, 16 and 19 need their own design before a lane starts.

## 2. Options

**A. The eight most useful gaps, whatever they touch.** Most visible at once. Costs: rows 5, 6 and 14 and the staff form for 20 all meet in `linked-document-draft.ts` and `component-registry.ts`, which three live lanes are editing. Goes wrong when three lanes rewrite the replay check (`matchesLinkedDocument`) in different ways and the join quietly admits a design the reviewer never saw rebuilt.
**B. Eight packets cut by file, each with one owner per file.** Costs: two packets stop at the engine and get their click in a second slice. Goes wrong when a lane "just" edits a neighbour's file; the table in section 4 exists to catch that.
**C. Finish the five designs and nine lanes first, then choose.** Safest join, no new work now. Costs a wave of waiting, though rows 1, 2, 7, 10 and 11 touch almost nothing those lanes own. Goes wrong when a rollback happens meanwhile and row 2 stops a company from changing anything.

## 3. Decision

**B.** Five packets can start now; three start after a named lane is joined (section 4). Order of use: 1, 2, 6, 5, 8, 7, 10, 11. Row 1 is first because any owner with the starter chart meets it in the first refund or deposit; row 2 because it blocks every later change.

**OWNER, not decided here:**
1. *Who may choose the account a role uses (row 1)?* (a) a new permission that no existing role gets by itself, as "Set up stock accounting" has; (b) everybody who may already "Put account". **Recommended: (a).**
2. *Views needed to take costed stock (row 8)?* (a) the role screen lists the missing views and the owner ticks them; (b) tick them automatically; (c) a new, smaller right "take without seeing costs", which changes what the person confirms. **Recommended: (a) now;** (c) later if owners do not want technicians to read supplier costs.
3. *Built-in receipts and invoices (row 16):* wire them to the ledger, or point owners to owner-built ones only? **Recommended: owner-built only**, until an owner asks for the built-in.
4. *Held deposits (row 19):* a protected account, which needs a ledger ruling, or the ordinary liability as built? **Recommended: as built** for now.

## 4. BUILD BRIEF

For every packet: base = the branch named, or the batch that has joined it; the usual lane rules; migration, rung and shard numbers provisional; list files (package.json, ci.yml, inventories) only through `regen-shared`; no new AI exception; each control run red, then restored.

**Who owns which product file** (no file appears twice):

| Packet | Files it may edit | Start |
|---|---|---|
| ACCOUNT-MAP-1 | packages/domain/src/bookkeeping/definition.ts, workspace.ts; `web/ledger-refusals.ts`; one migration | now |
| ROLLBACK-DRIFT-1 | `pp/module-storage-materializer.ts` | now |
| TAKE-OFFER-1 | `web/surface-composition.ts` (one function), `pp/line-stock-draft.ts` | now; small join with BOOKING-TIMES-1, TIME-NOTES-1 |
| UNIT-LINK-LATER-1 | `cz/booking-slot-stock.ts`, `cm/inventory-document-posting.ts`, `cm/document-posting.ts`, `co/document-posting-admission.ts`, `pp/document-stock-custody.ts` | now |
| WORKER-POOLS-1 | `api/staged-scanner-worker.ts`, `api/receipt-sealer.ts` | now |
| BILLED-LINE-SOURCE-1 | `cm/document-generation-schema.ts`, `cm/document-generation.ts`, `cz/document-generation.ts`, `cz/document-generation-draft.ts`, `cz/apply/document-generation.ts`, `pp/docgen-bill.ts`, `pp/open-item-capability-executor.ts` | after the BILL-SHIPPED-1 decision, which probably owns `docgen-bill.ts` |
| COST-MANY-1 | `cz/patch.ts`, `cz/apply/ledger-cost-object.ts`, `cz/targets.ts`, `cz/linked-document-draft.ts`, `cz/ai-draft-kinds.ts` | after BUILDER-EXISTING-1 and AI-NEW-RECORD-1 |
| ROLE-NEEDS-1 | `cz/apply/staff-role.ts`, `cz/staff-role-selection.ts`, `pp/staff-role-draft.ts`, `web/component-registry.ts` (`roleTerms` and the role form only) | after answer 2; small join with every lane that adds a form |

### ACCOUNT-MAP-1 — choose the account a role uses (row 1; money)
1. Base L. Slice 1: one operation "Choose account" on the company's books page, over the existing `ledger_map_put` capability.
2. The page names the role in words ("Cash"), the active accounts of that kind by code and name, and the current choice; the person confirms the exact account.
3. Slice 2: the "More than one active cash account" sentence (`ledger-refusals.ts:45`) points to that page.
4. Migration: one, so the engine right for this capability is explicit-only, on the pattern of 0193:234-242. The row exists today under `books_configure`; check what depends on it first.
5. Permission: one new app permission, scope one company, given to no existing role (OWNER 1). No table grant.
6. Rules: no tax role and no qualifier in this packet (tax is OWNER); only an active account of the same kind; posted entries never change.
7. Controls: an account of another company accepted; another kind accepted; an "all permissions" role gets the right; the choice shown differs from the one stored.
8. Click: starter chart with both cash accounts on; a refund is refused; choose Bank; the refund posts to 1010; the trial balance shows it.
9. This changes the built-in application: regenerate the release snapshots, and prove that an existing company upgrades.

### ROLLBACK-DRIFT-1 — a change after Roll back goes live (row 2; release, Critical)
1. Base S. First a failing test with both cases of BATCH-251: text field, roll back, another text field; rate plan, roll back, field.
2. Where: `loadRetiredStorage` (`:4759` skips a once-live release) and `searchKeyAcceptance` (`:3657` never sees it).
3. Do: load a once-live, no longer live plan into its own list. It may explain optional columns, their indexes and rules that admit an empty value, and extra search-key segments.
4. It may never explain a missing object of a live design, a changed live column, a required column, or a rule that live writes can break: those stay refused and named.
5. A new design that reuses such a column with another shape is refused in words, as `INERT_STORAGE_CONFLICT` does.
6. No migration expected: 0218 already lists once-live releases. No grant. Drop nothing; the old data stays.
7. Controls: a once-live plan explains a tightened live column; a live search segment may be missing; another company's plan is named to this one.
8. Also test a second company saving a field after the first rolled back (section 5), and cost with 0, 10 and 100 past go-lives.
9. Click: signed in, add a field, go live; the operator rolls back (as in BATCH-251); the owner adds another field and it goes live.
10. Slice 2, same file: a 5 s limit on every lock inside a go-live (row 4).

### TAKE-OFFER-1 — offer Take only where it works (row 7; no money logic)
1. Base R. `firstStepGuardHolds` (`surface-composition.ts:590`) also reads the step operation's `lineStock.host.takeIn` and the record's stored state.
2. Not offered only when the state is known and not listed; when the page cannot tell, keep today's offer. The server check stays the authority.
3. Same rule for Put back.
4. Both refusals (`line-stock-draft.ts:275` and `:666`) name the steps by label: "Parts can be taken only while the Job is Open."
5. No migration, permission or grant.
6. Rules: the person already reads the state, so the page tells nothing new; a direct request is still refused by the server.
7. Controls: the page stops asking the declared steps; the server check removed (a direct press must be refused).
8. Click: in the repair journey, a draft job shows no Take; after approval and Open it appears; after Finish it is gone.

### UNIT-LINK-LATER-1 — link an existing record type to stock (row 10; stock, Critical)
1. Base U. Not a storage change: do not turn optional links into required ones.
2. `requiredLinks` (`booking-slot-stock.ts:127`) also offers optional to-one links; the preview says "a Tool without them cannot be handed over".
3. The transfer binding's three roles accept an optional link; compiler admission follows. Other stock documents keep `required`.
4. `currentUnit` (`document-stock-custody.ts`) already refuses when one of the three is missing: give it a sentence naming the empty link, and refuse before anything is booked.
5. A unit already out when the link goes live returns without stock, as built for units handed over earlier; say so in the preview.
6. No migration expected; read 0221 and 0222 for a check that assumes filled links, and stop if there is one.
7. Controls: an empty link hands over without moving stock; a link cleared between review and press; the relaxed rule reaching receipts or issues.
8. Proof: a type with records and optional links; fill them with "Set link"; link it on the composed app's Customize screen; hand over and return.
9. The signed-in form for this (row 14) is a later slice: it needs `component-registry.ts`.

### WORKER-POOLS-1 — two services survive a lost connection (row 11)
1. Base L. Wrap both pools in the existing `survivePoolClientErrors`.
2. A request in flight still fails with an error; the next one opens a new connection.
3. No migration, permission or grant; no retry added, no error hidden from the caller.
4. The scanner must never answer "clean" for a scan it did not finish: assert it.
5. The sealer must neither seal twice nor skip after the loss: run its existing verification after the test.
6. Test: end the idle backend, then the busy one, of each service; the process lives and the next job works.
7. Controls: listener removed from each pool (the process ends); an interrupted scan reported as clean.
8. Nothing to click: upload a document after the database restarts, and it is scanned.

### BILLED-LINE-SOURCE-1 — an invoice line names the record it bills (row 6; money, Critical)
1. Base R. Widen the existing Bill choice of `declareDocumentGeneration`: "Record each line against this record", an existing to-one link from the invoice's lines to the billed type.
2. The server fills it with the source record's ID when it drafts; nobody types it. Admit exactly that one link; any other required link stays refused (`document-generation.ts:1267`).
3. The posting side exists: `costObjectLink` on the invoice's posting rule puts it on the income line.
4. Put the new key in the declaration digest only when chosen, so drafts of older designs do not turn stale.
5. No migration expected; no permission or grant. Amount, tax and billed-once rules untouched.
6. Issued invoices keep what they had: the page must not claim older ones are counted.
7. Controls: a line names another job; the link is lost when a draft is billed again; an older draft turns stale; revenue counted twice after a void.
8. Click: bill a job CAD 165.00 with parts at CAD 7.50; its margin reads 157.50 and says invoices are in it.
9. Slice 2: Generate and Collect fill the same link. Slice 3, after COST-MANY-1: a box on "New record with lines".

### COST-MANY-1 — more than one record type collects costs (row 5; money)
1. Base: R joined with BUILDER-EXISTING-1 and AI-NEW-RECORD-1.
2. Widen `declareJournalCostObject`: its journal choice becomes optional; without it the change only marks the record type as one that collects costs.
3. Stock takes and invoice lines already accept any marked type; the manual journal keeps its one type, and the form says which.
4. `recordCostJournal` returns "mark only" instead of nothing when the journal is taken, so the box stays on offer.
5. No migration expected: the released list already holds several types. Confirm against the last definition of `ledger_dimension_target_sql`.
6. Rules: company-owned types only; the reader still needs that record's own view; recorded changes replay to the same bytes.
7. The assistant drafts the same change; the parity row is widened, not excepted.
8. Controls: a cost lands on the first type; a type shared between companies is accepted; an old change replays differently.
9. Click: two record types, both with the box ticked; take stock on one record of each; each page shows its own cost, and together they equal cost of sales.

### ROLE-NEEDS-1 — the role screen says what an action needs (rows 8 and 9; permission)
1. Base: R joined with G. Beside `missingReadBack` add one function that lists every view an action needs: its read-back, and `costReads` for costed stock.
2. After Preview: "Take from stock also needs: Inventory movements, Goods receipts, …", each with an empty box and its ID.
3. The owner ticks; nothing is ticked for them (OWNER 2a). Saving without them is allowed for stock, with a sentence saying the action will be refused.
4. Offer only permissions the author holds now, as today; a view given by name only is named as such.
5. Existing roles are listed, never changed. Shared items and places belong to SHARED-LISTS-1.
6. The last line of the preview uses the sole-owner words the other previews use.
7. No migration, permission or grant.
8. Controls: a needed view added without a tick; a view the author lacks is offered; the list leaves one of the seven out.
9. Click: a role with Take only shows seven missing views; tick them; the technician takes three parts.

## 5. What I could not settle by reading
- Whether a second company is also refused in row 2. The code compares one shared catalog and skips every company's once-live releases, so I expect yes; BATCH-251 did not measure it.
- Whether other actions hang as Generate did (a second connection inside a signed-in person's transaction). About 30 files both write and read this way, but a file list cannot show which reads nest. The review of RENTAL-FORMS-1 was asked to list them; if it finds any, that fix comes before all eight packets.
- Rows marked "Record" were not checked in code.
- The other designs of this wave, and six of the eight reviews, were not finished when I read. A review fix may move line numbers or change a base.
- "No migration expected" for rows 2, 5, 6 and 10 comes from reading. Each lane must stop and say so if it needs one.
- File ownership was compared with branches that hold no product code yet; compare again on the day a lane starts.
