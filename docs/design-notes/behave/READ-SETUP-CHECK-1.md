# READ-SETUP-CHECK-1: ACCEPT WITH CHANGES. Four musts before `main`; its best word is not to be believed yet

**For the owner.** The check looks through a set-up and says what will not fit. I tried it with new designs of my own.
- **It still says "nothing found" too early.** Of 26 new wrong designs that can really be built, it called 13 fine. The real program refused something in all 13. Later I found two more.
- **An example.** A company sets "Send" so that the keeper has to say yes, in the newer way with steps. The keeper leaves. The check says "nothing found". In the program nobody can send an order any more.
- **Why.** It notices a new kind of block, but not a new choice inside a block it knows. It passes over that in silence, where it should say "not known".
- **It would stop others.** With batch 294 the type check turns red. The cure is three characters, and I tried it.
- **What is good.** Each of my right designs that I pressed because it was called fine worked. The record's numbers are true. No page uses the check yet, so nobody is harmed today.
- **Mostly "not known".** Of 2,122 record types in our own 124 designs it finds nothing in 145. Two causes, clocks and invoices, hide some 900 more.

Read at 23e5edce20 on main b8ffbb94cf. My designs: `read-setup-check-1.designs.ts` (29 pairs were committed before the check ran on them; some were reshaped afterwards so that they compile; 30 and 31 came before any was pressed, 32 to 35 later), `.run.ts` (what the check says), `.proof.ts` (PostgreSQL, one design each). Five wrong ones cannot be built: Customize refuses 20, the compiler 06, 16, 17, 24.

## MUST 1. "Nothing found", and the application refuses (RAN, each pressed)
| | What a person meets | Where it is passed over |
|---|---|---|
| 01 | Send needs a yes in steps (`approval.inOrder`); the keeper left. Nobody can say yes | `config-blocks.ts` `stepsOf`: knows `lines` and `steps` alone; `inOrder` reads as "anybody" |
| 02 | two steps ask the keeper, one keeper works there: `sameDecider` | the same |
| 03 | above 100 panes the master is asked too, and there is none: 3 panes go, 500 never | the same |
| 04 | Send wants a line "Active" on the buyer; a buyer without lines is refused | `linkedActive`: `line` is not read |
| 33 | an agreed part stays Fixed, and Finish wants it Loose: neither ever goes | `operations.effect` counts as read; `keeps.whileLinked` is not |
| 13 | a button copies lines; the new line needs a width, the old may have none | `button`: `target.header` alone, never `target.lines` |
| 15 | the button stands at Closed; an offer is taken only while its survey is Open | `#madeWrong`: a value over the link back is "may be anything" |
| 10 | Fire writes on a kiln that is Closed, where it takes no change | `stoppedAt`: `step.sets` skips the stage |
| 11 | Fire writes "Cracked"; the kiln's own check refuses that | the same; the value written is not compared. Firing reads "holds"; the kiln is told for something else |
| 18 | a company's rule says yes to a step over an empty link: `linkEmpty` | `!step.rule` in "step over a link": "may answer no" is taken as "never asks" |
| 09, 26 | a value or a link is locked, and the way "back" leads round without opening it | `#otherWay`: any other action counts as a way out |
| 34 | saved above 9, sent under 5, beside 12 plain checks: Send never goes | MUST 2 |
| 07 | a crate closed with a broken pane never ships: its lines are locked | `#linesOpen`: open at the first stage is enough; a wrong answer that sticks is followed on own values alone |
| 08, 30 | the permit was refused, or a shift called off, and the link is fixed: stuck for ever | `#elsewhere`, stage: some record gets there, so all is well |

07, 08 and 30 follow from "every other record is taken to help" (head of `config-check.ts`). That is a choice, but people are not told: it stands in no `takes`. Tell the fault, or say "not known".

**The general cure.** I put a key nobody knows into each of 63 kinds of objects of small designs: 9 were told, 54 read "holds" on (RAN). `unstated` looks at the first level only. Let each block name the keys it reads all the way down, and make every other one "not known". Then 01 to 04, 13 and 33 are honest at once, and so is the next new choice.

## MUST 2. A limit that is reached in silence (RAN)
Above 200,000 cases `conditionsCan` answers "tooMany". Each condition alone is told as "not known", but `#conditions` asks them together and takes "tooMany" for "it can". Twelve numbers "above 0" beside two on Litres are 3^12 times the rest. The other limits speak: `MAX_CONFIG_WORK`, the 2,000 sets, 5,000 answers, 4,000 for musts, 1,000 ways (work RAN, the others READ).

## MUST 3. A design with something unknown in it reads "holds" (RAN)
The record says "none is silent" and the brief wants "never". True for sections, first-level keys and kinds of conditions; false inside them (MUST 1). The list for new work has the same blind spot: it counts `requireApproval`, `guardMove` and `declareKeptWhile` as "state themselves". Correct both, and the owner's sentence "It no longer says fine too early".

## MUST 4. Batch 294 turns red (RAN)
Its new conditions `bankMatched` and `unchangedFor` are missing in `CONDITION_ASKS` and `CONDITION_LOOKS_AT`, which must hold every kind: `tsc` stops with two errors, and the promised "one honest line" does not help. Make both maps optional (`[K in Kind]?`, and `!` at the one call). Tried in the merged tree: the type check is green and a bill with `bankMatched` reads "not known".

## With the batches (throwaway worktrees, 30 December, 22:00 UTC)
| | 293 `89f8447c1` | 294 `a03838283` | 295 `8b2c8eb72` |
|---|---|---|---|
| with main | holds it | holds it | one commit behind, merges clean |
| `config-statements`, `refusal-words` | green | green | green |
| new silent places | none | `amountMatching` | `placedThings`, `readyBefore` |
| both type checks | green | **RED**, MUST 4 | green |

Conflicts are the same three each time: `ci.yml`, `package.json`, `reachability-producers.ts`. The joiner takes the batch's side and runs `node scripts/regen-shared.mjs`; `--check` is green after that. `repository-hygiene`: one red in all three, "matrix lock ...", which wants a real Docker; it is red here without a merge too.

## The claims of the record
1. "None is silent": **false**, MUST 3. 2. "Unknown never reads holds": **false**.
3. "829 pressed, none refused": RAN, 236 and 593, none refused. **But it presses what is easy** (READ, `config-world.ts`): it fills in every box, takes the check's own example values, brings linked records to the asked stage first, and leaves out every type with a finding. It shows that one good way exists, never that no bad one does. It could not have found one of the 15. Add a second pass: optional boxes empty, linked records left where they stand.
4. The 18 designs are told: RAN, 150 unit tests green. 5. Wrong designs refused: RAN, 11 and 1 green; `setup-check` on PostgreSQL 5 green.
6. 57 faults in 124 designs: RAN, 57. 7. Speed: RAN, 39 ms, 885 questions; ten times 0.7 s; median 20 ms.
8. The list, 57 / 9 / 40 / 11 and 37 places: RAN with 293. 9. No product file changed: READ, six new files, nothing else.
10. "What nothing uses is gone": **not quite**, see below. NOT CHECKED: the ten findings called new, one by one; the full suite.

## SHOULD
- **An ordinary rule reads "does not fit".** "When State is Cracked, Reason is filled in" is what Customize offers, and works. The check always tells it, and its cure (a must, or let it pass) spoils the rule. No block uses `mustWhen`, so an owner cannot make it good. Make it a hint until a box can say it (RAN 11 and 25, right ones).
- **Rights by company.** Without the owner among the people, each company where nobody makes visits reads "nobody can" (RAN 22, right one). Name it once, not for each act.
- **Hangs on a name** (RAN 35): a check at Edit with the same message as one at New is not looked at (`twice` compares `says`). Compare the rule. The application let that edit pass, so no harm is shown.
- An approval of changes "while Agreed" is told of Draft too, where the edit goes (RAN 27).

## The code: 7,294 lines
- Nothing calls `demandFirst`; no block uses the want `right`; `mustWhen` lives only inside `act-behavior.ts`.
- `act-behavior.ts` and `code-ring.ts` (1,322 lines) and `insideOf` serve no block of today, only tests. They could wait for the first engine that states itself. The plan wants them now: the owner's choice, no fault. RULE ZERO: no trade, type or field is named (READ).

## "Not known": how often, and by what (RAN, 124 designs)
No whole design reads "nothing found": our own engines alone prevent it. Of 2,122 own types 145 hold, 141 do not, 1,836 are not known.
| Cause | Designs | Types | Found clear once this is stated too |
|---|---|---|---|
| 1. `timeClockRules`: names no type, so it takes all of them | 44 | 1,170 | 433 |
| 2. invoices: `openItems`, their postings, Issue, Void, Apply | 97 | 984 | 1,069 |
| 3. counts of lines (`progressLinks`, `progressMeasures`) | 56 | 195 | 1,138 |
| 4. receiving and posting (`documentPosting`) | 73 | 333 | 1,251 |
| 5. lines that take stock (`lineStock`) | 52 | 97 | 1,348 |

Order the next pieces so. The first is cheap: let it name the types that have a clock. The last column leaves out what one type takes over from another, so it is the most that can be won.
