Verdict: ACCEPT
2fdb64323598710be2af99238015803a1bd75ecb

Round 2. Range read: `205f15612..2fdb64323`, this packet's own commits. The merge of `packet/BATCH-251L` (`173f864a8`, bringing `a38875dc2`, `5a30794bc`, `b242149d0`) contains no hand edits; those three commits belong to BATCH-251L's own review and were not judged here.
By reading only: no test, compiler or database was run. Logs of GitHub run 50991575814 were read.

## Blocking defects
None found. Round 1 had none either.

## The GitHub failure (500 where 422 was expected): cause found, and fixed in the product
- The log shows run 50991575814 checked out `a0b905b0d` and stopped with `500 !== 422` in "the pages show it and the statement prints", with no control applied.
- At `a0b905b0d` the reader could already answer `wrongDays` (`open-accounts.ts:460,497`), but the page's list of refusal sentences had no entry for it. `escapeHtml(undefined)` then calls `.replace` on nothing and throws. The test's third case (`day=2020-06-30&since=2020-07-01`) reaches exactly that.
- So it was a real product fault at that commit: a refusal did come out as a 500. It was not the sandbox, the time zone, test order or database size.
- The product fix is `7ecad4e59`, one line in `apps/web/src/open-accounts.ts` that adds the missing sentence. It was already in the tip that round 1 accepted. The run had simply started one commit too early.
- The PostgreSQL test was not relaxed: every 422 and 404 case is still there, and one was added (`day=30-06-2020`).
- New guard: `open-item-history.test.ts` asks the page for the words of every refusal. Its list is typed by the answer's own kinds, so a new kind without a test entry fails the typecheck, and a kind without words fails the test. It would have caught this fault.
- Still open: no GitHub run on the fixed tip was seen.

## The rulings of the fix round
1. Same per-amount permissions as the X38 list: done where the release has such a list for the same counterparties. `authorizeOpenItemLedger` calls the X38 check itself (`authorizeOpenItemDetail`), so the two cannot drift apart. Its test takes away one amount's permission and both pages refuse.
   - Where the release has no X38 list, only the ordinary list permissions are asked. This is narrower than the ruling's words. The record says so and why: staff roles, the owner's included, cannot hold report-field permissions. Checked in `staff_selected_grants` (0216): it gives the application's own permissions, the base ones and the engine ones, never a report field. Asking for them always would shut every real owner out. No amount is shown that the ordinary lists do not already return. Accepted; the orchestrator should know it.
2. Application list must return its amount: done in `bindOpenItemLedger`, with a unit test.
3. Untrue sentences: all five of round 1 are corrected (types that never post; a release without a whole list; time limit; a counterparty that may not be seen; a badly formed date).
4. Control for "history must prove today": added, and genuine.
5. `ageing-later-payment`: its second kill is declared (since `7ecad4e59`) and is right, because the bands use the same date rule.
6. The 10,000 limit, the single statement without a ledger comparison, and the due-day difference are listed in the record.
7. The record has real counts for gates and controls, is 72 lines, and says plainly what was not verified.

## Did the fix make something new wrong?
- No new grant, permission, migration or stored write.
- Every error path still shows no figure. `failed`, `unlisted` and `badDate` only change the words and the status.
- The recorded pages (`golden-renders.json`): compared piece by piece, the stylesheet hash is the only difference.
- CI shard 185 is only moved in the list; it is still there once.

## Controls
- Both new `original` texts occur once, and each replacement removes the protection it names. With `ageing-history-proves-today` the test moves `applied` and `balance` together, so only the removed comparison can catch it.
- A script checked the 411 control entries in `test/evidence/*.json` that point at files this packet or its merge changed: each `original` occurs exactly once.

## Non-blocking notes
- `failed` tells the person to ask for help, but `read()` drops the error without logging it, so a helper has nothing to look at. Log it.
- `withheldUnlessLate` turns every other error during the permission check, such as a lost database connection, into "not available to you". That sentence can still be untrue in an outage.
- No test reaches `failed` (503), `unlisted` or the hidden-counterparty refusal through the gateway; only their words are tested.
- The second half of the proof (`balance` = total - applied) has no control of its own.
- In a release with an X38 list, no staff role, the owner's included, can open this page. Today only test fixtures were found to declare such a list, and Customize has no form for it. Whoever makes it available in Customize must solve this first, or adding the list will take this page away from the owner.
- The code comment "the page never shows a total it refuses" is too strong when a release has two X38 lists for the same counterparties: passing one is enough.

## Join notes
- Shard 189 still clashes, as round 1 said: renumber, then run `regen-shared`.
- The other file clashes in round 1's join notes still stand; `semantic-query-gateway.ts` now differs a little more.
- `packet/BATCH-251L` has moved on by one record-only commit (`12b491d25`).

## Not verified
- That anything compiles or passes at this SHA. The lane's counts are its own claims.
- The eight controls red and restored on GitHub. Dispatch them on this tip, together with `open-accounts` and `open-item-accounts`.
- The six architecture tests the record says fail only in its sandbox.
- The page in a browser, the printed sheet, and speed near 10,000 facts.
