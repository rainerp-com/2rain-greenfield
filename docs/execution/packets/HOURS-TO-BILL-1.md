# HOURS-TO-BILL-1 — The time people clocked on a record becomes lines on the customer's invoice, at a selling rate, once

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51199509367
Branch `packet/HOURS-TO-BILL-1` from `packet/BATCH-253`, with `claude/older-controls-254`, `packet/THREE-IN-ONE-1` daac0dec8, `packet/REPAIR-EDGES-1` 3e4c1a27d and `packet/PRICED-SUPPLY-1` 9c40a591b (round 3 done) merged. Review round 1 (dfc735e1a, REVISE) is answered below. Money: Critical. No migration, permission kind, role, grant, dependency or limit changed. One surface reader rung (150, BATCH-255).

## Start: what exists, what was missing, the slice
- **Collect** (`docgen-collect.ts`) already bills owner-built records with an approval state, by hours between two of their own times, at a rate from a record, a link or a rate table. A company that keeps time sheets as records needs nothing new.
- **Clocked time** (Clock in, Clock out; `platform.time_entry_*`) is no owner-built record, so Collect cannot read it (BILLABLE-SOURCES-1 filed that). **Rate plans** price booked time and meter readings, not people's hours. **Pay rates** (LABOUR-COST-2) are costs, given by name only.
- **Bill** (`docgen-bill.ts`) is the one press on a record that drafts its invoice, but it bills typed line amounts only.
- **Slice:** the existing Bill button gets a second kind of line, `time`, beside `relation` (the shape BILL-TAKEN-1 uses for `taken`). It reuses Collect's rate-table lookup and cent rounding and the invoice core's once-only rows. No new change kind and no third pricing engine.
- **Follow-ups:** end of this record.

## What was built
1. **Customize, "Bill clocked time"** (one form per record type with time entries; the AI drafter has the same choices and gives the same bytes): the selling rate per hour (a number of the record, an owner-added number of a record it links to, or a rate table's only row, or its row for the person, the customer or both); rounding "exactly as clocked" or "each time entry up to the next quarter of an hour"; one line per entry, per person, or one for all without names; optionally the states in which time counts as approved.
2. **The press** (`docgen-time.ts`): every ended entry not yet invoiced, on the customer's draft. It goes onto the draft the record's own "Bill lines" already opened, and the other way round. Press again after more time or a new rate: the draft line is replaced, not added to.
3. **The line** reads "Terry Tech, 15 min at CAD 480.00 an hour, 22 Dec 2026", or without the name.
4. **"Invoiced from this record"** (REPAIR-EDGES-1) counts these lines on the job. **Join note:** the stored key is `["$time", type, block, record, [entries]]`, the record fourth as in every bill, and the stored source names the record itself. `record-invoiced-read.ts` needed no change; only a comment there.

## Claims
1. An hour is billed once until its invoice is voided, whichever button and invoice type billed it, also with two presses at once. Only an issued, not voided line counts as billed; hours on a live draft of another invoice type stay there and that draft is named; hours of a removed draft are free again.
2. The selling rate is a number on a record. A pay rate is no field, so no form, drafter or typed change can name one; the press does not read one. A person without a selling rate is refused by name.
3. With approved time chosen: the record must be in one of those states and the entry must have ended before it got there. Time clocked later is left out, and the page after the press says so. If the change history does not show when, nothing is approved and the sentence says that. Approval withdrawn after drafting: the invoice cannot be issued, the next press takes the line off, a new approval bills it again.
4. Rounding is applied once, to each entry; the amount once, half to even, per line. 1 h 5 min at 80.00 is 86.67 exactly and 100.00 by quarter hours.
5. An invoiced entry that changed or is gone is named at the next press with both durations, and never billed again by itself.
6. Whoever presses must hold the existing right to see that record's time; otherwise nothing is billed or told, and a stored note is shown to them without days or durations. Notes kept with the receipt never name people.

## Review round 1: what it found, what changed
- **B1, right.** The press looked for its drafted lines only in the invoice type it bills now and took any other for billed. It now asks every invoice type, as Collect does. A removed line or draft there: its row is released, its line goes too, and the hours are drafted here, with a note. A live draft there: named by its kind, total and number (a draft has none yet, and the sentence says so), with the way out. A line that no invoice type of the release holds is not released on a guess; the refusal says so. Red first on the old press: it did not name the live draft; the control shows it losing the hours of the removed one.
- **Notes** are `PressSentence` objects. `about` may now also name a read with a right of its own (`press-notes.ts`, one line), here the record's time entries. A refusal names up to five people without a rate in one sentence, then counts the rest.
- **The form** says when the rate is read and fixed, that a new rate also applies to older hours, and that a plain number is in the record's currency. The approver's text adds that the press reads the rate without checking the person's right to open that record. The binder refuses a drafted line that may wait in a state its time is not approved in.
- Clocked time stays refused on line types with an agreed price (merge with PRICED-SUPPLY-1).

## Proof on the three-in-one journey
Two files, each with its own copy of the company. `three-in-one-repair`: parts at cost, taken by the technician, stock and books. `three-in-one-repair-billed`: the technician clocks, the job shows that cost at the pay rate, the owner presses Bill lines and Bill time, one invoice of CAD 165.00 (45 and 120) is issued and paid, the job shows it as invoiced, 36.00 (the pay rate) is not on it, and the technician cannot open it. What one company no longer shows here in one go: stock and revenue in one trial balance (`three-in-one-together` does), and the margin after parts and labour together (`labour-cost-routes` does, as a unit test). Row R3 of THREE-IN-ONE-1's table says the time is billed. "Billing rates" makes 29 own types.

## Controls (`test/evidence/HOURS-TO-BILL-1.expected-red.json`)
`htb-hours-billed-twice`, `htb-pay-rate-sold`, `htb-unapproved-billed` (its test has a new name), `htb-rounded-twice`, `htb-correction-unnamed`, `htb-other-company-rate`, `htb-time-without-the-right`; new: `htb-other-type-lost`, `htb-approval-withdrawn-issued`.
Re-pointed, same claim: `docgen2-line-revision-unfenced` (X5-DOCGEN-2) and `tio-technician-sees-invoices` (THREE-IN-ONE-1, now on the billed journey).
Run red for the declared reason and restored here in this round: the two new ones, `htb-unapproved-billed` and `tio-technician-sees-invoices`. The others were run red in round 1; their text is unchanged and `validate` finds each once.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- **PostgreSQL, files touched** (final code): `time-billing` 10/10 (about 3 min), `time-billing-invoice-type` 1/1 (new, 213 s alone), `three-in-one-repair` 1/1 (191 s alone), `three-in-one-repair-billed` 1/1 (new, 170 s alone).
- **PostgreSQL, neighbours:** `docgen-bill` 21/21 and `priced-supply` 4/4 (final merge); `billable-sources` 10/10, `rated-sources` 10/10, `record-invoiced` 1/1, `three-in-one-together` 1/1; `time-clock` 30/30, `time-totals` 14/14, `labour-cost` 10/10 (their shared harness now starts its container on first use).
- **Unit, integration, architecture:** the 95 files that name this code, 1679 of 1680. The red one is the known `matrix lock ...` case that needs a real docker.
- `tsc` 0 errors; eslint and prettier on touched files; boundaries; `regen-shared --check`; expected-red `validate` OK (5128 entries). The language ledger's own unit tests 33/33 with the rung registry; its full check needs the receipts of a full run and was not repeated.

## Not verified
- Full CI, `check:schema`, the lock-observability files, the browser spec suites, and PostgreSQL files not named above.
- The Customize form was rendered and submitted in unit tests, not clicked in a browser. A taxed invoice, and one with a posting role per line, are checked in the binder only, and so is a rate row matched on the customer.
- More than 40 entries on one line, more than 200 lines a press, and a drafted line no invoice type holds have no PostgreSQL case.

## Listed, not built
- **Correcting a time entry** does not exist in the product. The slice that adds it must make issuing an invoice compare the entries a drafted line billed (kept in its `sources`). `time-billing.test.ts` fails on the day a correction becomes possible, and says this.
- The signed-in staff Customize does not offer this form yet, as for Collect; the full Customize screen does.
- **BILL-TAKEN-1 is not joined yet.** Each press must find the other's draft: `openDraftsOf` asked for `['$taken', type]` by the time press, and for `['$time', type]` by the taken press; otherwise one job gets two invoices.
- "Bill lines" warns about older records that may have been billed another way; the time button only says to use one of the two.
- "Add an invoice to lines you already have" is no longer offered once a type has a time button; Bill lines has its own form.
- A published button's rate, rounding and detail cannot be changed; roll it back and publish it again.
- Entries that come to 0.00 are named at every press.
- One rate row for "everybody else", rates by kind of work or from a date, and paid breaks.
- Approving single entries. Time sheets kept as records have it through Collect.

## Decisions
- One button bills time per record type, and a type that Collect bills cannot also bill its time: an hour has one way to be billed.
- The rate is read at each press and frozen by issuing, as in Collect.
- In the three-in-one journey the job is closed before anything is billed; closing a paid job is no longer clicked.
- A billed line does not hold the record still: a job may be renamed or closed while its invoice is open. Its customer, currency and company are compared at issue. The core accepts a source without a revision for this (`open-item-capability-executor.ts`, three lines).
- Edits in files of other topics, all small: `docgen-bill.ts` (joins the draft of the record's time), `docgen-invoiced-guard.ts`, `reader-rungs.ts`, two test files' type checks (the same lines BILL-TAKEN-1 changes).
- The press reads one value of the record's change history, the new state of its own lifecycle field, to know when time was approved. `g16-linked-reads-s2` lists every such reader; mine is added there with its exact query pinned, as AGEING-STATEMENTS-1 did.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/time-billing.test.ts` (three minutes), then `time-billing-invoice-type` (five) and `three-in-one-repair-billed` (three).
2. In Customize, give a record type time entries, a customer and an invoice, and build "Billing rates" (Rate, Person). Choose *Bill clocked time*, the rate for the person, quarter hours, one line per entry. Approve and publish.
3. Add a rate for yourself. Clock in and out on a record, press *Bill time*, confirm: the draft invoice says who, how long, the rate and the day. Press again: "No new time to bill". Issue it, then void it: the time can be billed again.
4. Tick a state under *Bill only approved time*: before the record is in that state the button says which state it waits for. Clock again after it got there and press: the page bills the earlier time and says one entry is not approved.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "HOURS-TO-BILL-1", "base": "e1395cabbba899a1e05787e9b43b7f9718e02761", "head": "ae8b5cef2a26112796fca59d96412625c93e79bb", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/customize-time-billing-form.ts", "apps/web/src/plain-refusals.ts", "apps/web/src/press-notes.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "docs/design-notes/X5-DOCGEN.md", "docs/execution/packets/PRICED-SUPPLY-1.md", "docs/execution/packets/THREE-IN-ONE-1.md", "package.json", "packages/canonical-model/src/document-generation-schema.ts", "packages/canonical-model/src/document-generation.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/link-set-dependents.ts", "packages/canonical-model/src/priced-supply.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/time-billing.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/document-generation.ts", "packages/customization/src/document-generation-draft.ts", "packages/customization/src/document-generation.ts", "packages/customization/src/index.ts", "packages/customization/src/priced-bill-copies.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/customization/src/time-billing-draft.ts", "packages/customization/src/upgrade-replay.ts", "packages/operations-agent/src/session.ts", "packages/postgres-provider/src/docgen-bill.ts", "packages/postgres-provider/src/docgen-capability-executor.ts", "packages/postgres-provider/src/docgen-collect.ts", "packages/postgres-provider/src/docgen-invoiced-guard.ts", "packages/postgres-provider/src/docgen-open-drafts.ts", "packages/postgres-provider/src/docgen-time.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/record-invoiced-read.ts", "packages/runtime/src/press-notes.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/HOURS-TO-BILL-1.expected-red.json", "test/evidence/PRICED-SUPPLY-1.expected-red.json", "test/evidence/THREE-IN-ONE-1.expected-red.json", "test/evidence/X5-DOCGEN-2.expected-red.json", "test/fixtures/g2/language-conformance/decisions/HOURS-TO-BILL-1.json", "test/helpers/priced-supply-fixture.ts", "test/helpers/reachability-producers.ts", "test/helpers/staff-fulfilled-sale.ts", "test/helpers/three-in-one-repair.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/time-billing-fixture.ts", "test/helpers/time-billing-world.ts", "test/helpers/time-clock-world.ts", "test/integration/surface-data-binding.test.ts", "test/postgres/billable-sources.test.ts", "test/postgres/docgen-bill.test.ts", "test/postgres/priced-supply.test.ts", "test/postgres/three-in-one-repair-billed.test.ts", "test/postgres/three-in-one-repair.test.ts", "test/postgres/time-billing-invoice-type.test.ts", "test/postgres/time-billing.test.ts", "test/unit/ai-builder-parity.test.ts", "test/unit/customization.test.ts", "test/unit/g16-linked-reads-s2.test.ts", "test/unit/priced-supply.test.ts", "test/unit/task-refusal-certainty.test.ts", "test/unit/three-in-one-setup.test.ts", "test/unit/time-billing.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/docgen-time.ts", "name": "executeBillTime"}, {"path": "packages/postgres-provider/src/docgen-open-drafts.ts", "name": "openDraftsOf"}, {"path": "packages/canonical-model/src/time-billing.ts", "name": "billedSeconds"}, {"path": "packages/customization/src/time-billing-draft.ts", "name": "draftTimeBilling"}]}
```
