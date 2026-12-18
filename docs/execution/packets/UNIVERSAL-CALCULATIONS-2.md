# UNIVERSAL-CALCULATIONS-2 — the one formula language reaches linked records, totals and posted documents

Status: STOP (review fixes S1-S4, L1, L3, L4 done, gates green in lane; ruling (1) slice (c) and ruling (3) NOT built in this lane run — a further build lane is needed)
Branch `packet/UNIVERSAL-CALCULATIONS-2` from the fixed `packet/UNIVERSAL-CALCULATIONS-1` tip `ce22694b7`. No migration, no permission or grant change.
CI tier: pending full

## What exists after this fix round

- (a) A stored formula reads a number of a record a link points to (`[Client].[Discount percent]`); every such read is keyed by the LINK and the field (`pathOperandKey`), rung 128.
- (b) Totals inside formulas (`sum([Lines].[X])`, `count`, `lowest`, `highest`, totals by name): a derived total computed on read, drafted as one changeSet.
- (d) The platform refuses `MODULE_POSTED_AMOUNT_FROZEN` for any write that would recalculate a stored formula of a posted document, an issued open item, or a line of either — proved on PostgreSQL.
- NOT built: (c) formulas as defaults / conditions / price-billing inputs (ruling 1); a stored formula containing a total, recomputed while draft (ruling 3). Both need runtime and canonical work this lane run did not reach; nothing pretends otherwise.

## Orchestrator rulings (recorded as taken)

1. (c) is not optional — NOT built here (see above). 2. One linked snapshot per save — BUILT (L1 below). 3. A formula containing a total can be a stored field — NOT built: (b) still places a read-time derived total.

## Review items -> what changed

- S1 linked read keyed by field only -> `pathOperandKey(relationId, fieldId)` keys the runtime's `readHeaderOperands`, the evaluator's `path` read, `derivedOperandsChanged` (`termOperandKeys`), the header re-derive's change set, and the editor's sample boxes (`formulaSampleKey`). The binder's exposure map is keyed by field ID -> owner record type; a field ID names one record type, so it was already exact. Tests: unit Client + Ship to, Job line's header + "Original job", Client's "Parent client", editor two boxes; PostgreSQL the same three (7% and 31% stored). Controls `link-read-keyed-by-link`, `link-change-keyed-by-link`, `runtime-link-read-keyed-by-link`, `preview-samples-keyed-by-link`.
- S2 open-item rule read a shape no release has -> `posted-amounts.ts` parses each block with `DocumentPostingBinding` / `OpenItemOperationBinding` and reads every item binding (`item`; `source`/`target`; issue-apply and target-issue legs). A drifted shape throws. The unit test's catalogs are compiled (open-item fixture; the first-party release for a document posting). Control `open-item-rule-reads-compiled-item` (re-introduces the old top-level test).
- S3 not wired on the ordinary write path -> `deriveStoredDecimals` takes `postedRules` as a REQUIRED argument; every derive site, the ordinary create/update/transition path included, passes `postedRulesFor` (cached per catalog). Control `posted-rule-on-ordinary-write-path`.
- S4 lock -> the document is read `FOR NO KEY UPDATE` after the own row's lock (existing order). PostgreSQL race case: a line write started while an issue holds the document waits, then is refused. Control `posted-read-under-lock`.
- S4 later states -> open item: every state but draft. Document posting: `state.to` IS every posted state — the compiler refuses any declared transition reaching or leaving `to` (document-posting rule 5 `postedReachable`), so no later state exists; stated, not guessed.
- S4 no runtime proof -> new `test/postgres/universal-calculations-2-posted.test.ts`: an issued fee note with a stored header formula and a stored line formula; editing either is refused `MODULE_POSTED_AMOUNT_FROZEN`, nothing moves. The refusal now answers FIRST, by name (before the write's own checks), so it is observable even though the compiler also forces a draft-only guard. A header-change re-derive of lines cannot be reached on an issued document (the header write is refused first). Controls `posted-amount-frozen-at-runtime`; `issued-document-counts-as-posted` now also kills the PostgreSQL case (it was unit-only on a hand-built catalog).
- S4 scope note -> the rule covers stored formula fields. Read-time derived totals over a posted document's own lines are protected by the compile-forced line freeze (no line write exists); totals over records LINKING to a posted document are NOT frozen by anything here.
- S4 settlement -> apply/unapply/void write applied/balance through the open-item core, not `deriveStoredDecimals`, and X12 already refuses any stored formula reading a core-written figure; they cannot hit the rule. Decided: no exception needed.
- L1 snapshot per formula -> every draft save re-reads every linked value and recomputes every formula reading one, so one record never holds two values of one linked field; a posted/issued record is never re-read. The existing PostgreSQL case that asserted the old split (copy 10, rebate from 0.02) now asserts the copy is 20 — changed by ruling 2. Control `one-linked-snapshot-per-save`.
- L2 authority -> safe today because the read is in the record's own company (control `link-read-in-company`), the bind check requires every role reading the formula field to read the linked field, and owner-built records have no per-record read grant inside a company. When one arrives the link read must take the writer's record grant (follow-up).
- L3 set-later in the other order -> the binder refuses a formula reading a link that has an active set operation, whichever came first. Control `set-later-link-not-read`.
- L4 total label collision -> the editor refuses a formula whose total name is already a value of the record and tells the owner to use it by name. Control `inline-total-name-not-reused`.
- L5 total of a line value that reads a linked record -> kept refused (loud): the total would show the linked record's numbers to the header's readers without the exposure proof. Follow-up.
- Announce: rung 128 collides at integration (renumber); `g16` amendment-9 and `universal-calculations` unit cases now feed header reads under `pathOperandKey` (same assertions, the key changed); G16 `parent-relation-only`'s old header-branch conjunct is unreachable (ownership has two values and a reference link is taken by the link branch first), so no control of it can exist; money through a link stays refused.

## Controls — `test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json`

Fifteen entries, all run red in lane on the committed tree (`expected-red run`, 15 reproduced and restored): `link-read-in-company`, `read-link-not-relinkable`, `aggregate-totals-the-named-field`, `issued-document-counts-as-posted` (now unit on the compiled catalog AND PostgreSQL), `link-read-keyed-by-link`, `link-change-keyed-by-link`, `runtime-link-read-keyed-by-link`, `preview-samples-keyed-by-link`, `one-linked-snapshot-per-save`, `posted-amount-frozen-at-runtime`, `posted-rule-on-ordinary-write-path`, `open-item-rule-reads-compiled-item`, `posted-read-under-lock`, `set-later-link-not-read`, `inline-total-name-not-reused`. Re-run red because this round touched their lines: G16 `header-write-whole-or-nothing` (re-pointed), `line-reads-header-under-lock`, `header-read-closure`, `parent-relation-only` (4/4); all 12 UNIVERSAL-CALCULATIONS-1 entries. `expected-red validate`: 3905 entries live.

## Gates (lane)

Typecheck clean; eslint and prettier clean on every touched file; `regen-shared --check` current. Unit: `universal-calculations-2` 14/14, `universal-calculations` 22/22, `g16-linked-reads-s2` 28/28, `line-totals` 37, `derived-chains` 10, `link-set-dependents` 8, `link-set-later` 7, `customization-ai-draft` 17, `-gates` 11, `-slice2` 21, `customization-upgrade` 105, `reader-rung-registry` 4, `open-item-issue-apply` 33, `open-item-customize` 13. PostgreSQL: `universal-calculations-2` 9/9, `universal-calculations-2-posted` 4/4 (new), `universal-calculations` 7, `g16-linked-reads-s2` 13, `fab-gaps-2` 2, `document-stock-issue` 13, `open-item-payable-posting` 8, `open-items` 18. Not run: full CI (rides the batch).

## Test it yourself

```
node --import tsx --test test/unit/universal-calculations-2.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/universal-calculations-2.test.ts test/postgres/universal-calculations-2-posted.test.ts
```

In Customize give a contract two links to Client ("Client", "Ship to"); type `[Ship to].[Discount percent] - [Client].[Discount percent]`: two sample boxes appear and Check subtracts them. Issue a fee note whose "Labour" is `[Hours] * [Hour rate]`, then edit Hours: refused, "a posted or issued document's amounts are never recalculated".

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UNIVERSAL-CALCULATIONS-2","base":"ce22694b79abd5abf10eac624a874cf478b5e1e6","head":"2ca09d60ee580e93bd94ebd7e8ea1b8e253530f1","changedPaths":["apps/web/src/customize-formula.ts","docs/execution/packets/UNIVERSAL-CALCULATIONS-2.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/header-reads.ts","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/posted-amounts.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/ai-draft.ts","packages/customization/src/derived-value.ts","packages/customization/src/formula-text.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/validation-draft.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","test/architecture/repository-hygiene.test.ts","test/evidence/G16-LINKED-READS-S2.expected-red.json","test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json","test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json","test/helpers/posted-amounts-fixture.ts","test/helpers/reachability-producers.ts","test/helpers/universal-calculations-2-fixture.ts","test/helpers/universal-calculations-fixture.ts","test/postgres/universal-calculations-2-posted.test.ts","test/postgres/universal-calculations-2.test.ts","test/unit/g16-linked-reads-s2.test.ts","test/unit/universal-calculations-2.test.ts","test/unit/universal-calculations.test.ts"],"symbols":[]}
```
