# SETUP-CHECK-1, -2 and -3: one contract and one check for engines, blocks and own code

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** Before a company works with a set-up, this says what in it will not fit, in plain words, with a cure.
- **What was wrong.** It called too much fine. Two independent reads made new wrong designs: the first check said "nothing found" to 13 of 26 that the program refused, the second to 10 of 18.
- **What is turned round.** What nobody proved wrong counted as good. Now everything that counts as good has to say why, out of a list of fourteen reasons. Without a reason it says "not known", and what it could not decide.
- **An example.** A batch may go out when every jar says "Approved". A formula fills that box and only ever says "Good" or "Bad". It used to say "nothing found". Now: *"Verdict" is worked out from "Measured"; what it may be is not followed.*
- **It shouts less, too.** A shift was called off, and it said the season was stuck for ever. Somebody can archive that shift, so nothing is told. Where only Archive is left, that is a hint.
- **Tried again.** Twelve new wrong designs of mine, written before any cure: the old check called 11 of them fine, the new one none. The program refuses all twelve and takes all twelve right twins.
- **It still does not know much.** Of 2,122 record types in our own 124 designs it finds nothing in 101 (108 before) and says "not known" of 1,878. "Nothing found" is no promise that a set-up works.
- **You notice nothing** until the piece GATE shows it in Customize.

Branch `packet/SETUP-CHECK-1`, main 19cfb859f (batches 293 to 295) merged in at the end; the 124 designs are those of batch 292, and their figures are the same after the merge. Critical paths, grants, migration, table, package: none. No product file is changed.
**RULE ZERO. Which blocks make this?** None is made: it reads what blocks declare and names no trade, record type or field. Its tests stand on made-up types.

## The turn
`Met` in `config-contract.ts` is the only way to say yes, and it asks for a `Reason`. Every place where a need is met, a value given, a stage or a line brought, or a way out there, answers `Met`, `NotKnown` (with why) or no; what looks for faults gives its faults or the reason there is none (`Told`). A plain `true`, `null` or `[]` does not compile: eight lines in `config-reader` hold that.
| Reason | in the 124 | | Reason | in the 124 |
|---|---|---|---|---|
| `notAsked` nothing asks for it there | 136,843 | | `values` there are values with which it holds | 149 |
| `must` it cannot be made without it | 35,119 | | `wayOut` on every way something can still be done | 109 |
| `right` somebody holds every right | 25,497 | | `yes` somebody who may gives the yes | 19 |
| `act` somebody can do what brings it | 6,016 | | `fixed` a fixed value that fits | 0 |
| `box` somebody can fill it in, and may | 4,524 | | `number` the system numbers it at the making | 0 |
| `limit` whoever does it can keep to it | 2,408 | | `stated` a program states all it may be | 0 |
| `made` whoever makes the record puts it in | 388 | | `setUp` the company said it is filled in | 0 |

Each block says of what it fills in by itself what that may be: stated, a number, or "not followed" with where it comes from. A check now holds only if people can give the other values so that it passes whatever the system puts in. A check over a link asks the save of that record too (W09), and an asked answer has to pass its own record's save.

## The second reader's designs (`config-reader`, each beside its twin)
| | Now | | |
|---|---|---|---|
| W01, W02 | the box is needed, and may stay empty | W16 (and W06) | the role can correct nothing; a bad line sticks |
| W04, W05, W12, W14, W18 | not known, by the name of the value; W18 also a hint, "at most 2" | W17, W11, X11 | not known: one step needs the very same mill to stand elsewhere (it goes on where the step was done before) |
| W09 | a fault: no stone that is saved passes | W19 | filled in: fine; not: a fault; nobody has said: not known. No page is named |
| S5, and 30 of the first read | nothing found: the shift can be archived | S4, and 08 | a hint: only Archive is left |
W03 and W08 work in the program, as the reader says. The right twins of W04, W05, W12, W14 and W18 are "not known" too: no formula or count is followed.
**The six told as stuck in our designs.** *Begin a fitting*: an archive frees it, told no more. *Open the bench*: only Archive is left, a hint. *Retire a loaner* and *Start what is ready*: an archive helps only while the cancelled repair or work order has no lines; with lines, nothing does. *Return unit to service*: the job has lines and cannot be archived there. These three stay faults. *Sail*: our own made-up voyage, cured by "Call off" since. Not pressed.

## The keys called quiet
Read now: the eight the reader found (`today`, a copied field, formula, filter, link and most lines of a total, calendar zone, pricing), and a button that can be pressed once, the size of a worked-out value, who may send papers. Open now: when a button of a page is there, which rows it takes, the size and kind of a file. A must to a record every company shares: a hint, for a role sees those by a tick of its own. The others stay as the reader found them.

## What it costs, over the 124 designs
| A company's record types | before | after | | designs that have one | before | after |
|---|---|---|---|---|---|---|
| nothing found | 108 | 101 | | | 46 | 46 |
| not known | 1,870 | 1,878 | | | 118 | 118 |
| does not fit | 144 | 143 | | | 75 | 75 |
Different faults 60, now 58: the two above. Hints 104 a design, now 124.
**The five commonest causes of "not known"**, with the types each touches, clear if that one alone were followed, and clear by then if they are followed in this order:
| | touches | alone | in this order |
|---|---|---|---|
| Bills and the books (engine), and who makes "uses" of a payment | 1,857 | +267 | 368 |
| Parts of our pages: buttons, inputs, starting values | 1,751 | +25 | 393 |
| Three keys of our own customers and items: no two alike, price list, login | 1,710 | +1 | 424 |
| What an engine asks when it moves a record | 1,244 | 0 | 572 |
| Clocked time (engine) | 1,013 | 0 | 777 |
After them stock, 968. Formulas and counts would clear 6 types, the calendar none by itself.

## On PostgreSQL
- **The second reader's designs**, the seventeen it has presses for (W07, W10, W13, W15, S1 to S3 and S6 have none): each refusal in a wrong one was told. W03, W08 refuse nothing. In S4 Archive goes through; in S5 the season ends after it. **The first reader's twenty-one with presses:** the same; 08 is told as the hint that only Archive is left.
- **My twelve** (`config-worked.proof.ts`: formula, sum, count, copy, today, number, a step on a second or a third record): 12 refused, 12 right twins go through. The check of SETUP-CHECK-2 told one; at the first run after the turn, with nothing done for them, all twelve were told: 1 as a fault, 11 as "not known"; now 2 and 10. I knew them while I built the turn.
- **The harder pass:** ten small designs 242 pressed, 16 refused, 16 told; ten real ones 697, 14, 14; eleven of the first reader 286, 16, 16. **What it calls possible:** 244 and 553 presses, none refused; `config-designs-met` 11, `config-workflows-met` 1, `setup-check` 5 tests green.

## Measured, limits, filed
- Largest design (60 record types, 929 questions): 56 ms (55 in the last record); ten times that company 0.9 s; middle of the 124 designs 29 ms. Source 7,954 to 8,554 lines in the six files, 600 more.
- Main brought eleven new keys and answers nobody states: `amountMatching`, `placedThings`, `readyBefore`, `bankMatched`, `unchangedFor`, `documentTemplateRevisions.layout.words`, three in `firstPages.parts`, two in `surfaces.list.views.file`. Each is "not known". It also refuses now that a program empties a must; the test of that gap asks for the refusal.
- `stuck` by its own values stays a fault though Archive is left (09, 31): the order names other records only.
- An act that waits for a value through two links, or a value of a linked record that cannot be changed everywhere, is "not known" as to waiting for ever.
- A hint now says too what a step asks on the other record. GATE has to show hints where they are asked for, not as a list. The ring of own code is not in the host yet.

## Gates (sandbox; no run on GitHub)
- Both type checks (they hold the eight lines a compiler has to refuse), eslint, prettier, `regen-shared --check`, `check-expected-red.sh`: green. Unit: 250 in seven files, `config-keys` no less strict and ten keys more.
- `test/architecture` but `record-claim-fidelity` and `test-lock-observability`: 530 of 536 after the merge. The six reds are those of the last record and of the sandbox: four "matrix …" want a real Docker, two of `ci-checkout` a full git history. A seventh was mine and is cured: the one database test stood on a shard that batch 295 had filled.
- PostgreSQL: everything above ran before the merge of main; after it the twelve, the harder pass and `setup-check` again: 24, 31 and 5 tests green, the same figures. **Not run:** the full suite, any other PostgreSQL file, `check-records.sh` (the history is short here).

## Test it yourself
`node --import tsx --test test/unit/config-reader.test.ts`: each fault by its name. `test/helpers/config-run.ts <folder>` (the folder from `config-designs.ts`): the reasons, and what "not known" hangs on.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SETUP-CHECK-1","base":"19cfb859f3f9525ee674c3dc0aced9e6ba94358d","head":"4356a3bfaf22ab89263e824b76949cd8ff700838","changedPaths":["docs/execution/packets/SETUP-CHECK-1.md","package.json","packages/canonical-model/src/act-behavior.ts","packages/canonical-model/src/code-ring.ts","packages/canonical-model/src/config-blocks-shown.ts","packages/canonical-model/src/config-blocks.ts","packages/canonical-model/src/config-check.ts","packages/canonical-model/src/config-condition.ts","packages/canonical-model/src/config-contract.ts","packages/canonical-model/src/config-keys.ts","test/architecture/config-statements.baseline.json","test/architecture/config-statements.test.ts","test/architecture/refusal-words.test.ts","test/architecture/repository-hygiene.test.ts","test/helpers/code-ring-run.ts","test/helpers/config-designs.ts","test/helpers/config-faults.ts","test/helpers/config-kinds.ts","test/helpers/config-made-up.ts","test/helpers/config-new-work.ts","test/helpers/config-press.ts","test/helpers/config-reader-two.ts","test/helpers/config-reader.ts","test/helpers/config-reading.ts","test/helpers/config-run.ts","test/helpers/config-size.ts","test/helpers/config-sweep.ts","test/helpers/config-worked.ts","test/helpers/config-world.ts","test/helpers/config-wrong.ts","test/helpers/reachability-producers.ts","test/postgres/config-check.proof.ts","test/postgres/config-designs-met.proof.ts","test/postgres/config-least.proof.ts","test/postgres/config-real-designs.proof.ts","test/postgres/config-worked.proof.ts","test/postgres/config-workflows-met.proof.ts","test/postgres/setup-check.test.ts","test/unit/act-behavior.test.ts","test/unit/code-ring.test.ts","test/unit/config-check.test.ts","test/unit/config-keys.test.ts","test/unit/config-reader.test.ts","test/unit/config-roads.test.ts","test/unit/setup-check.test.ts"]}
```
