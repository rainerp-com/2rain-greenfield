# BUILDER-EXISTING-1 — An owner adds clocked time, stock cost and an invoice to a record type already in use

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Branch `packet/BUILDER-EXISTING-1` from `packet/OWNER-REPAIR-1`, merged at `59b663994` and, for this round, at `160379982`. No migration, permission, grant, limit or dependency changed; no workflow dispatched. No §4 Critical path edited, but what a review may admit grew (`customization-service.ts`): read that.

## Start (what exists, what was missing, the slice)
- Exists: the members, on existing types: `addTimeEntries` (`time-clock.ts`), `declareJournalCostObject` and the take's `costObjectLink` edit (`apply/line-stock.ts` `addCostObjectLink`), an invoice, its billing button and its payment (`linked-document-draft.ts`).
- Missing, checked on the base: the signed-in Builder offered them only under "New record with lines"; the reviewer's replay (`matchesLinkedDocument`) refused any change without a new record type with lines; the assistant had no way to draft one.
- Found by clicking: only the Location page has a Builder, an owner-built record's page has no Customize. So the form sits on that one Builder, one section "Add to <type>" per record type the owner built.
- Slice: one form, one draft function, one replay, one assistant selection, all over existing members. No new change kind, no new assistant exception.
- Left: see Gaps.

## Claims
1. **Offers** (`recordAdditionOffers`). Per type: a box is offered, already there ("Jobs already has clocked time…") or not possible with the reason (no take, a take without cost, no money field, no customer link, another type already collects costs, the author cannot open the customers). Built-in types, line tables, slips and their returns, invoices, payments and applications are not listed. The Builder lists only types the author can read.
2. **Same code**: `timeMembers`, `withLineInvoice`, `withInvoiceReceipt`, `recordCostJournal` and the sentences are shared with the new-record form, which drafts the same bytes as before.
3. **Review** (`savedRecordAdditions`): the boxes are read from the stored change only to rebuild it on the same base; the whole change, posting pins included, must be equal, or the review is refused `KIND_NOT_ADMITTED`. A box added twice is not drafted, so it is not rebuilt either.
4. **Existing records**, in the words on the form, on save and on send: they can be clocked on but have no time from before; only stock taken after go-live is counted, earlier slips keep the posting they had; their lines can be billed at full amount, *and the system does not know what was billed another way before*; nothing stored on them changes. The approver's bound text says the same (review round 1).
5. **Assistant**: selection `recordAdditions` over the same offers and readable types, through the form's own function: same bytes. Its proposal opens filled in; the author previews, saves (the same patch) and sends it with the Builder's single-use confirmation, as supplier terms do.

## Decision needed (I did not make it)
Clocked time ALONE cannot be sent. It changes no storage, and staff review admits a change without storage only for a composed role (`customization-service.ts` `withoutStorage`; `staff_release_terms`, 0195 and 0217: "No other patch kind is admitted without prepared storage"). Lifting it needs a migration and loosens a review control. Until then the form says so and time travels with the cost or the invoice; the same holds for the cost box on a type that is already a cost object. A type without a costed take and without a billable line therefore cannot get clocked time.

## Gaps
1. The change's title names what it creates ("Customer bill, Customer receipt and …") or "4 changes together", never the type it is added to: the title uses only labels the change carries (`change-title.ts`).
2. After a go-live that adds "Record the cost", the take and its put back need the stock accounts confirmed again; no other box does.
3. A take, a money field, a customer link and an approval on a move cannot be added here (approval: APPROVAL-FORM-1).
4. The Builder reads the offers of every type when it opens: about 35 ms each here.

## Controls (`test/evidence/BUILDER-EXISTING-1.expected-red.json`)
Red and restored here (run again this round: the first two and the last two):
- `additions-replay-compares-whole`: a stored change other than its boxes passes as reviewed (unit).
- `additions-billing-once`: a second button bills the same lines again (unit). Its claim now covers bill and collect buttons only.
- `additions-token-binds-choices`: the token of a two-box preview saves a one-box change (PostgreSQL, `staff-record-additions`).
- `additions-existing-records-unchanged`: now a product mutation: the edit that adds the cost link also changes a field of the type (unit). It was a change inside the test, which proved only that the test would notice.
- `additions-approver-reads-older-records` (new): the older-records sentence is left out of the approver's text (unit).
Not re-pointed, their text kept; `order-bill-amount` and `order-bill-rebind` also run red and restored because the invoice code moved. Not run, text validated: `linked-doc-admission`, `header-link-epoch`, `supplier-confirm-skipped`.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- New: `owner-clicks-add-boxes` 1/1 (543 s; database in the fixture's `LINEAGE_INSTALL_VOLUME`, largest data directory seen 602 MB with write-ahead log); `staff-record-additions` 1/1 (245 s).
- The journey: a job type with no box; Job 1 takes 2 parts, Job 2 waits; Add to Jobs goes live and every stored value of both jobs, the stock and the ledger is equal before and after; then old Job 2 and new Job 3 are each clocked, take parts (CAD 7.50 and 2.50 on their margin panels) and are billed, Job 2's invoice of CAD 45.00 is paid; Job 1 shows no cost.
- Read by the change: `builder-line-billing` 4/4, `staff-field-preview` 5/5, `staff-supplier-shared-review` 2/2, `bank-receipt-ai-provider` 1/1 (these four ran before the button helpers moved within their file, no text changed).
- Unit: `record-additions` 8/8, `surface-runtime-contract` 88/88 (one new), parity and drafter files 44/44. Unit core, all three parts on the pushed code: 2896/2896.
- Architecture, file by file: green except what needs a real docker (`repository-hygiene` matrix lock, `tenant-completeness` 8, `dependency-boundaries` 12-15); `dependency-boundaries` and `test-lock-observability` hit a 900 s limit unfinished. `check:boundaries` PASS.
- `tsc` 0 errors; eslint and prettier clean on touched files; `regen-shared --check` and the shard packer current; expected-red validate OK (4808 entries).
- Not verified: full CI, browser spec suites, the compiler suite, walkthroughs; the form at a narrow width; a type with two line tables.

## Review round 1 (ACCEPT, five fixes ruled)
- **Approver's text (N1).** `existingRecordSentences` (`render.ts`): when a type already in use gains a bill button, the text says older lines can be billed at full amount and may have been billed another way. The test failed first for that reason; it also reads the stock take, shared manual journal and clock sentences. The clicked journey reads them on the approval page.
- **Approval (N2)** and **other billing (N4).** `billingCautions`: a move with an approval does not hold back billing; an own posting rule, a rate plan or a button that raises other records is named. Same words for author and approver. They are named, not refused: a second way to charge can be meant. Not seen: a record raised from a raised record.
- **Stock accounts (N3).** `stockAccountsCaution`: costed takes, returns and receipts are refused until the owner confirms the accounts again. Only said when such an action exists.
- **Return slips (N5)** get no section. **N6**: the cost terms say who confirms a take must be able to open the record.
- **Run again on the fixed code** (`34eb7adad`): `owner-clicks-add-boxes` 1/1 (594 s), `staff-record-additions` 1/1, `builder-line-billing` 4/4, `staff-field-preview` 5/5; `record-additions` 10/10 (two new), `surface-runtime-contract` 88/88; unit core 2898/2898; ten architecture files 157/158 (red: `matrix lock…`, `docker ps` fails here, as before); `tsc`, eslint, prettier, `check:boundaries`, `regen-shared --check` clean; validate OK (4809 entries). `order-bill-amount` and `order-bill-rebind` red and restored again.
- Not run again: `staff-supplier-shared-review`, `bank-receipt-ai-provider`, the other clicked journeys (their approval helper gained an optional argument), the control `additions-token-binds-choices`, the other architecture files.
- Listed: N7 a second line table cannot be billed from here once one is. N8 any required link counts as a customer. N9 the invoice box is offered before the engine judges it. N10 a type the author cannot open may be named as collecting costs. N11 is gap 1.
- Join: 160379982 brought tests and a record only. Follow the review's join notes for BATCH-252.

## Test it yourself
1. Staff ERP as the owner: Locations, a warehouse, More, Customize, *New record with lines*; customer and item links, a money field, *Plan outgoing stock · Take at moving average cost*, no box. Approve. Make a record.
2. Customize again: *Add to <your type>*. Tick both boxes, fill in the invoice and payment, *Preview additions*, read the sentences, Save draft, Send for review. Before you approve, read the same warnings under *Proposed changes*.
3. Open the record from step 1: Clock in, Take and Bill lines are there; its lines and amounts are as they were. *Add to <your type>* now says it already has them.
4. Tick only the time box: refused, and the form says why.
5. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-add-boxes.test.ts`

## Decisions
- One section per type instead of a type picker: nothing extra to choose, and each says its own reasons.
- The form always drafts a change set, also for one box, so one replay judges it.
- Billing is offered for required customer links only, never a location or an item.
- Edits outside the topic, minimal: none in release activation, roles, stock accounts or price rules; `ai-draft.ts` and `ai-draft-kinds.ts` gain one selection (AI-NEW-RECORD-1 edits them too: expect a small join).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BUILDER-EXISTING-1", "base": "160379982d41cfb8f8b1d87edd2a932e7f92293d", "head": "34eb7adad314a40b5307a2d263b2b2d60f63ddec", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/surface-runtime.ts", "apps/web/test/surface-runtime-contract.test.ts", "package.json", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/existing-record-cautions.ts", "packages/customization/src/index.ts", "packages/customization/src/linked-document-draft.ts", "packages/customization/src/record-additions.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/staff-field-preview.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/BUILDER-EXISTING-1.expected-red.json", "test/helpers/owner-clicks-designs.ts", "test/helpers/owner-clicks-repair.ts", "test/helpers/owner-clicks.ts", "test/helpers/reachability-producers.ts", "test/postgres/owner-clicks-add-boxes.test.ts", "test/postgres/staff-record-additions.test.ts", "test/unit/ai-builder-parity.test.ts", "test/unit/learn-tour.test.ts", "test/unit/record-additions.test.ts"], "symbols": [{"path": "packages/customization/src/record-additions.ts", "name": "recordAdditionOffers"}, {"path": "packages/customization/src/record-additions.ts", "name": "draftRecordAdditions"}, {"path": "packages/customization/src/record-additions.ts", "name": "savedRecordAdditions"}, {"path": "packages/customization/src/linked-document-draft.ts", "name": "withLineInvoice"}, {"path": "test/helpers/owner-clicks-designs.ts", "name": "clickAdditions"}, {"path": "packages/customization/src/existing-record-cautions.ts", "name": "billingCautions"}, {"path": "packages/customization/src/existing-record-cautions.ts", "name": "stockAccountsCaution"}]}
```
