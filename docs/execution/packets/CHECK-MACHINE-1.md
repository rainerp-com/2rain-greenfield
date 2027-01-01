# CHECK-MACHINE-1: designs made by chance, pressed in the real program, held against the check

Status: CODE FINAL (by hand; it changes no product file, page, right or migration)
CI tier: pull request
**For the owner.** A check says beforehand what in a company's set-up will not fit. This machine finds out where that check is wrong.
- **What it does.** It makes up small set-ups by chance, tries what people can press in the real program, and compares that with what the check says.
- **How much.** 1,250 set-ups made, 1,090 of them pressed through. In 936 the check says "nothing found" about something.
- **What it found.** Eleven ways in which "nothing found" is wrong, and two in which the check complains while people simply get on.
- **An example.** "Start" of a job also takes its van. Somebody took that van by hand before. The job can never be started any more, and the check said "nothing found". That came in 35 set-ups.
- **Can it be trusted?** It found by itself most of what three readers had to think up, without seeing their designs. What it cannot make stands below. You see none of this in the product.

**RULE ZERO. Which blocks make this?** None is made. It puts together what Customize offers, by ordinary changes, and knows no trade: its types are called Falo, Rime and Tuka. Branch `packet/CHECK-MACHINE-1` from a1e291cbad. The check is not touched, and nothing that was found is cured.

## The machine (`test/helpers/config-machine-*.ts`)
- **Make:** one to three types from a number, one to five things they do or ask, mostly on one link and one action, so that they meet. Customize refused 358 parts, the compiler 144 worlds; 16 could not go live (as filed before: a box fixed once that a check at the save reads).
- **Walk:** from nothing, by everybody who may, with the least and with all; a refused person fills in and presses again; a "yes" is asked and given. It keeps a map of every state, what led on and what was refused.
- **Judge:** *never* done, *stuck* but for Archive, *not told*; and *false alarm*. Where something untried could change it, it is "to look at".
- **Small:** parts go while the find stays, refused in the same words. A map is of the program, so another check is compared on it in two minutes.
- **One world costs** 4.4 seconds of clock on four cores, five applications side by side: about 2 to open, the rest for some 170 presses. 221 of the 1,090 were walked to the very end; the others stop at 200 presses.

## Is it any good? (one set of maps, worlds 20000 to 21249, held against three forms)
| Form | The readers' cause | By itself | How it stands |
|---|---|---|---|
| 23e5edce20 | 02, 07, 08, 10, 30, 33 | yes: 23, 18, 41, 24, 51, 21 worlds | each made small, RAN |
| | 04, 11 | yes: 4, 2 worlds | in the walk, not made small; 11 "to look at" |
| | 09, 13, 26 | no | no find of theirs; the worlds with 13 were told as a fault |
| | 15 | no | refused in three worlds, but the button worked at another stage; that form has no hint to hold it against |
| | 01, 03 | no | want a third person with another role, which it does not make |
| | 18, 34 | cannot | it makes no program of a company, and at most five conditions |
| 5f70089d90 | what the system fills in counts as given | yes: a count, 36 worlds | made small, RAN |
| | a role that may change only its own lines | yes: 19 worlds | made small, RAN |
| a1e291cbad | T04, T18, T15 | yes: 3, 7, 19 worlds | 1b, 4a, 8a of the list, RAN |

It also cannot make: engines, calendars, several companies, two links deep. It does not press Restore, nor a "yes" for changes on its own page; those worlds are "to look at".

## The list: `test/fixtures/config-machine-causes.md` (32 small worlds, each RAN alone and once more as a list)
| | "Nothing found", and it is wrong | Worlds |
|---|---|---|
| 1 | its own earlier action moved the linked record on | 3 |
| 2 | a step begins where the linked record does not stand any more: somebody else moved it | 35 |
| 3 | whoever may press the action may not do its step | 4 |
| 4 | a step writes into a box that is fixed once | 7 |
| 5 | a step writes on a record that takes no change at that stage | 18 |
| 6 | the action makes a record by a button that works once, and it was pressed before | 8 |
| 7 | what is kept while the linked record is agreed shuts out the action, the button or the wait | 6 |
| 8 | lines, or an answer on them, are asked for where none can be written any more | 19 |
| 9 | waits for a stage of the linked record that has gone by, on an action that leads back or by "when, then" | 25 |
| 10 | waits for all that link here, and one ended elsewhere or can never come there | 14 |
| 11 | refused without a word: after a "yes" by steps, and a new link that the save does not take | 4 |
| | **False alarm** | |
| 13 | the box can be filled in there and then (the ruling of today: a hint) | 112 |
| 14 | an earlier action asks for the same already, so nobody comes there without it | 7 |
12 and 15 are "to look at" (3 and 24 worlds): 15 is told as a fault, and people get through by way of another record. **How often:** those made small, and those with the same parts that were refused in the same words. Of 411 finds 66 are explained by none, 2 of them certain.

## How to run it, and gates
`node --import tsx test/postgres/config-machine.proof.ts <from> <to>` (red when it finds something; `--check=<folder>` takes the check of another checkout), and `... shown test/fixtures/config-machine-causes.json` for the list alone, four minutes. PostgreSQL as every test here.
- Both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`: green. `config-machine.test.ts` 6 of 6. It stands in the ordinary suite, so three shared lists got a line each, written by `regen-shared`.
- `test/architecture`, the 23 files that name what is touched: 334 of 340. The six reds are those of the record before: four want a real Docker, two the full git history. **Not run:** the full suite, any other PostgreSQL file; `check-records.sh` stops at the short history.
- The 1,000 first worlds were walked before two small widenings of the walk (one more edit, a second record sooner); the worlds are the same, a map may differ a little.
- A run on 20 fresh numbers (30000 to 30019) with the last code goes through to its list.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CHECK-MACHINE-1","base":"a1e291cbade17c91dd65a3d7e58efd81e7ead6ec","head":"9c669e760d15fdecbbff52efea19aab64ce3c6b7","changedPaths":["docs/execution/packets/CHECK-MACHINE-1.md","package.json","test/architecture/repository-hygiene.test.ts","test/fixtures/config-machine-causes.json","test/fixtures/config-machine-causes.md","test/helpers/config-machine-judge.ts","test/helpers/config-machine-make.ts","test/helpers/config-machine-run.ts","test/helpers/config-machine-walk.ts","test/helpers/reachability-producers.ts","test/postgres/config-machine.proof.ts","test/unit/config-machine.test.ts"]}
```
