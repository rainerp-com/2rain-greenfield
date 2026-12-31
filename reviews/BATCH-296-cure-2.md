Verdict: REVISE
bb2b6047dcf44bc47df07b11f42641bd6eda394e

Read: f1e236e523..bb2b6047dc by git only; nothing was run. The branch holds three commits after f1e236e523, not five; if two more were meant, they are not pushed. **No right leaks.** The two musts are a test that turns red and a cure that reaches only a part of what it is for.

## Musts
1. **`test/unit/step-deadline.test.ts` turns red** ("five seconds hold for the questions about rights too"). `askRights` now asks for the trusted context before any right is asked (`trustedContextForRequestRuntimeView(view)`). That test gives a made-up view that was never issued, so it gets a TypeError without a code where it expects "unavailable" and `SOURCE_LIST_TOO_MANY`. Before, the context was only asked for after the rights.
   Cure: give the test an issued view. Or leave the look at the context out: the policy gateway already decides live for an AI employee and for scheduled work, inside a snapshot too.
2. **For most types the questions still leave the snapshot.** Each part of "what the assistant did" and "what it read" rests on the list of one type (`queryIds`). For a list kept per company `restsAsker` asks `previewEligibility` (in the snapshot) and then `authorizeOwnOrWholeType`. The gateway given here is `ReleaseRoutingQueryGateway`, and it wraps exactly that call in `withoutReadSnapshot` (serving-gateways.ts, 1868). So for every such type the person may read, the snapshot is ended, at least two questions (the company, the list) run in transactions of their own, and the next type opens a new snapshot. By counting the code: about 3 transactions a type where there were 4, not one for all. Only lists all companies share, and types the person may not read, stay in it.
   The budget can hide this: 8 for each list, added up over all lists, may be as much as two lists with a part for every type cost.
   Cure: let this one question be answered in the snapshot when it is asked from here, for instance by a way through the routing gateway that joins a snapshot opened by `withManyReads`. That is safe: its decisions are all of the kinds a page's snapshot may answer already (company scope, role reads, list), the end compares the live policy, and the reader compares it again before a row is read. Leave the wrapper as it is for everybody else. Then measure.

## The five answers
1. **Can anybody see more, or on an older right? No.**
   - The same function judges the same grants; only where they were read differs, as on every page.
   - The policy epoch is compared at each reopening and live at the end. If it moved, all is thrown away and asked again, each question by itself, with a new memory. The rows are then read only if the epoch is still the one the request began with.
   - Own records and hidden fields go through the same questions. A right asked by permission alone has no page kind and is still asked live.
   - No denial was recorded by these questions before, and none is now. The ceiling is laid over the rows after they are read, so it holds.
   - A session that ended is refused at the opening and once more at the end.
   - The columns are now asked before "no part is open" is answered: some questions more, nothing told.
2. **AI employee, scheduled work, mayDo: yes, live and one by one.** With any of them the old way runs unchanged; for the first two the policy gateway insists on it as well. One thing to know: a company's workflow that starts on a record runs as its own robot, which is neither of the two. Its questions do go through the snapshot, with the same check at the end. No harm.
3. **A connection held while waiting for a second: no.** The policy of the release is fetched before the snapshot takes a connection. Whatever needs a transaction of its own ends the snapshot first. Inside a lent connection, an open write or a page's snapshot nothing changes. `count` starts its four at once only after the rights are done. Several lists side by side hold one connection each, longer than before, and wait for none.
4. **Time: nearly.** Each question sets the time that is left, as before, and the clock is looked at between parts. The opening and the end of the snapshot are not bounded: see should 1.
5. **The budget test:** the first half is as strict as ever, no work more for what the page knows itself. The second half does not yet prove "a few questions for each such list, however many types": see must 2 and should 2.

The rest is right: a line counts when `matched = amount`, for money out too; `postingOperationReaderFloors(null)` is tested; the two waits on a busy machine weaken nothing. The five controls that quote `engine-source-list.ts` still match exactly once.

## Shoulds
1. **Bound the opening and the end.** `#open` and `#endWithLivePolicy` set a limit only when a deadline is handed in, and `withManyReads` hands none. Before, each question's whole transaction had the request's limit. The end also locks a signed-in person's session row, so behind a long save of the same person it can wait without limit. Cure: use `requestDeadline` there too.
2. **Make the second half of the budget sharp.** Hold the lists with a part for every type to a number of their own, not to a sum over all lists; and check that each placed list is really on the page (`data-known`), since one that was refused costs nothing and would pass.
3. **A test of this very place:** a right withdrawn between two parts of one source, beside the one of `withManyReads` in `current-policy.test.ts`.

## For the owner's list
Nothing new: no function, right, login or table.
