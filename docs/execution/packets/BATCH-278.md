# BATCH-278 — LINK-SET-LATER-S3 and LOST-SAYS-1 joined on top of batch 277

Status: BUILDING (LINK-SET-LATER-S3 joined; LOST-SAYS-1 is rehearsed and waits for its last commit)
CI tier: pending full
Branch `packet/BATCH-278` from `packet/BATCH-277` `f86d54c5e`, its later heads merged. Integrator lane: no new feature. Critical: money, stock, bookings, permissions.

## Pieces
| Piece | Joined | Migration, reader | For the owner |
|---|---|---|---|
| LINK-SET-LATER-S3 | `c6d93a6bc`, BUILT (accepted at `cce70b7be`, the owed cure C2 in it) | 0353, operation 261 | The customer of a saved order, or another link, can be changed on its own page. The page first says what else changes, such as prices and lines, and refuses while something billed, paid, sent or shipped still stands on it. |

## The notes for LINK-SET-LATER-S3, answered
1. **Rights.** `contact_version_allowed` in 0353 is 0349's text, names of linked records included, plus the line for papers of a former customer. `batch-278-paper-later` holds both: a name without its right does not go out, before and after the change, and the old customer's paper is not opened.
2. **Lines.** `linesFollowing` stays, with every link that changed, each line once, and only lines of the record. 277's loop is gone; its control `b277-followed-customer` follows the text.
3. **Papers.** The three places where a paper prints a linked name are ruled `confirm`, asking `sent` and `signed`. An order with such a paper goes from 102.00 to 108.00 (same test).
4. **Readers.** 261, above 277's 260.
5. **Credit limit.** Nothing of 277 or of LOST-SAYS-1 stands between the figure read before the first write and the question at the end.
