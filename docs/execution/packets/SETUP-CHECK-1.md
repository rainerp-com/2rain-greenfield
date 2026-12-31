# SETUP-CHECK-1 and -2: one contract and one check for engines, blocks and own code

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** Before a company works with a set-up, this says what in it will not fit, in plain words, with a cure.
- **An example.** A dig begins only when its permit is Given. The permit is refused, and the link cannot be changed. The check now says: *When Permit is Refused, that never comes any more. Nothing there can be changed, and nothing else leads on: it is stuck for ever.* It names both ways out: let the link be changed, or add “Call off”.
- **The first version said "nothing found" too early.** An independent reader made 26 new wrong designs; 13 were called fine, and the application refused something in all 13 (two more came later). All 15 are told now. The sentences "it no longer says fine too early" and "none is silent" of the first record were wrong when they were written.
- **The general cure.** Every choice a design can have, 3,480 keys and 3,590 answers at every depth, is read, asks nothing for a stated reason, or is "not known". A new choice inside a known block is "not known" from its first day.
- **It still does not know much.** Of 2,122 record types in our own 124 designs it finds nothing in 107, and says "not known" of 1,870: mostly the inside of our engines. "Nothing found" is no promise that a set-up works.
- **Pressed harder.** In the real program 931 things were done with the least a person can give; 30 were refused, and the check had told all 30. Of 805 it calls possible, done with everything in order, none was refused.
- **You notice nothing** until the piece GATE shows it in Customize.

Branch `packet/SETUP-CHECK-1`, main b8ffbb94cf (batch 292) in it; main had not moved at the end. Critical paths, grants, migration, table, package: none. No product file is changed.
**RULE ZERO. Which blocks make this?** None is made: it reads what blocks declare and names no trade, record type or field. Its tests stand on made-up types.

## How nothing is passed over (`config-keys.ts`)
- Each block names beside itself the keys it `reads`, those that are `quiet` with the reason, and those it leaves `open` with the reason, all the way down, with every closed list and each shape by its kind. Everything else is "not known" for the types it touches.
- `config-keys` (test) holds it: the sweep walks the strict schema (the versioned one; the plain name is its oldest version and lacks most sections); an unknown key goes into every own object of 13 small designs that hold, and into every kind of object of the application we ship; and by watching a design being read, **a key that is read and not named is red, and so is one that is named and not read**.
- The list for new work uses the same sweep: 0 silent here. Of 117 kinds of change 41 state themselves, 2 but for their engine, 63 in part (40 before, when nobody looked inside), 11 have no part to try. It stays green for others; `LIST_IS_RED` turns it.

## The fifteen, and the other musts (`config-reader` unless said; each wrong one beside its right twin, which holds)
| | What the check says of the wrong one now | | |
|---|---|---|---|
| 01, 02, 03 | nobody can give the yes; "in some cases" for 03 | 11 | the box is needed for what Fire writes, and says nothing |
| 04 | the buyer needs a line, and nothing there says so | 13 | needed on every line, no box says so |
| 07, 08, 30 | stuck for ever | 15 | the new record can never pass that check |
| 09, 26 | nobody can change it, and the way only leads round | 18 | needed, because a rule may do something there |
| 10 | it never stands where that can be written | 33 | stuck for ever: the part is held while the job is Agreed |
| 34 | the two checks can never both pass; its twin with 13 numbers is "not known" | | |

| Must | The test that holds it |
|---|---|
| 1, 3 every key; the list | `config-keys`; `config-statements` (architecture) |
| 2 every limit reached | six tests "limit: …"; the seventh, too much work, in `config-roads`; an act's own in `act-behavior` |
| 4 batches 293 to 295 | both maps optional; see below |
| "When State is Cracked, Reason" | a hint; its cure leaves the rule as it is. Only for a value of the record itself that can still be filled in there |
| rights by company | once, as a hint for the company; `M7` still tells a missing approver |
| two checks alike; "while Agreed" | "by their rule, never by their words"; "told of Agreed, and not of Draft" |

**Stuck for ever, on the 124 designs:** six different acts are told, each opened by hand, none a false alarm: Retire a loaner, Begin a fitting, Start what is ready, Sail, Open the bench, Return unit to service. So it stays a fault. Before that, two rules took out false ones: an action that only leads back is none, and another outcome ("Declined") is a way out. Not pressed: whether archiving the other record would free it; it is not counted as a way out.
**All findings there:** 61 different faults, 57 before. Ten are new (the six, and four boxes needed on copied lines), six became hints.
**Clocks named** (`timeClockRules`): with the first version 145 types hold, and 266 with it. Now, with every depth counted, 86 without it and 107 with it.

## The harder pass (`config-least.proof.ts`, by hand)
Boxes that may stay empty stay empty, no value comes from the check, linked records stay where they stand, nobody is asked for a yes first. “Told” means: at that very action, and I read each pair of refusal and telling. Ten small designs: 242 pressed, 16 refused, 16 told. Ten real ones: 689, 14, 14. Eleven wrong designs of the reader: 282, 16, 16. An act of an engine behind a door of its own is not pressed; its type is "not known". Archive had been silent about what it waits for; this pass found that, and it is a hint now.
The pass of before: 244 and 561 presses, none refused; `config-designs-met` 11, `config-workflows-met` 1, `setup-check` 5 tests green.

## With the batches (throwaway worktrees, 30 December, 23:58 UTC)
| | 293 `e052bf3b3` | 294 `104916b21` | 295 `926c3cf4d` |
|---|---|---|---|
| silent, so "not known" | 3 inside `firstPages.parts` | 9, with `bankMatched`, `unchangedFor`, `amountMatching` | 11, with `placedThings`, `readyBefore` |
| both type checks | green | green | green |
| `config-statements`, `refusal-words`, `config-keys`, `config-reader` | green | green | green |
| `repository-hygiene` | one red, "matrix lock …" | the same | the same: it wants a real Docker |
The same three files conflict each time (`ci.yml`, `package.json`, `reachability-producers.ts`): the batch's side, then `node scripts/regen-shared.mjs`.

## Measured, and limits
- Largest design (59 record types, 886 questions): 55 ms (39 before); ten times that company 0.8 s. Middle of the 124 designs: 27 ms.
- Source 7,294 to 9,263 lines, 27 in a hundred: a little over the quarter. About 900 of the 1,970 are the names of the keys, which the order wants beside each block.
- `demandFirst` and the want `right` are gone; `act-behavior.ts` and `code-ring.ts` stay. Found on the way: a stated answer with decimals beside a check broke the check; cured, with its test.
- A hint stands for each thing an ordinary act waits for, some 100 in a design: GATE has to show them where they are asked for, not as a list.
- The ring is not in the host yet; a company's later changes to its data are not followed; the contract and what differs from `READ.md` stand in the heads of the files.

## Gates (sandbox; no run on GitHub)
- Both type checks, eslint, prettier, document names, `regen-shared --check`, `check-expected-red.sh`: green. Unit: 207 in seven files.
- `test/architecture` but `record-claim-fidelity` and `test-lock-observability`: 515 of 521. The six reds are those of the first record and of the sandbox: four "matrix …" want a real Docker, two of `ci-checkout` a full git history. Not run on main here.
- PostgreSQL ran on c15ca7089. The commit after it only takes names out of the keys: faults and possible acts are the same in all 124 designs, compared. The last commit is one more unit test. **Not run:** the full suite, any other PostgreSQL file; `check-records.sh` stops here, for the history is short.
- **Minutes** (`date -u`, from 22:52): reading, keys and musts 1 to 3 until 23:14; tests and false alarms 16; the harder pass 10; batches, gates and record from 23:40 on, mostly waiting.

## Test it yourself
`node --import tsx --test test/unit/config-reader.test.ts`: each fault by its name. `node --import tsx test/helpers/config-sweep.ts`: how every key stands.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SETUP-CHECK-1","base":"b8ffbb94cfd1352abfece2157ec231ccc3c72254","head":"67c3a007d1a4443a5398dc7c938c33f71d8302af","changedPaths":[".github/workflows/ci.yml","docs/execution/packets/SETUP-CHECK-1.md","package.json","packages/canonical-model/src/act-behavior.ts","packages/canonical-model/src/code-ring.ts","packages/canonical-model/src/config-blocks-shown.ts","packages/canonical-model/src/config-blocks.ts","packages/canonical-model/src/config-check.ts","packages/canonical-model/src/config-condition.ts","packages/canonical-model/src/config-contract.ts","packages/canonical-model/src/config-keys.ts","test/architecture/config-statements.baseline.json","test/architecture/config-statements.test.ts","test/architecture/refusal-words.test.ts","test/architecture/repository-hygiene.test.ts","test/helpers/code-ring-run.ts","test/helpers/config-designs.ts","test/helpers/config-faults.ts","test/helpers/config-kinds.ts","test/helpers/config-made-up.ts","test/helpers/config-new-work.ts","test/helpers/config-press.ts","test/helpers/config-reader.ts","test/helpers/config-reading.ts","test/helpers/config-run.ts","test/helpers/config-size.ts","test/helpers/config-sweep.ts","test/helpers/config-world.ts","test/helpers/config-wrong.ts","test/helpers/reachability-producers.ts","test/postgres/config-check.proof.ts","test/postgres/config-designs-met.proof.ts","test/postgres/config-least.proof.ts","test/postgres/config-real-designs.proof.ts","test/postgres/config-workflows-met.proof.ts","test/postgres/setup-check.test.ts","test/unit/act-behavior.test.ts","test/unit/code-ring.test.ts","test/unit/config-check.test.ts","test/unit/config-keys.test.ts","test/unit/config-reader.test.ts","test/unit/config-roads.test.ts","test/unit/setup-check.test.ts"]}
```
