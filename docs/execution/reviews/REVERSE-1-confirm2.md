VERDICT: FIX
Second confirming read of origin/packet/REVERSE-1 @ 1ec402ba7 (fix round 2 = git diff 80fbe7a36..1ec402ba7; no main merges inside). Read-only; nothing run.
M = db/migrations/0150_ledger_scheduled_reversals.sql, T = test/postgres/ledger-document-post.test.ts, C = test/postgres/ledger-cost-objects.test.ts,
W = packages/postgres-provider/src/ledger-scheduled-reversals.ts, R = docs/execution/packets/REVERSE-1.md.
No production defect found. The one FIX item is a test/control gap the round-2 fix itself opened; it is one test and a retargeted control.
MUST FIX (test-only)
1. The "reverse-on must be after the journal date" guard is no longer proven on the only path that can still schedule a reversal. M:353, M:356, T:1081-1094.
   Ruling 5 made the plain Books post refuse any reverse-on (M:356). The not-after test still posts the plain draft (T:1083 postPlain, same day).
   Control reverse-on-after-date deletes M:353; the plain draft is then refused by M:356 instead, so the test reds only because the refusal NAME
   changed, not because a same-day reversal got scheduled. On the reviewed (cost-object card) path, no test posts reverse-on <= date.
   Example: someone drops or loosens M:353 later -> the control still "reds", yet a carded journal dated 31 March with Reverse on 15 March posts,
   and its mirror lands on 15 March or sits held in a closed month. Apply's closed check was removed in round 1 on the strength of this guard (M:459-460).
   Fix: in C, post one carded draft with reverse_on = date (and one earlier), assert ledger.reverseOnNotAfter and no journal; point the control's kill there.
RULING ITEMS, CHECKED AS FIXED
2. Ruling 1 (transient never parks; holds release). M:538-540: only SQLERRM `ledger.%` holds; anything else stays due with backoff (M:547-551, 1 min
   doubling, cap 6 h). Closed-period hold has no backoff and is picked again once closed_through < reverse_on (M:529-530); other holds retry after backoff.
   Nothing before its date: selection requires reverse_on <= the company business day (M:526); a failed day lookup gives NULL, so no row of that company
   is selected, locked or held (M:519-523). Tests T:1247 (transient), T:1308 (named refusal, release), T:1098 (reopen), T:1165-1184 (2099 row untouched under fault).
3. Ruling 2 (lock only due). One SELECT ... LIMIT 1 FOR UPDATE OF r SKIP LOCKED over due rows (M:524-532); day lookup once per company with a row within
   UTC+2 days (M:515-517), one subtransaction per attempt only. Idle poll writes nothing. Test T:1398.
4. Ruling 5. Plan refuses reverse-on without a cost-object binding (M:356); with one, apply demands the card digest, which covers the date (M:392-394,
   M:446-448). Plan is called only by review and apply. Test T:1449.
5. Rulings 3/4 recorded (R:41-47): hand-merge list and "read is SQL only, CLOSE-2".
ROUND-1 FINDINGS STAYED FIXED: before-date (now stronger), cost-set mirror (C:459+), card names the date (C:223), hold reported once (W:79) and on the
   read (M:565-575), guard trigger untouched, apply closed check still removed. Real post->obligation proof now lives only in C:471-475 (T forges the row, T:921-932).
NO NEW HARM FOUND: no new grant; tenant/environment/company predicates on every statement of the worker; amounts untouched (mirror build unchanged);
   once-only still the unique index; R4 flag undone with the subtransaction; guard trigger permits attempts/retry_after changes only on non-posted rows.
CONTROLS (21; 18 target 0141): every `original` occurs exactly once; every kill name and message exists. By reading, each new mutation reds its declared
   assertion for the stated reason: not-before-date, transient-not-held, transient-backoff (3 kills; the SKIP LOCKED "(posted,posted)" kill is a knock-on
   of the two earlier subtests aborting, consistent with a real run), deferred-reported, held-released (restores round-1 rule), closed-released,
   skip-locked (NOWAIT -> 55P03), needs-review, held-read, held-reported, obligation-written (now C:474). Exception: item 1.
   CLASSIFIED 706 -> 711 = 13 -> 18 migration-targeted entries. Subtests +3 (T:1308, T:1398, T:1449) matches 19 -> 22. Record-claim head 290d1438f vs
   branch head: the difference is R only.
NOT BLOCKING, FOR THE ORCHESTRATOR
6. The feature is unreachable in the shipped app: apps/web/release/app.authored.json has a reverseOn role on the Books draft and no costObject binding,
   so Reverse on is a visible field whose Post always answers the raw name ledger.reverseOnNeedsReview (no message mapping in apps/ or packages/).
   R "Test it yourself" step 2 needs a customized journal with a job column. Allowed by ruling 5; say it to the owner.
7. "A person fixes the cause and retries through the existing operation" was read as the worker's own retry (R:34-36): after a fix the reversal posts
   within at most 6 h; no person-triggered retry exists (filed to CLOSE-2). Accept or reject that reading.
8. A lasting fault that is not a `ledger.` name is never stored: the read shows a plain overdue `due` row (M:565 returns no attempts, no reason);
   the only trace is one LEDGER_REVERSAL_DEFERRED stderr line per attempt.
9. The business-day-fault path (M:519-523, W:52) has no test (R:76 files it). By reading it holds nothing; only the first failing company is reported per poll.
10. reverse-not-before-date leaves the 2099 row held with a 1-minute backoff after its red; if the rest of T takes over a minute on a slow host,
   later subtests would red too (undeclared). No control proves `stillHeld` is silent on its own (test T:1329-1341 asserts it).
COULD NOT VERIFY
- Nothing executed: 22/22, the 21 control runs, 1436/22 unit counts and the "same 21 as round 1" claim are the lane's statements; no CI run for this head.
- Undeclared collateral kills of the 13 unchanged controls on the three new subtests: read only.
- Whether a provisioned tenant can lack a calendar; the scheduler's poll interval; that T's asOwner helper rolls back its forged 2026-01-02 obligation.

## Orchestrator ruling (2026-12-11)
FIX round 3, small. No production defect was found.
(1) Prove the "reverse-on must be after the journal date" guard on the carded path: post a carded draft with reverse-on <= date and expect that guard's own refusal. Re-point the control so it reds on that assertion.
(8) Do not show "Reverse on" where it cannot be posted. Hide it on the plain Books draft until a review card exists, and translate ledger.reverseOnNeedsReview into plain words.
(10) Store a lasting non-ledger fault on the due row (last error and its time) so a read shows why the reversal is overdue. Test it. Make reverse-not-before-date use an injected clock so a slow host cannot red it.
(9) Accepted: retrying through the worker within at most 6 hours satisfies "a person retries".
