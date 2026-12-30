# FIT-WORK: clocked time, work log, planning of work, counted progress

**For the owner, in plain words.**

**What a small business meets today that it should not.** Not much, and nearly all of it in Customize. Nothing about working time stands on the shop's own pages, with one small exception: "Worker" is a role you can give any customer. But as soon as the cleaner makes one record type of her own, "Cleaning visit", Customize shows her three forms about staff she does not have: Time entries, Work log and Time rules ("one job at a time; entries open more than 12 hours are marked"). The last one is a rule for a clock she never added.

**What is wrong today, whoever you are.** Take a clock off again while somebody's clock is running, and that person is stuck. I ran it: the page still says "Your day, since 08:00", she presses End the day, and it answers "Time could not be recorded. Try again." With a second kind of job it is worse: she cannot stop the old clock and cannot start one on any other job either. Nobody is warned beforehand. Adding the clock again frees her.

**What the biggest one lacks.** One rule about clocks for all five companies together. No way to bring in hours from before the day a person was connected to the system. One work plan for each kind of work, and at most 2,000 open pieces in it. A work log without photos, corrections, or a kind added later.

**What I propose.** Keep one clock, one log, one plan. Each stays as small as the company needs, and grows by one part at a time.
1. A clock can always be stopped by its own person, whatever was taken off since; and each part gets a proper way off.
2. "Time rules" comes with the first clock and not before. The offers for a clock and a log become one line each, shown when somebody looks for them.
3. The system connects a person to their sign-in by itself, in the same yes that lets them clock.

**One worked example.** The repair shop has six people. The owner says: "I want to know how long a repair takes." The assistant offers one thing: people press Clock in and Clock out on a repair. It names the four people who may, and asks for one yes. Monday they press; the repair shows 3 h 15 min. No breaks, no approvals, no reasons, no whole days: none of these words appear. In March somebody forgets to clock out. Then, once, the system says: "Somebody can be named to put time right. Add that?" In June the bookkeeper asks for breaks; that is one more part. The driver and the bookkeeper never see a clock.
The cleaner who works alone never meets any of it.

---
Everything is about main `412a72fd2`. `RAN`: I ran it and saw it. `READ`: read in the code. The rows of every part, with file and line, are in `WORK.json`.

## How it was measured
- **Probe 1**, shipped application and a made-up type "Cleaning visit", Customize drawn by its own code (`renderCustomizeScreen`), legends counted by a script: 29 forms with nothing added, **39** with one own type, of which **3** are of this lane; 41 once it has a clock. RAN
- **Probe 2**, the same design: each change of this lane applied, and what it adds listed from the operations, rights, reads and page actions. RAN
- **Probe 3**, the assistant: the list of kinds it reads first (`drafterCatalogLines`): 109 lines, 13,015 characters; **6 lines, 572 characters** are of this lane, also for a company without a clock. Its longer second prompt holds nothing of this lane then (0 lines), and 18 lines after a clock was added. RAN
- **Crawl** of the shipped application in the local demo, without Customize and without opening single records: 69 pages. One names this lane: the form of a role, with the choice "Worker". RAN
- **Taking a clock off while it runs**, twice, through the pages and the running application. RAN
- Existing PostgreSQL files, unchanged, here: `time-clock` 30 of 30, `work-plan` 19 of 19, `clock-corrections` 16 of 16, `work-log` 21 of 21. RAN

## 1. The core

| Engine | What must be there before the first real use | Truly needed? |
|---|---|---|
| Clock | An own record type with a page, owned by a company (`canonical-model/src/block-host.ts:77`) | Yes. But a shipped type cannot have a clock at all |
| | "Add Time entries" and which type | Yes |
| | The rules: 12 hours, one job at a time | Filled in by the system with the first clock (`customization/src/time-clock.ts:305`). Good |
| | For each person: a contact, the role "Worker" on it, and a link made on Manage staff, by a record ID (`apps/api/src/staff-identity-http.ts:382`). Without it: "sign-in is not linked to a worker" (`0398_time_rules.sql:874`) | The entry needs to know whose it is. The system knows that already: it is the signed-in person. **All three can be made by the system** |
| | Two rights for each type: clock in, see time | Yes, both; offered together |
| | The company's calendar | Yes, for the day an hour belongs to. Setting up the company makes it. The refusal sends people to "Settings" (`runtime/src/time-words.ts:336`), where no page sets one: the only writer is called when a company is provisioned (`0073_business_calendar.sql:374`) |
| Work log | An own record type; four answers: heading, kinds or not, which kinds, who may write | Only the type. The other three have a good default |
| Work plan | An own type with a list, stages, a number for its hours, a link to a person or machine; that person's working days and hours; what each stage means | All needed for a right answer. The meaning of stages could be proposed from "finished" and "first stage" |
| Counted progress | Two record types with lines, linked line to line, quantity and unit, an action that counts and one that takes it back | Yes |

## 2. The parts
24 parts in `WORK.json`. In short:

- **Clock** (core): in, out, the note, the Time list of a record, the top bar, "forgotten" after so many hours.
  - *Where it may start* · *say what you do* · *the whole day* → *the first job starts the day*
  - *Questions at the end* · *breaks* · *a reason for late or over plan*
  - *Put time right* → *approve a period* · *credit after the invoice*
  - *Hours of a record* · *My time and lists* · *time on an invoice* (the button is lane BILLING's)
- **Work log** (core): text, who, when. *Kinds of entry.*
- **Work plan** (core): work, hours, one person or machine, what is late. *Waits for or together with* · *several at once* · *write the dates*.
- **Counted progress** (one part).

**Three things are one form today and are really five parts.** "What the clock asks" is one change (`declareClockAsks`) with eleven answers: questions, breaks, late, over plan, approval. It states everything at once, and what is left out is taken off (`change-kinds/declare-clock-asks.ts:110`). Somebody who adds a break and forgets to repeat the questions loses the questions. As data they are separate already, each its own optional piece (`canonical-model/src/time-clock.ts:77`); only the form and the change lump them.

**What cannot stand together:** a whole day is never billed, costed or totalled (`change-kinds/declare-day-clock.ts:40`); a type whose lines count another record's quantities takes neither clock nor log (`canonical-model/src/progress.ts:148`); "whole day" needs a clock on jobs first, so a shop that only wants arrive and leave cannot have it alone (refused, RAN).

## 3. How parts are kept away today
**The engines hold to the rule.** Pages, rights, lists, columns, automations, conditions, the top bar and "My time" all come from the operation the company added (`time-source.ts:163`, `surface-runtime.ts:23099`). Without it they are not there. RAN for a company with an own type and no clock: 0 operations and 0 rights of this lane, and nothing of it in the assistant's long prompt.
**What a clock adds, counted** (probe 2): 2 actions on the page, 2 rights, 1 read. A break adds 2 actions; corrections 1 action, 1 right; a whole day 2 rights; a work log 1 action, 2 rights.

## 4. The leaks: 12, worst first
1. **"Time rules" without a clock.** Drawn when any own type could have a clock, not when one has (`customize-screen.ts:8872` asks `timeEntries`, which lists all types, `customization/src/targets.ts:2815`). The change is even accepted: a rule for a clock that is not there. A, B. RAN, both
2. **The whole "Work log" form,** four questions, for every own type without one (`customize-screen.ts:9113`). A, B. RAN
3. **The whole "Time entries" form** in the same way (`customize-screen.ts:8494`). A, B. RAN
4. **"Worker" among the roles** of customers and suppliers (`domain/src/party/definition.ts:247`, `party/workspace.ts:313`). A, B. RAN
5. **"not linked to a worker" under every entry** of a work log, although the log does not need workers (`apps/web/src/surface-composition.ts:10589`). Anybody who uses the log alone. READ, also `0134_work_log.sql:314`
6. **"People clock in and out on each record"** as a tick on every new record type in the signed-in form (`component-registry.ts:5600`). READ
7. **"Record ID to link to this staff ID"** with two buttons on Manage staff, always (`staff-identity-http.ts:382`). READ
8. **The assistant's first list** names six kinds that need a clock or a plan. RAN
9. **Break, What was answered, To be filled in, Approved** as columns to choose for clocked time, also where the clock asks nothing (`time-source.ts:244`). The ready list does leave them out (`:185`). C. READ
10. **"What the clock asks"** shows all five parts to somebody who wants one. C. RAN that the form comes, READ its boxes
11. **The work plan form**: 16 questions, one more for each stage, and up to five boxes of four (`work-plan-form.ts:62`). F. READ
12. **Progress name, base unit and unit rate** in the signed-in form of a new type with planning (`component-registry.ts:5693`). E, F. READ

## 5. What stays guarded when it is not seen
- **A running clock.** The one place where not seeing is harm today. `platform.time_apply` looks for the clock-out of the clock's own block in the release that is live now (`0398_time_rules.sql:777`). Taken off: `endpointUnavailable`. And one open clock of any type stops the next one (`0398:886`).

  | Step, 5 May 2031 | What the application said |
  |---|---|
  | Ana starts her day at 08:00; the last change is rolled back | "The change is rolled back. It is hidden again. Every record entered under it is kept" |
  | She opens the page | "Your day · a Work day · since 08:00 · End the day" |
  | She presses End the day | "Time could not be recorded. Try again." The entry stays open |
  | Same with a clock on a second kind of job; she then clocks in on the first kind | Refused, `alreadyClockedIn` |
  | The day clock is added again; she presses | It ends |
- **Hours that are money.** Hours not yet billed, waiting for a cost, or in an approved period must be named before a clock goes. Approvals already do it right: taken off, what was approved stays closed and the way back stays (`apply/declare-clock-asks.ts:152`).
- **The plan** counts bookings and other plans the reader may not see, and says "other work" (`apps/web/src/work-plan.ts:115`). It never shows a free day that is not free. Keep.
- **A total over time** says Hidden to who may not see time, never a number (`customize-screen.ts:8778`). Keep.
- **Two clocks at once, time that overlaps, closed months:** these checks belong to the engine, never to a part.

## 6. Adding later, and taking off
| | Added later | Taken off |
|---|---|---|
| Clock | From the first press. Hours from before: only through "Add time", and **only for a time at which the person's sign-in was linked already** (`0398:661`, tested in `clock-corrections`). H cannot bring in its old hours | No change does it; 116 kinds, none takes off a clock, log, day or correction (RAN: list of kinds). Only "Roll back the latest change", so three changes later not at all |
| Whole day | From the first day | As the clock |
| Breaks, questions, reasons, stages, first job starts the day | From the next clock; older hours keep what they had | Clean: choose nothing (RAN for a break) |
| Approval of hours | Any period that is over | Clean, and what is approved stays closed |
| Corrections | At once, also for older time | Not possible. Taking the right from people does the same |
| Time on an invoice | All hours not billed yet, also from before: the first bill can be a surprise | The rate and rounding of a button cannot be changed |
| Work log | Starts empty | Not possible, and its kinds and writers can never be changed: a second log is refused ("already has a work log") |
| Work plan | Reads what is there | **Clean: "Draft removal"**, nothing stored |
| Counted progress | New type and new stages; what was done before is typed as one first record | NOT CHECKED |

**What would make it easy.** One date, "counts from": what lies before is not billed, late or missing. One way in for old hours: as added time, with its reason, from a file, for a person even without a link at that time. And taking off means: no new ones, the old ones stay to be read, what is open can be ended.

## 7. The top end
| Limit | Number | Where |
|---|---|---|
| Rules about clocks | 1 for all companies | `canonical-model/src/time-clock.ts:245` |
| Clocks at once for one person | 1 on a job and 1 day; "switch" and "several" exist as words and are refused | `canonical-model/src/time-clock.ts:446`, `0398:799` |
| Clocked times in a list | 100,000 rows; 92 days back unless it says more, at most 1,100 | `time-source.ts:36` |
| Approve hours | 50 named people in one press, or everybody | `step-catalog.ts:1699` |
| Questions at the end of a clock | 6 | `canonical-model/src/time-clock.ts:93` |
| Actions on a page | 24; a clock takes 2, breaks 2, corrections 1, log 1 | `apply/shared.ts:156` |
| Plans for a kind of work | 1 | `work-plan-revision.ts:139` |
| Open work in a plan | 2,000; more is refused whole | `canonical-model/src/work-plan.ts:19` |
| How far a plan looks | 366 days | `canonical-model/src/work-plan.ts:17` |
| Machines or people for one piece of work | 1 and 5 more | `work-plan-revision.ts:73` |
| Dates written in one press | 50 | `work-plan-dates.ts:46` |
| Working hours past midnight | not possible, so no night shift in a plan | record of SHOP-PLAN-2, Limits |
| Work log | 4,000 characters, 8 kinds, no photos, no corrections | `0134:27`, `canonical-model/src/work-log.ts:54` |
| Hosts | own types only, no shipped one | `block-host.ts:83` |

For G the first two and the plan hurt: 400 people over five companies share one rule and one plan of 2,000 pieces.

## 8. People, in a company of 40
| Part | Who | Is everybody else spared? |
|---|---|---|
| Clock in | mechanics, drivers | Yes, by a right of its own |
| See time | the lead, the bookkeeper | **Not fine enough:** the right shows everybody's time on a record or nobody's (`0398:1060`). "My time" needs the same right, so a mechanic who wants his own hours sees his colleagues' |
| Put time right, approve | one or two named people | Yes: by name only, not even the owner by himself |
| Work log | who works on the record | Yes, two rights |
| Work plan | the planner | Yes: it needs the right to every kind of person and machine it plans |
| Pay rates | the owner, the bookkeeper | Yes, by name (lane COST) |

## 9. Who needs what
`needs` ●, `later` ○, `only some people` ◐, `never` –. Checked against a made-up business that is none of the eight, a choir of twelve paid singers with one conductor (last column).

| Part | A | B | C | D | E | F | G | H | choir |
|---|---|---|---|---|---|---|---|---|---|
| Clock | – | – | ● | ○ | – | ● | ● | ○ | – |
| Person linked to a sign-in | – | – | ● | ○ | – | ● | ● | ○ | ○ |
| Forgotten after so many hours | – | – | ● | ○ | – | ● | ● | ○ | – |
| My time and lists | – | – | ○ | ○ | – | ◐ | ● | ○ | – |
| Hours of a record | – | – | ● | ○ | – | ● | ● | ○ | – |
| Where a clock may start | – | – | ○ | ○ | – | ● | ● | ○ | – |
| Say what you do | – | – | ○ | – | – | ○ | ● | ○ | – |
| Whole day | – | – | ○ | ○ | – | ◐ | ● | ○ | ● |
| First job starts the day | – | – | ○ | ○ | – | ○ | ● | ○ | – |
| Questions at the end | – | – | ○ | ○ | – | ○ | ● | ○ | – |
| Breaks | – | – | ○ | ○ | – | ● | ● | ○ | – |
| Reason for late or over plan | – | – | – | – | – | ○ | ● | ○ | – |
| Put time right | – | – | ◐ | ◐ | – | ◐ | ◐ | ○ | ◐ |
| Approve a period | – | – | – | ◐ | – | ◐ | ◐ | ○ | ◐ |
| Time on an invoice | – | – | ● | ○ | – | ● | ● | ○ | – |
| Credit after the invoice | – | – | ◐ | – | – | ◐ | ◐ | ○ | – |
| Work log | – | – | ● | ○ | – | ● | ● | ○ | – |
| Kinds of entry | – | – | ○ | – | – | ○ | ● | ○ | – |
| Work plan | – | – | ○ | ○ | – | ● | ● | ○ | – |
| Waits for, together with | – | – | – | ○ | – | ● | ● | ○ | – |
| Several at once | – | – | – | – | – | ● | ● | ○ | – |
| Write the dates | – | – | – | – | – | ● | ● | ○ | – |
| Counted progress | – | – | – | – | ● | ● | ● | ○ | – |
| Assistant knows these | – | – | ● | ○ | – | ● | ● | ○ | ○ |

The choir fails today: it wants *arrive and leave* and nothing else, and that is refused until a clock on jobs exists.

## 10. What I propose
**Where a part is declared.** Where it is today: on the operation of the record type. That is what keeps it away. No second list of switches. What is missing is a *description* of each part, in one place, that screens and the assistant can read: its name, what it needs, its moment, how it goes.

| Part | What appears | What the engine does without it | The first five minutes |
|---|---|---|---|
| Clock | Clock in, Clock out, Time, top bar, the forgotten rule | Nothing exists | Choose the type (already chosen if you stand on it), tick who may. The system makes contact and link. One yes, then press Clock in |
| Whole day | Start and End the day | Only jobs are clocked | One tick, "People press when they arrive and leave". The type "Work day" is made with it. Without needing a job clock |
| Put time right | Correct, Remove, Add | Time stays as clocked | Choose one name. The right goes in the same yes |
| Breaks, questions, reasons, approval | Only their own words | Hours are from start to end | One question each: "How long before a break is taken off?" |
| Work log | One button, one list | Nothing | No question. Kinds are a part for later |
| Work plan | One page | Nothing | Three questions: who does it, how many hours, by when. The rest under "The plan also looks at" |
| Counted progress | A second record beside the first | Quantities are not counted | Name what is counted |

**The ENGINE needs**
1. *Stopping always works.* `time_own_clock_out` takes the block from the stored entry when the live release has none; nothing but its own person and the time is asked. No other act opens.
2. *A way off* for clock, day, log and corrections: "no new ones". The operation stays, marked as ended: it can only finish and read. The change says before the yes who has a clock running, how many hours are not billed, and which periods are approved.
3. *Rules per company,* with the present one as the start for each.
4. *A person without a hand-made contact:* the first right to clock makes contact, role and link, shown in that yes. If a contact of that name exists, it asks which one.
5. *Old hours* may name a day before the link, marked "Added", with its reason.
6. *See my own time* as a right of its own, beside "See time".
7. *Kinds and writers of a work log* can be changed, as choices of a field can.

**The SCREENS need**
1. "Time rules" only where a clock is (one condition in `timeRulesForm`).
2. Clock and log as one line each, opened on demand; the same for the tick on a new type.
3. "Worker", the link buttons, and the mark "not linked to a worker" only where something uses workers.
4. "What the clock asks" as five small forms over the same data; each changes only its own piece.
5. The plan form with three questions first.
6. The four rule columns only where a clock asks.

**Widened, not new:** `declareClockAsks` states one piece and leaves the others alone; `declareDayClock` drops its need for a job clock and brings the rules itself; the retired state that the work plan has (`work-plan-revision.ts:48`) is given to clock and log. **One new thing is needed,** the change that ends a part. No existing one can be widened for it: "Roll back" takes the whole latest change and nothing older. It should be the shared one for all engines, not ours.

**What the shared mechanism must be able to do**
1. Tell for each part: added, not added, ended; and what it needs first.
2. Be read by Customize, forms, column lists, role pages and the assistant's first list, so that nobody writes "if there is a clock" twelve times.
3. Part of a change, not all of it: add breaks without stating questions.
4. Carry *what else is needed* in the same yes: contact, link, right, a record type.
5. End a part in three steps: no new ones, finish what is open, then only read. Before the yes, ask the engine "what is open or worth money here?" and show the answer.
6. Offer at the moment of need, once for each company and part, and remember the no.
7. Say for whom: a part for the company, a right for the person.

**The hardest case.** H sells its rental side. Its yard people have a clock on "Hand-overs", four of them are clocked in, 61 hours are not billed, May is approved, and the whole-day clock shares those hours. The clock on Hand-overs must end; the clock on repairs, the days, the approval of May and the last invoice must stay right; and the four must be able to go home.

**Moments of need**
| What is said or done | Offered once |
|---|---|
| "How long did this take?", or a number field called hours typed by hand on many records | Clock |
| A clock marked "Open too long" for the first time | Put time right |
| The first correction after an invoice | Credit after the invoice |
| Somebody else than the owner clocks in for a month | My time |
| A second person writes into the same notes field | Work log |
| Two records on one person for one day | Work plan |

## 11. The order: most away from A and B for the least work
1. **"Time rules" only with a clock; clock and log one line each.** Screens only, no data. Takes 3 of 3 forms of this lane from A and B in their full size. Risk: none to money or rights. A person who looks for it must still find it by search and through the assistant.
2. **Stopping always works.** Small, in SQL, and it is a fault, not a wish: do it first if only one is done. Risk: rights. It must open nothing but one's own open clock, and the person must be the one of the session.
3. **"Worker" and the link by the system.** Takes the word from A and B and three hand steps for each person from C. Risk: rights and wages. The link decides whose hours and whose pay rate these are; a wrong contact of the same name pays the wrong person. So it asks when a name exists already.

Later, in this order: ending a part (hours not billed must be named, or money is lost quietly), rules per company, own time as a right, the five pieces of "What the clock asks".

## 12. One test for each part
On a made-up company with a type "Kiln firing" and nothing of the part added:
- **Clock:** no page, right, list, column, condition, automation or line of the assistant holds "clock", and Customize shows one line that offers it.
- **Rules:** Customize has no "Time rules", and the change is refused without a clock.
- **Person linked:** no choice "Worker" and no link button anywhere.
- **Lists, totals:** no source and no column over clocked time can be chosen.
- **Stages, say what you do, first job starts the day:** with a clock and without the part, Clock in asks nothing and stands at every stage where work goes on.
- **Whole day:** with a clock, no page says "day"; and with only the day, no page says "job".
- **Questions, breaks, reasons:** with a clock, Clock out asks only for a note, and no list offers Break, Answered or To be filled in.
- **Put right, approve, credit:** no right, button or tick of that name, also for the owner.
- **Time on an invoice:** a clocked firing offers no bill button and its invoice no line of time.
- **Log, kinds:** no "Work log" on the page; with a log and no kinds, no word "kind".
- **Plan and its three parts:** no plan page; with the core alone, the form asks for no second person, no waiting and no date to write.
- **Counted progress:** no unit code is asked on a line.
- **Every part, taken off:** what was open can be ended by its person, and every old figure reads as before.

## 13. On their way in open branches (records read, not judged)
- **COST-RATE-1:** what an hour costs may go by a field of the job. As a part: without it, as today.
- **ROUTES-3A, ROUTES-3B-1** (slices of ROUTES-3): work at places, trips and stops, beside the work plan. As choices in Customize.
- **START-1** (in BATCH-291): workflows that start at a time of day. "Clock" there is not our clock: two meanings of one word for the owner. Through the workflow a company makes.
- **MENU-COUNT-1:** a number beside a menu entry, for each view a company chooses, so also "clocks that still run".
- **AI-SEND-1:** the AI tells a colleague something; a way to say "you forgot to clock out". Through a button a company adds.

SOURCES-MORE-1 and TIME-RULES-1 are on main already.

## 14. Handed over
- COST: pay rates and labour cost. BILLING: the invoice button, `price-of-time.ts`, `unused-time*.ts` (booked time, not clocked time).
- RECORDS: `worked-rule.ts` (a formula in a rule). COMPANIES: a page for the company's calendar. BOOKING: working hours of a person. PEOPLE: the link on Manage staff.

## 15. Not checked
How a real model answers "my people should clock in" (a clock and a log alone are kinds it cannot draft, `ai-draft-kinds.ts:753`; a clock can come inside a larger set); the pages behind the real sign-in; taking counted progress off; many people clocking at one moment; why the first page showed no clock in the top bar after the second roll back.

## 16. Questions only the owner can answer
1. **May the system make a contact and connect it to a sign-in by itself,** when you let somebody clock? It decides whose hours these are. *I recommend yes,* shown in the same yes, and it asks when a contact of that name exists.
2. **May everybody see their own hours,** without the right to see those of colleagues? *I recommend yes,* own hours only, without money.
3. **A clock part is taken off while people are clocked in. Refuse, or go on?** *I recommend: go on,* say who is clocked in, and let each of them end it. Nothing is ended for them.
4. **You decided that not even the owner may correct time without being named.** In a firm of one or two that is a second change for the same person. *I recommend:* keep the rule, and offer "name yourself" in the same yes.
