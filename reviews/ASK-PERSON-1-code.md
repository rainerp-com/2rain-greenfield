Verdict: REVISE
2f0396e326f8c9e06c2ec65ae6f2f74c3f979cba

Read with git only, against AI-BASE-1 at ae497d6132; no test was run. The database part is right. Three small things block, all in TypeScript.

## Blocks
1. **Stop does nothing for a chat that waits for somebody else.** `apps/api/src/assistant-runs.ts`: `rests()` now has
   `waitsForAnother`, and `stopRun` refuses whatever `rests` (`RunRefusal('ended')`, swallowed). The list of chats puts such a
   chat under "working" and draws its Stop button, and "Stop all" picks it; both answer 204 and nothing is kept. The question
   stays in Ben's list, and when he answers, the run goes on after its person stopped it. The comment at `answered`
   ("Stop still reaches it, as `rests` is not said of it") names the trap.
   *Cure:* take `waitsForAnother` out of `rests` and name it in `answered`; `undo` (its check and its wait for the end) needs
   it named as well, so that an undo beside an open question goes on working.
   *Test:* by HTTP, `stop` and `stopAll` on such a chat: the run ends as stopped, the row lapses as `run-stopped`, a late
   answer is refused. Today's test writes `stopAsked` into the store itself and so passes by this.
2. **A visible count excuses a hidden wage.** `packages/operations-agent/src/ask-figures.ts`, `judgeFigures`: any equal value in
   a field that the asked person may see lets the figure through, also a rounded one and of any kind. The run read a rate of
   41.75 that Ben may not see, and somewhere a quantity of 42 that he may: "Bob gets 42 an hour" goes out. In a long run nearly
   every small number stands somewhere. The record tells the owner that a hidden price, cost or wage is stopped as a figure.
   (My design read asked for "what they may see in any place"; that was too wide.)
   *Cure:* where a figure is `priced` and stands in a kept field, only a visible MONEY field with exactly that value excuses it.
   A figure that is not priced stays as it is, so "1,250 pieces" still goes.
   *Test:* hidden 41.75 beside a visible quantity 42 is refused; a visible price of 42.00 lets "42 CAD" go.
3. **The AI is told once per person what is kept from them, for ever.** `run-asks.ts`, `askTold` keeps only the person. It asks
   Ben about a bin (told: suppliers), then reads pay rates, then asks Ben again: it is told nothing of pay rates. For words,
   as against amounts, the telling is the only guard there is.
   *Cure:* keep which kinds were told to whom; tell those that are new. *Test:* a second kind is read between two questions.

## Checked and right
- **Who may ask whom:** a person with an active account and a live role in the run's own company, asked when the question is put,
  when the list is read, once a day and again under the lock at the answer. Never the run's own person, never two of one name.
- **Another company, a person who left:** no row, no name; the answer is refused, and the run is told that they are gone. A run
  whose own person left loses its questions.
- **Never a yes:** the worker can note only `answered`, without a plan, for a wait of kind `person`, against a row that the asked
  person answered at that moment. The key of a yes is another wait. The model gets the answer as data. The run's own person
  cannot answer for the one asked.
- **Not twice:** question, wait and tool answer are one transaction; the answer is noted, marked and told in one more. The press
  decides "in time". After a stop that is kept, no answer is taken and the open ones close. (1 above: the stop is not kept.)
- **The new functions and changed bodies, each by name:** as the record's table says; fixed `search_path`, login asked inside,
  nothing for PUBLIC. The four texts that 0405 replaces stand once in their function; for `agent_run_append` and
  `agent_run_erase` that holds at 056a7c1d44 too. Any other text is refused loudly.
- **General blocks:** the questions are rows of the one engine source that a company places on any list page in Customize, "Answer"
  is an entry of the step catalogue, "Asked by" a column. No page and no wire of its own.

## The three points of c65fd67853
- A limit with an amount no longer holds a question: built (3ac07571ab), and right.
- `givenAt` beside `cleared`, and `#forget` for the questions of an erased chat: not built, named under "For the join". Both are
  owed there, with a test for the erased chat. Add the kinds told (3 above) to what `#forget` empties.

## Small, no further read needed
- `RunTalk.of` and the session's `used` have no default, and the version of the state stays 2: a talk saved before this packet
  throws and its run is laid aside. `?? []` in four places.
- `agent_run_ask` counts the open questions of a person in all companies: the AI of one company is told a number from another,
  and one company can use up the 100. Add `company_id` to the count.
- A worked-out amount that came back once for Ben passes at once for Carl (`askDoubts` has no person).
- A number that the run's person typed as a count ("42 pieces") excuses a wage of 42 as well. Same thought as 2.
- Whether a field is about money is told by English words. The record says so; the owner's sentence should too.
- Where no page has the list of questions, they are asked all the same and nobody sees them. The AI could say so.
- For the owner's table: add the triggers `run_wakes`, `ask_over` and `standing_never_a_person`, and the five inner helpers. None
  can be called by a login.
