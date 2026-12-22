Verdict: ACCEPT
66a6ca0d3955f294dfa069437e6a3c6ef78f3412

Read: 817c849c7..66a6ca0d3 (5 commits, 32 files), by reading only. No migration, grant, SECURITY DEFINER function or limit is changed.

## Blocking defects
None of medium or higher severity found.

## What was checked, and why it holds
- Wake-up inside the approval transaction: `apps/api/src/staff-identity.ts:927` runs on the same client as `staff_issue_decision`, inside `scoped()` (BEGIN/COMMIT, ROLLBACK on error). PostgreSQL sends the NOTIFY at commit only. The payload is empty. If the NOTIFY fails, the approval rolls back with an error: loud, not silent.
- A lost wake-up: `staff-main.ts` is unchanged; the timed look stays, a hint during a pass is kept, and early passes stay at least 3 s apart.
- Two workers, reviews: `staff_claim_review_requests` (0207) uses FOR UPDATE SKIP LOCKED plus a claim token. Unchanged.
- Two workers, the decision: `staff_apply_decision` (0209) serialises on the session row; the second worker gets the stored receipt and its attempts, not a second approval.
- Two workers, the go-live: `#activate` runs under the release lock and re-reads the live state; the second finds the change live. A switch still being verified is resumed by `verifyActivation`, which locks the pointer and returns an existing receipt.
- "Being updated" and strangers: a request with no session cookie gets the sign-in page in `staff-erp-transport.ts`; `AuthenticationRequiredError` and `UntrustedIdentityInputError` return before the probe. A signed-in person learns only that a change is going live.
- "Being updated" and real refusals: only two error names qualify. SQLSTATE 42501, other loader refusals and a probe that fails keep the old page and status. The probe runs as the system principal but returns only true or false.
- Try again link: `failedPage` is reached only for pathname `/` (others are 404 first), so a crafted path cannot send it off-site; the value is escaped. After a POST it opens the page and never repeats the form.
- "Nothing was saved": `CUSTOMIZE_RELEASE_BUSY` is raised only if the lock callback was never entered, and `#draft` records only inside that callback. True for field, refund and role saves.
- Request list: a failed read is null, not empty; the server marks it unread and the script keeps the lines. A list read and found empty still goes.
- Existing tests: the two edits in `staff-review-recovery` only handle null. The golden file differs on 7 pages and only inside `<script>`. The message count goes 69 to 70 for one new message.
- Generic: no industry word in runtime code; no tax, variance-ledger or currency ruling taken.

## Non-blocking notes
- `go-live-probe.ts:49`: `POINTER_CHANGED_DURING_LOAD` is taken as a go-live without checking the pointer. The loader (`request-runtime-view-service.ts:681-706`) also ends there when the physical fence stays below an already seen invalidation fence (a database restored to an older state under a running ERP). That page would say "being updated" for ever and log `updating: true`. Fix: confirm the release moved for this case too, or say so in the log.
- A policy change while a switch is unverified counts as a go-live. If verification stays failed for hours, a role edit during a page read is called an update for that whole time. The record states the rule; the sentence is then only loosely true.
- If a person loses a permission in the same moment as a go-live, the first page says "being updated"; Try again shows the real refusal. Nothing is granted.
- `ACTIVATION_RETRY_LIMIT` (5) counts passes. Each approval now adds an early pass, so a REFUSED or FAILED attempt can be given up sooner than 5 x 30 s. Review requests already did this; WAITING is never counted. Worth one line in staff-signin.md.
- `staff-signin.md` says "nobody waits for the interval". One worker prepares and activates in turn, so an approval can still wait about 45 s behind another review; the record says this, the operations page does not.
- `ERP_PAGE_FAILED` is not written for every page that fails: signed-out and untrusted-identity errors, the address settings page and fragments bypass it. The operations page says "whenever a page could not be shown".
- `ERP_PAGE_FAILED` has no rate limit: one signed-in person reloading a broken page writes one line each time (at most about 500 characters of redacted reason).
- The unit test drives `where: 'page'` only. The go-live settings, withdraw and Customize branches of `failedPage` are not tested with a true or a false probe.

## Controls
All five `original` texts occur exactly once at the tip. Every older control on a file this packet changed still finds its text once (232 entries counted, this packet's five included). No older control file was edited.
- NOT GENUINE: `two-workers-one-run`. The mutation makes the worker SELECT from `platform.staff_customize_review_requests` directly, but it runs on the activation verifier login, and 0207:65 revokes every right on that table from that login with no later grant. The query fails with "permission denied", so no worker prepares anything, and the test goes red on "the woken workers did not prepare the review". One worker alone would go red the same way. It does not show that a request run twice is caught.
  Fix: mutate the claim itself, for example let the picked row stay REQUESTED so a second claim takes it, and expect red on `attempts: 1` or "one review was prepared twice". The real protection is unchanged SQL and the test asserts one attempt and one preparation, so this does not block.
- `updated-never-hides-a-refusal`: genuine for a broken loader (503 against 500). It stops at that first assertion, so the refused-release half of its claim is not reached.
- `missed-wake-still-looked-for`, `approval-wakes-worker`, `updated-needs-a-moved-release`: genuine by reading.

## Join notes
- Shard 180 clashes with BATCH-251L, STORAGE-ON-1, RENTAL-FORMS-1, UNIT-STOCK-2, OWNER-REPAIR-1 and OWNER-DISTRIBUTION-1. The suite is a comment in the test file, so git reports no conflict there: repack. BATCH-251L already uses 180 to 188.
- `git merge-tree` text conflicts: `package.json` and `reachability-producers.ts` with every other row except OWNER-DISTRIBUTION-1; `scripts/run-matrix.sh` and `staff-signin.md` with BATCH-251L, STORAGE-ON-1, RENTAL-FORMS-1 and UNIT-STOCK-2; `ci.yml` with the same ones except UNIT-STOCK-2.
- `staff-signin.md` is one very long line: keep both this packet's two sentences and the 250C/STORAGE-ON-1 edits by hand.
- Message count: BATCH-251L, STORAGE-ON-1, OWNER-REPAIR-1 and RENTAL-FORMS-1 all still pin 69. If another packet adds a message, 70 merges cleanly and is wrong.
- Golden renders must be regenerated after the join if another packet changes the page script.
- `staffReviewRequestLines` can now return null: any caller added by another packet must handle it.

## Not verified
- Nothing was run: no test, type check, lint, control or timing. The gate counts and the before/after seconds are the packet's own claims.
- GitHub shows no check run on this SHA and no workflow run on this branch, so full CI has not passed on it.
- That F4 ("Your app is not available") really comes from these two errors; the packet says it was not reproduced.
- Two workers verifying one switch at the same moment under real load; judged from the locks only.
- The conflicts above are pairwise against each tip as fetched; the full join was not built.
