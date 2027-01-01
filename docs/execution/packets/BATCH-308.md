# BATCH-308 — "Fill lines" says before the yes what a line lacks, and trial records of a check that was cut off go away by themselves; shut: the check of a set-up, goods and drafts under a standing yes, and boxes of a part put away

Status: IN PROGRESS (joined; the gates of the join run)
CI tier: pull request
Branch `packet/BATCH-308`, on batch 307 with its cures at 955b5576ec. Integrator: no new feature. Critical: stock, rights, which version goes live, a migration, `ci.yml`. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The pieces read what a design declares and name no trade, record type or field; "Fill lines", standing yeses and the parts of a design are for every company. The join adds no page, block, button, table or right.

## For the owner: everything new, checked against the picture of the database
**No new table, login, role, tick of a clock or night job.** One migration (0512). 19 new functions; a login may call the two below beside those it had, the others work inside.
| New | What it is |
|---|---|
| `standing_ask_may` (the pages) | Whether the owner who signed a standing yes may still do that one act. Only while a wish of that yes is in hand. |
| `inventory_attest_document` with one more answer (the login that records approvals) | Which use of a standing yes a stock document stands for. Made anew with it is `standing_yes_identity` (the worker of workflows), which that login had already. |
| Seven columns | How many days back a yes allows, the word that keeps it shut, of which type and field its figure is, the transaction of a movement of stock, the use of a yes on a stock document, and the lease of a wish. |

**Live from the first day:**
- **"Fill lines"** says before the yes what is missing, in which records, and for how many lines. Before, it said nothing, let you say yes, and refused then (CHECK-JOIN-1).
- **After a stop in the middle of publishing, the trial records go away by themselves**: when the program starts, and at the worker's next look, every 30 seconds. Before, they stood in the lists until somebody published again (PUBLISH-CLEAN-1). While a publish runs undisturbed they still stand there for about two minutes: that is its second slice.
- **Reviews of goods** show what other records lose, a place that is not usable and a later count as warnings; a person can still confirm (STANDING-YES-1).

**Stays shut:**
- **Goods and drafts of bills by a company's program, where an owner said yes beforehand** (`aloneStock`), and it needs `aloneRecords` and the workflows themselves first. The worst one yes could do: as much of that unit a day as the owner allowed, on documents of that type.
- **The check of a company's set-up**: nothing of the product calls it (that is the piece GATE).
- **A part of a design put away with its boxes** (PARTS-1): no part of ours has boxes, so no design changes by one byte.

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| CHECK-JOIN-1, part 1 `168ea66a84`, and its names `97d8623a26` | `read-CHECK-JOIN-1` | none | none |
| EARLY-CHECK-BUILDS-1 `90e0e4ba2a`, how the team tests, nothing of the product | `read-EARLY-CHECK-BUILDS-1-1` at 9ad82cbef9; after it two pins and preflight's own build, as it asked | none | none |
| STANDING-YES-1, slice 3 `6ac6c965e0` | `read-STANDING-YES-1-SLICE-3-2`; its join with 307: `read-STANDING-YES-1-SLICE-3-JOIN` | 0512 | none |
| PUBLISH-CLEAN-1, slice 1 `81f8550bfd` | `read-PUBLISH-CLEAN-1-2` at 02bf16ff5b; after it one import of a type, the design of slice 2, and the merge with 307, which git settled alone | none | none |
| PARTS-1, part 1 `bc8b59ab99` | `read-PARTS-1-S1` at 10fd4f726e; after it the merge with 307, three lines in one unit test, and lists of tests | none | surface reader 423, for a design with parts put away alone |

**Not in it, for 309:** BILL-TWICE-1 (it takes 0513) and RULE-ACCOUNT-1 (0514), in their second reads when this was joined; STOCK-REASON-1.

## The join
- Every conflict was in a derived list: `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`. The side of the batch, written anew by `pack-postgres-shards` and `regen-shared`: 912 shards. Beside its matrices `ci.yml` differs from 307 by the one limit of memory of EARLY-CHECK-BUILDS-1; the order of the file that PARTS-1 had is not taken.
- **Written by more than one piece, both sides in it:** `composed-application-runtime.ts` and `release-verification-service.ts` (PUBLISH-CLEAN-1, PARTS-1), `schemas.ts` and `semantic-operation-gateway.ts`, each in places of its own.
- The record of STANDING-YES-1 said that it was being built; it says now that slice 3 is final.
- **One test cured that is of no piece:** `document-sends-carried` would turn red by itself on 6 January, on main too, because its list reaches back 400 days and its days stood still. They are worked out from today now. Found by the reader of ADOPT-4.

## Checked in the lane
On this machine, on the joined tree; 0 failed unless said:
- The build. The picture of the database: 512 migrations, no difference. `new-document-names`. `regen-shared --check`, the packing of the shards, 10,425 controls that name live text.
- PostgreSQL: `document-sends-carried` 5.
- Under way: both type checks, lint, the unit, compiler, integration, contract and agent suites, and architecture.
- In the lanes, on 307 at 955b5576ec: PUBLISH-CLEAN-1 slice 1 the build and both type checks; the others as their records say.
- **Look at by name in the whole run:** `step-buttons`, ended by hand in its lane after 14 minutes, not known why.

## Test it yourself
In the demo: open an order with a list that fills lines, leave a needed value out of what it copies, and press "Fill lines": it says which line lacks what before you say yes. Then press Approve on a change in Customize, stop the program after ten seconds and start it again: the log says `UNFINISHED_CHECK_CLEARED`, and the list of items shows no trial record.
