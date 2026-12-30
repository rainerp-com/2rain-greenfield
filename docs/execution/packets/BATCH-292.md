# BATCH-292 — counting, receiving and charge pages faster, numbers in the menu

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-292` from `packet/BATCH-291` at e857f684b2. Integrator lane: no new feature. Critical: stock, money. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The number in the menu is a setting of any entry (its record); the other two change no block, page or button. The join adds none.

## For the owner: what each piece means
| Piece, taken at | Migration | In plain words |
|---|---|---|
| COUNT-SPEED-1 `6287ecd293` | 0420 | Posting a count, a receipt or a slip of 2,000 lines holds its goods for seconds, not for half a minute or more; every amount is the same to the cent. |
| CHARGE-SPEED-1 `86b6398bee` | none | A page of twenty orders shows what each comes to so far, where most rows said "Open this record" before. |
| MENU-COUNT-1 `53dd055a76` | none | An entry of the menu can say how many there are, for example how many repairs wait; each person sees the number of what they may open. |

**No new right, login, tick or function that a login may call.** Checked against the picture of the database, batch 291 beside this: two inner functions (`stock_moved_columns`, `stock_moved_kept`) that only their owner may run, two triggers, one index, and one inner column (`moved`) in two tables that no login may write. `declareMenuCount` is a new kind of change; it stays closed in the real sign-in, as its piece left it.

## The join, by meaning
- **Held goods are not free, asked once for all places.** `freeAtAll` (COUNT-SPEED-1) asks 291's `heldOffFree` once for all its shelves; `freeAt` is the same question for one. `standing?` and `standingHoldsOnPage` stand as in 291. No test held this: `stock-hold-free` is new (a job keeps 8 and 3, of a held place 0 and 0, let go 8 and 3).
- **Held goods cover no reservation.** In `enforceNegativeStock` 291's check stands after the last refusal, inside `if (heldOf)`. Both pieces had a `holds` there and git saw no conflict: the reservations are called `reservations` now, and the control of HOLDS-HOME-1 follows.
- **A charge page reads one row for one record.** `rowOnPage` steps aside when several records, an opened total or totals of one's own are asked (`besides`, `openTotal`, `ownTotals`), and `loadScopedRawRecords` keeps 291's list and refuses a shared row for several. Test in `charge-speed`.
- **A page of the company's own can have a number** (the trap PAGES-1 at the top of MENU-COUNT-1). It is an entry of the menu while it stands there, and its number goes only to who has that page in their menu. Taking the page off, or out of the menu, is refused while the number stands. A press answered in place on such a page, or by the assistant, brings the new number.
- **Not here:** BOOKS-PARTS-1 and CHAT-BLOCK-1, so their two traps still wait for the batch that takes them.
- **Found by the build with its declarations:** `staffChat` needed a named type once the assistant says what is a press.
- **Found by `new-document-names`:** COUNT-SPEED-1 named fields and documents of ours up to three times more than main. Said once now, in `companionLineField`, `ordered`, `item`, `location` and `binding.moves`; one inner error message says "a projection" for "a shipment projection".
- **Found by a run:** with the new kind the assistant's first call was 4 bytes over its limit of 16,384; `declareMenuCount` says its purpose shorter. **The next new kind will not fit either**: somebody has to make room before it, or batch 293 meets the same test.
- **Found by the lists of the tree:** the number in the menu had no answer beside the other parts (made by the generator: it goes with every one of them, none refused) and none for a merge (it names pages, no record).
- **NIGHT-CONTROLS-2** at `94484d13c2` is in, as the note asked, with main f8fca1f721 (batch 291, the same files). Tests and evidence only. Its branch has a later commit, which the note does not name; it is not in.
- **SCAN-NOTE-1** at `d6836c2ef2` is in, as the second note asked: one line of `.gitleaksignore`. Checked: the one spot it names holds the invented value that stands in the same test on main.
- **Made by a script:** migration 0416 is 0420, with its place in 14 controls; reader 293 is 309; suites 878 to 880; the lists, matrices and seven golden pages (only the page's script); controls counted: 2,830. The database picture was made anew and is what git had joined. Pins of customer B: `targets`, `schema` and `words` for the new kind, `prompt` unchanged.

### Functions that two pieces state in full
None. COUNT-SPEED-1 states four (`stock_movement_complete`, `stock_finish_difference`, `stock_finish_legacy`, `stock_finish_company_move`), byte for byte as in the piece; 0416 to 0419 state none of them, so their last texts before were 0413 and 0384, as the piece took them.

## Pages did not get slower: questions to the database, batch 291 and this
| Page | before | after |
|---|---|---|
| Home | 41 | 41 |
| Sales order | 56 | 56 |
| Stock by item | 26 | 26 |
| Own page of eight parts over 10,000 records | 158 | 158 |
| The fullest own page | 286 | 286 |

A page of twenty orders with charges: 162 questions before the piece (its record), 79 here. The step that confirms a task sends 277 for 275, its limit is 302. A menu with numbers is asked for them once, after the page; a company that sets none has no such question.

## Checked in the lane (no GitHub run was started)
- Both type projects, the build with its declarations, eslint and prettier on what was touched, regen, controls, boundaries, document names, the shipped release, the demo and the lineage.
- **PostgreSQL, all green:** 64 stock files after the first merge; 114 files of charges, ready to bill, credits, Generate, the menu and own pages after the third; then, for the names cured in the posting, 20 stock files again (every one the brief names, and `inventory-posting`, `supplier-return-books`, `transfer-in-books`, the one company of 291); last the join's own three, `count-speed`, `charge-speed` and the two of NIGHT-CONTROLS-2; the page budget.
- **Unit, compiler, integration, agent and architecture:** every file ran. Green, after the cures above; `compile-perf-combined`, `workflow-host` and `logistics-discovery` were red beside the other runs and are green alone. **Open:** one test of `performance-budget` gave no answer: it wants a machine that is 90 percent idle and found 88.6 and 89.3; GitHub has to answer it.
- **Controls run red and restored:** the three of the join (`b292-…`), `held-stock-covers-no-reservation`, `held-goods-taken-without-shipment`, and of NIGHT-CONTROLS-2 `b290-busy-is-no-refusal`, `sets-own-goods-beside-parts`, `old-formula-keeps-its-value`, `totals-rule-lock`. The first draft of `b292-several-records-on-a-page` stayed green under its mutation, for its test never met the shared read; the test was cured, then red.
- Red here for want of a real Docker or of a user who is not root, left to the required checks: `repository-hygiene` (1), `dependency-boundaries` (3), `test-lock-observability` (2).
- **Not run:** the other controls of the pieces (each still finds its text exactly once), and the other PostgreSQL files.

## Test it yourself
1. Customize, "Show how many in the menu", choose one of your own pages, then a list. Approve, activate, open any page: the number stands beside your page. Add a record of that list on the page: one more, without a new page.
2. Put a place on hold. Make a job for goods that lie there: nothing is kept for it. Let the place go and make another: its goods are kept.

## Next
One read of the join. For the short look: `freeAtAll`, the end of `enforceNegativeStock`, `rowOnPage`, `readMenuCounts`.
