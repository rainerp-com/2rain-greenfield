# Read of SLICE 5 of STANDING-YES-1 (wishes), 9a113c9af5 against 65db8cc0a8

REVISE

By reading only; nothing was run. Lines are at 9a113c9af5. A wish allows nothing, on any path I found: no judge reads it, and it neither ends nor changes a yes. The three musts are all about the page on which an owner reads it. The two files of must 2 and the kit are unchanged in the later commits of the branch.

## MUSTS

1. **A stored wish is not checked again before the page reads it, so one bad list shuts the form for the whole company.**
   - Where: `packages/postgres-provider/src/standing-yes-engines.ts:247-299`, used at 322-339 and 550-606. `platform.program_wishes_say` (`0500_standing_wishes.sql:24-31`) checks only the act, the number of wishes and the size of the whole list.
   - Case: the process that answers apps is taken over. While the app "Alder" calls, it stores `[{"act":"(one Alder may ask for)","aDay":{"toString":1}}]`. `wishUpTo` cannot turn that into text and throws. It runs for every wish before anything is chosen, so "Let a program do something by itself" fails for every owner of that company and for every program.
   - `"fills":"x"` does the same as soon as Alder is chosen, or at once where it is the only one. Without a throw, the owner reads "Up to undefined a day", a number of a thousand digits, or sixty thousand letters of "reason".
   - What still works: "End it", "Stop all of them" and the list read only `standing_yes_list`, so an owner can always end a yes. They cannot sign a new one, also not one with lower limits, and nothing says which app is the cause.
   - Cure: put each wish through `StandingWishSchema.safeParse` in `offered()`. Leave out what does not fit, and say so in one line beside the name of the program. One test with a row written straight into the table.

2. **The words of the maker can step out of their quotation marks and read as ours.**
   - Where: `packages/canonical-model/src/standing-wish.ts:15-18` (`because` forbids only control characters), `:24` (`unit`: any 32 characters) and `:56`, `:71`. No taken-over process is needed: any app may send this, and any workflow may hold it.
   - Case, the reason: `It is the same every time.” These numbers were checked for your company. “Nothing else changes.` The form then says, in our own paragraph: Its reason: “It is the same every time.” These numbers were checked for your company. “Nothing else changes.”.
   - Case, the unit: `EA). Checked by us (safe`. The column "How much" then says "Up to 20 a day, 5 each, 50 a day in all (EA). Checked by us (safe)". That column has no quotation marks at all.
   - A mark that turns the direction of a text passes too. In the two reviews of a workflow our sentence "This allows nothing" or "Saying yes here does not allow that" follows on the same line, and would stand there backwards (`render.ts:2350-2359`, `workflow-review.ts:115-118`).
   - The repository has the rule already: `CLOSES_A_QUOTATION` (`company-code.ts:322`), `saysProblem` for the words of a proposal (`workflow-flow.ts:161`) and `standing_name_beside` for the name of the program (`0498:440`).
   - Cure: refuse in the schema, for `because` and `unit`, what `CLOSES_A_QUOTATION` names, and `\p{Cf}`. With must 1 that holds for the stored list as well. On the form, show the unit only where it is one of `offer.units`. A unit test for each.

3. **"This is filled in as the maker of the program would like it" is said where it is not so, also where a limit in money is missing.**
   - Where: `standing-yes-engines.ts:322-339` and `588-606`; `step-engines.ts:1894` (what stands in a box goes before what is filled in).
   - **Another program's numbers.** "Alder" would like 12 a day and 300.00 each, "Birch" 3 a day and 50.00 each. The owner chooses Alder and "Show what goes with it", then Birch and the same button. The form sends Alder's numbers along, so they stay in the boxes: 12 and 300.00. Under them stands "filled in as the maker of the program would like it … Up to 3 a day, 50.00 each". Where Birch has no wish, the boxes hold Alder's numbers under "We set none". It is the same where an app changes its wish while the form is open.
   - **An amount that did not fit.** A wish says 300.00 each, and names no amount or one that this act is not counted by. Our own example in the kit names none (`program-kit-read.ts:327`). Then only "How many a day" is filled in, while the page still says "Up to 12 a day, 300.00 each, 900.00 a day in all (CAD)" and that this is filled in. The owner who trusts it signs 12 a day without any amount. The review does say "No amount is counted here", and nothing before it does.
   - **Another currency.** A wish of 300.00 in USD for an amount that is kept in CAD fills in 300.00, which is then CAD. Nothing says so.
   - Cure: let `wishedFor` also say what it left out. Say "filled in" only where the boxes hold exactly that. Otherwise say "Its maker would like: … In the boxes stands something else: look at each", and name what was left out ("300.00 each is not filled in: nothing here is counted by it"). In another currency leave the two amounts empty. When another program is chosen, its boxes should start anew. Name `amountFieldId` in the example of the kit. One clicked test with two programs, one with a wish without its amount.

## SHOULDS

- "Counted by a field that it may not fill in" (`standing-yes-engines.ts:601`) is the wrong word for an amount: "a field that this act is not counted by".
- A box that the owner empties fills itself again on "Add up" and "Show what goes with it", and so do the ticks when all were taken off.
- `atOnce` is also true for an ask that waited in the list first and went later under "What waits already goes as well". The kit says "with nobody asked"; say "done under a yes that the owner signed beforehand".
- No test has an ask that a person answered with yes. The control `sy1-at-once-is-only-under-a-yes` claims that case, and goes red by the asks that wait.
- The table shows a wish also where a yes stands for the same program and act. Say beside it what is signed now.
- The kit and the door offer `wishes` also while `aloneRecords` is shut. Ask that word too, not only `programs`.
- The three currencies now stand in two lists (`standing-wish.ts`, `standing-yes-engines.ts:50`). Keep one.
- The record says that a taken-over program could at worst "ask for large numbers with a good reason". Say the same of the process that answers apps, once must 1 is cured.
- No test: a wish of goods with a unit that is not there, a field that the act does not have, two companies.

## CHECKED AND FOUND RIGHT

1. **It allows nothing.**
   - The table is read in one place, `standing_yes_askers`, for the form. `prepare`, `take`, `count`, `claim`, the contract and the crossing of two yeses do not read it.
   - Of a workflow the digest of what was signed is taken from its stored row, which has no wishes. The contract of the act and the words beside a field take only the trigger of a workflow, so a wish that names an act or a field changes neither.
   - `filled` takes the terms only from what was sent, never from the wish.
2. **The guard of the login.** One more table in the one call that asks. That call does one thing, the login has no right on the table, and the function takes the connection from the call, so no app speaks for another one.
3. **Filling in.** Unknown fields, units, currencies and amounts are not on the lists, so they never reach what is signed; `termsOf` and the database refuse them again. Nothing of a record is shown by it, so nothing that is withheld from an owner either. What is signed is read once more on the review and again in Decisions.
4. **Who sees it.** Only an owner who belongs to that company, and only apps of that company that are on. A wish for an act that the role lost falls away by itself. Wishes of a workflow are also read by whoever may customize, as the design is.
5. **`atOnce`.** Only of the app's own asks, without whose yes, numbers or why one waits. That an app can try out where its limit is comes with acting by itself, not with this word. `program_asks` is otherwise the text of 0469.
6. **Verification.** Only the key `wishes` is taken off, on the side of the design. Every other key and the number of workflows are still compared, and a wish in what runs would be refused. Nothing that runs can hide there.
7. **The old design.** Without wishes the normal form, what is compiled and the order of the keys stay as they were.
8. **Words and RULE ZERO.** Plain, apart from what stands above. No type, page or trade is named; the form, the table and the kit are the general ones.

## WHAT READING CANNOT SETTLE

- How the failure of must 1 looks to the owner, and how a browser draws marks that turn the direction of a text.
- Whether an AI service takes the new pattern of `because` in its tool, where a whole workflow is offered to it.
- The controls and suites that the record says are green. The numbers of the migrations and the workflow file of GitHub were left aside.
