# BEHAVE-1: can the inside of an engine be blocks, with an exact check?

**Yes, for the two acts tried, with one condition: somebody first has to list everything the act can refuse.** Nothing of this is merged and no company meets it.

**What it is.** An act is one press: "correct stock", "make a booking". Inside it are questions with fixed answers: is this item followed by batch or not, does the company want a reason or not. Each answer now says in plain data what it needs, which box it shows, what it fills in by itself and what it refuses. A check reads that for every possible combination and tells four faults: something is needed and nobody asks for it; a box nobody uses; a box that has to be filled in and does not say so; something is asked for and then refused.

**Does it hold in the real system?** Every combination of both acts (192 for stock, 160 for booking) was pressed in the real program with exactly the boxes it shows. None was refused. Then each box that must be filled was left empty once (736 and 384 times): each time the act named the missing thing.

**What it found that is wrong today**
1. *A dead end.* An item is shared by all your companies. If company A follows it by batch and company B does not use batches, then B can neither add it nor take it off: without a batch number it is refused, with one it is refused too. Shown in the real program.
2. *The reason for a stock correction is always needed, and its box does not say so.* The same holds for the batch number, for "what happened" where the company wants it, and for the two places.
3. *Two boxes for one place.* "From" and "To" both stand there, and one of them is refused each time.
4. *A cost nobody can type.* Something is found, stock is in the books, its cost is not known, and the yes is asked in a transfer's review: the cost is needed and that page has no box for it. Read in the code, not pressed.
5. *Booking: a missing start or end is reported as "the calendar is wrong".*

**An example to follow.** A company does not want to give reasons, has one store room and an item without batches. It sees two boxes: item, quantity. Reason, place, unit and day are filled in. Another company follows the same item by serial number: it sees item and serial number, and no quantity, because one number is one piece.

**What it does not do**
- It cannot find a need that nobody listed. The list comes from a script that reads the code; the script sorted 8 of 10 by itself for stock and 6 of 10 for booking, and of those some wrongly. The rest took judgement. A wrong list makes the check wrong.
- It does not see a filler that puts in the wrong thing. Only pressing it in the real program shows that.
- Stock that is in the books was left as it is. So was everything that protects: nothing below zero, closed days, rights, once only.
- Three answers have no place yet where a company could choose them: no reason, the day always now, a fixed length of a booking. The proof gave them by hand.
- Starting to follow an item by batch when pieces of it already lie there is an act of its own. It is not made here.

**Size of the whole job.** Eight engines, about 4,450 refusals; about 1,540 of them the script cannot sort alone. These two acts were 654.

---
# For builders
Marks: `RAN` (ran here), `READ` (with place), `NOT CHECKED`. Base `412a72fd2`, Node 22.22.2, PostgreSQL 16, 4 cores.

## 1. The contract: `packages/canonical-model/src/act-behavior.ts`
| Part | Says |
|---|---|
| `ActContract` | `act`, `values` (name of each value), `always` (the core), `choices`, `impossible` (which answers never meet, and what makes sure of it) |
| `BehaviorChoice` | the question, `width`, `after` (the value that must be known before it can be answered), `answers` |
| `Behavior` (one answer) | `needs` {value, refusal}, `shows` {value, must, empty}, `fills` {value, with, whenEmpty}, `refuses` {value, refusal}, `runs`. Each line may have a `when` over other choices |

- It is the inside of an act of a part: `EnginePart.acts` names the act, the contract says what is in it. Nothing registers here, so there is no second register (READ `engine-parts.ts:23` on `packet/BOOKS-PARTS-1`). Tying the two is one field on the part and was NOT done.
- `width` has a fifth value that the brief did not name: `press`, for "add" or "take off". The button is the answer.
- `after` was not planned. "How is this item followed" cannot be answered before the item is known. Without it the act told a person that the *number* had no box when the *item* was missing. RAN: found by leaving out each must, not by thinking.
- `demand` is the only way to ask for a value; it takes a declared must and throws a `TypeError` for any other (RAN, unit). `completeAct` refuses what is not taken, fills, refuses values without a box, then demands.
- A company's own boxes and code: `act-behavior-own.ts` turns fields and logic blocks into the same words. A must of a block on a field that may stay empty is reported as *unmarked must* (RAN on made-up fields). `logic-block-use.ts` is unchanged. NOT CHECKED against a stored company design.

## 2. The check: `checkAct(contract, composition?)`
- **Which choices touch a value:** those its rules stand under, and every choice tied to them through `impossible`. No other choice changes a rule about that value or forbids an answer beside it, so leaving it out loses nothing. That each tied group has a possible answer at all is looked at first.
- **Answers no rule tells apart** are listed once ("by batch or by serial number").
- **Exact:** RAN against a second version written the slow way (every combination of all choices, every rule asked again) on 4,000 made-up acts from a fixed seed. It found one real mistake in the check: an `impossible` over a single choice that forbids all its answers was not noticed. Cured.
- **The smallest combination** is the fewest answers under which the fault stands whatever else is chosen (RAN: chosen alone, the fault stands and needs nothing more).
- **Too many:** above 1,000,000 combinations of ONE value nothing is listed, and the check says so as a fault, `not checked`. Measured on the worst shape (all choices speak of one value, three answers each): 10 choices 0.2 s, 12 choices 1.9 s, 13 choices (1.6 million) 6.3 s. The real acts list 8 to 48.
- **Two places:** `checkAct(contract)` when we build; `checkAct(contract, { chosen, own, values })` for one company. No product door calls either.

**What it says of today's stock act, from the declarations alone** (RAN):
`DEAD END With How the item … is followed: by batch; Lots and serial numbers in this company: off: "by batch" cannot do without the lot or serial number, and "off" refuses it.` There are 13 findings over 10 pairs of fault and value: dead end number; hidden must unitCost; unmarked must fromPlace, toPlace, number, reasonCode, reasonNarrative; useless box fromPlace, toPlace, number. Today's booking act: none. Both acts as blocks: none.

**Faults on purpose:** 16 put into copies, four of each kind, over stock (7), booking (5) and the made-up type (4). All 16 noticed by their right name (RAN). **Tried and missed, 4:** a filler that gives the wrong thing; a must that is filled and declared by nobody; the wrong code behind a button; something called impossible that is possible. These need the run on PostgreSQL. For the first of them that was tried: with "BOX" filled in as the unit, `stock-correct-behavior.test.ts` failed at once with `INVENTORY_ITEM_UNIT_MISMATCH` (RAN; the other three NOT CHECKED).

**A type nobody knows:** "look into a hive", weighed by hand or by a scale. Contract, check, faults and press ran with no shared line changed (RAN, unit). It has no table of its own in PostgreSQL (NOT CHECKED).

## 3. The list of refusals: `refusals.mjs`
It walks from an act's entry through calls (TypeScript checker), callbacks, SQL named in strings, SQL functions and triggers. An act file `acts/<act>.json` says where it begins, what is `fixed`, where the walk stops and why, and what a hand sorted. Result: `acts/<act>.tsv`, with place, kind and who sorted it. The platform below the engines (gateway, sign-in, record writer) is not walked.

| Act | Refusals | Guard | Must | Moment | Sorted by the script alone | Left | Script put right by a hand |
|---|---|---|---|---|---|---|---|
| correct stock | 510 | 419 | 50 | 41 | 411 (81 %) | 99 | 41 |
| make a booking | 144 | 92 | 5 | 47 | 88 (61 %) | 56 | 13 |

- **So the script is wrong on one in ten (stock) to one in seven (booking) of what it sorts.** It goes by words and by what a condition looks at. Only refusals it called `must` or that a rule touched were looked at one by one; 77 (stock) and 71 (booking) stand on the script's word alone.
- **It had two holes, both found by running, not by reading:** a code picked by a condition (`INVENTORY_ADJUSTMENT_REASON_REQUIRED`), found by the back-door test; a refusal returned as text and raised by the caller (`booking.resourceTimeOff`).
- **What it cannot see:** 53 and 25 calls through an interface; 3 writes to tables known only at run time; refusals PostgreSQL makes itself (a wrong number format, NOT NULL, foreign keys); SQL changed by a migration at run time (5 migrations do that; whether they touch these acts is NOT CHECKED).

**The back door** (`test/unit/act-refusals.test.ts`, RAN, 22 s): fails when the code has a refusal the list has not, one without a kind, a must no contract declares, or when an act made of blocks refuses for a missing value anywhere but in `demand` / `demandFirst`. The two PostgreSQL tests fail when a refusal is met that is in no list.

## 4. Correct stock
**Choices hidden in the code today** (READ; `S` = `inventory-posting-service.ts`, line numbers of the base)
| What | Where | It is |
|---|---|---|
| sign of the quantity | executor `:1444`, `:1581` | choice (the button) |
| how the item is followed; number switch of the company | `S:6595`, `S:6515` | one choice, kept in two places: that is the dead end |
| reason requirement `codeOnly` / `codeAndNarrative` | `S:6748` | choice, without the answer "nothing" |
| below zero `reject` / `allow` / `allowWithFlag` | `S:6978` | choice inside a guard; left there |
| approval above a threshold | `S:6748` | moment: depends on the quantity |
| days back, closed day, no forward date | `S:6821-6913` | guard with a number |
| stock in the books, cost known | `stock-difference.ts:385` | choice; NOT split |
| reason `OPENING` | executor `:1520` | a second act behind a reason code; NOT split |
Wanted and missing: no reason, day always now, the one place filled in, no quantity for a serial number.

**What was built:** `stock-correct-behavior.ts`: today's rules as data (`CORRECT_STOCK_TODAY`), the act as blocks (`CORRECT_STOCK`, 6 choices, 15 answers) and a core that ends at the same saved document and the same Post. **The guards were not split.** Post had to learn one thing it cannot see in the document: that this company does not follow an item another one follows. It is held only while the act runs (`numbersAreByCompany`), and then also looks at this company's own history only.

**Proof** (RAN)
- Dead end on PostgreSQL: without a number `INVENTORY_TRACKING_NUMBER_REQUIRED`, with one `INVENTORY_TRACKING_SWITCH_OFF`. The blocks add and take off there. Known from reading, now shown.
- 192 of 192 combinations through the shipped application; 736 musts left out, each refused by its declared name.
- Against today, 160 cases from a fixed seed: the same rows in all 160 (44 posted, 116 wrote nothing in both). The same outcome in 133; **27 differ in the name of the refusal**: 26 have something missing, which the blocks tell first; one had two other things wrong at once. In 16 of the 27 today's answer comes from the record writer (`MODULE_…`), before Post is reached.

## 5. Make a booking
**Choices today** (READ): kind `unit` / `pool` / `class`; time in days, hours or `now` (`0053_booking_authority.sql:65`); scheduled or tracked. Guards or moments: plan, days off, blocks, eligibility, owner state, revision, approval. Wanted and missing: always one, a fixed length, right away, firm at once.

**What was built:** `booking-make-behavior.ts`, 7 choices, 15 answers, ending at the same `platform.booking_apply` for hold and confirm. No SQL changed.

**Proof** (RAN, on the diary itself with the fixture of `booking-commitments.test.ts`)
- 160 of 160 possible combinations (192 less 32 impossible); 384 musts left out, each refused by name.
- Against today, 240 cases: the same rows in all; the same outcome in 170; the other 70 all have something missing and differ in name. 38 of them: `booking.invalidCalendar` today, `booking.invalidInterval` by the blocks.
- **Not run:** the refusals of the TypeScript executor (`booking-capability-executor.ts`) are listed, but this proof enters below it, at the SQL door.
- READ, and none of the four faults: `refuseAsking` (`:488`) takes only 1 where the asking record is no line, and the set-up's action still asks "How many" (`booking-slot-kind.ts:886`). The check has no word for a box with one right answer.

## 6. Measurements
| What | Value | Command (prefix: `node --import tsx`) |
|---|---|---|
| Choices, answers, combinations, listed, check time | stock today 9, 20, 1152, 48, 0.6 ms; stock 6, 15, 192, 19, 0.15 ms; booking today 3, 7, 12, 8, 0.04 ms; booking 7, 15, 192, 13, 0.06 ms | `docs/design-notes/behave/measure-check.ts` |
| One stock act, median of 200 | today 212.8 ms, blocks 223.3 ms (one more read) | `BEHAVE_TIMES=1 … --test test/postgres/stock-correct-equals.test.ts` |
| One booking up to confirmed, median of 200 | today 112.3 ms, blocks 114.8 ms, while another test ran beside it | `BEHAVE_TIMES=1 … --test test/postgres/booking-make-behavior.test.ts` |
| Lines new | shared 719 (contract, check, own); stock 556; booking 328; script 641 | `git diff --stat 412a72fd2` |
| Lines changed / moved | 27 in one existing file / none | the same |
| Refusals of an act | table in 3 | `node docs/design-notes/behave/refusals.mjs acts/correct-stock.json acts/make-booking.json --short` |

**The only existing file changed:** `inventory-posting-service.ts`, 25 lines added and 2 replaced: one import, one question in `assertPostingMasters`, the company filter in `enforceTrackingHistory`. It is on the Critical list; without the act running it answers as before (existing tests, section 8).

**All engines of the manifest** (`node docs/design-notes/behave/refusals.mjs --engines`, 28 s, RAN). Doors are exported functions, open methods and `platform` functions. Acts are counted in the code (READ).
| Engine | Acts | Doors | Refusals | Sorted alone | Left for a hand |
|---|---|---|---|---|---|
| booking | 21 commands | 47 | 480 | 289 | 191 |
| billing | 2 capabilities | 118 | 288 | 159 | 129 |
| stock-posting | 11 postings | 56 | 2124 | 1524 | 600 |
| settlement | 6, on two sides | 21 | 151 | 119 | 32 |
| workflow | NOT CHECKED | 139 | 815 | 419 | 396 |
| ledger, as in the manifest | none | 5 | 3 | 2 | 1 |
| ledger, by its executor | 12 capabilities | 2 | 136 | 53 | 83 |
| open-item | 5 | 78 | 932 | 539 | 393 |
| docgen | 1 | 52 | 364 | 296 | 68 |

Counted once: 4,456, of them 1,541 left (without the extra ledger row). An engine's number includes what it reaches in shared files. **It is too low for the ledger:** the manifest gives that engine three read files and not its writer. "Sorted alone" here was not looked over by anybody; from section 3, expect one in ten to one in seven to be wrong. Refusals for each act of these engines were not worked out: that needs an act file for each.

**Clock:** `LOG.md`. Both contracts and both acts were written in the row "3+4", so that row is too long and the two PostgreSQL rows are too short.

## 7. What was hard, what surprised
- The list was the work, not the check. The check is small; the first walk gave 1,686 refusals for stock, and it took several rounds of saying where another act begins to reach 510.
- Running found what reading had not: `after`, both holes of the script, the mistake in the check.
- A must is often told by a guard's name (`booking.endpointUnavailable`, `INVENTORY_POSTING_INPUT_INVALID`). A person cannot act on that.
- One setting in two places (item and company) is what makes dead ends. `item_followed` of WHOLE.md A.6 is the cure in the data; this proof only bends Post while the act runs.
- If a company turns batches on for an item it already has without numbers, Post refuses (`INVENTORY_TRACKING_HISTORY_MISMATCH`). That is a guard and right; the start act of A.6 has to come with it (READ, not pressed).

## The recipe, for the next act of any engine
| Step | Done when |
|---|---|
| 1. Act file: entry, what is `fixed`, where another act begins and why | `--functions` shows no function of another act |
| 2. Sort what the script left; look over every `must` it named | no `?` in the `.tsv`; every must has a value |
| 3. Write today's rules as a contract, boxes from the released form | `act-refusals` passes: every must of the list is declared |
| 4. Run the check on it | its findings are read; each is a fault of today or of the contract |
| 5. Name the choices; say of each: choice, guard, moment | each `if` on a setting stands in the table |
| 6. Write the act as a contract, with fillers and runs, ending at today's door | the check finds nothing |
| 7. Every combination on PostgreSQL; leave out each must | none refuses; each refusal has its declared name |
| 8. Cases from a fixed seed against today | the same rows; each other name is explained |
| 9. Whatever 7 and 8 meet and the list lacks: back to 1 | the back-door test passes |

**Side by side:** different engines. Within one engine 1 to 5 for several acts at once; 6 onwards one after the other where they end in the same function (Post, `booking_apply`). **Before the second act:** where a company's answer is stored (`part_rows` in WHOLE.md A.4) and the tie to `EnginePart`; both are needed before anything of this can meet a customer.

## 8. Tests run
All RAN here. Start with `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test <file>`.
| Test | Result |
|---|---|
| `test/unit/act-behavior.test.ts` | 26 pass |
| `test/unit/act-refusals.test.ts` | 5 pass |
| `test/postgres/stock-correct-behavior.test.ts` | 3 pass (dead end, 192 combinations, 736 musts) |
| `test/postgres/stock-correct-equals.test.ts` | 3 pass (160 cases, the list) |
| `test/postgres/booking-make-behavior.test.ts` | 4 pass (160 combinations, 384 musts, 240 cases, the list) |
| existing: `stock-tracking.test.ts` with the changed Post | 18 pass |
| existing: two of the tests of `inventory-posting.test.ts` with the changed Post (one-way doors; written relations) | 2 pass; the others NOT CHECKED |
| existing: `booking-commitments.test.ts` | 44 pass, before any change; nothing it uses was changed |
| existing: `general-blocks`, `record-names`, `module-press-law` | pass; the last gives 4 new WARNINGS: the two new act files name their engine or its fields and are in no manifest. On `main` they would need rows there |

ESLint: clean on all new TypeScript files. Types: both parts of `pnpm typecheck` pass. (One run of `tsc` over the whole `tsconfig.json` at once, which is not the check of this repository, ran out of stack; whether it does so without these files is NOT CHECKED.)
The new tests are in no shard list and no `package.json` list: nothing of this is meant to be merged as it is. The full suite was not run.
