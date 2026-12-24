# BILLED-CHARGE-1 — a charge on an issued invoice can no longer be changed, archived or billed again

Status: BUILT (joined by batch 264; its full CI run is named there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51490789579
Branch `packet/BILLED-CHARGE-1` from `packet/BATCH-263`, its tip 088454c48 merged; that branch has moved on since, and its newer tip is not merged here. Money: Critical. No migration, reader rung, permission, grant, option, screen or dependency. Shard 302 is provisional.

## The fault, reproduced first (commit e9e125154, red on the unchanged code)
- A charge of USD 150.00 was collected and its invoice issued; archived, raised again and collected again: the customer was billed **300.00**.
- The same charge changed from 150.00 to 250.00 after Issue: the invoice says 150.00, the record **250.00**, and nobody is told.

## Claims
1. While a record that Collect billed is on an issued, not voided invoice, what its line was made from stays: customer, currency, day, quantity (or its two times), price with everything a calculated price reads or is looked up by, tax code, and the texts copied onto the line (`collectedFromIds`). It is not archived, and does not leave the stages Collect bills in; one already past them moves on freely. Its company can never be changed. A note, or any field the button does not read, may change; so may a value sent again unchanged (compared by the database in the column's type).
2. The refusal names the field and the invoice, "it is on issued invoice IN-000004. Void that invoice first, or leave the record as it is and credit the invoice.", the number only to a person who may open the list of such invoices. Page, linked step and opened record show the sentence; before, they did not know this code, so the older "Bill lines" refusal is shown now too.
3. On a **draft** nothing is refused. Issue refuses a draft whose record moved; the next press of Collect drafts a changed charge again at its new amount and takes an archived one off. The charge raised instead is billed once, and the archived one cannot be restored beside it.
4. After a **void** the record is free, and is billed once more, once.
5. **Against Issue at the same moment** one wins and the other is told, in both orders. The write locks its record before it asks (`readRecordCompany`, FOR NO KEY UPDATE, ADR-0094 point 9: the write's own row first); Issue holds the same row FOR SHARE before it marks its lines.
6. **Every door but one** (see the next section). The question is asked for the prepared write in `prepareMutationOnClient`, which form, list, import, an action with its values, a linked step, a set link, a merge, the assistant and a workflow pass; calculated values are already final there. Engines that write a stage themselves (stock documents, slips) meet it in `assertRecordStateMove`. The other direct writers of module tables (read one by one) touch stock, reservation, order and invoice columns, never a field of a collected record. Merging two customers rewrites no charge. A void writes the invoice only, so nothing else is let past.
7. One read with the older guard (`invoicedLines` on `open_item_line_invoiced`). A company that collects nothing: not one query more, and the release digests are unchanged (`check:app-release`; no compiler or customization file is touched).

## Decisions
- "Whether it is billable" is the stage, so leaving the billable stages is refused after Issue. **An owner whose charges go on to "Closed" or "Paid" after billing must name that stage as billable in Collect too**; a record is billed once in any case. The brief's rule 1, taken literally; the reviewer accepts it.
- Copied words count as "item": correcting a typo in a name printed on an issued invoice is refused.
- The code `DOCGEN_LINE_INVOICED` is kept for both guards.
- A credited invoice still holds the record: a credit does not free it to be billed again.
- A record is also held when an issued invoice of another button (a rate plan) names it: the reader does not say which button billed it.
- The stub view in `cancel-effects.test.ts` got the `surface` part a real view always has; no assertion changed.

## Open: one door
**A customer's answer on a link** (`platform.contact_decide`, migration 0264) moves a stage in SQL and never meets this guard. Where Collect bills "Sent" and "Approved", a charge of 150.00 is issued while "Sent"; the customer presses Decline; the record is "Declined", the invoice still asks 150.00 and nobody is told. No amount changes. Closing it needs a migration and a decision (refuse the customer, or tell the staff): a packet of its own.

## Review round 1 (ACCEPT at 264699060), what changed
- S1: a move is refused only when it LEAVES a billed stage; test R6 and a unit case, control `bc1-billed-stage-left`. S2: the open door above.
- R1's name says what it covers. The fixture says why Charge has no rule or calculation. One assertion of the last subtest compared two lines in an order nobody promised: sorted now.

## Follow-ups
- **COLLECT-READD-1:** the guard reads today's design. A type taken off Collect frees its billed records; collected again later, one archived and raised again is billed twice (300.00). Not run.
- The approver's text for Collect does not say that a billed record stays in its billed stages and is not archived; one sentence in `render.ts` (review).
- The reader does not say which button billed a record (match the supply key); it matters for a package that rents on an order's lines and collects the order (review N2).
- A charge archived and raised again before this packet is still billed a second time; nothing lists such pairs (N5).

## The same hole beside it
- **"Bill lines" without a declared lock, not fixed, reproduced** (last subtest of `billed-charge.test.ts`). Customize's form declares none. After Issue such a line can be changed (the next press says so) and, silently, archived and typed again: billed 150.00 twice. X5-DOCGEN makes the lock a choice of the design and its approver reads it, so holding every design's lines is a ruling, not this guard's fix.
- **Billed by what was taken**: the price on the source line can be changed after Issue; the next press names it. Read in `docgen-bill.ts`, not run.
- **A unit's rent** (rate plans): each period is kept in Billing's own coverage, and Generate compares the record with it. Whether archiving the rented record and making another by hand bills twice was not run.
- **Freight, expenses, deliveries, time sheets** kept as records are billed by Collect: closed by this guard. **Clocked time** cannot be corrected in the product.

## Controls (`test/evidence/BILLED-CHARGE-1.expected-red.json`)
Each run red for its declared reason and restored on the final code (e72342602, the same tree as e1bf8ba74):
- `bc1-archived-billed-twice`: the archive let through; the customer is billed 300.00.
- `bc1-amount-changes-unseen`: the price left out of what is held; record 250.00, invoice 150.00.
- `bc1-write-does-not-wait-for-issue`: the write's row lock taken away; Issue and the change both succeed.
- `bc1-void-does-not-free`: released lines counted; the charge stays held after the void.
- `bc1-billed-stage-left`: the stage question, for a person's move and for an engine's.

All five were run a second time, in another sandbox, on e1bf8ba74: the same kills, each restored.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- **PostgreSQL, final code:** `billed-charge` 9 subtests, all passed (about six minutes alone, eleven beside three others); `billable-sources` 10/0, `docgen-bill` 21/0, `resource-allocation-part-2` 4/0, `merge-owed` 6/0, `priced-supply` 4/0 (tests passed/failed).
- **PostgreSQL, the corrected code, second sandbox:** 30 neighbouring files, 282 passed, 0 failed: `bill-stages`, `billable-sources`, `booked-stages-billing`, `builder-line-billing`, `cancel-effects`, `cancel-effects-lines`, `credit-invoice-lines`, `docgen-bill`, `docgen-raise`, `invoice-words`, `invoice-words-charges`, `merge-owed`, `merge-records`, `merge-taken`, `module-runtime`, `posted-freeze`, `rated-sources`, `ready-to-bill`, `ready-to-bill-refusals`, `record-invoiced`, `resource-allocation-writers`, `return-credit-edges`, `return-credit-money`, `starter-install`, `step-list`, `step-posting-approval`, `three-in-one-together`, `time-billing`, `time-billing-invoice-type`, `x30-approval-block`.
- **Unit:** the 29 files that name this code and `record-state-writers`: 414 passed, 3 failed for the stub view in `cancel-effects` (see Decisions), 21/0 after it was completed. On the final code: `billed-charge`, `cancel-effects`, `steps-that-stay`, `record-state-writers` 42/0.
- **Unit, second sandbox, the corrected code:** the 53 files that name this code or its neighbours, 833 passed, 0 failed.
- **Architecture:** `block-pairs`, `repository-hygiene`, `expected-red-live-target` pass, but for the known `matrix lock ...` case that needs a real docker.
- Clean: typecheck and the production build's configuration, eslint and prettier on touched files, `regen-shared --check`, `check:boundaries`, `check:app-release`, `check:demo-release`, expected-red `validate` (6273 entries).

## Not verified
Full CI, `check:schema`, `check:reachability` and `check:language-coverage` (both need a whole CI run's evidence), the browser specs, a changed customer link, tax code, calculated price or pair of times on PostgreSQL (what is compared is unit-tested), the sentence clicked on a page (its mapping is unit-tested), a real stock document that Collect bills (its stage check is unit-tested), an import and a workflow run end to end (both enter by the same gateway).

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH; node --import tsx --test test/postgres/billed-charge.test.ts` (about six minutes).
2. In the app: approve a charge, collect it on a draft invoice, change its rate and collect again: the draft follows. Issue it. Now change the rate, or archive the charge: it is refused and names the invoice. Write a note: it is saved.
3. Void the invoice: the charge can be changed, and the next invoice collects it once.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BILLED-CHARGE-1", "base": "088454c48549dfc1430d2dbb2cf1700dbc8aaee7", "head": "e7234260213b47592a270086d1be69d20cecf36e", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/plain-refusals.ts", "docs/execution/packets/BILLED-CHARGE-1.md", "package.json", "packages/canonical-model/src/document-generation.ts", "packages/postgres-provider/src/docgen-invoiced-guard.ts", "packages/postgres-provider/src/linked-step-runner.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/record-state-move.ts", "packages/runtime/src/opened-record-run.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BILLED-CHARGE-1.expected-red.json", "test/helpers/billed-charge-fixture.ts", "test/helpers/reachability-producers.ts", "test/postgres/billed-charge.test.ts", "test/unit/billed-charge.test.ts", "test/unit/cancel-effects.test.ts", "test/unit/steps-that-stay.test.ts"], "symbols": []}
```
