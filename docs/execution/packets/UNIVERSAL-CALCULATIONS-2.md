# UNIVERSAL-CALCULATIONS-2 — the one formula language reaches linked records, totals and posted documents

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch) — EXCEPT ruling 1 slice (c) (formulas as default values, conditions and price/billing inputs): NOT built, see "Not built"
Branch `packet/UNIVERSAL-CALCULATIONS-2` from the fixed `packet/UNIVERSAL-CALCULATIONS-1` tip `ce22694b7`. No migration, no permission or grant change. Critical path touched: `release-verification-service.ts` (one witness reads a revision instead of assuming 1) — a read is owed.
CI tier: pending full

## What exists after this round

- (a) A stored formula reads a number of a linked record (`[Client].[Discount percent]`), keyed by link and field (`pathOperandKey`), rung 128.
- (b) Totals inside formulas (`sum([Lines].[X])`, `count`, `lowest`, `highest`): a derived total computed on read, OR (ruling 3) a stored field.
- Ruling 3 (built): a stored formula over a total of the record's OWN lines. The compiled derived field carries `totals`; every draft save re-reads them in SQL, and every line create/edit/archive/restore/move refreshes the header's stored value in the same transaction through the header's own edit checks (its change rides on the line's change document). Once posted/issued the totals are never re-read; a changed value is refused `MODULE_POSTED_AMOUNT_FROZEN`. Deny by default: lines a server writer, line fill, record template or generation writes; a total with a date window; a total read through a link; a line reading such a header value.
- (d) `MODULE_POSTED_AMOUNT_FROZEN` for any write that would recalculate a stored formula of a posted document, an issued open item, or a line of either; the rules are read inside `deriveStoredDecimals` (no call site passes them).

## Not built (exact)

- Ruling 1 slice (c) — formulas as a default value, a condition (visibility, required, move guard) and a price/billing input: not reached in this run; each needs its own runtime consumer of the term (defaults at create, condition evaluation in surfaces and guards, the billing price input), its Customize member and drafter entry. A further lane.
- Ruling 3 "frozen at issue" on PostgreSQL: unreachable today, not skipped. G13 (`filtered-aggregates.ts` `aggregateShape`) refuses ANY total over open-item lines (the core inserts supplied-draft lines), and the only document posting is the first-party journal (Tier B, no fields). The freeze path is the same `deriveStoredDecimals` check proved for (d); the day either opens, the PostgreSQL case is owed.

## Orchestrator rulings (recorded as taken)

1. (c) is not optional — NOT built (above). 2. One linked snapshot per save — BUILT. 3. A formula containing a total can be a stored field — BUILT (current at every line write; frozen-at-issue unreachable, above).

## Review items -> what changed (re-review of 2ca09d60e)

- 0 company boundary -> `documentIsPosted` carries the company predicate `readHeaderOperands` uses (writer's on create, stored line's on update); another company's document is not read, not locked, counted "not posted", so the write's own not-found refusal answers. PostgreSQL case (company A line naming B's ISSUED note while B's row is held: no wait, NOT_FOUND, never FROZEN). Control `posted-document-read-in-company`. (No gateway layer refuses a foreign relation before the interpreter; fixed here.)
- A1 (c) -> not built (above). A2 ruling 3 -> built (above); PostgreSQL case (line add/add/edit/archive/header save, 19.24 -> 38.48 half even -> stale never) and unit cases; controls `stored-total-refreshed-by-line-write`, `stored-total-reread-every-draft-save`, `line-never-reads-total-formula-of-header`.
- A3 record -> this page. B2: the freeze answers before validations, invariants and guards (intent); no suite pinned the older code (all touched suites green).
- A4 proofs -> the per-site risk removed: `deriveStoredDecimals` takes the view and reads `postedRulesFor` itself; control `posted-rule-on-ordinary-write-path` re-pointed at the one site (kills 3 cases). PostgreSQL: a line CREATE under an issued note -> FROZEN; apply, unapply and void on the issued note succeed and every stored formula value is unchanged (settlement writes go through the open-item core, never `deriveStoredDecimals`). Document posting: unit proof that no stored formula can sit on a document-posted record today (the journal is Tier B; the first-party release has no `derivedFields`), so no PostgreSQL case can be built. Template/Raise lines (2453) are created under a header created in the same write, in its initial state, never posted. Header re-derive / transition-with-patch on an issued note: an open item's issue/void are core operations and the compiler forces every other header write draft-only, so no such write exists; all go through the one site.
- B1 absentAs by field id -> the binder refuses an absence default on a field read through more than one route. Unit case; control `absence-default-one-route`.
- C parent-relation-only -> the header branch is decided first and only by `ownership === 'parentScopedChild'`; new control `parent-relation-only-header-branch` (4 kills); the old one kept.
- Scope note -> the freeze covers stored formula fields (and ruling 3's stored totals). Read-time totals over a posted document's lines are protected by the compile-forced line freeze; totals over records LINKING to a posted document are not frozen by anything here.
- L2 -> linked reads run with server access plus the company predicate; safe today because the bind check requires every role reading the formula field to read the linked field and owner-built records have no per-record read grant inside a company. Ruling 3's total: every reader of the stored field must read the summed line field (`exposureRefusal`). Follow-up when per-record grants arrive.
- L5 -> a total over a line value that reads a linked record stays refused (loud). Changed tests: `g16-linked-reads-s2` amendment 9 and `universal-calculations` re-keyed to `pathOperandKey` (S1); `universal-calculations-2` (b) now asserts a stored field takes a total (ruling 3 replaced the refusal).

## Controls — `test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json` (+ G16)

New this round, all run red in lane: `posted-document-read-in-company`, `absence-default-one-route`, `stored-total-refreshed-by-line-write`, `stored-total-reread-every-draft-save`, `line-never-reads-total-formula-of-header`, G16 `parent-relation-only-header-branch`; re-pointed and re-run: `posted-rule-on-ordinary-write-path`. Re-run because this round touched their lines: G16 `header-write-rederives-lines`, `move-with-patch-rederives-lines`, `re-derived-line-audited`, `approved-change-rederives-lines`, `parent-relation-only`; UC2 `link-read-in-company`, `runtime-link-read-keyed-by-link` (now also kills the ruling-3 case), `one-linked-snapshot-per-save`, `posted-amount-frozen-at-runtime` (now also kills the line-create case), `posted-read-under-lock` — 17 distinct entries reproduced and restored this round. `expected-red validate`: 3911 entries live.

## Gates (lane)

Typecheck clean; eslint and prettier clean on every touched file; `regen-shared --check` current; `expected-red validate` 3911 live. Unit (18 files: universal-calculations-2/-1, g16-linked-reads-s2, line-totals, derived-chains, derived-value-member, filtered-aggregates(+member), rollups-nested, link-set-dependents/-later, customization-ai-draft(+gates,+slice2), customization-upgrade, reader-rung-registry, open-item-issue-apply, open-item-customize): 362/362. PostgreSQL (5 files: universal-calculations-2, universal-calculations-2-posted, universal-calculations, g16-linked-reads-s2, derived-chains): 40/40. Not run: full CI (rides the batch).

## Test it yourself

```
node --import tsx --test test/unit/universal-calculations-2.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/universal-calculations-2.test.ts test/postgres/universal-calculations-2-posted.test.ts
```

In Customize, on a contract with lines, fill a money field with `round(sum([Lines].[Rental net]) / 8, 2, half_even)`: add, edit and archive lines and watch it follow (307.88 -> 38.48). Issue a fee note whose "Labour" is `[Hours] * [Hour rate]`, then edit Hours: refused.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UNIVERSAL-CALCULATIONS-2","base":"ce22694b79abd5abf10eac624a874cf478b5e1e6","head":"708902d5f68ec9e7f168179126688a47e2fca27a","changedPaths":["apps/web/src/customize-formula.ts","docs/execution/packets/UNIVERSAL-CALCULATIONS-2.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/header-reads.ts","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/posted-amounts.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/ai-draft.ts","packages/customization/src/derived-value.ts","packages/customization/src/formula-text.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/validation-draft.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/release-verification-service.ts","test/architecture/repository-hygiene.test.ts","test/evidence/G16-LINKED-READS-S2.expected-red.json","test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json","test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json","test/helpers/posted-amounts-fixture.ts","test/helpers/reachability-producers.ts","test/helpers/universal-calculations-2-fixture.ts","test/helpers/universal-calculations-fixture.ts","test/postgres/universal-calculations-2-posted.test.ts","test/postgres/universal-calculations-2.test.ts","test/unit/g16-linked-reads-s2.test.ts","test/unit/universal-calculations-2.test.ts","test/unit/universal-calculations.test.ts"],"symbols":[]}
```
