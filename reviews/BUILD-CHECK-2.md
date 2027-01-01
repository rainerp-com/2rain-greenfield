# BUILD-CHECK-2: does `10fd4f726e` build?

Alone it builds, type-checks, loads and its 97 `parts-away` tests pass. **Merged with batch 307 it
builds, type-checks and loads, but one of those tests is red.** The join has to cure it.

Node 22.22.2, pnpm 11.9.0, `pnpm install --frozen-lockfile`, each tree its own fresh checkout.
Batch 307 is `b8caa12979` (`packet/BATCH-307` at its tip).

| Tree | Build (exit) | Typecheck (exit) | Start (exit) | `test/unit/parts-away*` | Seconds build / typecheck / start |
|---|---|---|---|---|---|
| `10fd4f726e` | green (0) | green (0) | reaches the database step (1) | 97 of 97 (not ordered, for comparison) | 101 / 294 / 4 |
| `10fd4f726e` + `b8caa12979` | green (0) | green (0) | reaches the database step (1) | **96 of 97** | 106 / 302 / 4 |

Start: `pnpm start` without `DATABASE_URL` stops where it wants `docker run`; there is no Docker
here, and nothing after that step was tried. The built `staff-main.js`, also without settings, gets
as far as refusing its setup, on both trees.

## The merge
Three conflicts: `.github/workflows/ci.yml`, `package.json` and
`test/helpers/reachability-producers.ts` (the list of tests). 307's side was taken for all three,
then `node scripts/regen-shared.mjs`; `--check` says every derived value is current. No two
migrations have the same number. Nothing of the merge is committed or pushed.

## The red
`test/unit/parts-away-places.test.ts`, "whoever runs a stored release reads the design in use; the
others are named, with why". Three files of `packages/postgres-provider/src` read a release's whole
design, do not call `designInUse(` and are not in the test's list `WHOLE`:

| File | Where it reads |
|---|---|
| `reviewed-additions.ts` | lines 95, 138 |
| `reviewed-text.ts` | lines 144, 148 |
| `workflow-admission.ts` | line 119 |

The first two come with batch 307; `workflow-admission.ts` is older and reads this way since 307.
The same test is green on `10fd4f726e` alone. Not judged here: whether each of the three has to
read the design in use (a part that is put away would still count there) or only needs its line
and its reason in the list.
