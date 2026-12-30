# BATCH-292 — counting, receiving and charge pages faster, numbers in the menu

Status: BUILDING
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

