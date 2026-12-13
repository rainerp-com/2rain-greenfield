# FAB-GAPS-3-S1 — fab project totals survive a time clock, count only approved change orders, and phases stay records

Status: Restored with TIME-TOTALS-1-JOIN after the billing dependency returned
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147
Design `docs/design-notes/FAB-GAPS-3.md` §2-§4 (AMENDED, design read amendments 1-7). Base `packet/TRAIN-2` `72a9839de`
+ `packet/ROLLUPS-S1` `93ba2fae9` (two-parent merge `ec0679c7f`; owner ruling 2026-12-11: speed, FAB-GAPS-2 rides
TRAIN-1/TRAIN-2, ROLLUPS-S1 TRAIN-3). No migration, no rung, no Critical path, no money, permission or SQL grant
touched. Stops: none. F4-F8 not built (F8 held).

## Claims

1. **F1 (row 2).** A total refuses only record types a registered capability declares it **inserts**:
   `capabilityInserts` (`packages/canonical-model/src/capability-inserts.ts`), keyed by (capability ID, variant; docgen's
   variant is its declared generation's `target.kind`). Time entries, work log, booking commitments and line fill →
   none; docgen `create` → the generated type + its lines; docgen `bill` → the invoice + its lines (follow-up 2);
   line-stock draft → the slip + its lines; every other
   registered capability (posting, receiving, fulfilment, payables, receivables, settlement, ledger, open items,
   billing, custody, read models) is listed as `unknown` = today's module-wide rule (`directlyWrittenEntityIds`).
2. A unit test lists every `northstar.*:capability.*` the code base and the release name and fails until each has a
   row; the code default for no row or an unlisted variant is `unknown` (amendment 4).
3. Line fill is `none` because each filled line is inserted with the line type's own create definition, which locks
   the header and counts its live lines (`lockTotalledParents`); PostgreSQL proves a fill past a total's maximum is
   refused whole (amendment 3).
4. **F2 (row 10).** `addDerivedValue` `total` takes `stages` (labels; ≤ 12), lowered at apply to `equal` terms on the
   counted type's derived state field with **state IDs**, ANDed with `where`. The binder admits a state term only
   for the counted type's own active lifecycle, compared with a stage it has; the runtime SQL is unchanged (the state
   column is text, state IDs), so no reader rung.
5. Refused in words: `{Type} has no stage "{label}". Its stages are: {list}.`; `{Type} has no stages to count by.`;
   a stage the type no longer has (amendment 6, at publish); a type whose stage a registered capability moves outside
   its own actions (amendment 5: `A total cannot count {Type} by stage: {capability} moves its stage outside its own
   actions.`, the capability in words). Corrected (follow-up 3): a capability that declares no moves can still move a
   stage through the state writer without the parent lock; so a row narrows from `unknown` only when it states
   `moves` (`none` or `declared`), else it reads `unknown`. Stage totals over types of `unknown` writers stay refused.
6. Drafter catalog `childLifecycles` (`targets.ts`, F2 owns it; CROSS-RECORD S2 reuses, amendment 7) and the prompt
   section "Stages a total may count by"; guidance names `stages`.
7. **F3 (row 1).** Drafter guidance on `addLineTable` and `addRecordType` points work with stages, people, hours or
   materials to a record type linked to its parent; the *Add a record type* form's Line table section says so. Only
   the guidance text is asserted; no drafter eval proves what the assistant proposes (follow-up 4).

## Decisions

- Line fill classified `none`, not `entities` (amendment 3): it already holds the lock and the maximum (claim 3).
- C-F1b is a classification control: the slip also sits in its own module under the posting engine (unknown), so
  the slip stays refused twice; the control kills on the row itself.
- F2 reuses the field operand on the state field instead of a new operand: same SQL, older readers compute the same
  value, so no rung (design said one; not needed).
- Amendment 5 stricter than designed: a capability-moved type refuses the stage total outright, not only in rules.
- B29b is *Pending changes = All changes − Approved changes*: the design's *Contract price + Approved changes* adds
  money to a plain decimal in this audit's model.
- F3 form: no standalone *Add a line table* form exists to hide; the hint sits in the *Add a record type* form.
- F2 has **no screen form**: this base has no *Add a total* form; `stages` is assistant or JSON only. The "Only records
  in stage(s)" checkboxes come with that form in CUSTOMIZE-FORMS-2 (follow-up 1).
- Departure from the note's table (follow-up 2): billing generate / quote / terms stay `unknown` (module-wide); an app
  with a rate plan still gets no totals over its billed module until they are classified.
- No concurrency case (rule reads a stage total while a child moves stage): no claim relies on a stage total in a rule.
- Filed: none.

## Controls (test/evidence/FAB-GAPS-3-S1.expected-red.json; 9 entries)

- `fab3-f1-docgen-create-inserts` (C-F1a) → claim 1; `fab3-f1-line-stock-inserts` (C-F1b) → claim 1;
  `fab3-f1-default-module-wide` (C-F1c) → claim 2; `fab3-f1-line-fill-locks` (PG) → claim 3;
  `fab3-f2-stage-by-id` (C-F2) → claim 4; `fab3-f2-capability-move-named` → claim 5 (am. 5);
  `fab3-f2-retired-stage-refused` → claim 5 (am. 6); `fab3-f1-docgen-bill-inserts` → claim 1 (bill);
  `fab3-f1-narrow-states-moves` → claim 5 (the narrowing rule). C-F1b also kills on a real declareLineStock release.

## Gates (local, this sandbox)

- Build round: typecheck, eslint, prettier green; `test:unit` 1528/1528; `postgres-73` file 2/2; 7/7 controls red.
- Follow-up round: see below. Full CI: not dispatched (rides an integration train).

## Follow-up round (review 2026-12-11)

Review `docs/execution/reviews/FAB-GAPS-3-S1-review.md` §6 and its orchestrator ruling.
1. F2 has no screen form: said in Decisions and audit row 10 (assistant or JSON only; checkboxes in
   CUSTOMIZE-FORMS-2). Docs commit (this record).
2. Merged `origin/packet/X5-DOCGEN-2` `fc8ab2d0` (two-parent `697d4650`; shards 76/78/79/80 kept; derived values by
   `regen-shared.mjs`). **Migration collision kept for renumbering at integration**: `0138_signature_slot_consent`
   (base) and `0138_open_item_consumed_once` (X5-DOCGEN-2). Docgen `bill` row = invoice + its lines, test and control
   `fab3-f1-docgen-bill-inserts` (`d3661620`); billing generate/quote/terms departure in Decisions; fab B24 now
   refused on the document, not "not available yet" (`f4a8eed9`).
3. Claim 5 corrected; the narrowing rule in `capability-inserts.ts` (`moves`; control `fab3-f1-narrow-states-moves`);
   two stages + a condition in unit and PostgreSQL; C-F1b on a real declareLineStock release (`d3661620`). No
   concurrency case (Decisions).
4. F3: "Test it yourself" step 5 and the claim that the assistant proposes a Phase record struck (claim 7). Docs.
5. Left for the CROSS-RECORD design (orchestrator ruling).
6. Line-fill row cites `test/postgres/fab-gaps-3-s1.test.ts`; the stage refusal names "the line stock draft
   action" (`d3661620`). The record-claim block keeps base `ec0679c7f`..head `b3e12e3e2` (the build's code range):
   widening it would claim X5-DOCGEN-2's merged paths; this round's commits are listed here. Design note and read
   are on `packet/FAB-GAPS-3-DESIGN` and must ride the train for this record's links.

Local, this round: typecheck, eslint, prettier green; `test/unit/fab-gaps-3-s1.test.ts` 10/10;
`fab-project-discovery` and `rental-customize-discovery` green inside `test:unit` 1538/1538 (unchanged 90 s
compile limit; no limit raised); expected-red 8/8 unit controls reproduced red and restored (`fab3-f1-line-fill-locks`
not re-run: its test is unchanged and `validate` finds its subject text live after the merge); `test/postgres/fab-gaps-3-s1.test.ts` 2/2 (fake-docker recipe, with
X5-DOCGEN-2's 0138 renamed to 0140 in the working tree for that run only, then restored: the kept collision stops
any install on this branch until integration renumbers it).

## Test it yourself (under ten minutes)

`corepack pnpm dev`, sign in as manager, **Customize**:
1. Add **Project** (Name). Add **Phase** (Name, Planned hours: decimal 2, required) linked to Project, with a line
   table **Materials** (Item, Cost: decimal 2, required). Add **Change order** (Name, Price change: decimal 2,
   required) linked to Project, states Requested → Approved / Rejected (actions Approve, Reject).
2. On Phase, turn on **clock in and out** (time clock form).
3. Ask the assistant: *"On Phase, total the Cost of its Materials as Material cost. On Project, total the Price change
   of its Change orders as All changes, and of only the Approved ones as Approved changes."* Approve, activate.
   Before this packet the first total was refused once Phase had a clock; now all three publish.
4. Make a project, a phase with a 100.00 material, two change orders of 500.00 and 200.00; Approve the 500.00 one.
   The phase shows Material cost **100.00**; the project shows All changes **700.00**, Approved changes **500.00**.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "FAB-GAPS-3-S1",
  "base": "ec0679c7f609e849262ecdae2b21cb663865fc02",
  "head": "b3e12e3e20beed4fd69cd8d6e67e674a6da681d5",
  "changedPaths": [
    "apps/web/src/customize-screen.ts",
    "docs/execution/audits/FAB-PROJECT-GAPS.md",
    "package.json",
    "packages/canonical-model/src/capability-inserts.ts",
    "packages/canonical-model/src/filtered-aggregates.ts",
    "packages/canonical-model/src/index.ts",
    "packages/canonical-model/src/line-totals.ts",
    "packages/customization/src/ai-draft-kinds.ts",
    "packages/customization/src/ai-draft.ts",
    "packages/customization/src/apply/derived-value.ts",
    "packages/customization/src/derived-value.ts",
    "packages/customization/src/targets.ts",
    "test/architecture/repository-hygiene.test.ts",
    "test/evidence/FAB-GAPS-3-S1.expected-red.json",
    "test/helpers/reachability-producers.ts",
    "test/postgres/fab-gaps-3-s1.test.ts",
    "test/unit/fab-gaps-3-s1.test.ts",
    "test/unit/fab-project-discovery.test.ts"
  ],
  "symbols": [
    { "path": "packages/canonical-model/src/capability-inserts.ts", "name": "capabilityInserts" },
    { "path": "packages/canonical-model/src/filtered-aggregates.ts", "name": "directlyWrittenEntityIds" },
    { "path": "packages/canonical-model/src/filtered-aggregates.ts", "name": "aggregateStageField" },
    { "path": "packages/customization/src/apply/derived-value.ts", "name": "stageFilter" }
  ]
}
```
