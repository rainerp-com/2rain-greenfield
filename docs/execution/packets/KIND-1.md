# KIND-1: the ordinary blocks say what they need

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** The check that tells before anybody works with a set-up what in it will not fit now understands the ordinary blocks, not only stages and links.
- **What you get.** Of 108 record types that a company built it finds nothing in 57 (it was 26). 47 are "not known" (it was 79); each of those waits for an engine of papers or stock, or for the calendar of the company.
- **An example.** A lamp is made after a pattern, and "Fill lines" takes the parts from there. The link to the pattern may be left empty, and nobody can fill it in later. The check says it before anybody meets it: *Somebody makes a Lamp. "Fill lines": "Pattern" has to be filled in, because the lines come from there. The box may stay empty.*
- **A design of the repository has just that fault**, the sized sections of a price: made without their library they show the button, and it is refused.
- **Why it says "not known"** stands on every type now. Of 20 types nobody could read that.
- **Tried in the program.** Every way of the check was pressed again, none was refused; and what is left out was refused each time, by the code that the statement names.
- **What it cannot say yet:** that two records say the same (a unit here and there), and that a line held by an agreed record can no longer be changed. Those stay "not known". You notice nothing until the piece GATE shows it in Customize.

Branch `packet/KIND-1`, from f1171c966. Critical paths, grants, migration, table, package: none. No product file is changed.
**RULE ZERO. Which blocks make this?** None is made: blocks say what they need. No statement names a trade, a record type or a field of a company; the tests stand on made-up types.

## The count (`lane-briefs/config-causes.mts`, the twelve designs)
| Types | nothing found | a fault | not known | of these without a reason |
|---|---|---|---|---|
| a company built, 108: before | 26 | 3 | 79 | 9 |
| after | 57 | 4 | 47 | 0 |
| our own, 264: before | 0 | 0 | 264 | 11 |
| after | 118 | 0 | 146 | 0 |
Part by part (a company's): 1: 26, 2: 33, 3: 40, 4: 42, 5: 57. With a calendar said to be filled in: 59. The largest design takes about 0.6 s (0.46 s before) of the two seconds.

## What is stated, and where it was read (file and line stand beside each need)
| File `config-blocks-…` | Kinds | What they ask |
|---|---|---|
| `found` | `resolvedValues` that start from a record, a price or an earlier choice | a box where somebody can type it: nothing found, or two found, is refused only while it is empty |
| | `keepsSaved`, `catalogPricing` | nobody: read when a release begins, or when an owner makes a priced line |
| | `lineFills` | the link, the number, whatever a new line has to have; the same lines go in once |
| | `progressLinks`, `progressMeasures` | a line, its number and unit; what is counted holds the line it counts |
| `outside` | `outsideViews`, `outsidePages` | nobody: words, chosen records and ways to other pages; nothing can be pressed or written there |
| `buttons` | `popupActions`, tasks of a page, forms of our documents | when the button is there, whom one can choose, what is put in |
| `keys` | `businessKey`, `afterArchive`, lines of a kept record, `accountLinkTarget` | another value; that nothing asks for a value of a held line |
- **Shown, and it stops nobody:** the figures of stock beside a button (`surface-composition.ts` 5404 to 5540: where one cannot be read, it says so and goes on).
- **Part 1 needed the check itself:** `verdictsOf` in `config-check.ts` tells which other type takes a type its answer, and why; 30 lines in, 9 out, no answer changes.
- **One line beside `open` changed in an old file, said plainly:** `record` asked of an archive that no record links there, also over a link that is declared to stay. The program does not (pressed both ways).
- **Found by the presses and cured:** a count was first "nothing found", and its own way was refused, because two units were "anything". It is "not known" now.

## What stays `open`, and why
- **Two values of two records** (the unit and the rest that a line counts; `count`). Smallest change: one more `Want`, `{kind: 'same', value, theirs}`, which `config-ways` fills in alike on both.
- **A held line of which something asks a value** (`kept lines`). `#open` in `config-walk.ts` looks at needs of the kind `stage` alone when it asks whether a box can still be changed. Smallest change: let it ask `holds` too.
- **A price of a supplied document** (`resolvedValues.tiers`): who may type another one is a right, and a head can be locked. No design here has one.
- **Buttons:** every act of the catalogue but four (`changeLink`, `fillLines`, `markSent`, `takeBackSent`) is an engine's; so are ticked rows. Also a value that the button fills in, an answer out of a list, a workflow that a person starts.
- **Pages outside:** that nothing is shown before an owner has opened them is told nowhere: a type works without it, and a statement has no place for a hint. Smallest change: `hints` in `Statement`.
- **The calendar** (two types wait for it alone): a fact of the company. No page sets it, so none is named.
- `placedThings`: which parts of the books stand in a design; it belongs to the engines.
- Of the 47 none waits for a cause of mine alone. Three of the ready-made company (goods in, sent back, taken back) wait for the count too.

## On PostgreSQL
- `config-ordinary.proof.ts`: nine small companies, 43 presses, 15 of them refused as they should be. What is there goes; what is left out is refused: `PROGRESS_LINES_REQUIRED`, `…UNIT_MISMATCH`, `…QUANTITY_INVALID`, `…QUANTITY_EXCEEDED`, `…SOURCE_FLOOR`, `lineFill.sourceUnavailable`, `lineFill.sourceAlreadyFilled`, `MODULE_REQUIRED_FIELD_MISSING`, `MODULE_STARTING_VALUE_REFUSED`, `MODULE_UNIQUE_VIOLATION`, `MODULE_RECORD_KEPT`, `MODULE_ARCHIVE_RESTRICTED`. And ten types of our own on each of their ways.
- `config-ways.proof.ts`, whole: 24 of 24 tests, 669 ways, 1,857 presses. Not one refused; 17 faults that say where they stop were pressed there and refused. With three more designs that read "nothing found" now.
- **By chance** (CHECK-MACHINE-1 at 3e3d42acc, taken by hand, nothing of it is here): 300 worlds (numbers 61000 to 61299), 26 refused by the compiler, 6 cannot go live, 44,567 presses. The check before this work and the check now were run on the same worlds: 748 types, not one answer differs; 20 worlds only gained the reason of part 1. **It proves little for my kinds:** of them it makes only "kept while" (13 worlds). Five sure finds (stuck 1, alarm at once 4) and 42 "to look at" are there with the old check too; not cured here.
- The machine could make three of these kinds with one more part each: a value that starts from a link (`declareStartingValue`), a code said once (`unique: 'company'`), a link that stays (`declareKeptLinks`). A fill and a count need lines on two types that name each other.
- **Read, not pressed:** tasks of our pages, forms of our documents, "Mark as sent", the login of a record.

## Gates (sandbox; no run on GitHub)
- Unit: `config-check` 41, `config-keys` 6, `config-reader` 94, `config-roads` 6, `config-walk` 51, `config-ordinary` 9, `setup-check` 47, `act-behavior` 37, `code-ring` 19: all pass.
- Both type checks, eslint and prettier on the changed files, `regen-shared --check`, `check-expected-red.sh`: clean.
- `test/architecture` but `record-claim-fidelity` and `test-lock-observability`: the reds are of the sandbox, as at SETUP-CHECK-1: four "matrix …" want a real Docker, two of `ci-checkout` a full git history.
- **Not run:** the full suite, any other PostgreSQL file; `check-records.sh` was started and broke off (the history is short here). The whole of `config-ways` ran before the last small edits of `found` and `keys`; after them its designs K01 to K07 and all of `config-ordinary` ran again.

## Test it yourself
`node --import tsx --test test/unit/config-ordinary.test.ts`: each kind by its name, with what is left out. `ONLY=counted node --import tsx --test test/postgres/config-ordinary.proof.ts`: pressed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"KIND-1","base":"f1171c966120ba1baa1951e321744574502096f5","head":"99e26b71aa32612440036180639163400ff39308","changedPaths":["docs/execution/packets/KIND-1.md","package.json","packages/canonical-model/src/config-blocks-buttons.ts","packages/canonical-model/src/config-blocks-found.ts","packages/canonical-model/src/config-blocks-keys.ts","packages/canonical-model/src/config-blocks-outside.ts","packages/canonical-model/src/config-blocks-shown.ts","packages/canonical-model/src/config-blocks.ts","packages/canonical-model/src/config-check.ts","test/architecture/repository-hygiene.test.ts","test/helpers/config-ordinary.ts","test/helpers/config-ways.ts","test/helpers/config-world.ts","test/helpers/reachability-producers.ts","test/postgres/config-ordinary.proof.ts","test/postgres/config-ways.proof.ts","test/unit/config-keys.test.ts","test/unit/config-ordinary.test.ts"]}
```
