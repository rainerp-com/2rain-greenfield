# UNIVERSAL-CALCULATIONS-2 — the one formula language reaches linked records, totals and posted documents

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch `packet/UNIVERSAL-CALCULATIONS-2` from the fixed `packet/UNIVERSAL-CALCULATIONS-1` tip `ce22694b7`. No migration, no permission or grant change. Critical path touched: `release-verification-service.ts` (one witness reads a revision; revision 1 kept when the type has no get) — a read is owed.
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357

## What exists after this round

- (a) A stored formula reads a number of a linked record (`[Client].[Discount percent]`), keyed by link and field (`pathOperandKey`), rung 128.
- (b) Totals inside formulas (`sum([Lines].[X])`, `count`, `lowest`, `highest`): a derived total computed on read, OR (ruling 3) a stored field.
- Ruling 3: a stored formula over a total of the record's OWN lines is current after every committed write (each draft save; every line create/edit/archive/restore/move; a header save that re-derives its lines). A line write refreshes the header's TOTALS only (fix round 4); the header's linked values move only with a header save, which re-derives every line reading them. Once posted/issued its totals are not re-read. Every other shape is refused at bind by name.
- (d) `MODULE_POSTED_AMOUNT_FROZEN` for any write that would recalculate a stored formula of a posted document, an issued open item, or a line of either.

## Not built (follow-ups)

- Slice (c) (default value, condition, price/billing input): unbuilt by orchestrator ruling 3 of fix round 3, its own lane. "Frozen at issue" for a stored total on PostgreSQL: unreachable today (G13; no posting with fields).
- C1: the 1b refusal names only the progress measure's `sourceLineType`, not its parent type's archive floor (project -> orders -> order lines). Package-stated shape only (Customize refuses a line table on a line table); owed.
- C2: a move's own guard and validations judge the header as first written, before its lines are re-derived and the total refreshed; the refresh then runs the EDIT checks, not the move guard again. Not traced to a reachable wrong outcome; owed a case if a move guard ever reads a stored total formula.
- C3 residue: no PostgreSQL case for a move carrying a patch on the 1a path (claimed by reading).
- Found this round, owed: a stored formula reading BOTH a total of its lines and a link directly (`sum(...) * [Client].[X]`) is recomputed on a line write with the link as it is now (header only; no line can read it, 1c), so until the next header save it may hold a newer linked value than the header's other linked fields. Lines are never affected; the next header save re-reads all together.

## Orchestrator ruling of fix round 4 (owner delegated; recorded as taken)

A line write refreshes the header's stored TOTALS only. Linked values on the header (a client's discount read through a link) are re-read only when the header itself is saved, and that save re-derives every line that reads them, so one record never holds lines priced from two different linked values. Scope: one fix plus its case and control; the two missing company-lookup controls if cheap; nothing else.

## Review items (re-review of 4eadfb056) -> what changed

- A (MEDIUM, a line write re-snapshots linked values) -> failing PostgreSQL case written FIRST and run red at 4eadfb056 (`Linked discount` 20, expected 10). Fix (the reviewer's first option): `deriveStoredDecimals` takes `totalsOnly`; `refreshStoredTotals` (both callers: line writes and the 1a header refresh) passes it, so reference-link reads are not marked changed; only formulas over a total are recomputed. Also removes the 1a path's second client read. Case: client 10 -> 20, a line edit and a line create keep `Linked discount` 10, nets 180/180/153.94 at 10 %, `Lines eighth` 64.24; the contract save then moves all to 20 % together (160/160/136.84, 57.10 half even). Control `stored-total-refresh-reads-totals-only`. `one-linked-snapshot-per-save` re-pointed at the changed line (same mutation, `false &&`).
- B -> nothing to change (verified fixed).
- C1, C2 -> recorded above (owed). C5 -> still owed (above).
- C3 -> PostgreSQL colliding-id cases: the 2a case now also saves its contract after the client moves to 20 %, so the line is re-derived through `readHeaderOperands` (160, never the other company's 50 % header); a new posted case issues a note whose line id also names another company's archived DRAFT line, then edits the line: FROZEN. Controls `header-read-line-row-in-company`, `posted-lookup-line-row-in-company`. Move-with-patch case: not added (above).
- C4 -> `stored-total-needs-edit-action` now mutates the condition (`false &&`), kills the same case.
- Commits: five, not one or two (the extra three are measured kill declarations and assert messages; no rebase allowed).

## Fix round 3 (re-review of a2fb4b2e8), in short

1a runtime refresh after a header re-derive (`refreshOwnTotals`); 1b/1c/1d/2b refused at bind by name; 2a all three line lookups carry `editCompanyClause`; 2c loud by decision; `#currentRevision` falls back to revision 1; four deny-by-default arms each with a case and control. Details: this file's history at 4eadfb056.

## Controls — `test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json`

New this round (3): `stored-total-refresh-reads-totals-only`, `header-read-line-row-in-company`, `posted-lookup-line-row-in-company`; changed: `one-linked-snapshot-per-save` (re-pointed), `stored-total-needs-edit-action` (honest mutation). Measured and declared: eight older controls also kill the new cases. `expected-red run` on the whole manifest: 33/33 MUTATION_RED, restored. `expected-red validate`: 3924 live. G16 `parent-relation-only-header-branch` (unit files only, untouched): its baseline is not green in this shallow clone (the `git show 7900ebd04` case), not re-run.

## Gates (lane)

Typecheck clean; eslint and prettier clean on touched files; `regen-shared --check` current. PostgreSQL (5 files: universal-calculations-2, -2-posted, universal-calculations, g16-linked-reads-s2, derived-chains): 44/44. Unit (19 files): 373/380; the 7 red are compiler cases that `git show` commit `7900ebd04`, absent from this shallow clone (environment only, same as last round). Not run: full CI (GitHub Actions unavailable; rides the orchestrator batch).

## Test it yourself

```
node --import tsx --test test/unit/universal-calculations-2.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/universal-calculations-2.test.ts test/postgres/universal-calculations-2-posted.test.ts
```

In Customize, on a contract with lines, fill a money field with `round(sum([Lines].[Rental net]) / 8, 2, half_even)`. Change the client's discount from 10 % to 20 %, then edit or add a line without saving the contract: the contract still shows 10 % and every line is priced at 10 %. Save the contract: all lines move to 20 % together and the total follows.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UNIVERSAL-CALCULATIONS-2","base":"ce22694b79abd5abf10eac624a874cf478b5e1e6","head":"08625a0430aa5bda922ffb83e56bdbbb5a4affc6","changedPaths":["apps/web/src/customize-formula.ts","docs/execution/packets/UNIVERSAL-CALCULATIONS-2.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/header-reads.ts","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/posted-amounts.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/ai-draft.ts","packages/customization/src/derived-value.ts","packages/customization/src/formula-text.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/validation-draft.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/release-verification-service.ts","test/architecture/repository-hygiene.test.ts","test/evidence/G16-LINKED-READS-S2.expected-red.json","test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json","test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json","test/helpers/posted-amounts-fixture.ts","test/helpers/reachability-producers.ts","test/helpers/universal-calculations-2-fixture.ts","test/helpers/universal-calculations-fixture.ts","test/postgres/universal-calculations-2-posted.test.ts","test/postgres/universal-calculations-2.test.ts","test/unit/g16-linked-reads-s2.test.ts","test/unit/universal-calculations-2.test.ts","test/unit/universal-calculations.test.ts"],"symbols":[]}
```
