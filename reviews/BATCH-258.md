Verdict: REVISE
60f384c4a9672f9134ac7ec06449a963d82432bc

Join review of BATCH-258 (five pieces, migrations 0248 to 0254, readers 157 to 163) on batch 257 at 398d605ec.
In short: the join is sound. No clause, refusal, right or amount was lost. One loud defect stands in the way of the full run: one generated file is in the wrong order. Six blocks to move, no code. No further review round is needed when only that changes.

## Blocking (loud, not silent)
**B1. The database picture has two functions the wrong way round, and the full run will be red on it.**
`db/schema.snapshot.json:138090` and `:138109` list `platform.attest_booking_approval` with `human_id uuid, r uuid` BEFORE the one with `human uuid, released uuid`; the four permission rows from `:155719` to `:155746` stand the same way. The test image gives the other order: the file of 398d605ec has `human uuid` first, and the green full run of batch 257 (51275138220) ran on exactly that file. The check compares the two texts whole (`packages/postgres-provider/src/migrations.ts`, `assertSchemaMatchesSnapshot`), so `check:schema` fails, and the tests that read the same file (`migrations`, `trust-substrate`, `module-storage-transition`) can fail, although the content is right. It is the same red as batch 256 (run 51227156619, cured by ae402cb92).
- Where it came in: merge 09aa447c5 took the order of SUPPLIER-CREDIT-1's file, and every later writing kept it (c1a3fdf2d, 535eca781, 13dcdae1c).
- The record says the file was written on an en_US.utf8 cluster, as the binding note asks. The note's own test ("`human uuid, released uuid` stands BEFORE `human_id uuid, r uuid`") fails on it. So either that cluster was not used, or the recipe does not give the image's order.
- Fix: swap the two function blocks and the two pairs of permission rows, as ae402cb92 did, or have `evidence.yml` with mode snapshots write the file against the real image. These are the only two places among all functions of one name that are out of byte order (checked by script). Correct the sentence in the record.
- What would catch it early: the capture sorts the arguments with `COLLATE "C"` (SNAPSHOT-ORDER-1, already owed), or a unit test that functions of one name stand in byte order.

## What was asked, one by one
1. **Binding notes.** All answered where the record says, except the database picture (B1). SUPPLIER-CREDIT-1 (a) `supplier-credit-words.ts`, (b) own refusal in 0251 and `supplier-return-no-books.test.ts`, (c) `supplier-credit-edges.test.ts`. BILL-AT-CAP-1 (a) `billing-credited.ts`, (b) the list without the invoice right, both in `bill-at-cap-credited.test.ts`. The stage limit is in `CHARGE_STOPS` with its flag for the Cancel warning. No `settleSignedTerms` is left; `withinHeldStaffSession` stands only where batch 257 had it. All five records say `CI tier: pending full`. `git diff --check` prints nothing.
2. **SQL.** The 16 functions that 0248 to 0254 replace were compared with their last live body, the eight of 0254 included: only the described additions. Nothing of 0237 to 0247 is restated; `booking_stock_keep` is still asked; 0241's two functions are wrapped, not replaced. The changed checks, index, view and trigger in the picture are SUPPLIER-CREDIT-1's and UNIT-EXCHANGE-1's own.
   **Readers.** 157 to 163, each once, all registered, each above what it reads.
   **Rights.** One new grant in the whole picture: EXECUTE on `billing_page_facts` for the runtime, accepted in its review. Three permissions given by name only. The join itself gives none.
3. **Conflicts.** By script, every line a piece added and that is not in the tip, and every line of batch 257 that went away without a piece removing it: each is a renumbered file or reader, a renamed helper (`rate-remade-world`), a line moved to a shared helper, or a line that now holds both sides. Nothing unexplained.
4. **Pinned values.** `inventory-definition`: right. The shipped design changed by two sentences only (Put account, and the starter version with Price difference), the same two SUPPLIER-CREDIT-1 changed. Batch 257's code with only those two sentences gives `6d0bc231...` exactly (run). Tables 321 to 324: three named tables. CLASSIFIED and button counts: raised, each with its cause. No page budget, time limit or bound was relaxed.
5. **Two shard jobs: PASS.** 132 + 132 = 264, no number twice, equal to the set of tags, and the two jobs are the same but for the lists. The gate needs both through `reachability`. I ran the real `check-ci-results.mjs`: `postgres`, `postgres-b` or `browser-purchasing` skipped, failed, cancelled or missing gives exit 1 each time.
6. **Tests changed.** No weakening. The price-card test is shorter because its set-up moved to `rate-hires.ts`; all its cases are there. The changed reasons ("counted from the hand-over on ...") follow RATE-START-1. The two helpers that now date by the company's day are a true correction.
7. **Together.** 53 hires with 124 bills were worked out with the joined pure code (price reached, stretch from the hand-over, days covered; 41 with one or more exchanges, 21 billed early): no wrong total, no day billed twice, no difference between a hire with and without exchanges. Credit notes are taken off "credit it" only when the hire has ended, so time still running is not lowered twice. A supplier's credit never touches a customer's bill.

## Controls
5,574 entries (5,473 before), none lost, no name twice, every text to replace stands exactly once. 101 new, 59 re-pointed, as the record counts. The re-pointed ones keep their change. The control for the BACK half that UNIT-EXCHANGE-1's review asked for is there (`ue1-first-not-brought-back`). None found that proves nothing.

## Small points
- The record says "merged again up to `085e43d95`"; the tip holds 398d605ec.
- "Provisional: renumbered at merge" still stands beside some reader numbers that are final now.
- One shard is estimated at 946 s, close to the packer's 1,000 s.
- 0252 asks whether the entered design still has the return, not whether it still has the credit note. Goods can still be taken in again there, so nothing is stuck.
- A credit given while a hire goes on is not billed again by itself; the record says so.
- For batch 259: MERGE-RECORDS-1 must start from the bodies of 0248 to 0251 and keep `booking_stock_keep`.

## Not verified
- Nothing with a database, a browser or CI was run: the PostgreSQL tests, the click journeys, the browser specs and the controls were read only.
- Unit files run and passed: posted-freeze 6, locked-stages 9, unit-exchange-page 6, rate-other-form 2, ready-to-bill 8, billing-followups 14, bill-at-cap-over 6, learn-tour 8, pack-postgres-shards and reader-rung-registry 19, three of test-reachability, and the pinned case of inventory-definition.
- NOT finished on a very busy machine: billing-cover-orders, bill-at-cap and the whole of inventory-definition (4 minutes each), and supplier-credit (15 minutes; it builds the whole distribution design first). No failure was seen in them, and no pass either. Look at supplier-credit's time in the unit job: these jobs took 9 to 15 minutes on batch 257. charge-so-far, booked-record-draft, unit-exchange-customize and rate-start were still to run.
- That the lists of Customize are unchanged was checked on the shipped design only (27 lists equal), which has no document lists of its own; for a design with contracts by reading.
- The pieces themselves, by order.
