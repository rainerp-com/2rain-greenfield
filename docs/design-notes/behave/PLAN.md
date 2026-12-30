# Behavior blocks everywhere: the plan and its timeline

**For the owner**
- **What you get.** A company chooses how each thing works. It sees only the boxes that its choices use, and nothing asks for something that has no box. An exact check says so for engines, records, workflows, approvals, roles and own code. When something does not fit, the system proposes the cure.
- **What is proved.** Two real actions, stock correction and booking, were taken apart like blocks and gave the same results as today. A whole setup can be checked. Cures work.
- **What is not good enough yet.** An independent reader made 28 wrong setups; the check called 18 of them fine. It lacks words for some things, such as a box that stands on another record. That is cured first. Until then nobody sees the word "works", only "nothing found".
- **How large.** 99 actions in eight engines, 3 of them proved, 88 about money, stock, bookings or rights. 59 kinds of block still have to say what they need. 22 pieces of work.
- **How long.** About **two to three weeks** after your yes, with lanes working day and night. The calculation says 11, 13 or 16 days, and up to 25 when writing is slow and other work fills the merge queue. It has no room for a rejected review. Most of it is waiting for merges, not writing.
- **When you notice something:** after about 1 day own code can no longer empty a needed box; after 3 to 4 days Customize warns; after about 8 days every engine action is described; after about 13 days the choices are open and a setup with a fault is stopped.

**For you to decide** (what I would do stands first)
1. May we build this? Nothing here is on main.
2. A setup with a fault: warn first, and stop it only when all engines are described.
3. Own code may today need a box that is allowed to stay empty. From now on that box is marked as needed. This changes your earlier answer.
4. Who may go on when a company's own code breaks: the owner alone, until the owner names somebody. This is a new right.
5. Small cures that only add something: ask every time at first; later they go in alone and are told in one line.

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
**Own code:** it states its answers, its reasons for a no and its way out. All stated answers are asked together with every check of the record (R1, R2); a must that only the program fills in opens a box when somebody goes on without it (R3).
**A cure:** ordinary changes of Customize, tried on a copy, whole check and compiler again. It is asked by name whenever anything but listed harmless sections differs (C2), what an act shows is compared too (C1), and so is what can now be reached without a need (C3).

## 3. The order
| Piece | What | Waits for | Critical |
|---|---|---|---|
| FAULTS | An own program can empty a must, or never end and stop every save. **The way out for a person waits for answer 4**; the emptied must does not | - | yes |
| WORD | The two contracts become one (READ.md, "The two contracts as one"), with M1 to M9, R1 to R3, B1 to B4 and the words `atLeast`, `atMost`, `neededWhen`, `right`; the 28 designs and 10 acts of the reader become its tests | - | no: new files alone |
| GATE | The check in Customize, warning only, and "nothing found" as its best word | WORD, CURRENCY-1 | no |
| CHANGE | Rule 5. First the three that cure most: a live action asks for a value itself, a live box becomes a must (together 20 of the 27 faults without a cure), a rule or condition comes off | WORD, CURRENCY-1 | yes |
| SAY1 to SAY3 | All acts say what they need, **as they work today**. First one act of each engine, then two halves | WORD, CURRENCY-1 | yes |
| KIND1, KIND2 | The 59 kinds of block: 14 easy ones and one of each hard group first | GATE | the money, time and rights ones |
| RING | The ring in the host; going on without a program | WORD, CURRENCY-1, answer 4 | yes |
| STAR | Forms drawn from the contract: every must marked, no unused box | WORD, BOOKS-START-1 | no |
| PEOPLE | The check when somebody leaves, or a role or right changes; roles for each company (M7) | WORD, BOOKS-START-1 | yes |
| CURE | The cure proposes; every one is asked | GATE, CHANGE | yes |
| PARTS-1, PARTS-2 | Of `WHOLE.md` E: where the answer of a company is stored | as there | yes |
| PICK1, PICK2 | The choices open, the simplest first: correcting stock with item and quantity alone | SAY, PARTS-2, STAR | yes |
| STOP | A fault stops an approval; small cures go in alone | all above, answers 2 and 5 | yes |

**Why describing comes before choosing.** Describing an engine as it works today needs no new storage. So the check becomes useful days before the first choice opens, and each choice then stands on a proved description.
**In front, from other work:** BOOKS-PARTS-1, CURRENCY-1, COMPANY-2 with ADOPT-1 and BOOKS-WORDS-1, BOOKS-START-1. They hold the same files. The rest of the 48 packets of `WHOLE.md` go beside this and are not in this timeline.

## 4. The timeline
`node timeline.mjs`: days after the yes until it is on main.

| | Best | Middle | Slow |
|---|---|---|---|
| Faults of today (FAULTS) | 1 | 1 | 1 |
| The contract, cured (WORD) | 1.5 | 2 | 2 |
| Customize warns (GATE) | 2.5 | 3 | 4.5 |
| Changing and taking off (CHANGE) | 4 | 5 | 6 |
| Cures are proposed (CURE) | 6 | 6.5 | 8 |
| All 99 acts described (SAY3) | 7 | 7.5 | 9 |
| Every must marked (STAR) | 7.5 | 8 | 9.5 |
| First choices open (PICK1) | 9.5 | 11 | 13.5 |
| All choices open (PICK2) | 10.5 | 12 | 15 |
| A fault stops an approval (STOP) | 11 | 13 | 16 |

**From what.** MEASURED: a batch takes 14, 19 or 26 hours from join to merge (last eight, red runs included); 8 batches in 42 hours; two acts with their contract 62 minutes, 8 to 10 minutes an act on PostgreSQL; an independent read 36 minutes. ASSUMED: hours of writing for each piece (in the script), and that half of the merge queue is ours.
**What it hangs on** (middle): writing takes twice as long, or only a quarter of the queue is ours: see the lines below, from the script.

| | All acts described | The end |
|---|---|---|
| as above | 6.9 / 7.5 / 8.8 | 11.0 / 12.9 / 16.2 |
| writing takes twice as long | 7.0 / 7.9 / 11.1 | 11.5 / 14.1 / 18.5 |
| three times | 8.4 / 9.5 / 12.5 | 11.6 / 14.9 / 21.6 |
| a quarter of the queue is ours | 12.8 / 13.2 / 14.0 | 19.0 / 19.9 / 22.8 |
| both | 12.8 / 13.5 / 14.5 | 19.0 / 21.0 / 25.0 |

**Not in it:** a rejected review with a second round, waiting for an answer, a day without lanes. Hence "two to three weeks".
**The longest chain** is nine merges: BOOKS-PARTS-1, CURRENCY-1, COMPANY-2, BOOKS-START-1, PARTS-1, PARTS-2, PICK1, PICK2, STOP. More lanes do not shorten it; fewer merges do. So acts and kinds that are ready go together into one batch.

## 5. How we know, and when we stop
- **Measured again after SAY1** (eight acts, one an engine). If an act takes more than twice the time assumed, the timeline is worked out anew and told.
- **A new false "fine"** found by anybody becomes a test first, then a cure. Two reads in a row that each find more than two: the wave stops and the contract is looked at again.
- **One fresh read** for each wave of critical acts, with designs the lane did not see. No other extra rounds.
- **The word "works"** is shown only for a design in which nothing is "not known".
- **Speed:** the check stays under 1 second on the largest design; an act may cost at most 5 % more (MEASURED so far: 10 ms of 213 on stock, 2.5 of 112 on booking).
- **What it never promises:** that a setup is wise, or what a program will decide inside.
