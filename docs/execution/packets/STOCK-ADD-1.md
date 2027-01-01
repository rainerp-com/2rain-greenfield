A company can correct its stock with a number and nothing else. It puts two buttons, "Add" and "Take off", on a page of its own in Customize.
Example: Mira's seed library has one store room. She opens "Sugar peas", presses "Add", types 10, reads "0 becomes 10", the place, the company, the day and "Reason: Added", and says yes. Later "Take off", 2: 8 stand.
Before, one correction showed nine boxes, five of them to fill in, and took six presses. Now, for a company that wants no reason, it is one box and three presses: the button, look, yes.
The place, the unit and the day are filled in only while there is one possible answer. If a second room is made a moment before the yes, nothing happens and she is told its name.
Nobody who works today notices anything: pages, rules and rights stay, and no company gets the buttons until it adds them. In the real sign-in they stay closed until you say yes.
A company that must give a reason today still must. Whether a new company is asked for one is question 5 below; until you answer it, "a number alone" needs the setting that only the installer can change.

# STOCK-ADD-1

Status: CODE FINAL
CI tier: pull request
Branch `packet/STOCK-ADD-1` from b058cad449. Critical: stock, money. No migration, right, table or page. Design, with what is true today: `STOCK-ADD-1-design.md`.
**RULE ZERO.** Which blocks make this? Two acts in the one catalogue, `addStock` and `takeOffStock`, behind a company's own button on any record type. A company builds the same without us. Proof on "Seed walks", a type no code names.

## Question 5, for the owner
When somebody corrects the stock, should a new company ask them why? Example: Mira finds two packets gone and types 2. Today the system also wants a reason and a sentence.
**No:** she is done; the history says who, when and how many, not why. **Yes, as today:** she always writes why; a small company then types "x".
**Our advice: no for a new company, and a company can switch it on.** A place to switch it has to be built then: today only the installer sets it.

## What it does
- Counted: the nine boxes and the presses New, Search twice, Save draft and Post stand on the served pages (RUN); the yes after Post is READ. The one box and three presses were clicked over HTTP (RUN). With a reason wanted it is three boxes.
- `stock-correct-step.ts`: one function (`notAsked`) says what is not asked; the form draws the rest, each marked as a must, and the press is held to the same. Nothing is refused for a thing no box shows.
- The press takes the stock key first, then reads places, company, unit and settings again, then saves the ordinary stock document and posts it by the release's own Post, all in one transaction.
- `withinPress` (`record-writer-transaction.ts`): inside such a press the executor of Post and the figures of the books read in its transaction. Outside one they read as before.
- **What the review shows, line by line** (STOCK-ADD-CURE): Product; Lot or serial number, where followed; Put in or Take off, with the unit; Place; State of the place, where it is not "Usable" ("Quarantine"); Company; Day, the date in the company's zone; Reason, "Added", "Taken off" or what was chosen; What happened and What one costs, where they were asked; There now and then; in the books what it books.
- "7.50" was refused as it was typed; it is 7.5 now, on the review and on the document. A value for a box that was not drawn is not read: it is neither on the review nor on the document. The day and the state of the place are looked at again behind the lock; another one is "changed".
- A right that went away while the press waits is told as that. Who may not read places is told so, on the form and before the yes. On a record with exactly one filled link to a product, "Product" starts there; another can be chosen.
- In the books the review is that of Post, asked again on the saved document; other figures behind the lock book nothing.

## Decisions
- A company that wants no words (`codeOnly`): the button is the reason, `ADDED` or `TAKEN_OFF`. The kernel wants a code always.
- The day is always now. Another day, several products at once, or a transfer: the page of today, unchanged.
- "Opening stock" is no reason here: it is an act of its own, with rules of its own.
- Outside the books the review tries the whole press and takes it back, so "there are fewer" is said before the yes. In the books it is said before the yes too where the person may see the movements.
- "There now" on the review is told, not agreed to: Post keeps it from going below nothing.

## Proof (PostgreSQL 16; the cure on Node 22.22.2, the pinned one; what came before it on 22.24.0)
- `stock-add` (25 parts, 0 failed): asked as today, each must left out once; 10, 2, 8 by one box; the page and the button leave the same rows; clicked over HTTP; metres; lots and serial numbers; two people at once; the same form twice; an amount that wants an approval; no right; a check of the company's own; a second place, before the yes and while the press waits; two places; two companies; forged answers.
- **The class, over HTTP** (`notSaidBefore`): every column of the stored document and its line is laid beside the review; one that no rule knows is red. Both buttons; one place and several; in the books and out; words asked and not; lot, serial number; two companies. A design cannot add a field to these two types: Customize refuses it (RUN).
- The reader's cases, in the same file: values for boxes not drawn, sent with the form and with the yes; two days 25 hours apart, one of them while the press waits; a place in quarantine, and one that changes while the press waits; the right to post withdrawn while it waits; no right to read places, with one place and with two; no link, one and two filled.
- `stock-add-books` (9 parts, 0 failed), to the cent: 10 found at 4.00 are 40.00, two off leave 32.00; the cost is asked only where nobody knows it, and not read elsewhere; the same entry as the page; figures that changed; the class above.
- Controls, `test/evidence/STOCK-ADD-1.expected-red.json`, all five run on the cure, red for their own reason and restored: `stock-add-one-place-under-the-lock`, `stock-add-books-changed-figures`, `stock-add-review-says-the-reason`, `stock-add-unasked-is-not-read`, `stock-add-day-under-the-lock`.

## Gates
- On the cure: both type checks, eslint and prettier on the touched files, `regen-shared --check`, `check-expected-red.sh` (10,297 entries), unit `company-rule` (its `targets` taken anew), `design-writes`, `step-buttons`, `step-catalog`, `staff-review-kinds`: green. `test/architecture`, 64 files, on the cure: 577 pass, 11 red, by file as many as before it: `ci-checkout` 2, `dependency-boundaries` 3, `repository-hygiene` 1, `test-lock-observability` 4, `test-reachability` 1 (shard `postgres-976`, files of other packets).
- Before the cure, not run again, for the cure changes the act's own file and exports one name: `company-moves-step`, `-beside`, `-bill`, `-booked`, `-numbers`; `own-equipment`; `count-books`, `-scrap`, `-together`; `count-order`, `-books`; `count-again`; `first-stock`; `opening-stock`; `transfer-in-books`; `inventory-documents`, `-posting`, `-stock-counts`, `-stock-counts-posted`; `period-lock-commands`; `stock-tracking`; `stock-hold-companies`; `stock-speed-answers`; `entered-units-posting`; `workflow-prepared-stock`; `step-buttons-clicks`; `own-buttons-clicks`; `batch-288-check`, `batch-290-one-company`: 0 failed.
- NOT CHECKED: a full run; a design whose transfers are reviewed; how the form looks to the eye; `scripts/check-records.sh` stops here on an older commit this clone lacks.

## Beside this
- `packet/COMPANY-2`: a second company gets its stock row there; without it the act says "its stock has to be set up first".
- `packet/PARTS-1`: two acts more that no part names; "the words" and "the number" are one line each in `notAsked`.
- `packet/SAY-2`: two acts more to state; their asks are all musts in the catalogue.

## Open
- `stock-add` grew: 99 s before the cure, 161 s after, each beside one other file here. Its shard `postgres-650` is full by its tags (480 of 480 s), so take its seconds from the next full run.
- The page of today still marks neither reason nor words, and its preview shows +8 for "From" with 8. Door 11 is closed for whoever uses the buttons, not on that page.
- A product followed by lot in one own company only: it cannot be corrected in another (BEHAVE-1's dead end). The act says so before anything is typed; the cure is not here.
- Where a design has its transfers reviewed, a found product with no known cost cannot be entered here, as on the page: it says to count it. NOT CHECKED on PostgreSQL.
- The assistant, programs and files correct stock as before; the new acts are not opened to them.

**Test it yourself:** in the demo as owner: Customize, page of an item, add the buttons "Add" and "Take off". Archive all places but one. Open an item, press "Add".

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1", "packet": "STOCK-ADD-1",
  "base": "b058cad4498df0e62d76b58aead8b27baa90e50c", "head": "dfbc8455bd6b5bf92f71b39ac2596b0b2345ec6a",
  "changedPaths": [".github/workflows/ci.yml", "packages/canonical-model/src/step-catalog.ts", "packages/postgres-provider/src/document-stock.ts", "packages/postgres-provider/src/inventory-posting-capability-executor.ts", "packages/postgres-provider/src/record-writer-transaction.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/stock-adjustment-press.ts", "packages/postgres-provider/src/stock-correct-step.ts", "packages/postgres-provider/src/stock-difference.ts", "test/evidence/STOCK-ADD-1.expected-red.json", "test/fixtures/company-rule-pins.json", "test/helpers/books-hands-answers.ts", "test/helpers/stock-correct-world.ts", "test/postgres/stock-add-books.test.ts", "test/postgres/stock-add.test.ts", "test/unit/design-writes.test.ts", "test/unit/step-buttons.test.ts"],
  "symbols": [{"path": "packages/postgres-provider/src/stock-correct-step.ts", "name": "stockCorrectEngines"}, {"path": "packages/postgres-provider/src/record-writer-transaction.ts", "name": "withinPress"}]
}
```
