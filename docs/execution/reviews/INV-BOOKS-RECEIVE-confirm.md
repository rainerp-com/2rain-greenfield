VERDICT: MERGE
Confirming read of origin/packet/INV-BOOKS-RECEIVE @ e9ec8c1b (code tree = af3af9b5; the last 3 commits are record-only) against 62fecac25.
Read via git archive; nothing checked out, no pnpm, no suite run. M = db/migrations/0146_stock_books_receive.sql, T = test/postgres/
stock-books-receive.test.ts, P = packages/postgres-provider/src/inventory-posting-service.ts, R = docs/execution/packets/INV-BOOKS-RECEIVE.md.
FIXED (checked in code, not only in the record)
1. Finding 1 (stale cost on a re-used confirmation): fixed. M:540-548 re-reads the stored receipt line inside the posting and refuses
   costChanged on status, unit cost or currency; P:1892-1916 puts the column names in the image. The lines are already locked by
   goods-receipt.ts:298 (FOR NO KEY UPDATE) in the same transaction, so no edit can slip between re-read and commit. T:287-341
   fails attempt one after the attest, edits 8.00 to 9.00, resends the same grant: refused, no movement; a fresh confirm books 90.00.
2. Finding 2 tests: all present (zero value T:400, unknown currency T:448, half-cent order T:344, cost order T:483, held reversal
   T:555, missing map T:611, held mirror T:814); costOrder is now claim 14.
3. Finding 3: books-mixed-currency (M:365) posts 16.00 CAD under its mutation and reds on the missing refusal. Correct.
4. Finding 4: reconcile now checks, per movement, entitlement amount, asset line and clearing line account/amount/side (M:635-646);
   three controls; the 79.99/1.01 tamper is named (T:997).
5. Finding 5: record filled at c5a0acbf (unit 1542/1542, controls 22/22, record-claim block); it landed during this review.
6. Finding 6: comments, release-date refusal (M:590-593) and the four wordings (P:10820-10827) are in.
7. Amendment 3: retirements split out (M:75-86), 4.1 columns (M:58-72), one digest (M:119-131) called by writer (M:230) and
   stock adapter (M:330), view one arm + append test (T:1120), A8 lock (M:406-409, T:747).
KERNEL BODIES REPLACED (global writer order)
8. ledger_write_entry (M:134-303): mechanical diff against 0103 = only the digest statement (now ledger_entry_digest). Also replaced:
   stock_finish_legacy, stock_check_fresh, stock_movement_complete (0104; fix round changed only finish_legacy, the cost re-read),
   and the VIEW ledger_claimed_origins. open_item_post_plan untouched. No grants added; new objects REVOKEd; ACLs kept by OR REPLACE.
9. INTEGRATION HAZARD, not a defect here: origin/packet/ME-3a and origin/packet/REVERSE-1 each replace ledger_write_entry from the
   0103 body with their own changes (47 and 28 differing lines) and the inline digest. Whichever lands second silently drops the
   other's writer changes unless it re-copies the latest body and keeps the ledger_entry_digest call. If a later copy changes the
   inline digest, every enrolled receipt refuses (originClaimRequired): loud, not silent.
NOT BLOCKING (no money harm found; do at integration or file)
10. M:4-5 header still says "ledger_write_entry is not replaced". It is (M:134). Misleads the writer queue; one-line comment fix.
11. Claim 15 second half (release of a held mirror locks entitlements, M:600-602) has no test and no control. T:747 covers only the
    receive side. Owed with BILL-CLAIM BC-1, the first real second locker.
12. Two controls red on wording only; nothing posts under the mutation. books-unknown-cost (M:510): the new re-read refuses the
    unpriced line as costChanged. books-held-reversal (M:383): falls through to negative fresh legs and dies on a CHECK. Their
    claims now say "refuses by name", which is honest; unknown cost is refused at three layers. books-zero-value similarly reds
    via "incomplete". The other 19 were hand-traced to red on their declared assertion (entitlement-lock turns on the lock alone:
    the test's bill holds FOR NO KEY UPDATE, which the retirement FK does not wait for).
13. negativePolicy/notHeld/releaseBeforeReceipt wordings exist but only the posting path calls the translator (P:2308, 2335); a
    settings change or the SQL-only release still surfaces the raw database text until P6A wires them. T:1160 tests the map only.
14. Lane decision to flag: a held mirror retires its entitlements at once (M:429-440), so entitlements and GRNI differ by the held
    amount until release. Consistent with the reviewer's option d and visible as held_minor; orchestrator should record it as ruled.
15. The cost re-read finds the line by tenant, environment and record id, not company (M:542); the id comes from the attested
    image built from company-scoped locked lines, so no crossed company is reachable today. Optional hardening.
COULD NOT VERIFY
- No test, control replay, unit run or CI was executed here; 22/22, 26/26, 16/16, 1542/1542 and 52/52 are the record's. Counts
  that can be checked statically agree: 22 manifest entries, 21 subtests + parent, 26 retargeted entries each matching 0141 once,
  no entry left on text 0141 supersedes, CLASSIFIED 701+14=715, 1934 entries / 151 manifests, control names unique.
- R gates line says rental walkthrough "98 s total (limit 90 s unchanged)": I cannot tell whether 90 s is per step or total.
- Full CI is pending (rides a train); the snapshot diff holds only 0141 objects but was not regenerated; concurrency (A8 wait,
  lock order) was reasoned from the SQL, not exercised.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read. Findings 1-6 and amendment 3 are fixed.

BINDING FOR INTEGRATION (item 9): ledger_write_entry is replaced by ME-3a, REVERSE-1, FX-1 and this packet. Each later lander re-copies the latest body from main and keeps every earlier change, including the ledger_entry_digest call. Add a test that posts through the merged writer and exercises each of them.

The integrator also:
(10) corrects the 0141 header;
(11) adds a test and control for the held-mirror release locking entitlements;
(12) makes books-unknown-cost, books-held-reversal and books-zero-value red on a posting assertion, not on wording.

Recorded as ruled: (14) a held mirror retires its entitlements at once. (13) is deferred to P6A. (15) is optional hardening: add the company key to the cost re-read.

Rental timing: the 90 s limit is per step (slowest 46.3 s); the 98 s total is the whole walkthrough. Not a breach.

Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical money packets.
