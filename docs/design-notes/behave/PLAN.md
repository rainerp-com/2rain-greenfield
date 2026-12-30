# Behavior blocks everywhere: the plan and its timeline

**For the owner**
- **What you get.** A company chooses how each thing works. It sees only the boxes that its choices use, and nothing asks for something that has no box. An exact check says so for engines, records, workflows, approvals, roles and own code. When something does not fit, the system proposes the cure.
- **What is proved.** Two real actions, stock correction and booking, were taken apart like blocks and gave the same results as today. A whole setup can be checked. Cures work.
- **What is not good enough yet.** An independent reader made 28 wrong setups; the check called 18 of them fine. It lacks words for some things, such as a box that stands on another record. That is cured first. Until then nobody sees the word "works", only "nothing found".
- **How large.** 88 actions in seven engines, 3 of them proved, most about money, stock, bookings or rights. (99 in eight before: the old engine for built-in orders and bills, 11 of them, can be reached by nobody, so it is left out.) 59 kinds of block still have to say what they need. 21 pieces of work.
- **How long.** Plan on about **three weeks** after your yes, with lanes working day and night. The calculation says 12, 15 or 19 days, and up to about 26 when writing is slow and more work stands in front. It has no room for a rejected review, nor for waiting for an answer.
- **Why not faster.** Most of it is waiting for merges. The books and the bank go first: some 30 pieces that are ready change the same files, and this work gets one small batch between two of those.
- **When you notice something:** after 5 to 6 days Customize warns; after about 8 days every engine action is described; after about 14 days the choices are open; about a day later a setup with a fault is stopped.

**For you to decide** (what I would do stands first)
1. May we build this? Nothing here is on main.
2. A setup with a fault: warn first, and stop it only when all engines are described.
3. Own code may today need a box that is allowed to stay empty. From now on that box is marked as needed. This changes your earlier answer.
4. Small cures that only add something: ask every time at first; later they go in alone and are told in one line.

Of your eight older questions, 1, 2, 5 and 7 are needed before pieces in the middle of this plan **open**. They can be built before.

---
Basis: main `412a72fd2`. Evidence: `PROOF.md` here (BEHAVE-1), `../config/PROOF.md` (CONFIG-1, CONFIG-2), `READ.md` (PROOF-READ, with all M, R, B and C numbers used below), `../fit/WHOLE.md` on `claude/fit-whole` (parts, packets). Marks: MEASURED, READ, ASSUMED.

## 1. The rules, which hold for every engine and block
1. **Nothing asks for what it has not stated.** An engine or block states what it needs, shows, fills in and refuses, who may do it, in which stage, and which right it takes. A refusal that was not stated is a red test.
2. **What says nothing is not good.** Without a statement the answer is "not known". A kind that does not say whether it touches money, stock or a right counts as one that does (C2).
3. **Each choice is a block.** Taken: its boxes, needs and refusals are there. Not taken: none of them, on no page, in no import, in no word of the assistant.
4. **A need outside the act has a page.** Set-up (a calendar, a first day of the books) is a need with a value, a page and a right (B4), never a "guard".
5. **What can be added can be changed and taken off again**, on a live design too. Each kind states both. Old records are asked about: only new ones, at the next edit, or one value for all. One test goes through all kinds, also those of next month.
6. **Never a choice:** the books balance, nothing is billed twice, companies stay apart, history is kept.
7. **No name** of a trade, record type or document in the check, the contract or the cure.

## 2. The recipe, the same for each act and each kind
| | Step | Done when |
|---|---|---|
| 1 | **List the refusals** of the act with `refusals.mjs` | each has a line |
| 2 | **Open every one by hand** and sort it: must, moment, guard, set-up. The script alone is not trusted: in six new engines 257 of the 456 it had sorted were wrong (MEASURED) | a second lane draws 20 at random; one that makes the check lie sends the list back |
| 3 | **State today's behavior** as blocks: the answers come from the settings of today | the check finds nothing, or a fault of today that is reported |
| 4 | **Plant faults**, at least one for each kind of fault, on a made-up type | each is told by its right name |
| 5 | **State who, where, when**, money or not, how it is changed, how it is taken off | the test of rule 5 is green |
| 6 | **Same as today** on PostgreSQL: old and new give the same rows | no row differs |
| 7 | **Press it where people press**, at the gateway, every combination or a stated choice of them: only the boxes shown; then each must left out | none refused; each left-out must is named rightly (B5) |
| 8 | **Wire it in**: the engine takes only stated musts | a refusal nobody stated is red |
| 9 | **Only then new choices**, the simplest first | steps 4 to 7 again for the new combinations |

Steps 1 to 5 run side by side everywhere. Steps 6 to 9 stand in line where acts end in one function: booking 19 acts left, stock 11, open papers 6, draft writer 4. Everything else runs beside them.
**The same for a kind of block:** its statement beside the block, one good and one faulty design, all designs run again, then pressed. Never leave the pressing out: all eight errors of the check were found there and nowhere else.
**Own code:** it states its answers and its reasons for a no. The way out is that the owner takes it off or mends it. All stated answers are asked together with every check of the record (R1, R2); a must that only the program fills in opens a box when the program is taken off (R3).
**A cure:** ordinary changes of Customize, tried on a copy, whole check and compiler again. It is asked by name whenever anything but listed harmless sections differs (C2), what an act shows is compared too (C1), and so is what can now be reached without a need (C3).

## 3. The order
| Piece | What | Waits for | Critical |
|---|---|---|---|
| FAULTS | An own program can empty a must. **Built by the main program, lane LOGIC-MUST-1**, not here. A program that never ends stops every save of that record, but the owner has a way out today: save it again mended, or with nothing under "Where it is used". RAN on PostgreSQL, saves went at once after both. So no new right is needed | - | - |
| WORD | The two contracts become one (READ.md, "The two contracts as one"), with M1 to M9, R1 to R3, B1 to B4 and the words `atLeast`, `atMost`, `neededWhen`, `right`; the 28 designs and 10 acts of the reader become its tests | - | no: new files alone |
| GATE | The check in Customize, warning only, and "nothing found" as its best word | WORD, CURRENCY-1 | no |
| CHANGE | Rule 5. First the three that cure most: a live action asks for a value itself, a live box becomes a must (together 20 of the 27 faults without a cure), a rule or condition comes off. Also a plain "take off" for a calculation, which today is done by emptying a box | WORD, CURRENCY-1 | yes |
| SAY1, SAY2 | Four engines whose files nobody holds (booking, billing, making papers, workflow) say what they need, **as they work today**: first one act of each, then the other 33. Their refusals are listed and opened by hand: branches `claude/list-booking-1`, `claude/list-money-1`, `claude/list-flow-1` | WORD | yes |
| SAY3 | The same for stock, ledger and open papers: 48 acts | SAY1, CURRENCY-1 | yes |
| KIND1, KIND2 | The 59 kinds of block: 14 easy ones and one of each hard group first | WORD | the money, time and rights ones |
| RING | The ring in the host. When a program breaks, the message says who can take it off and where | WORD, CURRENCY-1 | yes |
| STAR | Forms drawn from the contract: every must marked, no unused box | WORD, BOOKS-START-1 | no |
| PEOPLE | The check when somebody leaves, or a role or right changes; roles for each company (M7) | WORD, BOOKS-START-1 | yes |
| CURE | The cure proposes; every one is asked | GATE, CHANGE | yes |
| PARTS-1, PARTS-2 | Of `WHOLE.md` E: where the answer of a company is stored | as there | yes |
| PICK1, PICK2 | The choices open, the simplest first: correcting stock with item and quantity alone | SAY, PARTS-2, STAR | yes |
| STOP | A fault stops an approval; small cures go in alone | all above, answers 2 and 4 | yes |

**Why describing comes before choosing.** Describing an engine as it works today needs no new storage. So the check becomes useful days before the first choice opens, and each choice then stands on a proved description.
**In front, from other work:** BOOKS-PARTS-1, CURRENCY-1, COMPANY-2 with ADOPT-1 and BOOKS-WORDS-1 (nobody builds these three yet; they are of `WHOLE.md` E), BOOKS-START-1. They hold the same files. The rest of the 48 packets of `WHOLE.md` go beside this and are not in this timeline.

## 4. The timeline
Corrected on 30 December, 20:08 UTC, after the session that runs the main program told where it stands. The first version (11, 13, 16 days) took half of the merge queue for ours and CURRENCY-1 for nearly there; both were wrong.
`node timeline.mjs`: days until it is on main. (CURE is later in the best case than in the middle one: there it stands behind more pieces that are ready at the same time.)

| Days after the yes | Best | Middle | Slow |
|---|---|---|---|
| The contract, cured (WORD) | 0.7 | 1.0 | 1.6 |
| Booking, billing, papers made, workflow described (SAY2) | 2.7 | 3.3 | 4.7 |
| Customize warns (GATE) | 4.0 | 5.6 | 7.8 |
| Changing and taking off (CHANGE) | 6.0 | 7.5 | 9.7 |
| All 88 acts described (SAY3) | 6.6 | 8.2 | 10.4 |
| Cures are proposed (CURE) | 9.3 | 8.9 | 11.2 |
| Every must marked (STAR) | 7.3 | 9.5 | 11.8 |
| First choices open (PICK1) | 10.6 | 12.9 | 16.3 |
| All choices open (PICK2) | 11.3 | 14.0 | 17.9 |
| A fault stops an approval (STOP) | 12.0 | 14.9 | 19.2 |

**From what.** MEASURED: a batch takes 14, 19 or 26 hours from join to merge (last eight, red runs included); 8 batches in 42 hours; two acts with their contract 62 minutes, 8 to 10 minutes an act on PostgreSQL; an independent read 36 minutes. TOLD: one small batch of ours between two of theirs; about 30 pieces in front. ASSUMED: that these 30 are 6, 9 or 12 batches, and the hours of writing for each piece (in the script).
**What it hangs on** (best / middle / slow):

| | All acts described | The end |
|---|---|---|
| as above | 6.6 / 8.2 / 10.4 | 12.0 / 14.9 / 19.2 |
| writing takes twice as long | 6.8 / 8.5 / 11.0 | 12.6 / 16.0 / 22.1 |
| twice as many batches in front | 8.4 / 11.2 / 14.3 | 13.8 / 17.8 / 23.2 |
| both | 8.5 / 11.4 / 14.9 | 14.3 / 18.9 / 26.1 |

**Not in it:** a rejected review with a second round; the owner's yes that BATCH-293, CURRENCY-1 and BOOKS-START-1 each need before they join; that the last two are still being built; a day without lanes. Hence "about three weeks", not 15 days.
**The longest chain** is nine merges: BOOKS-PARTS-1, CURRENCY-1, COMPANY-2, BOOKS-START-1, PARTS-1, PARTS-2, PICK1, PICK2, STOP. More lanes do not shorten it; fewer merges do. So acts and kinds that are ready go together into one batch.

## 5. How we know, and when we stop
- **Measured again after SAY1** (four acts, one an engine). If an act takes more than twice the time assumed, the timeline is worked out anew and told.
- **A new false "fine"** found by anybody becomes a test first, then a cure. Two reads in a row that each find more than two: the wave stops and the contract is looked at again.
- **One fresh read** for each wave of critical acts, with designs the lane did not see. No other extra rounds.
- **The word "works"** is shown only for a design in which nothing is "not known".
- **Speed:** the check stays under 1 second on the largest design; an act may cost at most 5 % more (MEASURED so far: 10 ms of 213 on stock, 2.5 of 112 on booking).
- **What it never promises:** that a setup is wise, or what a program will decide inside.
