# HOURS-TO-BILL-1 — The time people clocked on a record becomes lines on the customer's invoice, at a selling rate, once

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/HOURS-TO-BILL-1` from `packet/BATCH-253`, with `claude/older-controls-254`, `packet/THREE-IN-ONE-1` daac0dec8 and `packet/REPAIR-EDGES-1` 3e4c1a27d merged. Money: Critical. No migration, permission kind, role, grant, dependency or limit changed. One surface reader rung (145, provisional).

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
1. An hour is billed once until its invoice is voided, whichever button billed it, also with two presses at once.
2. The selling rate is a number on a record. A pay rate is no field, so no form, drafter or typed change can name one; the press does not read one. A person without a selling rate is refused by name.
3. With approved time chosen: the record must be in one of those states and the entry must have ended before it got there. Time clocked later is left out and said. If the change history does not show when, nothing is approved.
4. Rounding is applied once, to each entry; the amount once, half to even, per line. 1 h 5 min at 80.00 is 86.67 exactly and 100.00 by quarter hours.
5. An invoiced entry that changed or is gone is named at the next press with both durations, and never billed again by itself.
6. Whoever presses must hold the existing right to see that record's time; otherwise nothing is billed or told. Notes kept with the receipt name days, never people.

## Proof on the three-in-one journey
`three-in-one-repair` no longer types the labour charge: the technician clocks, the owner presses Bill lines and Bill time, one invoice of CAD 165.00 (45 and 120) is issued and paid, the job shows it as invoiced, and 36.00 (the pay rate) is not on it. Row R3 of THREE-IN-ONE-1's table now says so. The configuration gained "Billing rates" (29 own types, was 28).

## Controls (`test/evidence/HOURS-TO-BILL-1.expected-red.json`)
`htb-hours-billed-twice`, `htb-pay-rate-sold`, `htb-unapproved-billed`, `htb-rounded-twice`, `htb-correction-unnamed`, `htb-other-company-rate`, `htb-time-without-the-right`. All seven run red for the declared reason and restored here, on the final test file, in two worktrees.
Re-pointed, same claim: `docgen2-line-revision-unfenced` (X5-DOCGEN-2), because the revision check it breaks moved to its own line. Run red and restored too.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- **PostgreSQL, files touched:** `time-billing` 8/8 (new, 2 min), `three-in-one-repair` 1/1 (about 205 s, database 115 MB), both on the final code.
- **PostgreSQL, neighbours** (before the last commit, which moved the form, registered the rate's links and pinned a guard): `docgen-bill` 20/20, `billable-sources` 10/10, `rated-sources` 10/10, `record-invoiced` 1/1, `three-in-one-together`, `-fleet`, `-rental` and `-distribution` 1/1 each.
- **Unit, compiler, integration:** the 100 files that name this code: 1760 of 1763 passed, 1 skipped, 2 failed. The two (a parity row that picked the wrong record, and the guard on readers of change documents) were corrected and pass, with 151/151 in the 8 files rerun. `time-billing` 5/5 (new).
- **Architecture**, 34 files without the lock files: 369 of 373. The four reds are the known `matrix ...` cases that need a real docker.
- `tsc` 0 errors; declaration build; eslint and prettier on touched files; language coverage; boundaries; `regen-shared --check`; expected-red `validate` OK (5105 entries).

## Not verified
- Full CI, `check:schema`, the lock-observability files, the browser spec suites, and PostgreSQL files not named above.
- The Customize form was rendered and submitted in unit tests, not clicked in a browser. A taxed invoice, and one with a posting role per line, are checked in the binder only, and so is a rate row matched on the customer.
- More than 40 entries on one line (split into several lines) and more than 200 lines a press (refused) have no PostgreSQL case.

## Listed, not built
- **Correcting a time entry** does not exist in the product. The slice that adds it must make issuing an invoice compare the entries a drafted line billed (kept in its `sources`). `time-billing.test.ts` fails on the day a correction becomes possible, and says this.
- The signed-in staff Customize does not offer this form yet, as for Collect; the full Customize screen does.
- Notes of a press that also drafted lines are shown once PRICED-SUPPLY-1's page part joins; a press with nothing to draft shows them now.
- One rate row for "everybody else", rates by kind of work or from a date, and paid breaks.
- Approving single entries. Time sheets kept as records have it through Collect.

## Decisions
- One button bills time per record type, and a type that Collect bills cannot also bill its time: an hour has one way to be billed.
- The rate is read at each press and frozen by issuing, as in Collect.
- A billed line does not hold the record still: a job may be renamed or closed while its invoice is open. Its customer, currency and company are compared at issue. The core accepts a source without a revision for this (`open-item-capability-executor.ts`, three lines).
- Edits in files of other topics, all small: `docgen-bill.ts` (joins the draft of the record's time), `docgen-invoiced-guard.ts`, `reader-rungs.ts`, two test files' type checks (the same lines BILL-TAKEN-1 changes).
- The press reads one value of the record's change history, the new state of its own lifecycle field, to know when time was approved. `g16-linked-reads-s2` lists every such reader; mine is added there with its exact query pinned, as AGEING-STATEMENTS-1 did.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/time-billing.test.ts` (two minutes), then `test/postgres/three-in-one-repair.test.ts` (four).
2. In Customize, give a record type time entries, a customer and an invoice, and build "Billing rates" (Rate, Person). Choose *Bill clocked time*, the rate for the person, quarter hours, one line per entry. Approve and publish.
3. Add a rate for yourself. Clock in and out on a record, press *Bill time*, confirm: the draft invoice says who, how long, the rate and the day. Press again: "No new time to bill". Issue it, then void it: the time can be billed again.
4. Tick a state under *Bill only approved time*: before the record is in that state the button says which state it waits for.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "HOURS-TO-BILL-1", "base": "e1395cabbba899a1e05787e9b43b7f9718e02761", "head": "b48d87ae7abc9ebba39bcb3751e0afeb76bef818", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/customize-screen.ts", "apps/web/src/customize-time-billing-form.ts", "docs/execution/packets/THREE-IN-ONE-1.md", "package.json", "packages/canonical-model/src/document-generation-schema.ts", "packages/canonical-model/src/document-generation.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/link-set-dependents.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/time-billing.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/document-generation.ts", "packages/customization/src/document-generation-draft.ts", "packages/customization/src/document-generation.ts", "packages/customization/src/index.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/customization/src/time-billing-draft.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/docgen-bill.ts", "packages/postgres-provider/src/docgen-capability-executor.ts", "packages/postgres-provider/src/docgen-invoiced-guard.ts", "packages/postgres-provider/src/docgen-open-drafts.ts", "packages/postgres-provider/src/docgen-time.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/record-invoiced-read.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/HOURS-TO-BILL-1.expected-red.json", "test/evidence/X5-DOCGEN-2.expected-red.json", "test/fixtures/g2/language-conformance/decisions/HOURS-TO-BILL-1.json", "test/helpers/reachability-producers.ts", "test/helpers/staff-fulfilled-sale.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/time-billing-fixture.ts", "test/postgres/three-in-one-repair.test.ts", "test/postgres/time-billing.test.ts", "test/unit/ai-builder-parity.test.ts", "test/unit/customization.test.ts", "test/unit/g16-linked-reads-s2.test.ts", "test/unit/three-in-one-setup.test.ts", "test/unit/time-billing.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/docgen-time.ts", "name": "executeBillTime"}, {"path": "packages/postgres-provider/src/docgen-open-drafts.ts", "name": "openDraftsOf"}, {"path": "packages/canonical-model/src/time-billing.ts", "name": "billedSeconds"}, {"path": "packages/customization/src/time-billing-draft.ts", "name": "draftTimeBilling"}]}
```
