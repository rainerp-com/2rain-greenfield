Verdict: REVISE
6c4751137b842932abdf7203ae5d0caa194c3bdb

Read with git only; nothing was run. Slice 1 only: what belongs to slice 2 or 3 is named so and blocks nothing here.

The shape is right: a part is an entry of a register, the acts are entries of the step catalogue with one engine half, no page, type or company is named in code, `workspace.ts` holds nothing of slice 1. "Not placed" is refused by the server (operations, queries and pages are retired in the signed release), not only hidden. The fault is in ONE function, `unplacedThings` (`placed-things.ts`): it closes too much, and what it closes changes when the register grows.

## Musts

**1. A list that comes with the bank is closed at once when the books are not placed (your M2).**
A list over a source takes as its page query the first list its source rests on (`engine-written.ts`, "The query only says in which company the page is"). For "Bank lines that are not matched" that is `bookkeeping_draft_list` (`standing-open-sources.ts`, `wholeLists(journals)`). `unplacedThings` then closes every page whose query is of the journal's type. `kept` holds the query, never the page. So a company with Bank and its list "Not matched with the bank", and no journals, has that page retired. BANK-LINES-1 meets this first. The made-up part does not show it, because its source rests on another type.
The same place: `listsTold` names no `operationIds`, so a list whose source rests on an act (`bank_match`) shows nothing when that button is not placed, though the record says such a list keeps what it rests on.
*Cure:* a page over a source (`hasSource(surface.list)`) is never closed by its query's type; `kept` also takes `rests.operationIds`. *Test:* `placedThings: []`, Bank, the ready list of the real bank source: the page is there with its rows, "Journal drafts" is not.

**2. An act that is not placed closes operations that are not its own.**
It closes all `offer.operationIds`. For the 24 acts that is right: each is an act of the ledger alone. But the register takes any entry of the catalogue, and many of those name a type's ordinary create, edit or list. Register such an act and every company without the button loses the ordinary edit of that type. A placed page or statement does not protect its own either, for `kept` never takes it. Example in your own test: Kites has `ledgerFile`, which rests on the trial balance; without Kites the trial balance is closed even where it IS placed. The record gives Books `turnBack` and `moveMoney`: registered, they would close Post of a journal page that stands.
*Cure:* (a) what a placed page or statement needs goes into `kept`; (b) an act closes only an operation that is a registered capability and that no page outside the parts uses; everything else is closed by `pages` and `statements` alone. *Test:* a made-up part whose act rests on an ordinary edit, not placed: the edit works; `ledgerFile` in a part, not placed, the trial balance placed: it opens.

**3. The next part that is registered stops companies that are live.**
`asWhole` works out what must be retired from TODAY's register and refuses the stored release if one of these is active (`request-runtime-view-service.ts`, on loading a company's release). A release made before a page, statement or act was put into a part has it active. After that update the whole company does not open. The record promises the opposite ("Nothing else is changed for a new part"), and later parts are planned.
*Cure:* whoever READS a release takes what is retired from the release itself: retired there and active in its design counts as not placed, and is compared as the whole design; nothing is refused because the register grew. The refusal stays where a release is compiled and first stored. And one rule in "How an engine declares a part": a page, statement or act that companies have already is added to `placedThings` by the upgrade when a part takes it in, else they lose it without a word. *Test:* compile with a small register, register one more page, load: it opens.

**4. Four things of ours rest on what is closed, and go silent.** The record says "nothing placed rests on" it; these are not looked at:
- **Move money between own accounts:** `ledgerOwnerType` finds the company type through the ACTIVE trial balance (`money-move-step.ts`, `own`). Placed beside Bank without the statements, the button never shows.
- **Tax report:** it is offered only if a ledger statement is active (`tax-report.ts`, `ledgerInquiries`). A company that charges tax and has no Books has no tax report.
- **Sales tax page:** without `putAccount` it leaves the menu for everybody (`tax-settings-page.ts`, `offered`), rates included. The record says it "says so in words". It does not.
- **Journals that repeat:** without the journal page they stop, also those the daily run prepares, and the run's refusal says that the person may no longer read the journals. The clock sentence of Books names only the reversals (design must 6).
*Cure:* the first two read the type and the right from the query whether or not it is placed; the tax page stays and its account form says which button is missing; a type that has "Journals that repeat" counts as resting on the journal, or the sentence before the yes says that they stop. The company's own reports, lists and workflows over journals: named before the yes like lists over a source, or kept. *Test:* one design with Bank, "Move money", a taxed invoice and nothing else of the books: the button books, the tax report opens.

## Your questions
- **Does anybody lose a button today?** No. A design without `placedThings` keeps everything, and adding a part to it closes nothing. Until slice 2 buttons and Tasks stand side by side.
- **Does the owner's sentence hold?** In the test designs yes, apart from the four musts. For a real new company not yet: only tests write `placedThings: []`. Slice 2 has to write it.
- **Rights:** unchanged. The own right, or the tick for the company named, asked again at the press.
- **Controls:** all four are aimed at the right line and should bite. None covers what must NOT be closed; the tests of musts 1 and 2 do that.
- **The seven design musts:** (1) cured. (2) not for the real bank list: must 1. (3) cured in the design; see should 1. (4) cured in code, not shown; see should 2. (5) slice 3. (6) half: must 4. (7) cured; see should 3.

## Shoulds
1. The head of `books-parts-wall.test.ts` says "The bank taken off and put back finds its open statement". No line does it. Add it (two more releases) or take the sentence out; it is the owner's own sentence, so better add it before CODE FINAL.
2. No test presses by a role's tick. One: a role for one company with "book the months and prepare the bank" presses "Start bank reconciliation" on the company page.
3. `takenOff`: `elsewhere` asks whether ANY button of the part stands on another page. With only "Set up chart" on a second page, taking Books off the first also takes "Put account", which Bank needs. Ask it for each act.
4. Taking Bank off leaves "Set books start" and "Put account" that came with it. Say so before the yes.
5. `placedThings` has no reader number of its own (monthly books and own-company bills have one). An older server then calls the release broken instead of asking for a newer one.
6. The role form still offers the tick about the bank and the months to a company that has neither.
7. The record says one migration puts the kind on the closed list; there is none in the diff, only the list in `staff-review-kinds.ts`. Say which is true.
