# BATCH-277 — accepted pieces joined, and their crossings with batch 276

Status: BUILDING (three pieces joined; four wait for their reviewers; tests are running)
CI tier: pending full
Branch `packet/BATCH-277` from `packet/BATCH-276` `396cceaa4`. Integrator lane: no new feature.

## Pieces
| Piece | Joined | Migration, reader | For the owner |
|---|---|---|---|
| BILL-PRICE-1 | `a5a25c313` | 0348, operation 256 | A supplier's bill may say another price than the goods came in at. The difference goes to the goods still here and to the jobs that used the rest, and voiding the bill takes it back to the cent. |
| PAPER-NAMES-1 | `ec45fe853` | 0349, page 257 | A printed paper can show the name, address or number of a linked record. Who may not see that record is told which place stays empty, and never the name. |
| STARTER-2 | `25e622ae3` | none | The ready-made company can take fifteen more steps, such as holding stock, credit limits, returns and papers. Each is an ordinary change with its own review, and nothing is added by itself. |

## Where they meet
1. **The parts closed in the sign-in.** `staff_member_closed_part` is stated by BILL-PRICE-1 (0348) and PAPER-NAMES-1 (0349); 0349 starts from 0348's text and adds its row, so every row of 0347 stands. `staff_part_waits`: last text 0347.
2. **`document_sources_held`** (0301) has its last text in 0349: ROLE-CHOICES-1's control `role-choices-paper-asks-every-source` follows it there.

## The general rule: does a compile check become stricter for something that could be live?
BILL-PRICE-1, STARTER-2: no. PAPER-NAMES-1: a stored number is refused only through a link (`via`), which is new; an old template that prints one still opens.
