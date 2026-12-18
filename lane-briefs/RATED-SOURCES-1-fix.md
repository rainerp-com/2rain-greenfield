FIX LANE RATED-SOURCES-1. Continue branch packet/RATED-SOURCES-1 from its current tip (git fetch origin; git switch packet/RATED-SOURCES-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/P3.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
THIS LANE NOW OWNS TWO PACKETS (RATED-SOURCES-1 and BILLABLE-SOURCES-1, which must land together because collect alone has no screen form or drafter entry). ORCHESTRATOR RULINGS (owner delegated; record as taken): (1) the price is frozen at ISSUE, not at the button press: a draft reprices from the current table until issued, and an issued document never reprices; add the 'changed table does not reprice an issued document' control; (2) NO third closed price kind: a band/zone/weight-break/tier is a lookup inside the universal calculation language. Merge origin/packet/UNIVERSAL-CALCULATIONS-2 (lookups along relationships and into an owner table; in review now) and express the band, the weekend rate, the minimum days and the customer discount (read from the CUSTOMER record, not typed on the rental) as calculations; (3) actually collapse bindRatePlan: its two existing sources become calculated quantities with identical results on existing fixtures (prove byte-identical amounts), and guidance text alone is not a collapse; (4) never renumber another packet's reader rung inside that packet's files: take the next free rung for yours (127 linked move, 128 line pricing are taken on main) and leave theirs to the integrator. Archived draft invoice must release its collected records (as the two existing billers do), with a control showing a record on an issued invoice is never billed again and a released one is billed next time; add the missing test and control for 'never another company's or customer's lines'; rate-table row cache must be keyed by table AND record type/columns.

===== REVIEW =====
VERDICT: REVISE d8c750ea5d46129ab444179551d665f72a72b982

Reviewed: origin/packet/RATED-SOURCES-1 at d8c750ea5d46129ab444179551d665f72a72b982. Merge-base is fc2b52794874a42b2bfbf0adf867b9910281a4cb (origin/claude/batch-241), which is NOT 3071170a5 or 357561176; it is the base the P3 brief names. The lane merged two packet branches in first: packet/BILLABLE-SOURCES-1 at 03f96127b (merge 1dd4ea3ab) and packet/UNIVERSAL-CALCULATIONS-1 at 8469616a9 (merge 8e4861968). Only this packet's own commits were reviewed: `git diff 8e4861968..d8c750ea5` (28 files). Line numbers below are in the tip files. Read-only review; nothing was run.

You are the fix lane. You have not seen this review. Fix on the same branch (never rebase), keep every existing test and control, add a test and an expected-red control for the silent defect.

## Silent defects

### 1. MEDIUM/HIGH — two record types sharing one rate table are priced from the FIRST type's columns (wrong amount, no message)

File: `packages/postgres-provider/src/docgen-collect.ts:393-430` and `:538`.

```
const bandRows = new Map<string, readonly BandRow[]>();
for (const plan of plans) {
  if (!plan.band || bandRows.has(plan.band.decl.tableEntityId)) continue;
  ... SELECT from = decl.fromFieldId, price = decl.priceFieldId, keys = decl.match[].tableKey ...
  bandRows.set(decl.tableEntityId, ...)
```

The rows are cached per table entity only, but what is read from each row (`fromFieldId`, `priceFieldId`, the `match` table keys and their order) belongs to the first plan that names the table. A later source naming the same table with a different start column, price column or match keys is priced by `ratedPrice` (`:538-546`) from the first source's cells. Nothing in `bandProblem` (`packages/canonical-model/src/document-generation.ts:1345`) refuses two sources sharing a table.

Failing scenario: rate table "Freight rate" (Zone, From weight, Per kg, Express per kg). Collect button with Shipment priced "band from From weight, price Per kg, match Zone" and Express shipment priced "... price Express per kg, match Zone". A 100 kg express shipment is drafted at the Per kg rate and issues and posts at that amount. Variants: second source uses another start column (From miles vs From weight) or other match keys (its record keys are compared against the first source's table columns: wrong sheet, or a misleading "no rate").

Fix expected: key the cache by the full read shape (table + fromFieldId + priceFieldId + ordered tableKeys), or read per plan. Test on PostgreSQL: two source types on one table with different price columns and different match keys, asserting each line amount. Control: collapse the cache key back to the table ID; the second source's amount goes red.

## Low (list, fix if cheap)

- L1 Inherited from BILLABLE-SOURCES-1 (fix there, re-merge here): a record collected on a draft invoice that is then archived stays "billed" forever (`docgen-collect.ts:459-478` only inspects this invoice's rows). See that packet's review.
- L2 A draft invoice keeps the rate read at the press: changing the rate row (or a linked price) before issue does not hold the invoice and a re-press does not re-read it (digest and record revision unchanged). The charter says "frozen at issue"; the packet freezes at the press. Either withdraw-and-redraft when the looked-up price differs on a re-press, or keep and say so in the record as a decision.
- L3 Every live row of the rate table counts, whatever its state: a rate table with a Draft/Approved lifecycle bills draft rates. Allow an optional state filter or state it in the preview sentence.
- L4 A plain-number rate is billed in whatever currency the record has (only fixed-currency money prices are checked; stored-currency refused). Say so in the sentence or suggest currency as a match key.
- L5 Text match keys compare exactly ("Z1" vs "z1" gives "no rate"): announces itself, but name the key and value in the refusal.
- L6 `collectProblem` does not refuse a collect source type that already has a `bindRatePlan` binding with drafts: the same rental can be billed by both paths (different suppliers, consume-once does not see it). The fixture bills rentals through collect; add the refusal or a preview warning.
- L7 `selectBand` returns `noStart` when ANY row of the sheet lacks a start, which blocks every record of that sheet (announced).

## Announce-themselves (one line each)

- More than 500 live rows in a rate table refuses the press (no silent truncation; LIMIT without ORDER is safe because of the refusal).
- Rungs: surface reader 116 claimed (`DOCGEN_RATED_SURFACE_READER`); the packet also renumbered UNIVERSAL-CALCULATIONS-1's `CALCULATION_OPERATION_READER` 127 to 129 inside that packet's files (`derived-calculation.ts`, `document-posting-engines.ts`, its unit test). Integration must take that renumber from one place only.
- Merged BILLABLE-SOURCES-1 at 03f96127b, two record-only commits behind its tip; any BILLABLE fix must be re-merged.
- `ai-builder-parity.test.ts`: only additions (collect row measured; `screen addFormula` listed as a member row for UNIVERSAL-CALCULATIONS-1). Not weakened.
- Form and drafter both call `draftCollect` and go through `service.draft(..., 'visualBuilder')`: normal draft, preview, independent approval. Form output is escaped. Form offers 2 match keys / 2 copies, schema allows 4 matches; the drafter is capped to the form's limits, so parity holds.
- No migration, no grant change in this packet's own commits.

## Controls

- `rated-band-edge-once`, `rated-sheet-keys`, `rated-half-even-once`: genuine (the last repeats BILLABLE's mutation on a different assertion).
- `rated-table-in-company`: genuine removal; its pinned kills are the "Two rates of" refusal only because the test's other-company rows share starts. R3 does assert 108.00, so also pin the amount kill with a seed whose starts differ.
- `rated-collect-once`: same line as BILLABLE's control; only kill is R1 via `openItem.supplyDuplicate` (the older draft-only key), not R2, the test that names the claim. Pin an R2 kill (issue first, second invoice, expect a drafted line or a second live row under the mutation).
- Missing: the charter's third control, "a changed table does not reprice an issued invoice". The record argues none is needed. Add one anyway at the only place this packet could break it (e.g. mutate so an issued row is treated as stale/withdrawable, or assert in R5 that a re-press on the issued invoice is refused "only fills a draft") or get the owner to waive it.
- Missing: any test or control for defect 1.

## Charter fit (section 4.2 P3, section 5 STOP list) — rulings the packet made

- The price is a third closed `price.kind` (`field | linked | band`) on collect, not a C1 expression with a lookup term as the charter words it ("a rate plan is a C1 price expression"). The listed follow-ups (tiered, flat per band, validity dates) would each be another kind or key: the pattern STOP rule 1 and rule 4 warn about. Owner ruling needed; not a correctness defect.
- "Collapses `bindRatePlan` ... drafted as `collect` from then on": only the drafter guidance text steers to collect; `bindRatePlan` and its `agreedInterval|bookingPossession` enum stay fully draftable.
- Row 1's "customer discount" is a Discount field on the rental in the fixture, not a value read from the customer (UNIVERSAL-CALCULATIONS-1 lists one-hop customer lookups as a follow-up). Row 1 is proved only in that weaker form.
- Not verified here: that a stored formula value always refreshes with a revision bump when its inputs change (UNIVERSAL-CALCULATIONS-1's remit); the issue fence relies on it.

## Generic?

Yes: the rate table is any owner-built record type, the keys any text/number/link, no industry noun in runtime code, one catalog for the screen and the drafter.

Framing note: the template's question list did not steer the main finding; it came from reading the cache key against the per-source declaration.

===== SECOND REVIEW: BILLABLE-SOURCES-1 (already merged into your branch at 03f96127b; merge its current tip origin/packet/BILLABLE-SOURCES-1 and fix these here too) =====
VERDICT: REVISE c2417c6b8163c64c22e360004f0fab4e3d456367

Reviewed: origin/packet/BILLABLE-SOURCES-1 at c2417c6b8163c64c22e360004f0fab4e3d456367 (code last changed at 03f96127b; the two later commits are the record only). Merge-base with origin/claude/batch-240 is 3071170a5 (as expected). No other packet branch merged in. Read-only review; nothing was run.

You are the fix lane. You have not seen this review. Fix on the same branch (never rebase), keep every existing test and control, add a test and an expected-red control for each silent defect below.

## Silent defects

### 1. MEDIUM — archiving a draft invoice strands its collected records as "billed" forever (lost revenue, no message)

File: `packages/postgres-provider/src/docgen-collect.ts:388-408` (review step).

```
const mine = supplied.filter((row) => row.item_id === invoiceId && !row.issued);
const states = await suppliedLineStates(..., mine.map((row) => row.line_id));
...
if (row.item_id !== invoiceId || row.issued) { covered.add(key); continue; }
```

A live consume-once row on ANY other invoice marks the record covered, without looking at that other invoice. But a draft open item can be archived by the generic archive (`packages/canonical-model/src/open-item.ts:1094-1115`: update, archive and restore are draft-only, i.e. allowed on drafts), and nothing releases supplied rows on archive (only issue/void via `open_item_mark_supplied` and a supplier withdrawal via `open_item_supply_lines` set `released_at`). The two existing suppliers handle exactly this: `docgen-bill.ts:461-490` and `billing-generate.ts:482,552` treat a row whose document is archived or no longer a draft (`documentArchived`, `!documentDraft`) or whose line is archived as stale and withdraw it. Collect does not.

Failing scenario: January draft invoice A for Acme collects three deliveries. The clerk archives draft A (wrong customer reference, starts over). New draft B for Acme, January: press says "Nothing new to collect" (or, worse, silently collects only the newer records when some exist). The three deliveries are never billed; nobody will press on archived A to withdraw them. Same strand when a collected line is archived by hand on another still-live draft that is later archived.

Fix expected: fetch `suppliedLineStates` for every not-issued live row (not only `mine`). A row on another invoice whose line is archived, whose document is archived, or whose document is not a draft and not issued is withdrawn (pushed to `withdraw`, released through `recordSuppliedLines`) and its record is left uncovered so this press drafts it; mirror docgen-bill. Keep "live row on another live draft or issued invoice = covered". Check `withdrawLines`/`open_item_supply_lines` accept a line of another item (bill already does this cross-invoice). Test: collect on A, archive A, collect on B gets the records, each record has exactly one live row; restore A afterwards and show A cannot issue a second copy (its lines are archived/withdrawn). Control: remove the new stale-on-archived-document clause; the test goes red with "Nothing new to collect".

## Low (list, fix if cheap)

- L1 `docgen-collect.ts:373-387`: the review reads every consume-once row ever written for the record type in the company (issued and released included; `collectSupplyKeyPrefix(entityId)` has no record or period part), on every press. It grows without bound (12k rows a year at 1,000 deliveries a month). Prefer `platform.open_item_supplied_by_source` per candidate, or filter by candidate IDs. Say so in the record if left.
- L2 Source records are read under the module role with no read-permission check on the source types, the linked price type, or the copied fields; record names appear in refusal text (`nameOf`). The rendered sentence says only "may read the invoice". Either check the presser's read on each source type or state it in the sentence ("reads X, Y for you").
- L3 After issue nothing stops a billed record from being edited (hours 1.25 to 5): it is never billed again (covered by the issued row) and no note is given. Bill has the `notOnInvoice` guard (`docgen-invoiced-guard.ts`); collect sources get none. Either extend the guard or add a note on the next press as bill does for a moved issued line (`docgen-bill.ts` "already on an issued invoice").
- L4 No guard against two billing paths on one record type: a type with `bindRatePlan` drafts or a `bill` button can also be a collect source; suppliers and keys differ, so consume-once does not stop a double bill. Refuse in `collectProblem` or state it in the preview sentence.
- L5 "Half-even at the currency minor unit" is at the cent for every currency (`billableCents` x100; core `SuppliedLine.cents`). This is the supply core's existing convention; say so in the record (JPY, KWD are not handled).
- L6 A linked price (`price.kind linked`) is a bare number billed in whatever currency the record has; only a fixed/stored-currency money price is currency-checked.
- L7 A zero-amount record stays open forever and counts toward the 200 cap on every press.

## Announce-themselves (one line each)

- One record with no price, a negative amount or a bad tax code refuses the whole draft part; withdrawals still commit (named in notes).
- More than 200 pending records refuses; the user must shorten the period.
- A hand-deleted collected line blocks issue (`openItem.lineSourceChanged`) and comes back on the next press; there is no way to exclude one record from an invoice.
- Rung: surface reader 115 claimed (`DOCGEN_COLLECT_SURFACE_READER`); renumber at integration. No migration.
- `apply/document-generation.ts` flips the invoice line-number field from required to optional when a collect button is added (as bill does); say so in the record.
- STOP list rule 6: this branch alone lands `collect` JSON-only (no screen form, no drafter entry). It must not merge before RATED-SOURCES-1, which adds both.

## Controls

- `billable-collect-consume-once`: genuine removal, but every pinned kill is `openItem.supplyDuplicate` / `notOpen`, i.e. the older draft-only key (0082) catching the re-draft, not a second bill reaching an invoice. No kill shows a record on an ISSUED invoice billed again, which is what the claim names. Add a kill from a test that issues A, then presses B and asserts 0 drafted (under the mutation it must show a drafted line or a second live row).
- `billable-collect-void-releases`, `billable-collect-customer-filter`, `billable-collect-half-even`: genuine.
- Missing: the brief says "never another company's lines". The source company filter (`AND s.<company> = $4`, line ~336) and the linked-price company join (line ~321) have no test (no second-company record is seeded) and no control. Add both.
- `X5-DOCGEN-2 docgen2-binder-confirmation-none` re-point is equivalent (same clause, widened to `kind !== 'create'`); not weakened. Add a unit case that a `collect` operation with confirmation `none` is refused, since the widened clause is only killed through bill.

## Generic?

Yes: any company-owned owner-built record type with a customer link, a state machine and a date can be a source; no industry noun in runtime code. Gaps to genericity are the follow-ups already listed (grouping, platform time-clock entries).

Framing note: the template's question list did not steer the main finding; it came from comparing collect against the two existing suppliers.
