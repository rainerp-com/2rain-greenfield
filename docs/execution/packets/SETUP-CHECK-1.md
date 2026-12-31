# SETUP-CHECK-1 to -4: one contract and one check for engines, blocks and own code

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** Before a company works with a set-up, this says what in it will not fit, in plain words, with a cure.
- **What was wrong.** Three independent reads made new wrong designs. The check said "nothing found" to 13 of 26, then 10 of 18, then 5 of 20 that the program refused.
- **Why.** It asked of each button whether it can be pressed SOME DAY, never whether it still can after what the same record did before.
- **What is new.** It now walks a small company, press by press, starting with nothing there. "Nothing found" comes with the way: who presses what, and what is filled in.
- **An example.** A table is held when a guest confirms. "Arrive" seats the guest at a table that is Free, and by then it is Held. It used to say "nothing found". Now: *Somebody makes a Table, makes a Reservation, presses "Confirm". It is Confirmed now. "Arrive" also does "Seat", which begins at Free, and Table is Held then. On no way it can ever be done.*
- **Tried in the program.** Every way that the check gives was pressed on PostgreSQL, for all small designs and ten large ones: 569 ways, 1,540 presses, none refused.
- **It still knows little.** In our own 127 designs it finds nothing in 104 of 2,147 record types and says "not known" of 1,975. You notice nothing until the piece GATE shows it in Customize.

Branch `packet/SETUP-CHECK-1`, main 9918e64e1 (batches 296 and 301) merged in. Critical paths, grants, migration, table, package: none. No product file is changed.
**RULE ZERO. Which blocks make this?** None is made: it reads what blocks declare and names no trade, record type or field. Its tests stand on made-up types.

## The walk (`config-walk.ts`)
- **The world:** one record of the type, one of each type its acts look at, two where "every", a line or a count asks. Each stands in a stage; each value is open, empty, or one of the cases that the checks tell apart. A step is one act of one person, with all it does to other records.
- **"Nothing found":** every act was done on a way for sure, and from every state something leads to an end. Where only Archive does, its own or that of a record it waits for, that is a hint. An act that no way reaches, or a state without a way on, is a fault with the way there.
- **The bound:** 7 records, 3 links away, 1,500 states. Past it the type is "not known". It is met by 18 types (Projects, Sections, Work orders) in 6 of the 127 designs. A formula, a count or an engine's inside makes a step a "perhaps": what is found only over it is "not known".
- **It went:** the second round, `waitsForEver`, `stuck`, `#leadsBack`, `#apart`, `#otherWay`, `#free`, `#gone`, `#tooLate`, `#linesOpen` and ten more, and the limit on sets of stuck answers. Who, what and where stay.
- **The size is over the limit.** The six files went from 8,554 to 8,284 lines; the walk is a new one of 1,842. Together that is 1,572 more, and the order allows 700. I found no dead code left to take out; whoever orders the next piece should know it.

## The other musts
- **MUST 2:** a step that writes into a box nobody can write there is a fault (T18). **MUST 4, as ruled:** what the refused person can fill in there and then is a hint, with the cure that the act asks for it; a yes is asked only in its stages (T20); a link that can still be chosen is no fault (T10).
- **`notAsked`** is given by `whereAsked` alone, which is handed the needs that were looked at. **In doubt, settled:** M01, a button makes a line on what is kept as agreed; the program refuses it, and the check tells it.
- **An older sentence was wrong:** a change in a closed stage is not "proposed" for a yes. The program refuses it (pressed), and so it is a fault now (27).

## The third reader's designs (`config-walk.test`, each beside its twin)
| | Now |
|---|---|
| T04, T06, T08, T10, T13, T14, T18, T20, P01 to P03, M01, M02 | a fault, by its name |
| T09, T11, T16 | not known, and their right twins too |
| T12, T15, T21, T23 | a hint: only Archive is left |
| T22 | a hint: one answer with which it is refused wherever the others stand |
| T02, T03, T05, T07 | they work, on a way that was pressed |
| T01, T17, T19 | Customize or the compiler refuses the wrong one |
| R01 to R06, all ten small ones, every right twin that held | nothing found |
The right twin of T14 is "not known" (a button on a page of lines); that of P01 is told a fault too, in the same words, as the reader said. W17 and X11 of the older reads were "not known"; now they work on a way that was pressed, and a hint says when they are refused.

## Before and after, over the 127 different designs
| Record types | before | after | | designs that have one | before | after |
|---|---|---|---|---|---|---|
| nothing found | 103 | 104 | | | 47 | 47 |
| not known | 1,901 | 1,975 | | | 120 | 120 |
| does not fit | 143 | 68 | | | 75 | 48 |
Different faults 58, now 36; hints 123 a design, now 124. Middle design 49 ms, longest 1.08 s.
- **Three new faults, opened by hand and pressed, all true:** *Finish* of a repair that was taken from a check without a pump (8 designs); *Lend* a loaner whose repair was cancelled with lines on it; *Open it again* on a bench whose wish is in hand.
- **25 went.** 21 can be filled in there and then, or an act before needed the value already. *Retire a loaner* is told as *Lend*. Two of the work orders are "not known" now, for the bound. *Return unit to service* was a false alarm: who has a booked thing can always finish.

## On PostgreSQL
- **The ways** (`config-ways.proof.ts`): 195 small designs, 518 ways, 1,425 presses; ten large ones, 51 ways, 115 presses. Not one refused. **And the faults:** 20 that say where they stop were pressed there, 17 small and the three new ones: the way went, and the act was refused, each time.
- **Fifteen could not be pressed:** Customize or the compiler refuses the wrong one of T01, T17, T19, 06, 16, 17, 20 and 24. T12 (wrong), T06, T11 and T23 (both twins) pass both and cannot go live: the trial records of a release do not pass their checks. The check does not tell that. **Filed**, as the reader filed T12 and T23.
- **By chance.** CHECK-MACHINE-1 is not final; I used its state of today by hand, and none of its files are here. Its list (0a308ebe4) has 17 causes out of 1,000 worlds at the old check. All eight where the check found nothing are told now. Of nine false alarms five are hints now and one is gone. Three (9, 16, 17) stay faults by the ruling: the missing value cannot be filled in there.
- **On 850 more worlds** I pressed every way of the check and compared the rest. New numbers each time: 910 ways, 4 refused; after the cures 703 ways, 1 refused; after the next 760 ways, none refused. The machine's seven sure finds that are left I opened: three are true faults, four are ways that the machine did not try. What it calls "to look at" I read and did not press.
- **What that found, cured as habits:** a button that works once stays pressed; a link changed on its own page is a save; what a yes went by stays as agreed; what a save asks over a link is no truth for later; a record that is not followed is no "no" and no "yes"; what a new record has to have is filled in when its checks are asked; stuck is told where it stops; an answer that no save lets in is no case. Each but the last has a test of its own.
- **The older proofs, all green:** the harder pass 31, `config-worked` 24, `config-check` 11, `config-designs-met` 11, `config-real-designs` 10, `config-workflows-met` 1, `setup-check` 5. Those ran after batch 296; after them the walk changed in one more point. On the last tree, with batch 301, I ran again: all ways and faults above, `config-worked` and `setup-check`, with the same figures. Not again: the other five, and the chance worlds.

## Gates (sandbox; no run on GitHub)
- Both type checks: green, with 7,000 MB; with the 5,120 of the order the first one runs out of memory since batch 296 (main gives CI more too). eslint and prettier on every file of the packet, `regen-shared --check`, `check-expected-red.sh`: green. Unit: 301 in eight files.
- `test/architecture` but `record-claim-fidelity` and `test-lock-observability`: 535 of 541. The six reds are of the sandbox: four "matrix …" want a real Docker, two of `ci-checkout` a full git history. A seventh was mine and is cured: batch 296 had filled the shard of the one database test.
- **Not run:** the full suite, any other PostgreSQL file, `check-records.sh` (the history is short here).
- **Changed in older tests, said plainly:** what the ruling makes a hint is asked for as a hint (19, 26, 35, M4, two in `config-faults`); 30 and S5 have the hint that only an archive leads on; the test of the old limit is one of the new; 27 asks for the refusal.

## Limits and filed
- GATE has to show hints where they are asked for, not as a list. The ring of own code is not in the host yet.
- Who else may free a booked thing is "not known"; so is a step onto something that needs a yes first.

## Test it yourself
`node --import tsx --test test/unit/config-walk.test.ts`: each design by its name. `ONLY=T04 node --import tsx --test test/postgres/config-ways.proof.ts`: its ways and its fault, pressed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SETUP-CHECK-1","base":"9918e64e1434f78547ce549ba001053bac26b1b5","head":"bee3eeff8b42ca05bdc21ecfde39c4b02851bdc1","changedPaths":[".github/workflows/ci.yml","docs/execution/packets/SETUP-CHECK-1.md","package.json","packages/canonical-model/src/act-behavior.ts","packages/canonical-model/src/code-ring.ts","packages/canonical-model/src/config-blocks-shown.ts","packages/canonical-model/src/config-blocks.ts","packages/canonical-model/src/config-check.ts","packages/canonical-model/src/config-condition.ts","packages/canonical-model/src/config-contract.ts","packages/canonical-model/src/config-keys.ts","packages/canonical-model/src/config-walk.ts","test/architecture/config-statements.baseline.json","test/architecture/config-statements.test.ts","test/architecture/refusal-words.test.ts","test/architecture/repository-hygiene.test.ts","test/helpers/code-ring-run.ts","test/helpers/config-designs.ts","test/helpers/config-faults.ts","test/helpers/config-kinds.ts","test/helpers/config-made-up.ts","test/helpers/config-new-work.ts","test/helpers/config-press.ts","test/helpers/config-reader-three.ts","test/helpers/config-reader-two.ts","test/helpers/config-reader.ts","test/helpers/config-reading.ts","test/helpers/config-run.ts","test/helpers/config-size.ts","test/helpers/config-sweep.ts","test/helpers/config-ways.ts","test/helpers/config-worked.ts","test/helpers/config-world.ts","test/helpers/config-wrong.ts","test/helpers/reachability-producers.ts","test/postgres/config-check.proof.ts","test/postgres/config-designs-met.proof.ts","test/postgres/config-least.proof.ts","test/postgres/config-real-designs.proof.ts","test/postgres/config-ways.proof.ts","test/postgres/config-worked.proof.ts","test/postgres/config-workflows-met.proof.ts","test/postgres/setup-check.test.ts","test/unit/act-behavior.test.ts","test/unit/code-ring.test.ts","test/unit/config-check.test.ts","test/unit/config-keys.test.ts","test/unit/config-reader.test.ts","test/unit/config-roads.test.ts","test/unit/config-walk.test.ts","test/unit/setup-check.test.ts"]}
```
