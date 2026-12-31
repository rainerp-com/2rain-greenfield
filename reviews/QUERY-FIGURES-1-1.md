Verdict: ACCEPT
ca54dab25f508aebb459edaebbb82643b4094598

Read by READ-QUERY-FIGURES-1, 31 December 2026, by git only; nothing was run. Change: `c110f6b0bc...ca54dab25f`.

## RULE ZERO
Kept. The change names no engine, type, page or trade. It counts what the plan of any company query reads, out of the shared catalogue, and the test uses a made-up engine of kilns.

## The order
Cured in code. The reader of clocked hours takes its figure out of `view.engines!.figures` (`time-read.ts:314`), and nothing put it there for a query. Now `enginesInUse` does. Three more things had the same gap and are cured with it:
- The figures of papers (`paper-read.ts:124`) are found in the same way.
- Open documents and due reminders were worse: `openDocuments` and `reminders` were empty, so a live query over them was told "no rows", without an error. Now they are filled.
- A workflow that reads through a company query gets the figure too.

## Who sees what was not there before
I went through every place that reads `view.engines`.
- **Pages, lists, forms, panels:** nothing new. Each looks up only a source or figure that the page's own design names. The picks of a form go by `fills`, and those sources were always in use.
- **The live door** serves any source in use that has a form. Those are the AI chats and the work log; both are `ofOneRecord` and `judged`, so a query can never read them (`readsWhole`).
- **Buttons that change something** (say a rule is right, forget a choice, no bill yet) stay bound to the buttons of the design. The odd rows reach back in days, so no query reads them.
- **The assistant:** a source that a live query reads can now be asked for by itself. Who holds the rights to it gets its rows, with the rights asked at each question. Who does not gets the answer "kept back" and the source's name (should 2).
- **Rights of the query itself** are unchanged: `everyRight` asks for all of them before a row is read.
- An idle query counts nothing. A query cannot read another query, so nothing goes round in a circle. The walk is made when a release is loaded, and the result is kept with it.

## Musts
None.

## Shoulds
1. **The trial before the yes still has the fault.** "Try it" at the form and "First rows of a query" for whoever approves (`customize-screen.ts:1351` and `:1488`, `queryTrial` in `app-server.ts:372`) plan the new query but read with the view of the LIVE release, which does not hold what only the draft reads. By the code, a figure of clocked hours that nothing live uses still ends in the same error there. Over open documents or reminders, the approver is told there are no rows although there are. This was so before the change and it is outside the order, so it is no must. Cure: for a planned query, hand the readers a view whose `engines` also hold what its plan reads, worked out by the same function as here, with one test on the kilns through a reader that looks in `view.engines`.
2. **One sentence of the record is not right:** "whoever may not read it is told nothing of it". The assistant's map gives them the NAME of the source as "Kept from this person" (`askable` in `sources-answer.ts`, `askableMap` in `session.ts`), and no row or figure. That is the rule already for sources of lists and workflows, and the name is the one we gave. Put the sentence right.

## For the joiner
- Against packet/BATCH-301 (f68c81bed) and packet/BATCH-298 (fd688a6a0) `engines-in-use.ts` conflicts, each time only in the comment above `enginesInUse`: keep the words of both sides. No conflict in this file with 302, 303 or 296 as they stand now.
- The unit test proves what is counted. That the reader then answers is proven by `blocks-proof-shop` alone, on made-up casks. Its "TODAY WRONG" part must be changed at the join as the record says, and the test must be in the run.

## The owner's list
Nothing to open or to decide. No migration, function, right, login or table: checked against the diff.
