# KIND-1: the ordinary blocks say what they need

Status: CODE FINAL (closed: only the page of "Fill lines" changes for people who work today)
CI tier: pull request
**For the owner.** The check that tells before anybody works with a set-up what in it will not fit now understands the ordinary blocks, not only stages and links.
- **What you get.** Of 108 record types that a company built it finds nothing in 55 (it was 26). 49 are "not known" (it was 79), each with the reason beside it.
- **An example.** A lamp is made after a pattern, and "Fill lines" takes the parts from there. Each part must have a price, which starts as the price of its oil. One oil has no price. The check now says beforehand that nobody can type it there.
- **What people who work today notice.** The page of "Fill lines" said nothing, let them say yes, and refused then. Now it says before the yes: *"Price" has to be filled in on every line, and 1 of 3 would have none. Nothing in "Price of Oil": "Rye". Nothing was added. Fill it in there and press again, or add the lines by hand and type it yourself.* Nothing that worked is refused.
- **What it cannot say yet:** whether two records say the same, and whether a line held by an agreed record can still be changed. Those stay "not known".

Branch `packet/KIND-1`, from f1171c966. Critical paths, grants, migration, table, package: none. One product file is changed, `line-fill-action.ts`, for every type alike.
**RULE ZERO. Which blocks make this?** None is made: blocks say what they need, and one general engine tells more. No statement names a trade, a record type or a field of a company; the tests stand on made-up types.

## The cure after the read of 3a890a2e1 (`reviews/KIND-1.md`): a looked-up must where no form is open
New file `config-blocks-alone.ts`. "Asks": where the program refuses (`module-runtime-interpreter.ts` where no file is named). Each row but those marked READ was pressed, a right design beside a wrong one (`test/helpers/config-alone.ts`).
| A record or line is made by | Does the program ask? | Does the check say so? |
|---|---|---|
| "Fill lines", a number (W1) or a link (W2) | 3729, then 11139 and 11414 | **now yes**, "not known" with the value; it was silent |
| the same, a mark-up table with two rows equally close, must or not | 11113 | **now yes**; it was silent |
| a button: one record, one for each linked one or line, or with its lines | 5947, 6345 | yes: no button may leave out a must (`document-generation.ts` 652), and it asks for what it copies |
| a button, a price from a table | 11113 | **now yes**; it was silent |
| a step that presses that button | the same create | yes, as the button |
| a program of the company that presses it | the same create | **now yes**; it was silent for every must that is copied, and the check's own way was refused |
| an action that opens a record | the same create; the whole action is undone | "not known", `operations.opens` |
| a copy of a record | its page refuses before the yes | "not known", `recordCopies` |
| a workflow | the run ends as QUARANTINED, nothing is made | "not known"; **now with the value's name** |
| a file | the row is refused before the yes; its column is there to type in | "not known", `fileImports` |
| a changed link, or a step that writes the unit: a price is asked for again (READ) | 10950, 11113 | **now yes**; it was silent |
| an edit of anything else (READ) | no: what is there stays (10964) | nothing to say |
| the assistant or an app (READ) | 5947, in words | it sends the values itself, as a form does |
| parts of a set, stock papers, orders to buy, rows of a bank (READ) | 8670; `line-stock-draft.ts` 897 looks nothing up | engines: "not known" as `operations.lineStock`, `surfaces.list.ordersInto`, `rowRules` |
- **Certain, and so not told:** the source is a must over a link that is a must, or a set amount stands behind it. Not certain: a table, another currency, a choice, a longer text, a link whose record may be archived, what was chosen before. What a form only proposes never comes: a fault.
- **Found by the presses and cured:** a button that makes one for each line needs a line; its own way was refused.
- **The page:** it reads as the person who presses. A table, a price list, two currencies and what is hidden from them it cannot tell; it says so for a must ("is looked up when the lines are added"), and the refusal behind the lock stays. An exact answer for these too would take the pool in `serving-gateways.ts`, one line, and a rehearsal.
- **It asks too much, filed:** a button that copies an empty box into a value that is found anyhow goes, and the check calls the box a fault. Smallest change: `together` in `config-check.ts` lets a need go that `alsoMakes` marks as found.
- **The should on `verdictsOf`:** done, two lines in `keyOf`; a type that stays "not known" for another cause is nothing new.

## The count (`lane-briefs/config-causes.mts`, the twelve designs)
| Types | nothing found | a fault | not known | of these without a reason |
|---|---|---|---|---|
| a company built, 108: before KIND-1 / at the read / now | 26 / 57 / 55 | 3 / 4 / 4 | 79 / 47 / 49 | 9 / 0 / 0 |
| our own, 264: before KIND-1 / at the read / now | 0 / 118 / 118 | 0 / 0 / 0 | 264 / 146 / 146 | 11 / 0 / 0 |
The two that went are an order and its lines whose supplier can be changed: the price is asked for again there.

## What is stated, and where it was read (file and line stand beside each need)
- `found`: values that start from a record, a price or an earlier choice; "Fill lines"; counts. `alone`: the same with no form open. `outside`: pages for people outside; nothing can be pressed there. `buttons`: buttons and tasks of a page, forms of our documents. `keys`: a code that is said once, links that stay, lines of a kept record.
- Shown, and it stops nobody: figures of stock beside a button (`surface-composition.ts` 5404 to 5540).

## What stays `open`, and why
- **Two values of two records** (`count`): one more `Want`, `{kind: 'same', value, theirs}`. **A held line of which something asks a value** (`kept lines`): `#open` in `config-walk.ts` looks at `stage` alone; let it ask `holds` too.
- **A price of a supplied document** (`resolvedValues.tiers`): who may type another one is a right. **Buttons:** every act of an engine but four; ticked rows; an answer out of a list.
- **Pages outside** nobody has opened yet: a statement has no place for a hint. **The calendar**: a fact of the company; no page sets it. `placedThings` belongs to the engines.

## On PostgreSQL (sandbox, by hand)
- `config-alone.proof.ts`: four parts, all pass; 105 ways of the check, none refused, and a workflow run by the shipped worker. `config-ordinary.proof.ts`: 10 of 10. `config-ways.proof.ts`, whole: 27 of 27; it ran before the last two statements (a price asked for again, a program that presses a button), which only add "not known". The largest design takes 0.64 s of the two seconds.
- The page: `link-start-fill.test.ts`, by the gateway of the button: three lines of which one has none, cured and pressed again; a link; one link further on; a set amount; a table. And `line-fill`, `-append`, `-member`, `logic-block-line-fill`, `job-gaps-276`, `record-copy-prices`, `batch-277-item-fills`, `record-follows-doors`: all pass.
- From the first hand-in, not run again: 300 worlds of CHECK-MACHINE-1, 748 types, not one answer differed. It makes none of the kinds of this cure.
- **Not tried:** the page for somebody from whom the price is hidden; a price list on a filled line; what was chosen before, on that page.

## Gates (sandbox; no run on GitHub)
- Unit: `config-ordinary` 27, `config-check` 41, `config-keys` 6, `config-reader` 94, `config-roads` 6, `config-walk` 51, `setup-check` 47, `act-behavior` 37, `code-ring` 19, `line-fill` 9, `-append` 10, `-member` 13: all pass. Both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`: clean.
- `test/architecture` but `record-claim-fidelity` and `test-lock-observability`: 542 pass, 6 reds of the sandbox as before (four "matrix …" want a real Docker, two of `ci-checkout` a full git history). The full suite was not run; `check-records.sh` was started and broke off (the history is short here).

## Test it yourself
`node --import tsx --test test/unit/config-ordinary.test.ts`: each kind and each way by its name. `PART=0 OF=4 node --import tsx --test test/postgres/config-alone.proof.ts`: "Fill lines", pressed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"KIND-1","base":"f1171c966120ba1baa1951e321744574502096f5","head":"8355382434b4ff1c60605468c7e0ec3b4f5cbd3c","changedPaths":["docs/execution/packets/KIND-1.md","package.json","packages/canonical-model/src/config-blocks-alone.ts","packages/canonical-model/src/config-blocks-buttons.ts","packages/canonical-model/src/config-blocks-found.ts","packages/canonical-model/src/config-blocks-keys.ts","packages/canonical-model/src/config-blocks-outside.ts","packages/canonical-model/src/config-blocks-shown.ts","packages/canonical-model/src/config-blocks.ts","packages/canonical-model/src/config-check.ts","packages/postgres-provider/src/line-fill-action.ts","test/architecture/repository-hygiene.test.ts","test/helpers/config-alone.ts","test/helpers/config-ordinary.ts","test/helpers/config-ways.ts","test/helpers/config-world.ts","test/helpers/reachability-producers.ts","test/postgres/config-alone.proof.ts","test/postgres/config-ordinary.proof.ts","test/postgres/config-ways.proof.ts","test/postgres/link-start-fill.test.ts","test/unit/config-keys.test.ts","test/unit/config-ordinary.test.ts"]}
```
