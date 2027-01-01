# BATCH-309 — the next step of a record is marked, and a role that a workflow left behind is taken away

Status: IN PROGRESS. STOPPED on the owner's word, 1 January 2027; see the end. Does not pass the type check.
CI tier: pull request
Branch `packet/BATCH-309`, on batch 308 at f9fe040764. Integrator: no new feature. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Answered by each piece; the join adds no page, block, button, table or right.

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| NEXT-STEP-1 `5dcf36ac16` | `read-NEXT-STEP-1-2` | none | surface reader 426 |
| STOCK-REASON-1 `d5f2be8fd3` | `read-STOCK-REASON-1-join` | 0514, 0515 (were 0512, 0513) | none |
| OPEN-MORE-1 `e840e2de51` | `read-OPEN-MORE-1-2` at b8ea15e4a2 | 0516 (was 0512) | none |
| ROLE-OUTLIVES-1 `908cc4063a` | `read-ROLE-OUTLIVES-1-1` | 0513 (was 0512) | none |

**Waiting:** BILL-TWICE-1 and RULE-ACCOUNT-1, both read ACCEPT, until their members name a final commit with its controls run; STANDING-YES-1 slices 4 and 5; WORDS-PLAIN.

## The join
- Conflicts in three derived lists alone; written anew by `pack-postgres-shards` and `regen-shared`.
- One line of a unit test for batch 308 (`ai-warns`, ede8d01d2f): a program stops at a warning. It is red in 308 without it, and goes to `packet/BATCH-308-cure` too.
- 308 and 309 land together in one whole run. The stopped run of 308 (53103331598) had four red jobs; the cures are here: times for 26 unit files, `ai-warns`, the name of a capability put together in `config-blocks-papers.ts`, and two unit files that reached a database by their helpers (`company-rule-hires`, `config-machine-map`, `config-machine-taken` are new, without one).
- The pins of customer B's words are made anew: what comes next on a page (NEXT-STEP-1, red in its own branch already) and two buttons (STOCK-REASON-1).

## STOPPED: where it stands
- **Red, known:** both type checks: `config-machine-walk.ts` line 566 uses the type `Of`, which went to `config-machine-map.ts`. Cure: export it there and import it.
- **Green here:** the build and the lists before the cures of the four reds; the picture of the database at 516 migrations; lint at OPEN-MORE-1; `role-outlives`, `migrations`, `standing-yes-update` before STOCK-REASON-1 and OPEN-MORE-1 came in; `unit-parts`, `ai-warns`, `fab-gaps-3-s1`, `company-rule`, `config-machine`, `config-papers`, `code-ring`. `test-lock-observability` but for two tests that a machine run as root cannot pass.
- **Not tested:** the build and lint after the cures; parts 6 and 11 of the unit suites, which were cut off in the run of 308; the unit files that name what 309 changed, and the architecture suite; the 20 database files asked of the desk, whose answer I have not read.
- **Not done:** the owner's list of what opens and what is new, the read of the join (READ-BATCH-309 was asked for at the commit before the cures), `Status: BUILT`, the request for the pull request.
