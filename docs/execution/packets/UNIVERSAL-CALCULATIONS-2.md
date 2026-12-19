# UNIVERSAL-CALCULATIONS-2 — the one formula language reaches linked records, totals and posted documents

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch `packet/UNIVERSAL-CALCULATIONS-2` from the fixed `packet/UNIVERSAL-CALCULATIONS-1` tip `ce22694b7`. No migration, no permission or grant change. Critical path touched: `release-verification-service.ts` (one witness reads a revision; revision 1 kept when the type has no get) — a read is owed.
CI tier: pending full

## What exists after this round

- (a) A stored formula reads a number of a linked record (`[Client].[Discount percent]`), keyed by link and field (`pathOperandKey`), rung 128.
- (b) Totals inside formulas (`sum([Lines].[X])`, `count`, `lowest`, `highest`): a derived total computed on read, OR (ruling 3) a stored field.
- Ruling 3: a stored formula over a total of the record's OWN lines. Current after every committed write: each draft save re-reads it; every line create/edit/archive/restore/move refreshes it in the same transaction through the header's edit action and checks; a header save that re-derives its lines re-reads it after them (fix round 3). Once posted/issued its totals are not re-read, so the value is kept as posted. Every other shape is refused at bind by name (below).
- (d) `MODULE_POSTED_AMOUNT_FROZEN` for any write that would recalculate a stored formula of a posted document, an issued open item, or a line of either (rules read inside `deriveStoredDecimals`).

## Not built (follow-ups)

- Ruling 1 slice (c) — formulas as a default value, a condition (visibility, required, move guard) and a price/billing input (orchestrator ruling 3 of fix round 3: stays unbuilt, its own lane).
- Ruling 3 "frozen at issue" on PostgreSQL: unreachable today (G13 refuses any total over open-item lines; the only document posting is the first-party journal, no fields). Owed the day either opens.

## Orchestrator rulings of fix round 3 (recorded as taken)

1. A stored total is never stale after a committed write: 1a refreshed at runtime (the header re-derive), 1b/1c/1d refused at compile time with a plain sentence; each failing case written first and run red at `a2fb4b2e8` (unit 1b/1c/1d/2b: 4 red; PostgreSQL 1a: 41.74 kept instead of 37.10; 2a: 19.24 kept instead of 22.50). 2. Both line lookups scoped by company (and the third). 3. (c) stays unbuilt (above).

## Review items (re-review of a2fb4b2e8) -> what changed

- 1a header edit re-deriving lines -> RUNTIME REFRESH: after `rederiveHeaderLines` returns changes, `refreshOwnTotals` re-reads the header's totals and recomputes its stored formulas through the same `refreshStoredTotals` a line write uses (header held, prior revision read under lock, header update's checks); the changes merge into the header's change document (`mergeFieldChanges`: old state kept, new state replaced) and the read-back is re-read, so it is the committed row and revision. PostgreSQL case (client 10 % -> 20 %, contract save re-derives both lines, 41.74 -> 37.10 half even, read-back revision equals stored). Control `stored-total-refreshed-by-header-rederive`. A move carrying a patch takes the same path: its refresh runs the header's EDIT checks in the new state, so a move whose new state the edit checks refuse is refused by that refusal (loud, a decision).
- 1b progress floor edit -> REFUSED at bind: "A stored value cannot read a total of lines a progress measure counts". Unit case; control `stored-total-not-over-progress-source`.
- 1c header value chained from a total, read by a line -> REFUSED transitively (any header derived value whose chain reaches a stored total). Unit case; control `line-never-reads-header-chained-from-total`; `line-never-reads-total-formula-of-header` re-pointed at the transitive set (kills both cases).
- 1d (checked as asked) nested stored total (project -> contract -> lines) -> REFUSED: a stored total over a line value whose chain reads a total of the line's own lines. Customize refuses a line table on a line table, so the case is a package-stated shape (unit case on a raw package, bound at the tip); control `stored-total-not-over-nested-total`.
- 2a unscoped line lookups -> `refreshHeaderTotals`, `documentIsPosted` and `readHeaderOperands` carry `editCompanyClause(..., input.editCompany)`. PostgreSQL case (another company's archived line with the same record id stored first; the own line's edit refreshes its own header: 22.50, never 19.24). Control `stored-total-line-read-in-company`. `documentIsPosted` and `readHeaderOperands` are fixed by reading (same clause); no PostgreSQL proof of their colliding case (the package has no posted rule; a line edit not changing the header read keeps its prior operand).
- 2b no edit action -> REFUSED: "A record whose stored value reads a total of its lines needs an edit action". Unit case; control `stored-total-needs-edit-action`.
- 2c header refusal answers a line write -> kept, loud, a decision: a line write (or a header move with patch, above) whose header refresh fails the header's edit checks is refused by that refusal.
- 3 `#currentRevision` -> no by-id get: revision 1 as before (a moved revision would answer a conflict, never the demanded restriction, so the release fails loudly, never verifies).
- 3 docstring -> `refreshHeaderTotals` now says a posted header's totals are not re-read and the value is kept as posted (no FROZEN claim).
- 3 PostgreSQL ruling-3 case -> restore added; the edit asserts the exact 41.74; restore -> 41.74.
- 3 four deny-by-default arms -> one unit case and one control each: `stored-total-refuses-server-lines`, `-line-fill-lines`, `-generation-lines`, `-record-template-lines` (built on the normalized package; the server case removes the line's header read so G16's own refusal does not answer first).
- 3 second absence-default site (`totalRoutedTwice`) -> no genuine control possible: a derived total's term (`numberTerm`) has no path, so `fieldsReadByManyRoutes` is always empty there; kept as defense, said here.
- 3 per-line generation targets -> traced: a generation target can never be a line type (`document-generation.ts` refuses `isLine`); per-line raises one target header per source line, whose lines the arm catches by `lines.toRelationId`; source lines are only read.
- 3 record -> line 3 is exactly the required text; the record-claim head is the last code commit; the record commit on top of it is docs-only.
- Changed tests: the ruling-3 PostgreSQL case gains restore and an exact value (stronger); nothing weakened.

## Controls — `test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json`

New this round (10): `stored-total-refreshed-by-header-rederive`, `stored-total-line-read-in-company`, `stored-total-not-over-progress-source`, `line-never-reads-header-chained-from-total`, `stored-total-not-over-nested-total`, `stored-total-needs-edit-action`, `stored-total-refuses-{server,line-fill,generation,record-template}-lines`; re-pointed: `line-never-reads-total-formula-of-header`. All 30 entries of the manifest run red in lane this round (`expected-red run`: every one MUTATION_RED, restored); measured and declared along the way: `issued-document-counts-as-posted` and `open-item-rule-reads-compiled-item` also kill the round-2 line-create case (undeclared before, never run), and `runtime-link-read-keyed-by-link`, `one-linked-snapshot-per-save`, `stored-total-refreshed-by-line-write`, `stored-total-reread-every-draft-save` also kill the new 1a/2a cases. G16 entries were not re-run: no G16 original changed and the new refresh runs only for a header with a stored total (none in G16 fixtures). `expected-red validate`: 3921 live.

## Gates (lane)

Typecheck clean; eslint and prettier clean on every touched file; `regen-shared --check` current; `expected-red validate` 3921 live. Unit (20 files: universal-calculations-2/-1, g16-linked-reads-s2, line-totals, derived-chains, derived-value-member, filtered-aggregates(+member), rollups-nested, link-set-dependents/-later, customization-ai-draft(+gates,+slice2), customization-upgrade, reader-rung-registry, open-item-issue-apply, open-item-customize, progress-binder, progress-chain): 380/387; the 7 red are compiler cases that `git show` a historical commit absent from this shallow clone (`7900ebd04`), environment only, unrelated to this diff. PostgreSQL (5 files: universal-calculations-2, -2-posted, universal-calculations, g16-linked-reads-s2, derived-chains): 42/42. Not run: release-verification PostgreSQL suites (the probe change restores the pre-round-2 revision 1 for a type without a get), full CI (rides the batch).

## Test it yourself

```
node --import tsx --test test/unit/universal-calculations-2.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/universal-calculations-2.test.ts test/postgres/universal-calculations-2-posted.test.ts
```

In Customize, on a contract with lines, fill a money field with `round(sum([Lines].[Rental net]) / 8, 2, half_even)`: add, edit, archive and restore lines, or change the client's discount and save the contract, and watch it follow (41.74 -> 37.10). Issue a fee note whose "Labour" is `[Hours] * [Hour rate]`, then edit Hours: refused.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UNIVERSAL-CALCULATIONS-2","base":"ce22694b79abd5abf10eac624a874cf478b5e1e6","head":"69dc6a40682c1611ab32a621f6d82d06a8e2fc3e","changedPaths":["apps/web/src/customize-formula.ts","docs/execution/packets/UNIVERSAL-CALCULATIONS-2.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/header-reads.ts","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/posted-amounts.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/ai-draft.ts","packages/customization/src/derived-value.ts","packages/customization/src/formula-text.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/validation-draft.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/release-verification-service.ts","test/architecture/repository-hygiene.test.ts","test/evidence/G16-LINKED-READS-S2.expected-red.json","test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json","test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json","test/helpers/posted-amounts-fixture.ts","test/helpers/reachability-producers.ts","test/helpers/universal-calculations-2-fixture.ts","test/helpers/universal-calculations-fixture.ts","test/postgres/universal-calculations-2-posted.test.ts","test/postgres/universal-calculations-2.test.ts","test/unit/g16-linked-reads-s2.test.ts","test/unit/universal-calculations-2.test.ts","test/unit/universal-calculations.test.ts"],"symbols":[]}
```
