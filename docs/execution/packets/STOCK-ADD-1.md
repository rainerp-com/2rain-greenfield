A company can correct its stock with a number and nothing else. It puts two buttons, "Add" and "Take off", on a page of its own in Customize.
Example: Mira's seed library has one store room. She opens "Sugar peas", presses "Add", types 10, reads "0 becomes 10" and says yes. Later "Take off", 2: 8 stand.
Before, putting 10 in and taking 2 off took 19 clicks and 13 values (SEEN's walk B). Now it takes 6 presses and 2 values: one box and three presses each.
The place, the unit and the day are filled in only while there is one possible answer. If a second room is made a moment before the yes, nothing happens and she is told its name.
Nobody who works today notices anything: pages, rules and rights stay, and no company gets the buttons until it adds them. In the real sign-in they stay closed until you say yes.
A company that must give a reason today still must. Whether a new company is asked for one is question 5 below; until you answer it, "a number alone" needs the setting that only the installer can change.

# STOCK-ADD-1

Status: BUILDING
CI tier: pull request
Branch `packet/STOCK-ADD-1` from b058cad449. Critical: stock, money. No migration, right, table or page. Design, with what is true today: `STOCK-ADD-1-design.md`.
**RULE ZERO.** Which blocks make this? Two acts in the one catalogue, `addStock` and `takeOffStock`, behind a company's own button on any record type. A company builds the same without us. Proof on "Seed walks", a type no code names.

## Question 5, for the owner
When somebody corrects the stock, should a new company ask them why? Example: Mira finds two packets gone and types 2. Today the system also wants a reason and a sentence.
**No:** she is done; the history says who, when and how many, not why. **Yes, as today:** she always writes why; a small company then types "x".
**Our advice: no for a new company, and a company can switch it on.** A place to switch it has to be built then: today only the installer sets it.

## What it does
- `stock-correct-step.ts`: one function (`notAsked`) says what is not asked; the form draws the rest, each marked as a must, and the press is held to the same. Nothing is refused for a thing no box shows.
- The press takes the stock key first, then reads places, company, unit and settings again, then saves the ordinary stock document and posts it by the release's own Post, all in one transaction.
- `withinPress` (`record-writer-transaction.ts`): inside such a press the executor of Post and the figures of the books read in its transaction. Outside one they read as before.
- In the books the review is that of Post, asked again on the saved document; other figures behind the lock book nothing.

## Decisions
- A company that wants no words (`codeOnly`): the button is the reason, `ADDED` or `TAKEN_OFF`. The kernel wants a code always.
- The day is always now. Another day, several products at once, or a transfer: the page of today, unchanged.
- "Opening stock" is no reason here: it is an act of its own, with rules of its own.
- Outside the books the review tries the whole press and takes it back, so "there are fewer" is said before the yes. In the books it is said before the yes too where the person may see the movements.
- "There now" on the review is told, not agreed to: Post keeps it from going below nothing.

## Proof (PostgreSQL 16, Node 22.24.0, not the pinned 22.22.2)
- `stock-add` (16 parts): asked as today, each must left out once; 10, 2, 8 by one box; the page and the button leave the same rows (papers, lines, movements, balance); clicked over HTTP; a unit of metres; lots and serial numbers; two people at once; the same form twice; an amount that wants an approval; no right; the second place; two places; two companies; forged answers.
- `stock-add-books` (7 parts), to the cent: 10 found at 4.00 are 40.00, two off leave 32.00; the cost is asked only where nobody knows it; the same entry as the page; figures that changed.
- Controls, `test/evidence/STOCK-ADD-1.expected-red.json`: @CONTROLS@

## Gates
@GATES@

## Beside this
- `packet/COMPANY-2`: a second company gets its stock row there; without it the act says "its stock has to be set up first".
- `packet/PARTS-1`: two acts more that no part names; "the words" and "the number" are one line each in `notAsked`.
- `packet/SAY-2`: two acts more to state; their asks are all musts in the catalogue.

## Open
- The page of today still marks neither reason nor words, and its preview shows +8 for "From" with 8. Door 11 is closed for whoever uses the buttons, not on that page.
- A product followed by lot in one own company only: it cannot be corrected in another (BEHAVE-1's dead end). The act says so before anything is typed; the cure is not here.
- Where a design has its transfers reviewed, a found product with no known cost cannot be entered here, as on the page: it says to count it. NOT CHECKED on PostgreSQL.
- The assistant, programs and files correct stock as before; the new acts are not opened to them.

**Test it yourself:** in the demo as owner: Customize, page of an item, add the buttons "Add" and "Take off". Archive all places but one. Open an item, press "Add".
