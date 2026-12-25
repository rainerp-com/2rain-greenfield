# BATCH-273 — three accepted pieces and a small clean-up joined, their repairs, and their crossings with batches 271 and 272

Status: BUILDING (all pieces joined; the quick checks and the last database files are running)
CI tier: pending full
Branch `packet/BATCH-273` from `packet/BATCH-271` `081c3616a`; since 25 December its base is `packet/BATCH-272` (271 and 272 as one pull request), with `origin/main` `96d3ec037`. Integrator lane: no new feature. **Join review: ACCEPT at `6d108786d`** (`origin/claude/review-BATCH-273`); what came after it is listed below.

## Pieces
| Piece | Joined at | Migration, reader | For the owner |
|---|---|---|---|
| TAKEN-LINE-1 | `a6a4d32ac` (BUILT) | none | A line whose parts are out keeps asking for them until they are back. A part added to an open job is held at once, and before Close you decide what happens to parts that are still on order. |
| MONEY-ASKS-1 | `99b50d92e` (ACCEPT `b811eac8e`; record finished here) | 0323, operation reader 234 | Before you hold a deposit, the review says how much the work bills. Void asks why, and whether the work is billed again. |
| PAPERS-LINKED-1 | `4b9bcf4d1` (ACCEPT; record finished here) | 0324, surface reader 235 | A contract prints the sections of a job, their parts and the total, so nobody types them again. The signed move waits when something printed has changed. |

SCAN-CLEAN-1 (`76daaa135`, BUILT, ACCEPT) joined last: no migration, no reader. For the owner: nothing looks different. A very long number typed or sent on purpose cannot slow the server down any more; the same trim now serves a typed price too (`enteredDecimal`, with its unit test).

## The three repairs of the notes, each red first
1. **While a declined approval waits, nothing that arrives is held** (`applyPutBackHold`, `line-stock-hold.ts`). Red: 2 straps ordered for the job arrived and were held, and the approved Start then held no bolts. Now nothing is held, no other job is given the job's own goods, and Start holds 2 and 3. A put-back cannot come in between: its return is confirmed or discarded before the record can go back to the step that asks. The case says so.
2. **"Bill it again" asks for later shares, as Void does** (`open-item-voids.ts`, in the same transaction, after the customer's lock). Red: 40 % of 1,000.00 waived, 600.00 issued after it, and the 40 % was freed. Now it is refused and names the bill that is voided first.
3. **What a button made or billed is refused for a paper at the draft**, also inside a worked-out total (`linked-paper.ts`). Unit test, no control (owner's ruling: outside the five areas).

After the review: a direct delivery whose bill is void and "not to be billed again" said "Void that invoice first", which was done already. It says "Bill it again" first now, as the other guards do (`direct-delivery.ts`); that way out works. Test in `batch-273-direct`.

## Binding notes, and how each stands
- **Order when a line is saved:** its own hold is settled, then the line holds what it still needs, then the rest goes to the line that waits longest. Found at the join: lines that one change writes were settled one after the other in the order of their IDs, so chance decided whether a freed part served the same job or the next one. They settle together now: the record's own lines first. One control.
- **DROP-SHIP-1:** `direct` stands in `line-stock-out.ts`, `holdSavedLine` and `held-in-part.ts`. A direct line holds 0. The words at Close and Cancel and of the refusal are its own: after Close it can still be received, after Cancel it cannot. An order line with a confirmed delivery is not offered for removal.
- **BILLED-STANDS-1:** both warnings before a move and both helpers stay; the check of later shares runs for both answers of Void. A waived bill holds no job, and a waived later share does not hold an earlier one.
- **`staff_member_closed_part`:** 0316's text plus the two paper rows, now in 0324; six controls point there. `customerDisclosePermission` stays in `serving-gateways.ts`.
- **MONEY-ASKS-1's SQL:** no migration of 271 or 272 restates its two functions, so its texts are the last ones.
- **General rule** (a compile check that becomes stricter about something live): none of the three does. TAKEN-LINE-1 has no compile check; MONEY-ASKS-1's change kind and PAPERS-LINKED-1's two blocks are new.

## Joined tests (new files)
| File | What it shows |
|---|---|
| `batch-273-declined` | repair 1; the put-back that waits |
| `batch-273-waiting` | 5 to 3 passes 2 on, once; one number lowers line 1 and raises line 2, in both orders of writing; two jobs lowered at one moment pass to each other |
| `batch-273-direct` | a direct line added to an open job; what was delivered keeps its line; pick list 2 here and 3 short; the plan counts 5 once |
| `batch-273-let-go` | 182.00 waived and the job cancelled; shares under both answers; three sections, one waived: 3,900.00 billed, and a deposit is compared with 3,900.00 |
| `batch-273-signed` | half a section billed: open; a stage: open or refused as the paper prints it; moved, archived, cancelled: refused; made again: printed once; signing while billing: no deadlock |
| `batch-273-taxed` | tax taken back once, charged once when billed again; a deposit beside tax is not compared; income over months ends with a void that says why |
| `money-asks-let-go-parts` (changed) | its last case expected that the 40 % is freed under a standing 60 %; by the ruling it is refused, and freed after the later bill is void |

## Found on the way
- `PROOF-2` still asserted six of today's wrong answers that these pieces put right (MAKE 23 and 32, REPAIR S26, S30, S35, S38). Its tests and its list follow.
- `waiting-stock-booked` was red on batch 271 at `081c3616a`; 271 repaired it in the same way meanwhile.
- `linked-paper-signed` was red in its own words: whoever may not read a printed list is refused by the database already ("unavailable"), before the paper is asked. The case has both now: the list withheld, and one figure withheld ("shows something you may not see").
- `new-change-kind` looks for the kind that comes last; the unit test X9 counts the reads of an executor, four since batch 271.
- Two stock controls named text that settles several lines now, two older hold controls named a call with one operand more: repaired, all four for GitHub.

## Shards, pictures, lists
553 shards in three jobs of 185, 184 and 184 after one packing at the end. Schema picture made with `--locale=C.utf8`: it holds the two pieces' objects more and lost nothing; the overload of `attest_booking_approval` with `released uuid` stands first. The page golden changed by the script lines of PAPERS-LINKED-1 only. Customer B: her release and the approver's text did not move; the offers, the assistant's words and its schemas did, by the new choice and the two blocks.

## Limits, filed by the review
- Goods that arrived while a decline waited lie free. When it ends by Cancel, a line that waits elsewhere gets them only at the next arrival; before the approved move, another job's saved line can take of them.
- A cancelled section still counts in what a deposit is compared with (2,400.00 + 1,500.00 + a cancelled 700.00 reads 4,600.00); an archived one does not. A warning only.
- Void and "Bill it again" on one waived bill at the same moment lock in opposite order: at worst the database ends one of the two, and one is refused anyway.
- Two arrival rows of one line that are not merged could keep more free than the line needs until the next arrival. No wrong stock figure.
- From TAKEN-LINE-1: a line added in an unmarked stage while others are held locks its stock late; a deadlock is possible, retried once, no wrong quantity.
- A line made by a button whose income runs over months has no test with "do not bill it again"; the months case uses a typed line, for which that answer is refused in words.
