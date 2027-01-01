# BATCH-309 — the next step of a record is marked, and a role that a workflow left behind is taken away

Status: IN PROGRESS (open; takes each accepted piece as it comes)
CI tier: pull request
Branch `packet/BATCH-309`, on batch 308 at f9fe040764. Integrator: no new feature. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Answered by each piece; the join adds no page, block, button, table or right.

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| NEXT-STEP-1 `5dcf36ac16` | `read-NEXT-STEP-1-2` | none | surface reader 426 |
| ROLE-OUTLIVES-1 `908cc4063a` | `read-ROLE-OUTLIVES-1-1` | 0513 (was 0512) | none |

**Waiting:** BILL-TWICE-1 and RULE-ACCOUNT-1, both read ACCEPT, until their members name a final commit with its controls run; OPEN-MORE-1, until its database files have answered; STANDING-YES-1 slices 4 and 5, WORDS-PLAIN, STOCK-REASON-1.

## The join
- Conflicts in three derived lists alone; written anew by `pack-postgres-shards` and `regen-shared`.
- One line of a unit test for batch 308 (`ai-warns`, ede8d01d2f): a program stops at a warning. It is red in 308 without it, and goes to `packet/BATCH-308-cure` too.
