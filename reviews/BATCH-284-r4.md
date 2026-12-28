Verdict: REVISE
d384d0a061d7c7c753f3a6701a96d5bbc8f9d1c2

Read: `384217779a..d384d0a061` (one fix commit, one note commit), with git only. No test was run. B4 is cured. One point blocks, B5: the cure lets go of a check that `384217779` had. It is about one line.

## Blocking

**B5. A record read or a sum that is not in the design any more is asked of nobody, so its old words are told to people who may not read that type.**
`packages/postgres-provider/src/workflow-read-then.ts:73` (`queryIds: []`), `:130-131`, `:152`; `packages/postgres-provider/src/workflow-answers.ts:442-451`.

- The new code says that what a query named by itself tells today "was asked already". That holds only while the query is there. When it is gone, `readShown` gets `now === null` (no engine, no registered query), does not stop, and goes on to `mayReadThen`.
- There the read now rests on no list at all: `listsTold(one)` is empty, so the look "is it still there" looks at nothing, and `mayReadRestsWhole` asks no right to the type and no "own records only". Only the fields are asked: that they exist, and that no role choice hides them. The type and its fields are still there, so the answer is yes.
- At `384217779` the same read carried `queryIds: [id]`; a query that was gone closed the words.

It can happen. Customize takes queries away: `takeOffDiaries` (`packages/customization/src/resource-rows-revision.ts:980`) drops `<type>_booking_detail` when a work plan is retired or plans something else. That query is a plain read of one record without a read model (`mintDetail`, `:547-564`), so the workflow SDK admits it as a grant (`workflow-sdk.ts:161-168`). The workflow need not be taken off first: one whose list is gone rests. A version of ours that drops or renames a query would do the same.

Case. A company has Wherries and Charters, with a work plan over Charters. A workflow on a Wherry reads `charter_booking_detail` and proposes with the words "Held for the Tidewater wedding". Ben may read Wherries and not Charters: he sees the step without words, rightly. The owner retires the work plan. Ben opens the same Wherry and now reads "Held for the Tidewater wedding", and the reason somebody gave. A person kept to their own Charters gets the same.

Smallest cure: keep the ID with what a directly named read rests on, and return false in `workflowReadsThen` when `registeredSemanticQueryFromPinnedView(view, id)` is undefined for it. (Not for engine reads: theirs is judged by the lists under it.) Test: an older run whose directly read query is gone from the live design while its type stays; who may not read the type has no words. The record already says that a list that is gone closes the words for everybody, so it needs no change.

## The five questions
1. **Yes.** One record and a sum come back after a design change, for the owner and for who may read them. Types that all companies share are asked without a company, by the `now` question, as they should be. Sums are found through `registeredSemanticQueryFromPinnedView`.
2. **Not quite: B5.** The rest holds, for a query that is still there: hidden fields and withheld totals (today's question, and the old fields), own-records roles, a role in another company, a field that was removed. Engine and company-query reads are judged as before.
3. **The test bites on B4** (sub-tests 1 and 3 would fail on the old code). It does not cover a query that is gone. For the control see F13.
4. **Nothing foreign.** Keeping only the lists and fields of 500 releases in place of 16 whole designs answers F11; the F12 line is in the record; both helper changes serve the sum test and leave the old callers as they were.
5. **Yes.** With the numbers masked, `ci.yml` is the same text at both commits. The 403 changed lines are shard numbers in the matrix; 1 to 843 each stand there once, before and after.

## Filed
- **F13.** `test/evidence/BATCH-284.expected-red.json:111`, control `company-code-record-asked-today`: by reading, its first declared kill ("a field it had read is kept from a role now") should stay green under the mutation. The run is of an older release, so `mayReadThen` still asks the old fields, `outing_hours_used` among them, and `mayReadRestsWhole` refuses. The runner fails a control when a declared kill keeps passing. The record says it ran red; I could not run it. Please confirm it ran on this commit, or declare only the sum kill, which does bite.
- `docs/execution/packets/BATCH-284.md` still holds `__GATES__`.
