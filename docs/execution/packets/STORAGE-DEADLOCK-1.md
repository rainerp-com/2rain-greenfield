# STORAGE-DEADLOCK-1 — Preparing a change no longer deadlocks with autovacuum

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730

The deadlock was **reproduced** with two sessions before any fix, in both cases tried: "refused: deadlock detected".

## What existed, what was missing, the slice

- Existed: `module-storage-materializer.ts` lent its own login REFERENCES or TRIGGER on a live table and locked that table one statement later. A GRANT rewrites the table's catalog row without locking the table. Autovacuum takes the table, then that row. Each could wait for the other, and PostgreSQL cancelled the change.
- Missing: one order of locks; a log that names the second party; a red instead of a 30-minute hang; words a person can act on.
- Built: section 5 of the design. No migration, permission, role, lasting grant or retry.

## Claims

1. **One place.** `withMaterializerGrant` locks (SHARE ROW EXCLUSIVE), grants, runs the statement, revokes. All seven places in the design's table use it: company table (new type, period-lock trigger), linked table (source, then target), movement table (companion, reservation, balance and reject triggers).
2. **Two callers pass 'held'** and take no new lock: the reject trigger on a companion table (the login gave up UPDATE there, so LOCK TABLE would fail; the table is new in the same transaction) and the confirmed-fact triggers (an ALTER TABLE just before holds it).
3. `test/architecture/storage-grant-lock-order.test.ts` refuses a GRANT of REFERENCES, TRIGGER, ALL or a computed right outside the helper, in all product code, and a third 'held'.
4. **Customize.** On a conflict (40001, 40P01, 55P03) Approve says "Nothing was changed. Pressing Approve again is safe." and offers the button. Activate says that pressing again carries on. Other actions say to look again. The database's words are never shown.
5. **Tests.** A failed PostgreSQL test or subtest prints its database's log. Only known message shapes are printed, plus a deadlock's two parties with each statement cut at its first literal. The rest is counted, text withheld.
6. **No hang.** `prepareLineStockWorld` closes its server and pools when its set-up fails, so all nine test files that build this world are covered. Measured with one refused change: the old helper was still alive 166 s after its test passed, until the 400 s limit killed it; the new one ends by itself.

## Controls (`test/evidence/STORAGE-DEADLOCK-1.expected-red.json`)

All four ran red and restored here, on the merged tree: `company-table-locked-before-grant`, `linked-table-locked-before-grant` (PostgreSQL), `printed-log-withholds-values`, `printed-log-cuts-literals` (unit).

## Gates (Node 22.22.2, PostgreSQL 16.16; the pinned image is 16.15)

After merging BATCH-252 at e2d195620:
- typecheck, eslint and prettier on touched files, `regen-shared --check`, expected-red `validate` (4965): pass.
- Unit and architecture, seven files: 95 of 99. The four reds are in `dependency-boundaries` (three "matrix pre-lock guard ..." and "matrix refuses to start ...") and `repository-hygiene` ("matrix lock and legacy-process waits"); the same four are red on the base without this packet.
- PostgreSQL: `module-storage-lock-order` (new) 3 of 3, `-undecided-review` 7, `-in-flight-guard` 16, `-failed-leftovers` 5, `-retired-generation` 4, `-revise-after-refusal` 8: pass. `-transition`: 23 of 25. Its red (subtest 7 and its parent, "physical schema differs from schema.snapshot.json") is the same on the base.

Before that merge, all pass: `module-storage-past-go-lives-cost` 1, `-retired-cost-first-party` 1, `approval-composes` 11, `move-kind` 4, `move-kind-marked` 4, `hold-edit` 6, `item-flow` 7, `hold-writers` 8, `line-stock` 14, `line-stock-hold` 8, `line-stock-hold-window` 11.

Not verified: hosted CI; a real autovacuum (a second session plays it in a fixed order); two-session runs for the trigger and companion places (the architecture test covers them); the log print with real Docker; the Customize message in a browser; `line-stock-screenshots.ts` was type-checked, not run.

## Test it yourself

1. `node --import tsx --test test/postgres/module-storage-lock-order.test.ts` (sandbox recipe in the brief, about a minute): both cases pass.
2. In `addForeignKey`, replace the two-table list with `'held'` and run it again: "refused: deadlock detected", and the database log above it names both parties. Undo the edit.
3. In Customize, add a record type and press Approve: it works as before.

## Decisions

- The test is its own file, not part of `module-storage-transition`: that one takes twice as long and already fails here.
- The lock is taken also when the new table already exists. A second company preparing the same type then holds back writes to the company table until it ends; reads go on. The design accepted this.
- The log is printed only when the process is a test file. Hooking every process changed the exit code of a crashed child (caught by `dependency-boundaries`).

## Owner may change (rulings taken by the orchestrator)

- One helper takes the lock, and a test refuses a grant without it. No blind retry.
- The words on the Customize screen after a database conflict.
- The printed log holds no row values or secrets, so some errors show only "text withheld".

## Follow-ups

- A go-live that meets a conflict can still say "the storage change did not become ready: RECONCILING"; the next try normally succeeds.
- A server start that meets a conflict still fails with the database's error.
- A preparation that locks several live tables can still meet a business write in another order (design, end of section 2).
- `test/helpers/structure-world.ts` has the same unclosed set-up; `closingOnFailure` fits it.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"STORAGE-DEADLOCK-1","base":"e2d19562091a4cd9c60a3d18dc54370ace980851","head":"1bc64e4095d8830002cb9031e4d7917654938e73","changedPaths":[".github/workflows/ci.yml","apps/web/src/customize-screen.ts","package.json","packages/postgres-provider/src/module-storage-materializer.ts","test/architecture/repository-hygiene.test.ts","test/architecture/storage-grant-lock-order.test.ts","test/evidence/STORAGE-DEADLOCK-1.expected-red.json","test/helpers/closing-on-failure.ts","test/helpers/line-stock-screenshots.ts","test/helpers/line-stock-world.ts","test/helpers/postgres-failure-log.ts","test/helpers/postgres.ts","test/helpers/reachability-producers.ts","test/postgres/module-storage-lock-order.test.ts","test/unit/customize-screen.test.ts","test/unit/postgres-failure-log.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/module-storage-materializer.ts","name":"withMaterializerGrant"},{"path":"test/helpers/postgres-failure-log.ts","name":"printablePostgresLog"},{"path":"test/helpers/closing-on-failure.ts","name":"closingOnFailure"}]}
```
