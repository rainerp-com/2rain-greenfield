Verdict: REVISE
350d99eaccc3919e04eac3902d6a0f07269cec6c

# SHOP-PLAN-2, round 2
Read: the difference 285e34c9e..350d99eac only (`ec0318fd5` after it adds one line to the matrix script). By hand from the code; I ran no test.
**Nearly there.** B2, the three small points and the owed tests are done. B1 and B3 each leave one gap, both small and in few lines. A reread needs only those lines and their tests.

| Point | State |
|---|---|
| B1 begun work keeps its start | done for stage, stopped clock, running clock, time below, all hours used. **Gap 1** where the reader may not see the time |
| B2 behind a booking | done: all places together again, each with his full hours, the last is the end; never together: `placesNever` |
| B3 money dates held and named | the direct ones are all found, not only mine (below). **Gap 2** one step further |
| Two tabs; longest place first; own hours a day | done; `done` only with every receipt, some of them gives "something changed" |
| Tests owed 1 to 6 | done, with figures; 7 controls, all in the five areas |

## Blocking
### Gap 1 (B1). Started work whose time the reader may not see gets a wrong end
`module-runtime-interpreter.ts`, `readWorkPlan`: `if (w.phase === 'started' || ...) begunOf 'yes'; else if (... seconds === undefined) 'unseen'`. The stage is asked first, so "unseen" never reaches started work. Its hours then count as none (`done: w.clocked ?? 0`, `work-plan-read.ts:376`).
- Job "Gate", 12 h, machine of 8 h a day, written Mon 2 to Tue 3 Nov, stage "started", 8 h clocked on Monday. All goes to plan. Foreman Bea may edit jobs but not see time. On Tuesday her plan lays 12 h: end **Wed 4**. Her page says "Written: Tue 3, which no longer fits", and her "Use these dates" writes Wed 4 over the right Tue 3 (it is the plan's own date).
- A job not started is safe for her (`unseen`, nothing written). Exactly the started ones, where hours are most likely clocked, are written. The record says "nothing is written", and that is untrue here.

**Cure:** ask first whether the type has time and this reader got no answer for it: then the end is neither compared nor written, whatever the stage. The start may still say "the work has begun". Test: the case of `shop-several` with the right taken away, once with the stage "started".

### Gap 2 (B3). A date that hands its day to a date that decides money is written
`ONLY_SHOWN` (`work-plan-binding.ts:45-78`) lets `recordFollowers.date.from` and `documentGenerations.target.header.from` pass, because "a person reads that before the yes". The person reads the day ("Handover “Pump” moves from 30 October to 2 November"), never the amount or the invoice.
- Repair "Pump": Planned start is followed by the Day of its handover. The company bills handovers at 60.00 and collects them by that Day (`earnedFieldId`), or works out a fee from it. One yes moves up to 50 of them from October's invoice to November's. The follow rule lets go only of what is billed already.

**Cure:** go along the rule: where the date it writes (`date.to`, and `header.to` of the button of a follower) is held by anything besides that follow rule, the date it comes from is held too, down to the third follower. The handover of the test shop, whose Day decides nothing, stays allowed. Test: the same shop with a fee on the handover's Day; the start stays and is named.

## In the same edit, no round of its own
- **Automations at the press.** `reviewed` (`work-plan-dates.ts:243`) looks at the surface, operation and query payloads. Automations are served in a payload of their own (`appendWorkflowProjection`), which the request view does not carry. One added after the plan ("7 days after Planned end ...") is not held at the press, though Customize, the record and the file head say so. The unit test passes a `workflows` key that no served payload has. Read that payload too, or take the word "automation" out for the press and say that it goes by the new day.
- **Held although only shown.** A grouped report by Planned end (`surfaces.report`, served also as `queries.groupedReports`), an import that names the field (`surfaces.recordImport`) and a colour rule (`surfaces.presentation`) hold the date. The button then stops for every job and says "an amount, a booking or another rule goes by this date", which is untrue. Add these three to `ONLY_SHOWN`.

## Money dates: where I looked
Held, as written and as served: collecting invoice; stored values and totals, also when read through a link; windows and filters of totals; price list by a header date; starting values; billing plans and rhythm; unused and due-again days; tax; open items and posting dates; posting rules; steps that make a document; monthly books; booking periods. An unknown kind is held by default, which is the right way round. Validations are rightly not held: they refuse the edit itself.

## New cases by hand
| Case | Answer of the code | Right |
|---|---|---|
| "Skid": booth 8 h, Ann 8 h, one of Bob or Cem 3 h; booth booked Tue 8 to 12; Ann away Tuesday, both others until 10 | Tue booth 4; Wed 8:00 booth 4, Ann 8, Bob 3; end Wed 16:00; Ann missing, one short | yes |
| Ann has 4 h a day of a shift 8 to 16. Job 1: booth (free from 13:00) and Ann, 2 h. Job 2: Ann, 3 h | Job 1 Mon 13 to 15; job 2 Mon 8 to 10, then Tue 8 to 9; Ann 4 h on Monday | yes |
| Gate for a reader without the right to its time | not started: nothing; started: Gap 1 | **no** |

## For the join into batch 279
- CLOCKS-1 adds running time to `clocked`: keep `clocking` and the order of the cure of Gap 1; run "work that has begun keeps its start" on the joined text, and one test of `clockedBy` with two running clocks. A forgotten clock that drops out moves the end again. Sentences that a running clock is not taken off become untrue: CLOCKS-1's words count.
- LINK-START-1, if it is in the train: a start value read from Planned end holds it by default. That is right, and it is named.
- `company-rule-pins.json`, `staff-kind-fields.json`: take again, never one side. Page reader 248 and shards 675, 676 are provisional. Every control entry on the changed files (565) finds its text exactly once at this head.
- `@@GATES@@` and Status BUILDING stand open in the record: this review accepts no proof.

## Filed
- The page of the dates does not repeat that hidden hours were planned in full; only the plan page does.
- 50 repairs with a handover take 3.9 s to read and 3.6 s to write; nothing on the page says that it works.

## Round 1: REVISE at 285e34c9e8cb90ced8dd0752488ea3f98b126a58 (full text: commit 3d9b45f3d of this review branch)
The design held: nobody in two places, bounded, one answer for one input, one transaction through each record's ordinary Edit, no new role or permission, no door for the assistant, nothing changed for who does not use it.
- **B1** begun work got a new planned start each day. **B2** behind a booking the plan went on without whoever was not free then. **B3** money dates were written although the refusal said they could not be.
- Small: a press half done with two tabs; the earliest end missed; own hours cut from the end of the shift. Six tests owed.
