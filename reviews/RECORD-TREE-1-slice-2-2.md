Verdict: REVISE
5f428e75d392b3f403542bc17bfd0fe9b628f716

RECORD-TREE-1, slice 2, second read: only the difference from acb160c61e. By git only, no suite was run.

1. **The two musts and the five shoulds of the first read are cured in the code.** On that part there is nothing against joining.
2. **The small new part, the assistant's word `under`: one must.** It is one refusal and one test. No commit holds the cures without that part, so 5f428e75d may not go into a batch yet.

RULE ZERO holds: `tree-words.ts` knows no type, tree or page by name.

## Must
1. **"Change everything under this one" can change every record of the type** (`packages/operations-agent/src/session.ts`, `#selected`, 5661).
   - The map now teaches the assistant that "a list takes `under`". The tool for many records tells it to choose the records by a list too, "as in erp_query". But `#selected` picks out the words it knows and drops any other without a word. `under` is dropped, and the job is planned over the whole list.
   - The schema of `selection` does not name `under`, but nothing holds the model to it: `strict: false` for the one provider, not set for the other, and the session does not check it either.
   - Case: "put all jobs under this loader on hold". The plan takes all jobs of the company. Where the company lets the assistant do this without asking (`may: 'do'`), or where reversible changes go by themselves, nobody says yes first. Else the person sees only a number and a few examples.
   - A dropped word was possible before, but no text taught one that narrows a list and is not taken here.

   Cure: refuse in `#selected` every word it does not take, or at least `under`, with a sentence that says so. Or carry it through as `treeScope`, but then the job must also keep it when it reads its list again. A test: a selection with `under` makes no plan. A control that takes the refusal away.

## Shoulds
1. **A type in the middle tells the same as must 2 did.** Engine stands in Location, Location in Zone. A role has the full right to engines and zones, and sees only the names of locations. The engines under a zone, each with the name of its location, tell in which zone that location stands. By a link of the rows this is refused now; through the tree itself it is not. The record says "told on purpose" only for a hidden record in between, where no name is seen. Decide it and write it down: either ask the full right to a type in between that this person sees by name or tick, or say in the record that this is told too. No must: the contract (rights 1) shows such rows on purpose.
2. **"Goes deeper than its levels" does not reach a page.** It has the code of "too many", and `apps/web/src/refusal-words.ts` 1805 says for that code "Too many records stand under this one". Give it a code and a sentence of its own. RECORD-TREE-3 will show it.
3. **Two cures have no test:** the linked records kept by ID and company (should 2 of the first read), and the sentence for too deep. The first keeps companies apart: a list over two companies with a job of the same ID in each.
4. **The assistant's question back** ("more than one way leads there") names trees also where this person may not list their types; the map leaves those out. Only words of the design, no record. Use the same filter.

## Checked and right
- **Must 1, the tick.** `asksForSharedRecord` answers no as soon as `treeScope` is there, before it looks for links, so the list is refused as without a right. Names only refused it already.
- **Must 2, the link.** The top and the linked type are each asked in full, without `showsFields`. A link can stand only once among the labels, and a label whose list is of another type than the link leads to is refused before the walk. So nobody can have a wrong list asked.
- **The companies of a read.** Only the step from a shared record to a record of a company is narrowed; within one company the walk goes by that company as before. Without a scope of companies the walk takes none, and that is right: then the rows are shared ones, and those stand only in shared ones. The guard hands no companies over and goes on walking all.
- **ID and company** are compared together on both sides, with an empty company for shared types.
- **The assistant's list** goes through the same gateway with the same rights. A hidden top and one that is not there answer the same. With "by", "figures" or "rows" the answer says that `under` was not used. The map names a tree only where the person may list both ends of a link.
- **Controls.** The three new ones change the line they name, and each turns red at the sentence it names. The test of the tick and the name first shows that the same person may read the list without the tree, so the refusal is for the tree. The types are those of the test and the built-in Location.
- **The record** says the new rule, what is told on purpose, and what is not there yet.

## At the join
As the first read said: 0447, reader 324 and suite `postgres-912` are taken on BATCH-303.

## For the owner
- New in the database since the first read: nothing. No migration, table, function, login, role or right.
- New for people: where a company has a tree, the assistant can list everything under one record, and shows only what that person may open. Nothing else is opened.
