Verdict: ACCEPT
154467ff993c2d1d96dce11fcd839411a9ff42b3

Reviewed by reading only: the packet's own commits over packet/BATCH-252 (e2d195620). PG = packages/postgres-provider/src, RT = packages/runtime/src, WEB = apps/web/src, API = apps/api/src.

## Blocking defects
None. I found no way this diff widens a right, reuses an old answer, stores a wrong amount, repeats a posting or lets a release live.

## Is the answer on the held connection the same as before? Yes
- Same code, same SQL, same person. `authorize` (PG/current-policy.ts) uses the held connection only when both the pool and the request context are the very same objects; otherwise it opens its own, as before.
- Not cached: with a held connection both reuse paths (page snapshot, shared invocation read) are switched off. The write is READ COMMITTED, so each question sees live grants.
- Role changed mid-save: in all four cases and the linked move the policy epoch is locked before the question, and every answer must carry that epoch, so a role change either waits for the save or refuses it.
- Session: `verifyHeldStaffSession` runs before each question and outside the blocks that swallow errors, so an expired session refuses the save. Revoking or disabling must wait for the row lock.
- AI employee: the off switch and the person's own grants are still read in each decision, under the issuance the write opened with. Workflow approver: a different context, so it still reads under its own identity on its own connection.
- The question is read as the trusted login and the module role is put back and checked. If that fails on a broken transaction, an error is always thrown, so no write goes on under the wrong role. The interpreter sends nothing else in parallel on that connection (no `Promise.all`).

## Can another caller reach the connection or its settings? No
- The holder lives in AsyncLocalStorage, is matched by object, and is marked closed when the transaction ends (tested with work left running).
- Tenant, environment, person and request number are set again to the same values, transaction-local. search_path is never touched. `RESET ROLE; RESET ALL` runs on return; a failed reset destroys the connection. RESET ALL gives the 60 s limit back because it is sent as a start-up setting (pg 8.22 supports it; tested).
- Import rows set their own request number on the same connection with the same context, so audit numbers stay right.

## Second-connection questions while a staff write holds the row (my own search)
Two scripts over every transaction opener in packages and apps, then reading each hit:
- interpreter price override, fill reads, rule totals, unit grants, linked-move totals and units: were hanging or the same shape; fixed here.
- interpreter owner authorize, linked-step decision, link target, deferred reads, replay owners, fill authorize: clear, held connection.
- billing-generate quote and two reviews: clear, inside `withinHeldStaffSession`. A denial written there on the evidence pool is clear for the same reason.
- document-attachments `authorize`: clear, held connection.
- line-stock-draft, open-item, inventory-posting `mayPrepareInCompany`; booking `authorizeUnitStock`; tax, time clock, addresses: clear, asked before the transaction opens.
- inventory-posting-service `#post`: clear, one connection. It does not register itself as a holder, so a question added inside it later would NOT be refused in words; it would wait, now at most 60 s on this pool.
- customization-service drafting: opens staff transactions while holding the release lock, not the session row; clear.
No fifth live case found.

## Non-blocking, most useful first
1. **The new sentence is missing in the commonest wait.** RT/semantic-operation-gateway.ts:4664-4685: `stableFailureCode` accepts only codes that begin with a letter, so a raw `55P03` becomes `SemanticOperationExecutionFailedError`, which keeps the cause only for classes 53 and 57. The page then says "Save unavailable ... Check the record, then ask for this operation again". Raw waits are: the record row on every update (`readRecordCompany`, interpreter :3116, outside the translating block), the live-release fence, the policy epoch, the request key, and every capability executor. Scenario: Ann's save holds order 7; Bob saves order 7; after 60 s Bob reads "Save unavailable", not "Other work was in the way". The words he gets are true and nothing is stored, so not blocking, but claim 4 is wrong as written. Both tests call `operationMessageRef` on an unwrapped error. Fix: let the gateway carry 55P03, and test through the gateway with a held record row.
2. **The refusal in words can be hidden by a false business sentence.** `#quantityGrant`, `#authorizeValidationReads` and `#authorizeAggregateRead` catch everything, so a future second-connection question there reads "The line is over its header." or "Unavailable"; the packet's own controls expect exactly those texts. It always refuses, never saves. Fix: rethrow `isStaffSessionRefusal(error)` in the three catches. The same catches also swallow a real database failure on the held connection; the save still fails, but logs name 25P02, not the cause.
3. "Nothing was changed." in `StaffSessionHeldError` is true of that one save, not of earlier steps of a Task. Unreachable today.
4. "At most 60 s" is per wait, not per request. A save cut while waiting for the person's own session row then writes its failure evidence, which waits for the same row again: up to 120 s.
5. Only the main staff pool (6 connections) has the limit. The drafting pool (3), evidence pool (2) and approval pool (4) in the same process have none, so "a staff request" is too wide a claim.
6. Every request of one person takes that session row. While one of their saves works longer than 60 s, their other open tabs now fail after 60 s instead of waiting; a plain page load then shows the general "unavailable" page.
7. "Open the record to see whether it was saved" does not help on a create, which has no record to open yet. Suggest "Look in the list".
8. The stock posting's own 15 s wait still shows "Operation refused (INVENTORY_POSTING_LOCK_TIMEOUT)": its state is in `details`, which `waitedTooLong` does not read. Unchanged by this packet.
9. Each question now costs about six more short round trips. In an import (1 s a statement, 5 s an attempt) a row with many unit fields has a little less room.

## The 60 s limit: who waits, and can work be half done?
Any staff request waiting for a lock another request holds: a record, the session row, the policy epoch, the release fence, or a table being changed. The cut transaction rolls back whole. Nothing repeats by itself: the automatic retry is for deadlocks only (40P01). A Task step cut this way counts as "not known", not as refused, and its retry uses the same request key, so no second posting.
Posting keeps its 15 s and imports their 1 s. Go-live, approvals by the staff worker and the workflow worker use other pools and are not limited. The one worker change: workflow writes now decide the four questions on their held connection too, with the same answer.

## Controls
All 7 remove what they name; each `original` occurs once, also in a trial merge with BATCH-253. The 3 re-pointed older controls keep the same mutation. Weak: `hs2-wait-without-end` goes red on the setting's text ("400ms") before it reaches the real wait. Missing: the linked-move questions with a signed-in person, a person whose right is in another company, an AI employee, and putting the module role back.

## Join notes
- **BATCH-253** (6c350416c): four textual conflicts: ci.yml, package.json, scripts/run-matrix.sh, API/pilot-composition-root.ts.
  - Shard: 253 already uses 196 to 200. Renumber `held-session.test.ts` (header line, ci.yml, run-matrix, package.json), then run regen-shared.
  - pilot-composition-root.ts: both sides start a comment at the same place. Keep both blocks and add the missing `/**` before STARTER-INSTALL-1. The pool must stay `openStaffRuntimePool(...)`; if the old `new pg.Pool({... max: 6})` survives, the limit is lost silently, `hs2-wait-without-end` still passes its test, and only the running app is wrong.
  - Message count: 70 there, 71 after the join (merges by itself; check it).
  - The interpreter merges cleanly, and 253 adds no new second-connection question that I could find. LINKED-STEP-MOVE-2's approval check uses the held connection.
  - Run again after the join: held-session, staff-signin, measured-entry, tasks-survive-staff, line-fill, price-lists.
- **PRICE-FORMS-2** (already in 253): billing-generate moved its review into `reviewChargeBinding`; it must stay inside `withinHeldStaffSession` in the write (it is, :986). If an earlier try holds the coverage lock over 60 s, the retry's preview is now cut; the page then keeps "Retry same request" and the same key, so no double charge. Its comment "that try is over by then" is no longer always true.
- **TAKE-QUANTITY-1** (already in 253): its company checks stay before the transaction and its read-back after it; nothing to change. Its other conflicts come from its older base.
- **STAFF-PUBLISH-SET-1** (not in 253): cut before BATCH-252 was finished, so its conflicts (staff-identity.ts, component-registry.ts, staff-field-preview.ts, helpers) are with 252, not with this packet. In pilot-composition-root.ts keep `designSet` and `openStaffRuntimePool`. Its transactions ask nothing on a second connection. Its saves run on the drafting pool, which has no limit.
- Any lane that adds a caller of `QuantityGrant` or `AggregateReadAuthorizer` must now pass the connection first; typecheck catches it.

## Not verified
Nothing was run. Not measured: imports with many unit fields, a storage change that locks a table over 60 s, the page a person sees when the session ends mid-save (by reading: "Save unavailable", not "sign in"). My search is by text; a path built only at run time could escape it. The lane's 45-file trace ran on its first fix, not the final one.
