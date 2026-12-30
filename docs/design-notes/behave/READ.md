# PROOF-READ: are the three proofs right, and how large is the job?

**For the owner.** The idea holds: engines can be taken apart like blocks, and a design can be checked. But the check says "this is fine" too easily, and that has to be cured before anybody sees the word.
1. I made 28 wrong designs that a company could think of. The check called 18 of them good. Our compiler takes 15 of the 18. I pressed 13 of those in the real program: 11 were refused, and two workflows stood still.
2. One to follow: Order "Send" asks that the buyer's credit is above 9. That box stands on the Buyer, may stay empty and says nothing. The check says "holds"; "Send" is refused. That is the very thing you wanted to be rid of.
3. For the inside of an engine I tried 10 wrong acts; none was noticed. Five are holes in the check. For the other five its language has no word yet, such as "a reason is needed above 100".
4. Own code: the ring has three gaps by which a save stays refused for good. The button "go on without it" does not exist in the program yet.
5. The cure never went in "alone" with harm in what I tried. But the rule behind "alone" does not see everything: one cure of an approval quietly dropped the reason it asked for.
6. The job: **99 acts in eight engines, 88 of them about money, stock, bookings or rights**; 59 kinds of block still to be stated or finished; seven packets that connect it all, of which one can begin today.
7. The script that lists refusals was wrong on more than half of what it sorted by itself in six other engines. Somebody has to look at every one.

Marks: `RAN` (in `probes/`, start with `node --import tsx`; `*.proof.ts` with `--test`, `ICU_TIMEZONE_FILES_DIR` and the `fakebin` path of BEHAVE-1), `READ` (`file:line`), `NOT CHECKED`. Node was 22.24.0, not 22.22.2. The two branches share no file and merge clean. The lanes' own tests were not run again.
Short names: `check` = `canonical-model/src/config-check.ts`, `blocks` = `config-blocks.ts`, `act` = `act-behavior.ts`, `gate` = `customization/src/config-cure-changes.ts`, `cure` = `config-cure.ts`.

# 1. Verdicts
| Lane | Verdict | Why |
|---|---|---|
| BEHAVE-1 | **ACCEPT WITH CHANGES** | Contract and check are right in what they say. They say too little, and the list below them is weaker than told |
| CONFIG-1 | **ACCEPT WITH CHANGES** | The walk is sound; its statements are not complete, and a gap reads as "holds". Until M1 to M9 are in, the word shown is "nothing found" |
| CONFIG-2 | **ACCEPT WITH CHANGES** | Every cure is made of ordinary Customize changes (READ `cure:107`). Until C1 and C2 are in, nothing goes in "alone" |

## Musts for CONFIG-1 (all RAN with `probes/check-designs.ts`; "met" = refused in the application, `probes/designs-met.proof.ts`)
| | Story: the check says "holds" | Where | Smallest cure |
|---|---|---|---|
| M1 | "Close" wants a photo; no box says so. The design as a whole is "not known", the record type alone is "holds". Met | `check:1734` | An `open` without a record type makes every type its section names "not known"; if none is named, all |
| M2 | The buyer's credit (above). Quote: "when For is Customer, Buyer must be filled in", and no star. Both met | `check:1088` (own values, and only if always needed), `check:947` | Ask `marked` also of the linked record, and "needed when" for each case of the condition |
| M3 | Trial: Score 3 is taken, "Finish" locks it, "File" wants above 9. It stands there for ever. Met | `check:610` | Ask conditions on every way too: a value that fails, cannot be changed there, and no other way on = WHEN |
| M4 | "Give" refuses a second parcel of the same name, and the name is locked. "Send" wants two links to agree, and no link can change. Both met | `blocks:842`, `blocks:848` | `settled` names the act that changes THIS value, in THIS stage; an edit never changes a link |
| M5 | A button copies a number under 10 into a type whose check wants above 20: it never works. Met | `check:467` | A button also asks the checks at the save of what it makes, with the copied values |
| M6 | "Leave" also casts off the boat. "Cast off" needs a yes, and "Leave" has no place to ask: met, `needsApproval`. With a check on the boat that never passes, the Trip still reads "holds" | `check:533` | A step asks every need of the act it does, and takes over `shared` |
| M7 | The only approver works in the other company; and a role is asked to approve a record all companies share. Both met, `notDecidable` | `config-contract.ts:222`, `check:335` | A person has roles **per company**; the check runs for each company; a shared record has the owner alone |
| M8 | The clerk may "Give" and may not read a permit. Refused; the same clerk with the right to read goes through. (I took the right off by hand; Customize asks for it) | `blocks`, block `record` | Each act of a person takes the right to read its record, as `link later` does |
| M9 | A workflow ends a permit the moment it is made, though "End" begins later; one gives a pass that needs a yes; one makes a trip without its day. No word, not even "not known". Two were run: they stand still (`SUSPENDED confirmation-required`). So did my control, a plain first move | `check:1312`, `check:1360` | Ask of `does` what is asked of `proposes`, in the stage where the workflow starts, and whether the act may run without a yes at all |

Also called good, and refused by today's compiler: a check for more letters than the box takes; an approver who may not read; an unknown section. **Noticed:** the approver who left (RAN). **Customize refuses already**, in good words: Close waits for the photo and the photo for Close, also over three types; a must hidden from the role that gives it; a step that waits for its own act.
Of the 28: 18 good, 6 noticed, 2 stopped by Customize, 2 "not known", which is right (a program that always says no; two stored numbers compared).
**The three roads pressed that the lanes had not:** workflows (M9), a link that is changed (M4: "unavailable"), the booking executor above its SQL door (B5).

**Ring, also CONFIG-1** (RAN `probes/ring.ts`, real isolate):
The refusals by the check below are what the design's own check says of those values (READ); the ring's answers were run.
- R1. Grade "low" and place "low" are each stated, a check refuses the two together, the program always gives both. The ring lets it through; the save is refused by the check, and "go on without it" is offered only when the ring stops. Cure (`check:1065`): ask all stated answers together.
- R2. It states 0 to 5, a check wants above 9: "holds". Only lists are compared, not bounds (`blocks:1370`). Cure: hand over all three kinds of answer.
- R3. The program alone writes a must. It breaks, somebody goes on without it, and the must is empty: no box is typed by anybody. Cure: such a design is WHERE, unless a box opens then.
- A no beside the reason port is caught, but called "gave something other than it declares" (`code-ring.ts:100`). Should.

## Musts for BEHAVE-1 (RAN `probes/acts.ts`)
| | Story | Where | Smallest cure |
|---|---|---|---|
| B1 | Oil is worked out from the wick, the wick from the oil: nothing found, and the act's own code refuses. "The one place" in a company with two: the same | `act:35`, `act:183` | A filler says which values it needs and whether it may find nothing; a ring, or a must that rests on "may find nothing" without a marked box, is a hidden must |
| B2 | One answer fills in the day, another refuses any day: nothing found, because no need stands beside it | `act:173` | Filled and refused = dead end |
| B3 | How the oil is followed is known after the wick, and the other way round; each box stands under the other's answer | `act:335` | Follow `after` as a ring over all choices, not only those with the same value |
| B4 | A second company without a calendar cannot correct stock at all. The list calls that a **guard** (`0073_business_calendar.sql:170`, `:202`), so the check is silent about a thing to be filled in elsewhere | `acts/correct-stock.tsv` | A fourth kind, **set-up**: value, page and right; it becomes a need between blocks |
| B5 | Above the SQL door 5 of 11 left-out musts of a booking are refused under another name: `invalidCalendar` three times, a bare "execution failed" for an empty thing and an empty amount (RAN `probes/booking-press.proof.ts`) | `booking-capability-executor.ts` | Prove step 7 of the recipe at the gateway, where people press |

**No word in the contract, so no fault can be told:** a must that hangs on a number; one answer wants more than the other allows; who may see or give a value; two companies in one act; a program that is not there. Words needed: `atLeast`, `atMost`, `neededWhen`, `right`.
**Shoulds.** `empty: 'none'` silences "useless box": let `shows` name who uses it. The script follows every branch of a `switch` although `fixed` names one, and does not see SQL whose name is a variable (`ledger-capability-executor.ts`). Its "wrong on one in ten to one in seven" does not carry over (2.2). The ledger has 29 acts, not 12.

## Musts for CONFIG-2 (RAN `probes/cure.ts`)
| | Story | Where | Smallest cure |
|---|---|---|---|
| C1 | "Send" needs a yes that also asks for a reason. One person works there. The cure takes the approval off and on again, **and the reason is asked no more**. The person reads only about the yes | `cure:602`, `cure:714` | Carry `argumentFields` over, and let the gate compare what an act `shows` |
| C2 | The gate sees nothing when a cost hidden from a role becomes visible, a files box goes, or a block added next month is taken off. No way does that today; a new one could, and would go in alone | `gate:64`, `gate:387` | Turn it round: "alone" only if nothing but listed sections differ. All else is a yes |
| C3 | The stage "Given" is missing. "Make it Given" from Asked goes round what "Check" asks one stage earlier; the question does not say so | `gate:293` (`:321` looks only at actions into the same stage) | Compare which stages can be reached without each need, before and after |

**The gate rule by rule:** `drops` misses a need called `open`, what an act shows, and all without a statement. `gives` misses a new act under a right somebody has: "may be changed later" lets every editor turn a link round (READ `cure:372`; one live finding goes in alone that way). `money` is a hand-made list: ordered costs, the price catalogue, the books' own names and the comparison of papers are not in it. `returns` and `closes`: no hole found. `storedProblem` caught the one stored thing I tried (a list that no longer asks which company). Of the cures I tried none lost something stored, and none let somebody see more.
**The 27 without a cure** (counted again, RAN: live 1 alone, 0 choice, 22 yes, 27 none; open 16, 5, 18, 0). By shape: 10 a value an action asks for, 8 a check before an action, 2 a credit limit without its customer, 2 a button that leaves a link empty, 5 one test design with a list taken off.
| New general change in Customize | Cures (READ from the shapes, not built) | Cost |
|---|---|---|
| **A live action asks for a value itself** (today only a new action can) | the 10; 6 of the 8, if a check may then read what was just typed | small: the design has the place (`argumentFields`); the page must learn numbers |
| **A live box is a must from now on** | the other 2 of the 8, and the 2 credit limits | middle: a check at making, old records spared as rules do today, and a star |
| **Take a rule or a condition off an action** | an answer to 20, always a yes | small to middle |
The first two cure 20 of 27.

## The refusal list: 60 drawn at random (RAN `probes/draw-refusals.mjs`, seed 20261230; each opened)
**5 of 60 are of the wrong kind**, none so that the check lies: `booking.resourceBlocked` (a moment, not a guard); record changed since the review, and draft no longer there (both moments); "opening stock only adds" (a value refused, not a must); "this source is reserved" (a guard). Looking on purpose at every guard whose name speaks of something missing found the two of B4, and those do make the check lie.

## General?
No trade, record type or field is named in the shared files (searched). `config-blocks.ts` names engines, as statements should; the money list of the gate does so too, and should be said by the engines. **Rules that work for one shape alone:** a value must be a field or a link of the record (`check`, `#given`), so a file, a signature or a value inside an act needs a change in the walk; a right must stand in the design, so the platform's own right to attach a file reads "is not there any more" (RAN `probes/two-kinds.ts`).

## The two contracts as one (RAN `probes/joined.ts`, `joined.proof.ts`)
```ts
interface Value { id: string; is: 'field' | 'link' | 'file' | 'inAct' | 'setUp'; label: string }
interface Need {                      // both lanes
  value?: string; want: Want; where: Where; when?: When;      // `when`: other answers, or a condition on values
  refusal?: string; otherwise: 'refuse' | 'warn'; says: string; cure: string }
interface Act {
  actId: string; block: string; label: string; entityId: string;
  by: By; from?: string[]; to?: string; also?: Step[]; makes?: true;        // between blocks
  shows: { value: string; must: boolean; empty?: string; usedBy: string; when?: When }[];
  fills: { value: string; with: string; from: string[]; mayFail?: true; whenEmpty?: true; when?: When }[];
  refuses: { value: string; refusal: string; when?: When }[];
  needs: Need[];
  rights: { permissionId: string; to: 'press' | 'read' | 'inside' }[];      // of the engine too
  inside?: { choices: BehaviorChoice[]; impossible: Impossible[];
             answers: { company: string; from: 'setting' | 'part'; chosen: Record<string, string> }[] };
  binds?: Record<string, string>;     // value of the act -> box of the record; absent: the act asks
}
interface Person { name: string; seat?: 'owner'; roles: { roleKey: string; companies: string[] | 'all' }[] }
```
**Carried through:** a made-up "Storm check" with a role, a stage and a workflow; "Put it right" corrects stock. All given and marked: holds, and posted on PostgreSQL. Reason without a star: *marked*, and `INVENTORY_ADJUSTMENT_REASON_REQUIRED` when pressed. No reason wanted: holds. By batch, nothing gives one: *what*. The press was the act of BEHAVE-1 with the same answers; the record type itself was only checked.
**What did not fit:** (1) a value that is refused has no word between blocks: two companies, one box; (2) the right to post stock inside is asked of nobody: Kim reads as able; (3) nothing ties an answer to the **setting**: with "a reason" chosen and the company set to "and what happened", the check held and the press was refused; (4) `width: company` meets one design for all companies, so the check runs once for each; (5) the workflow, M9.

# 2. How large it is
## 2.1 The acts (RAN `probes/act-list.mjs`; every act with entry and end in `probes/acts.tsv`)
| Engine | Acts | Critical | Ends in | Side by side? |
|---|---|---|---|---|
| booking | 21 | 21 | `platform.booking_apply`, all | no |
| billing | 2 | 2 | writer of drafts (open item); `billing_publish` | yes |
| stock-posting | 12 | 12 | `inventory-posting-service.ts` Post, all | no |
| settlement | 11 on two sides | 11 | one method each for post, void, settle, reopen, confirm | five lines; both sides together |
| ledger | 29 (8 bank, 4 fixed assets, 4 costs of goods, 13 others) | 29 | its own SQL door each; 30 doors end in `ledger_write_entry` | doors yes, the writer no |
| open-item | 8 | 6 | `open_item_post`; sending apart | sending yes |
| docgen | 6 | 4 | create of the target; draft writer (3); take back; move lines | four lines |
| workflow | 10, listed by hand | 3 | a SQL door each; "do a step" ends in the act it does | yes |
| **together** | **99** | **88** | 3 of them are proved: adjustment, hold, confirm | |

**Queues** that cannot be shared: booking 21, Post 12, `open_item_post` 6, draft writer 4. All others run beside them, so the longest queue is booking. Steps 1 to 5 of the recipe run side by side everywhere. **Not counted:** engines outside the manifest (fulfilment, receiving, custody, time clock, work log, tax, documents, import), and the kinds of step behind buttons (`step-catalog.ts`), which are doors to these acts.

## 2.2 Steps 1 and 2 for six more acts (RAN, `probes/acts/*.json`, `clock.txt`, `date -u`)
| Act | Refusals | Sorted alone | Left | Sorted alone, overturned by hand | Musts | Minutes |
|---|---|---|---|---|---|---|
| settlement: confirm an order | 58 | 49 | 9 | 17 | 3 | 1.4 |
| open-item: take a payment off | 100 | 76 | 24 | 35 | 1 | 1.3 |
| docgen: make a record | 88 | 65 | 23 | 27 | 2 | 0.7 |
| ledger: close a month | 50 | 31 | 19 | 12 | 5 | 0.7 |
| workflow: say yes | 48 | 30 | 18 | 18 | 0 | 1.0 |
| billing: make the bill | 369 | 205 | 164 | 148 | 23 | 1.2 |
| **six** | **713** | **456** | **257 (36 %)** | **257 of 456 (56 %)** | **34** | **6.2** |

- The script said "must" 259 times; 34 musts are left. Most of the others are "storage is missing" checks. One rule ("checks its own arguments, so a must", `refusals.mjs`, `sort`) makes most of that.
- **Read the minutes with care.** They are of an agent, and the rest was sorted in groups by code and function, not one by one; for billing by file. Steps 3 to 9 are not in them. BEHAVE-1 needed 62 minutes for the whole recipe on two acts, contract and check included: the only measure there is of a whole act.
- At least 7 of the 34 musts lie on **another** record or page: what a customer's limit is counted in (2), first day of the books, calendar, source of a copy, prices (2); the tax code of an item comes on top. That is the fault the owner named.

## 2.3 The kinds of block still to be stated (RAN `test/helpers/config-kinds.ts`, same counts: 40, 11, 8; easy or hard is my judgement)
| | Kinds |
|---|---|
| **By hand, easy (14)** | copy a record, fill lines, file import, address, partner codes, meter reading, due again, stage deadline, record that follows, budget, monthly books, end a posting rule, due terms, prepared bills |
| **By hand, hard (26)** | *money:* open item, its use, carry-in, its accounts, held money, own company bills, sales tax, posting rule, result mark, journal cost object, stock costs, cost plan, price version, price rule. *time:* entries, clock rules, work log. *files:* files box, upload category, consent, signature slot. *who sees:* role reads, outside view, outside page, customer link. *count:* taken limit |
| **Not tried (11)** | 6 ask nothing (map, layout, looks, list colours, a button for an action, form suggestions); un-narrow and remove rule are easy; cost lines, paper comparison and ordered cost need a design first |
| **With their engine (8)** | 4 bookings, stock by lines, labour cost, time corrections, day clock |

**Two stated by the clock** (19:40:31 to 19:41:02, both, statement and two designs, **not** pressed): *Copy a record*: easy; it finds at once a copy that a new must has broken. *Files box*: hard; twelve lines are written fast, and then the walk needs two changes (a value that is no field; a right of the platform). Step 7 of the recipe, the pressing, found all eight errors of CONFIG-1 and is the larger part.

## 2.4 The packets that connect it
Open branches that hold files now: BOOKS-PARTS-1, CURRENCY-1, BOOKS-START-1 (READ, `git diff --name-only`). BATCH-291 is on main since 16:13 today, so the proofs stand one merge behind.
| Packet | Files | Held now by | Waits for |
|---|---|---|---|
| 1. **The joined contract**, with M1 to M9, R1 to R3, B1 to B4 | `config-contract`, `config-check`, `config-blocks`, `act-behavior`, all new | nobody | nothing: **can begin today** |
| 2. **Where an answer is stored; tie to `EnginePart`** (PARTS-1, PARTS-2) | `engine-parts.ts`, `placed-things.ts`, compiler, a migration, both gateways | all three | the three branches, then PARTS-1, then PARTS-2 (WHOLE.md E) |
| 3. **The check in Customize's funnel**, warning only | `customization/src/candidate.ts` (free), `postgres-provider/src/customization-service.ts` | all three hold the service | 1; the service after CURRENCY-1 |
| 4. **When people change** | `apps/api/src/staff-decisions.ts` (free), the files of the staff review | all three hold one of the review | 1, with roles per company (M7) |
| 5. **The form from the contract**: stars, no box unused | `surface-runtime.ts`, `move-questions.ts` (free), the interpreter | CURRENCY-1, BOOKS-START-1 | 1, 2 |
| 6. **The ring in the host**, and "go on without it" | `logic-block-binding.ts` (free), interpreter, a right, a migration, a page | interpreter: CURRENCY-1 | 1. The must a program can empty: at once, by itself |
| 7. **The cure**, with C1 to C3, then the two new changes | `config-cure*` (new), `change-kinds/index.ts`, `apply/` | index: all three | 1 and 3; "alone" last of all |

After 1 and 2 the engines go side by side by the queues of 2.1. Critical, one full run and one read each: 2, 4, 6, 7 and every engine act marked critical.

## 2.5 What a merge takes now (RAN `gh api`, `git log`; the last eight, all UTC)
| Batch (PR) | First commit of the join | Merged | Hours | Opened to merged | Full runs before the queue | Run in the queue |
|---|---|---|---|---|---|---|
| SCREENS-JOIN-1 (387) | 28 Dec 03:40 (first merge) | 28 Dec 22:08 | 18.5 | 2.4 h | 2 red | 1 min |
| 284 (388) | 28 Dec 02:56 | 29 Dec 01:26 | 22.5 | 3.7 h | 1 stopped, 1 green | 1 min |
| 285 (389) | 28 Dec 13:20 | 29 Dec 03:12 | 13.9 | 3.5 h | 1 red, 1 green | 1 min |
| 286 (390) | 28 Dec 15:25 | 29 Dec 16:47 | 25.4 | 9.7 h | 3 red | 55 min |
| 288 (392) | grew out of a lane: NOT CHECKED | 29 Dec 22:57 | | 2.3 h | 1 red, 1 green | 1 min |
| 289 (393) | 29 Dec 06:57 (first merge) | 30 Dec 09:06 | 26.1 | 4.8 h | 1 red | 36 red, 39 green |
| 290 (394) | 29 Dec 21:00 | 30 Dec 11:08 | 14.1 | 2.0 h | 1 stopped, 1 red, 1 green | 1 min |
| 291 (395) | 29 Dec 21:01 | 30 Dec 16:13 | 19.2 | 4.8 h | 1 red, 1 green | 1 min |

**A green full run: 36 to 55 minutes** (five looked at: 905 to 928 jobs, 700 to 1,030 machine minutes, longest job 20 to 27). **A batch: 14 to 26 hours from join to merge, middle 19; 8 in 42 hours**, because joins overlap. No batch in the table went without a red or stopped full run. So the clock of the plan is the merge and the queue behind one function, not the writing.

# 3. Not checked
The steps of a paper, signatures, files on PostgreSQL, bookings on the page; whether a suspended workflow can be let go on by a person; the first press of "Leave" after the boat got its own yes; the wrong designs with a second company made through the page (I moved the role by SQL); the times of steps 3 to 9 for any new act; the cost of the new changes in Customize (estimates).
