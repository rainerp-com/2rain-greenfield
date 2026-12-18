# SANDBOXED-LOGIC-2 — Approved logic blocks used on owner-built records, plus the SANDBOXED-LOGIC-1 review fixes

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SANDBOXED-LOGIC-2` from `origin/packet/SANDBOXED-LOGIC-1` at `bf36866a7` (that packet merges as-is). No migration, no grant or permission change, no new Customize kind, no new AI exception (still six). Edits outside the topic: `module-runtime-interpreter.ts` (one save hook, one pinned read), `customization-service.ts`, `customize-screen.ts`.

## Design

- Before: `evaluateLogicBlock` had no caller, so an approved block ran on no record (review "Reachability"). It also type-checked tenant TypeScript in whatever process called it.
- Built: `saveLogicBlock` gains an optional `uses` list (`LogicBlockUseSchema`), so the form and the AI drafter emit the same member. A use names a record type, which field feeds each input, the fields it sets and its guards:
  - a calculated field, or a price input when bound to money or decimal, is `sets` with `when: 'always'`;
  - a default is `when: 'whenEmpty'` (create only);
  - a condition is a `guards` yes-or-no output that refuses the save.
- On every create or update of that type, `applyLogicBlocksToSave` (after the derived values, before the change is prepared) reads the bound fields as the save leaves them. It runs the stored program, then re-validates each value against its field (type, precision, scale, length, choices) and the declared `minimum`/`maximum`. Only then does it add the value to the save's own change, so formula rules, invariants and the write still apply. A block never writes. The posting kernel reads only the stored column.
- Follow-ups: list (`rows`) inputs from related records; proposed document lines; prefilling the form from a stored block or an AI proposal; a change-set member; a live-scored eval case (lanes may not call a model).

## Claims

1. A block's value is stored only after the host re-validates it; an invalid value refuses the save and stores nothing.
2. A false guard refuses the save before anything is stored.
3. The serving process never compiles tenant TypeScript. Drafting stores the executable the sandbox child compiled (`compiled`), overwriting anything the author sent. Approval recompiles in the child and refuses a stored program that differs. The save path loads only `logic-block-runtime.ts`.
4. A block runs only in the record save (never in the posting kernel, never on release-verification writes).
5. A hostile block that passes its examples is contained at run time: an endless loop meets the instruction budget, and an out-of-bounds value is refused.

## Review items -> what changed

- S1 (compile in the serving path): fixed by claim 3. `logic-block.ts` is split; `logic-block-runtime.ts` is the compiler-free half; architecture test plus control `logic-block-serving-compile`.
- S2 (replay key skip global): `referencedIds` skips `description`/`examples` only under a `saveLogicBlock` patch; control `logic-block-replay-scope`.
- S3 (forged reviewer lines): labels refuse control, line-separator and bidi characters; a description keeps only `\n`. Review prints description lines as `  > `, shows such characters as `\u{…}` in every author text (code included) and prints each use. Control `logic-block-review-quoting`.
- S4 (check with no cap): one calculation check in flight per person and environment (draft and "Run examples" share it); a second is refused, not queued.
- S5 (approval re-check under the release lock): recorded, not moved. Approval holds the scope lock for at most one 512 MB / 60 s child per added or changed block (at most 32 blocks). Moving it before the lock needs the candidate outside the lock; filed as a follow-up.
- Wall-clock 50 ms limit: now an instruction budget of 1024 guest interrupt ticks, metered after the hardening prelude (roughly 25 ms of an idle host's loop, and the count does not change with load). 20 trivial blocks at once all finish. The 1 s watchdog is unchanged.
- Engine abort: a worker `error` or non-zero exit is `execution-failed`, mapped to `LOGIC_BLOCK_EXECUTION_FAILED`. A clean exit never decides (it can arrive before the outcome).
- Draft-time sandbox timeout: returns `invalid` (draft) or `refused` (check), never throws.
- Output limit: the host counts UTF-8 bytes; the guest's UTF-16 count stays as a cheap pre-filter.
- Not a change-set member; no reader rung: unchanged. Pre-tenant, the v6 member is optional; recorded.
- Control `logic-block-undeclared-input` was not genuine: its mutation now removes both the projection and the input check, so the block reads the field (red: charge 99).
- Control `logic-block-no-authority`: kept as an import-graph check with its claim restated. The brief's posting control is now `logic-block-host-revalidation`, plus `logic-block-guard` and `logic-block-stored-program`.
- Form route: covered by the PostgreSQL test (form text -> member -> draft -> approve -> activate -> compute).

## Controls (`test/evidence/SANDBOXED-LOGIC-2.expected-red.json`, all 6 run red and restored in lane)

`logic-block-host-revalidation` (1), `logic-block-guard` (2), `logic-block-stored-program` (3), `logic-block-serving-compile` (3), `logic-block-review-quoting` (S3), `logic-block-replay-scope` (S2). The SANDBOXED-LOGIC-1 manifest was re-pointed (runtime split, instruction budget); all 5 run red again.

## Gates (lane)

- Typecheck clean.
- eslint and prettier clean on touched files.
- `regen-shared --check` current; `check-expected-red.sh` valid; language-coverage preflight green with `decisions/SANDBOXED-LOGIC-2.json`.
- Unit and architecture files touched: 297 tests, 296 pass. The 1 failure is the hygiene "matrix lock" test, which needs a non-root host; the SANDBOXED-LOGIC-1 record notes it fails on base here too. It was not re-run on base.
- PostgreSQL: `logic-block-record.test.ts` 1 pass (241 s); `logic-block-customize.test.ts` 1 pass.
- Expected reds: 6/6 (this packet) and 5/5 (SANDBOXED-LOGIC-1).

## Test it yourself

```
node --import tsx --test test/unit/logic-block-use.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/logic-block-record.test.ts
```

In plain terms: add a Rental record type with Days, Day rate, Weekend rate, Minimum days, Discount, Charge and Reference. Ask the assistant to price rentals: the review shows "sets …charge from charge on every save". A different person approves. Then:
- Create a rental for 3 days from 2027-01-01 at 100/150: Charge is 400.00, whatever you typed into it.
- Set Discount to 15: Charge becomes 340.00.
- Add the "Rental limits" calculation in the form ("Where it is used" box): 61 days is refused with "A rental is at most 60 days."
- An approved block that loops on 7 days, or returns an amount past its maximum on 5 days, refuses that save and stores nothing.

## Decisions

- Widened `saveLogicBlock` with `uses`; no new kind.
- Integer ports map to decimal fields through a declared `decimals`; amounts stay exact.
- An empty bound input refuses the save rather than guessing.
- A default applies only on create.
- The pinned definition is read once per release with the storage target (digest-checked); a mismatch refuses the save.
- Release verification's synthetic writes skip blocks (they prove storage, not tenant rules).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SANDBOXED-LOGIC-2", "base": "bf36866a78f24c1bbd2528bd0829e8ae0c38ca77", "head": "09312aa6d129c4e2504c638d0ceaf69317c7dd25", "changedPaths": ["apps/web/src/customize-screen.ts", "package.json", "packages/canonical-model/src/logic-block.ts", "packages/customization/src/apply/workflow.ts", "packages/customization/src/logic-block-draft.ts", "packages/customization/src/logic-block-review.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/logic-block-binding.ts", "packages/postgres-provider/src/logic-block-isolate-worker.ts", "packages/postgres-provider/src/logic-block-runtime.ts", "packages/postgres-provider/src/logic-block-verification.ts", "packages/postgres-provider/src/logic-block.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "test/agent/build-eval-cases.ts", "test/architecture/logic-block-authority.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/SANDBOXED-LOGIC-1.expected-red.json", "test/evidence/SANDBOXED-LOGIC-2.expected-red.json", "test/fixtures/g2/language-conformance/decisions/SANDBOXED-LOGIC-2.json", "test/helpers/reachability-producers.ts", "test/postgres/logic-block-record.test.ts", "test/unit/logic-block-use.test.ts", "test/unit/logic-block.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/logic-block-binding.ts", "name": "applyLogicBlockUses"}, {"path": "packages/postgres-provider/src/logic-block-binding.ts", "name": "logicBlockStoredValue"}, {"path": "packages/postgres-provider/src/logic-block-runtime.ts", "name": "evaluateApprovedLogicBlock"}, {"path": "packages/postgres-provider/src/logic-block-verification.ts", "name": "withCompiledLogicBlock"}, {"path": "packages/canonical-model/src/logic-block.ts", "name": "LogicBlockUseSchema"}, {"path": "packages/customization/src/upgrade-replay.ts", "name": "replayReferencedIds"}]}
```
