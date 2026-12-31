# SETUP-CHECK-1 to -5: one contract and one check for engines, blocks and own code

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** Before a company works with a set-up, this says what in it will not fit, in plain words, with a cure.
- **What was wrong.** Four independent reads made new wrong designs. The check said "nothing found" to 13 of 26, then 10 of 18, then 5 of 20, then 2 of 12 that the program refused; and to 4 of 775 made by chance.
- **How it works.** It walks a small company, press by press, starting with nothing there. "Nothing found" comes with the way: who presses what, and what is filled in.
- **What is new.** It asks everything that can close a box, not the stage alone.
- **An example.** A carpenter: a request needs a yes above 100, and "Order" asks for the amount. Somebody agrees a request without one, and from then on the amount is closed. It used to say "fill it in there, and press again". Now: *Somebody makes a Request, presses "Agree". It is Agreed now. "Order": "Amount" has to be filled in. When "Amount" is empty, that never comes any more: it is stuck for ever.*
- **Tried in the program.** Every way that the check gives was pressed on PostgreSQL: 688 for our own designs, and 3,354 for 1,000 set-ups made by chance that nobody had used. Not one was refused.
- **It still knows little.** In the 130 designs of the repository it finds nothing in 107 of 2,176 record types that a company built, and says "not known" of 2,001. You notice nothing until the piece GATE shows it in Customize.

Branch `packet/SETUP-CHECK-1`, main 3b152e75c (batch 303) merged in. Critical paths, grants, migration, table, package: none. No product file is changed.
**RULE ZERO. Which blocks make this?** None is made: it reads what blocks declare and names no trade, record type or field. Its tests stand on made-up types.

## The walk (`config-walk.ts`)
- **The world:** one record of the type, one of each type its acts look at, two where "every", a line or a count asks. A step is one act of one person, with all it does to other records.
- **"Nothing found":** every act was done on a way for sure, and from every state something leads to an end. Where only Archive does, that is a hint. An act that no way reaches, or a state without a way on, is a fault with the way there.
- **The bound:** 7 records, 3 links away, 1,500 states. Past it the type is "not known". A formula, a count or an engine's inside makes a step a "perhaps": what is found only over it is "not known".

## What closes a box, and where it is asked (`#open`, `#changes` in `config-walk.ts`)
| Way | Where |
|---|---|
| the stage of the record, or nobody may there | `from` and `shut` of whoever edits it |
| the stage of the record that a line stands on | its need on that record's stage |
| a yes that was given | new: the value is named (`limit` with `stays`), from the yes on |
| only lines of their own | new: who made the line is a part of the state (`madeBy`), and the way names that person |
| a kept record | its need on the linked record's stage |
| a check that does not pass there, whatever is filled in | new: `holds`, where it reads stages or other records; so also a **line of a kept record** as `packet/KIND-1` states it, which can now leave its `open` (tested with such a need; KIND-1 itself is not merged here) |
| fixed once, or worked out | nobody is an editor of it |

## The five musts of the fourth read
1. **Size.** What a box cannot say, in digits, decimals or letters, is no case of it. 2. **Closed boxes:** the table above. 3. **A step that writes** is refused for whatever refuses an edit there: needs, checks, a kept record, an agreed value. 4. **A step into a worked-out box** is a fault. 5. **An act that never works in a stage** where its button stands is a hint of its own kind.

## The shoulds
- **"Not known"** is told also beside a hint (V04).
- **False faults gone:** U01 (another one that says the same may leave), U03 (what stands in a closed box was saved before the press), U08 (a button that makes one for each linked record is walked; a form that nobody uses, where another action makes the record, is a hint), 700033, 700271, 700562 (what a button copies is chosen before the new record's checks are asked).
- **"Fill it in there"** is told only where no record comes to that stage with the box closed and empty.
- **A hint has a kind** (`HINT_KINDS`), and they stand in this order: only Archive is left; never in this stage; one answer with which it is refused; fill it in there; nobody does it here; what it waits for.
- **The ways:** what a button copies is said where it is copied from (700519, 700799); nobody is named who may not (700112).
- **Found beside it:** a step that may stay undone still takes its right (`linked-step-runner.ts`: "a missing right refuses everything").

## The fourth reader's designs (`config-closed.test.ts`, each beside its twin)
| | Now |
|---|---|
| U02, U04, U05, U07, U08, U09, V02, V03, V05 | the wrong one is a fault, the right one nothing found |
| U06, U11 | both a fault: the right one by the ruling on empty boxes and lines, the wrong one also as stuck |
| U01, U10 | a hint: only Archive is left; U03, V01: a hint, never in this stage |
| U12, V04 | not known, both twins; U12 cannot go live |

## The machine's own list (32 small worlds, 15 causes, pressed again)
| Causes | Now |
|---|---|
| 1, 2, 4 to 11, 13, 14 | gone |
| 3, whoever presses may not do the step | was still there; cured here |
| 12, another way to be stuck | no fault of the check: the machine's walk was cut off; the way was pressed and went |
| 15, people get through on another record | right by the ruling: what is missing cannot be filled in there and then |

## By chance (CHECK-MACHINE-1 at a7b48dc3b, taken by hand, nothing of it is here)
- **1,000 worlds, 800001 to 801000, on the last code of the check** (the program then stood at batch 298; no line of the check changed after it)**:** 97 refused by the compiler, 9 cannot go live, 894 walked with 151,770 presses, 196 of them to the very end. 783 have a type that reads "nothing found" (1,713 types; 413 a fault, 204 not known).
- **Every way of them pressed: 3,354 ways, 10,419 presses, none refused.** So no other 500 were run.
- **Sure finds: 5, each opened by hand, none a fault of the check.** 800249 and 800682: the machine gave no line to a second record; pressed by hand, it goes. 800266 and 800786: what is missing stands on another record. 800439: whoever presses may not fill it in. These three are faults by the ruling.
- **"To look at": 111** (47 stuck, 17 never, 47 alarms). I read them all by their words and opened 17, and found none that is wrong. The others are not settled one by one.
- **The 13 worlds that the review names:** 52 ways, none refused. The small list: 92 ways, none refused.

## Before and after, over the 130 different designs (at batch 298, which has three more)
Record types that a company built: nothing found 107, not known 2,001, does not fit 68, before and after; 36 different faults, the same ones. **No fault is new and none is gone**, so none had to be opened. 13 more notes say why something is not known; no type changes by it. 123 hints a design: 18 of all are "only Archive", 45 "fill it in there", none "never in this stage". Largest design 1.27 s, middle one 36 ms (0.86 s and 35 ms before). Our own 2,914 types are all "not known", as before.

## On PostgreSQL, on the last tree, with batch 303
- **The ways** (`config-ways.proof.ts`, whole, 26 tests): 227 small designs, 637 ways, 1,817 presses; ten large ones, 51 ways, 115 presses. None refused. **And the faults:** 26 that say where they stop were pressed there; the way went and the act was refused, each time.
- **17 could not be pressed:** Customize or the compiler refuses the wrong one of T01, T17, T19, 06, 16, 17, 20 and 24; U12, T06, T11 and T23 (both twins) and T12 (wrong) cannot go live.
- **The older proofs:** the harder pass 31, `config-worked` 24, `config-check` 11, `config-designs-met` 11, `config-real-designs` 10, `setup-check` 5, `config-workflows-met` 1: all pass.

## Gates (sandbox; no run on GitHub)
- Both type checks: green, the first with 7,000 MB. eslint and prettier on every file of the packet, `regen-shared --check`, `check-expected-red.sh`: green. Unit: 344 in nine files.
- `test/architecture` but `record-claim-fidelity` and `test-lock-observability`: 558 of 562. The four reds are "matrix ..." and want a real Docker, as before. A fifth was real and is cured: batch 303 took off the shard of the one database test.
- **Not run:** the full suite, any other PostgreSQL file.

## Limits and filed
- The size: the five files grew by 543 lines net; the reader's sketch was about 70. Most of it is who made a line, a button for each linked record, and what a button copies.
- What a yes went by counts as closed also where the program would still take a value that needs no yes: there it may tell a fault too much.
- Who may change what a button makes on lines "of their own" is "not known"; so is who else may free a booked thing, and a step onto something that needs a yes first.
- GATE has to show hints by their kind. The ring of own code is not in the host yet.

## Test it yourself
`node --import tsx --test test/unit/config-closed.test.ts`: each design by its name. `ONLY='^U07' node --import tsx --test test/postgres/config-ways.proof.ts`: its ways and its fault, pressed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SETUP-CHECK-1","base":"3b152e75cf01f4d636b010ca821821500414b785","head":"8ab863566f9d6ba4f181930633fdded9fb5efd8c","changedPaths":["docs/execution/packets/SETUP-CHECK-1.md","package.json","packages/canonical-model/src/act-behavior.ts","packages/canonical-model/src/code-ring.ts","packages/canonical-model/src/config-blocks-shown.ts","packages/canonical-model/src/config-blocks.ts","packages/canonical-model/src/config-check.ts","packages/canonical-model/src/config-condition.ts","packages/canonical-model/src/config-contract.ts","packages/canonical-model/src/config-keys.ts","packages/canonical-model/src/config-walk.ts","test/architecture/config-statements.baseline.json","test/architecture/config-statements.test.ts","test/architecture/refusal-words.test.ts","test/architecture/repository-hygiene.test.ts","test/helpers/code-ring-run.ts","test/helpers/config-designs.ts","test/helpers/config-faults.ts","test/helpers/config-kinds.ts","test/helpers/config-made-up.ts","test/helpers/config-new-work.ts","test/helpers/config-press.ts","test/helpers/config-reader-four.ts","test/helpers/config-reader-three.ts","test/helpers/config-reader-two.ts","test/helpers/config-reader.ts","test/helpers/config-reading.ts","test/helpers/config-run.ts","test/helpers/config-size.ts","test/helpers/config-sweep.ts","test/helpers/config-ways.ts","test/helpers/config-worked.ts","test/helpers/config-world.ts","test/helpers/config-wrong.ts","test/helpers/reachability-producers.ts","test/postgres/config-check.proof.ts","test/postgres/config-designs-met.proof.ts","test/postgres/config-least.proof.ts","test/postgres/config-real-designs.proof.ts","test/postgres/config-ways.proof.ts","test/postgres/config-worked.proof.ts","test/postgres/config-workflows-met.proof.ts","test/postgres/setup-check.test.ts","test/unit/act-behavior.test.ts","test/unit/code-ring.test.ts","test/unit/config-check.test.ts","test/unit/config-closed.test.ts","test/unit/config-keys.test.ts","test/unit/config-reader.test.ts","test/unit/config-roads.test.ts","test/unit/config-walk.test.ts","test/unit/setup-check.test.ts"],"symbols":[]}
```
