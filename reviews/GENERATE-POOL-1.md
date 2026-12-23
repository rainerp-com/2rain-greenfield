Verdict: ACCEPT
6279a2353ba087fb4f5085a918bee377a9e4387b

Round 1. Read: every changed file against 696149f3f, the callers of each changed function, the staff and demo compositions, the migrations behind the session check, the quote and the coverage lock, and the other packets' branches. In a folder of my own I ran only small scripts: a syntax-tree scan for pool, gateway and transaction calls inside transaction bodies, and a count of every control's original text. No test, no database.

In short: the two circles (Generate, approving) are closed at the cause. I found no way for a read to give a different answer, leave a lock or setting behind, or save half of something. No blocking defect. The low findings and the join notes below matter more than usual, because two merges bring the fault back without a conflict (GREEN-TAG-1, SCHED-3A).

## Blocking
None.

## 1. Reads on the held connection
- **Who is asking.** A read is lent the connection only for the same pool and the same context object. The four identity settings are therefore the ones the transaction already has. `SET LOCAL ROLE NONE` puts back the login role, so row security is that of a transaction of its own.
- **Leaks.** `ROLLBACK TO held_read` ends the read's row locks, transaction-level advisory locks, role and SET LOCAL values, also after an error inside the read. The session check (0047) takes and releases its own session-level advisory lock inside one function, so nothing stays. The one extra setting the writer may have (`north_star.creation_action`) is read by write triggers, not by the quote.
- **Session and rights.** The session is checked again before every read, and every permission decision reads live grants. A session that ends between two reads is refused; `gp1-ended-session-drafts` proves it.
- **Refused read.** Its audit row goes through the separate evidence pool, in its own transaction. The rollback of the savepoint does not reach it.
- **What it can now see.** Both ways are READ COMMITTED. Generate has written only the coverage row it locks before the reviews run; drafts are written after the last review. So no amount, coverage check or refusal changes.
- **Clock.** The quote and the use snapshot take `statement_timestamp()`, not the transaction's start. An older transaction does not freeze "now".
- **Side by side reads** run one after another; one asked for after the end is refused, a started one is awaited.

## 2. The five seconds
- The limit applies only when the same flow already holds a transaction on that pool. That transaction then rolls back, so "Nothing was changed" is true. The read-back after a commit is a first wait and has no limit.
- Every catch-all in the interpreter lets the error through with its sentence. A connection that arrives late is released.
- Ordinary pages do not meet it: they hold no transaction while asking, or read in one snapshot. The one real case is Generate on a record with a clocked-hours total, as the record says.

## 3. Approval
- The verifier logs in with the same login and takes the same roles as before; only the backend is now the lock's own. It uses BEGIN, COMMIT, ROLLBACK and SET LOCAL, so a failed check undoes the same work as before.
- The release lock is a session-level lock, survives those transactions, and ends in `withReleaseScopeLock`'s `finally` as before. The check that the lock is held does not look at which backend asks.
- No `adminPool` call is left under the lock.

## 4. The table
Checked in the source: Generate and preview, issue/apply, joined steps, post stock, attachments, linked moves, ledger, import, save a design, approval. All hold except:
- **Workflow worker, "1 of each at once".** `withRemedyAuthority` (`workflow-gateway.ts:93`) holds a runtime transaction while its callback opens a worker transaction (`workflow-worker.ts:184`, `workflow-execution.ts:543`). That is 1 + 1. It is safe: no path asks in the other order, and both pools give up after 5 s. Correct the row.
- **Generate, "now 1".** Not for an AI employee; see L1.

## 5. Tests and controls
- `onPoolOfOne` really leaves one connection, names a standstill after 20 s and then resolves it, so a test ends. Existing tests were only wrapped; no assertion was weakened.
- All 374 controls on the changed files name text that occurs exactly once. The five new ones break what they claim.
- On a slow runner the 120 s limit in `approve-together` and the 15 s gate could go red. They cannot go green wrongly.

## Low, list them (none blocks)
- **L1. An AI employee's Generate still asks for a second connection.** `current-policy.ts:282` makes its decisions not reusable, so they use `withTrustedRequestTransaction` (line 338), which is never lent. Bounded and refused in words; today only the demo composition has AI employees. Fix: `withTrustedRequestCheck` there. It stays a live decision.
- **L2. "A bounded wait for everything else" is wider than the code.** `connectionFrom` knows only transactions opened by `runTrustedTransaction`, and limits only waits that go through it. Raw `pool.connect()` and `pool.query()` (stock posting `#post`, `booking-capability-executor.ts:878`, the materializer) are neither counted nor limited. I found none nested today; GREEN-TAG-1 nests one. Say so in the record.
- **L3.** `readOnLent` gives nested reads a new queue that nobody awaits. If a read fails while a nested one still runs, that one could speak on the connection after the rollback. No caller does this today. Await the nested queue before the rollback.
- **L4.** `lockedConnectionAsPool` ignores the error given to `release(error)`. After a failed ROLLBACK the holder finds the dead connection at its next statement.

## Join notes: where the second connection comes back
Line numbers are on the branch named. "Silent" means git reports no conflict there.

**GREEN-TAG-1 (silent, the worst one).** `booking-capability-executor.ts:879`, `#statedInstant`: `this.service.pool.query(...)`. The packet lets this executor run inside the host's transaction (`writeTogether`), so a Return of a stock unit that also opens a record asks the pool while holding a connection. It is a raw `pool.query`, so the 5 s limit does not see it: six such presses with a stated time stand still for ever.
- Fix in the join: read it through the file's `withTrustedRequestRead` (there the alias of `withRecordRead`), which joins the host and keeps the savepoint a bad date needs.
- `record-writer-transaction.ts` conflicts. `hostWrites` makes a writer without `attempt`, which this base requires (`join` reads `writer.attempt.whole`). `writeTogether` has no attempt: make the field optional; do not invent an attempt id, or approvals bind to it.
- `request-context.ts` merges cleanly and correctly: `refuseWaitForItself` loops over `openTransactions`, keeps `held.session &&` and unwraps the lent client.
- `billing-quote.ts:892` (`withTrustedRequestTransaction` round the fence) merges to `withTrustedRequestCheck`; the conflicts beside it are other lines.
- Tests: `onPoolOfOne` round a Return with a stated time that opens a record, with and without a linked first move; six at once.

**SCHED-3A (silent).** `current-policy.ts:256-257` adds `!standing` to `reusable`, so every decision of a run takes line 313, `withTrustedRequestTransaction`: a second connection for each decision inside Generate.
- Not reachable in SCHED-3A itself (Generate names no company and is refused); it is the day BILL-RUN-A does.
- Fix: the same line as L1, `withTrustedRequestCheck`, for a standing context and an AI employee. The decision stays live, on the held connection: `standing_authority_grants` reads authority, holder's rights and lease again each time, from the `north_star.standing_*` settings which the outer transaction has set.
- `verifyHeldStaffSession` does nothing for a run, so a plain read between two decisions does not look at the lease. It did not in a transaction of its own either. The write's own trigger asks again under lock.
- Tests: a run's Generate on a pool of one; lease lost, and authority ended, between two reads of one review: refused, nothing drafted.

**BILL-AT-CAP-1.** `billing-generate.ts:1201` merges cleanly to `readsOnHeldConnection`. **`:1243` is the danger:** the second review (`untilNothingIsDue`) stands in `withinHeldStaffSession(r.context, ...)`. It lies in a conflict, and taking that side whole brings the second connection back for every press on the list, once for each further period. Make it `readsOnHeldConnection(ctx.pool, r.context, client, ...)`. `billingPageFacts(client, ...)` before it is right.
- Tests: a press on the list for a record two periods behind on a pool of one; six such presses at once.

**RATE-START-1.** `billing-generate.ts:1106` (`withinHeldStaffSession` round `reviewChargeBinding`) merges cleanly to `readsOnHeldConnection`; the conflicts are elsewhere in the file (imports, the block before `reviewChargeBinding`, one later line). `billing-quote.ts:879`, the fence with both keys, merges cleanly to `withTrustedRequestCheck`. Look at both lines after the merge. If the fence is written anew by hand, it must be `withTrustedRequestCheck`.
- Test: `generate-pool` with a plan that uses the start-day form and a unit's use.

**BOOKED-STAGES-1.** `billing-generate.ts:1327` and `billing-quote.ts:893` merge cleanly to the new forms. `refuseChargeStage(client, ...)` (`:1265`) uses the held client. `issuedStartOf` uses `withTrustedRequestRead`, which is lent. Nothing to do.
- Test: one Generate with a stage limit on a pool of one.

**BATCH-257 (MARK-SENT-1, CUSTOMIZE-OPEN-1).** Merges without any conflict and brings nothing back. `document-send.ts` reads the company first, then writes in one transaction on its own client; the page read stands alone. `readyToDraft` uses no admin pool and no lock. The four `lockedConnectionAsPool` pieces survive the merge.
- Tests: `onPoolOfOne` round Mark as sent and round taking it back; `approve-together` again.

**LOT-SERIAL-2.** `composed-application-runtime.ts` conflicts: keep `lockedConnectionAsPool`. The new checks in `inventory-posting-service.ts` use the posting's client. The tracking switch and its read run one after the other, not nested.
- Test: `onPoolOfOne` round a receipt and a shipment with numbers.

**CREDIT-PART-1** is already in this tip; nothing to do.

After each join: `generate-pool`, `approve-together`, `pool-of-one`, `held-session`, `staff-signin`, `billing-binding-possession`, and the controls `gp1-*` and `hs2-wait-for-itself`. A search that must stay empty: `withinHeldStaffSession(` in `billing-generate.ts`.

## Other rules
No migration, grant, permission, pool size or dependency. No industry word in product text. No owner-reserved ruling taken.

## Not verified
- No test, control or build was run by me; the red and green runs are the record's claims. Full CI is pending.
- Savepoint, lock and role behaviour is from the source and from PostgreSQL's rules, not from a run.
- The merges were computed in memory and read at the lines named. I did not compile a joined tree.
- Generate with clocked hours on a full pool, and people in browsers on a running server.
