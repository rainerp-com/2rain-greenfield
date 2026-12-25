# CONTROLS-249-REPAIR: four expected-red controls from batch 249

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50964737678
Base `packet/BATCH-250`. Evidence only: no production change, no migration. No missing protection found.
## What was wrong and what changed
- `g12-s4-single-plan`: `UI-GAPS-1` did not fail under the mutation. It never ran, because its parent's
  preview count failed first, and the runner refuses an absent test as a kill. So it could not be declared.
  The test now reads the three earlier counts where it did and asserts them after `UI-GAPS-1`
  (same values and messages). The manifest is unchanged: one kill.
- `posting-rule-ended-rule-releases-posted-record`: declared the second kill (review R2). Under the
  mutation a line move rewrote the stored total of a ticket posted under the ended rule.
- `tasks-survive-finish-keeps-request-keys`: declared kill `m`. With new request keys, Finish tries
  committed writes again and does not finish.
- `tasks-survive-committed-sale-not-offered`: test `c` passed because a second layer refuses the open:
  the unfinished-journal check (`apps/web/src/surface-composition.ts:3948`, TASKS-SURVIVE-3) answers
  422 "was started on this record by you". No race; the mutated line is still reached, and `b` still died.
  The mutation now removes both guards, only for an action the record's state refuses, by dropping the
  journal for that request. `c` and `b` fail on their existing "offered again" assertions. Claim updated.

## Runs (Node 22.22.2, sandbox PostgreSQL 16, `check-expected-red.sh --run`)

| Control                                        | Restored passing | Killed | Runs |
| ---------------------------------------------- | ---------------- | ------ | ---- |
| `g12-s4-single-plan`                           | 3                | 1      | 1    |
| `posting-rule-ended-rule-releases-posted-record` | 2              | 2      | 1    |
| `tasks-survive-finish-keeps-request-keys`      | 17               | 4      | 1    |
| `tasks-survive-committed-sale-not-offered`     | 17               | 2      | 3    |

Typecheck, eslint and prettier (touched files), manifest validation and `regen-shared --check` pass.

## Looks unproven (listed, not changed)
- `TASKS-SURVIVE-DESIGN-1.expected-red.json` holds only the one control above.
- No control removes the unfinished-journal refusal (`if (started)`, line 3948) alone. It is the only
  guard when a Task is unfinished and the record's state still offers the action.
- No test shows that the state guard alone refuses a half-done sale after its journal is dismissed.

## Test it yourself
`bash scripts/check-expected-red.sh --run tasks-survive-committed-sale-not-offered` ends with
`MUTATION_RED … 2 killed` and `expected-red: OK`.
