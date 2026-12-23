Verdict: ACCEPT
68a86d0e8bb8ee440a6a0de80fb2251b44fc8532

Round 3. Only the packet's own commits after 796f490a4, and what its two merges changed by hand. The three defects of round 2 are
closed at the cause, all in `arrears.ts`. No silent defect of medium or higher severity found. Nothing blocks. The record still holds
two placeholders (GATES_HERE, CONTROLS_HERE): it is not BUILT until the last gates stand there.

## How it was checked
My own histories against the program's functions, through service use, coverage, stale drafts and charge sets as Generate stores
them, with my own price search and my own model of the periods. About 6,500 hires and 73,000 presses, 14 seeds: hand-over
late, corrected both ways; pauses recorded late, open for months, ended, taken off; returns back-dated, moved, undone; agreed end
moved; units swapped; drafts left standing, withdrawn, issued, voided in any order; the three early-return choices; quantity 1 to 3
and changed; new prices in between; months; both clock changes; the agreed start moving with the hand-over.
- At every press: no error, no new bill above what is owed at that moment, nothing ended or reached left waiting, and what is billed
  too much is said to the cent, never when it is not so. The only refusals were "handed over before the start", which is right.
- The same histories on round 2's `arrears.ts` find all three defects at once (in 7,702 presses: 200 silent, 92 refused, 1 error,
  about 30 periods waiting), so the check can see them.
- Rules without this setting (one price, several, month; at the end, 7 days, 28 days, month): 10,900 presses, the reviews, charge sets
  and lines are byte for byte those of RATE-START-1 48c013864.

## Round 2
- **B1, too much billed and silent: closed.** Example 1 says 1,000.00 on days 76, 112 and 160; example 2 says 100.00 on days 44.5
  and 80; example 3 says 200.00 on days 44.5, 84 and 95. One sentence, made once, stands on the record, in the Generate review
  and in the list's own group. Nothing is refused for it, and nothing in the program credits by itself.
- **B2, the short hire: closed.** Billed on day 15.4, back on day 18.4: nothing due, no error; the delivery is billed
  (PostgreSQL case read, not run).
- **B3, the withdrawn draft: closed**, for a voided invoice too, first unbilled period first. The lane found a fourth way to the
  same silence (a correction after a review had gone past the running period) and closed it as well.

## The other questions
- **Speed.** One more calculation for a record that is not due: 1 to 16 ms for ordinary prices, up to 85 ms for a year of cheap hours,
  the same as before within the noise. The list still works out 25 at a time in 2 seconds.
- **Who may not see amounts.** A person who may read the prices but not the invoices reads that too much is billed, with the record's
  name and no figure. A person who may not read the price rule's quote is told nothing. That is less than the ruling's words, and the record
  says so and why (it would need a read beyond his rights). I agree: more access is the owner's to give. Tell the owner.
- **The page's clock**: read for every row, and the first row is always worked out; pressing again gets further. The test covers both.
- **`CHARGE_STOPS`**: the stop's own sentence now reaches the list and the record, also with several rules.
- **`otherFormLines`**: the mark `fence.reached` is stored with the line and never compared, so no line goes stale by it. A rule made
  again with or without this setting refuses issued lines and drafts others anew. Rules without it keep their stored bytes.
- **Merges.** 48c013864: by hand only the test lists, and shard 223 became 228. 887b40bc8: the record only.
- Typecheck of the changed billing files and their unit tests: clean. The changed unit tests pass here, `ready-to-bill` too.

## Not blocking
1. **After a credit the sentence goes on asking for one.** While the hire goes on, the words warn of it. Once it has ended they do not:
   "no later bill can take it off, so credit it" stays for ever, on the list too, also after the credit was given, and a second person may
   credit again. The older "needs a credit" did the same, so it is not new, but partial credits exist from batch 257 on. Say now "If a
   credit was given already, nothing more is needed", or settle it at the join (note 6 below).
2. The record list works out every row's charge for a person who may not see invoices, then throws it away (the column is not
   shown): up to 2 seconds a page for nothing. Ask for it only on the record and on "Ready to bill".
3. On "Ready to bill" such a person is told nothing about rows the 2 seconds did not reach. Say that not all were looked at.
4. The fourth way (`running()`, the `now` part) has no control of its own. The random test turns red without it, the named tests
   do not. Add its shortest case to `bill-at-cap-over.test.ts`.
5. `bill-at-cap-drafts.test.ts` takes 44 s here and stops at 45 s; its lower limits still hold with about a third of the hires.
6. Its helper stores a closed period while too much is billed; the program does not (`!overBilled &&`). My histories used the program's way.
7. Older, not this packet: when the FIRST invoice is voided while later ones stand, the new line carries the dates of the last period
   (56 to 84, not 0 to 28). The amount is right. The same under a plain 28-day rule. Worth its own small fix.

## Controls
All 21 name text that occurs once and remove what they claim. All 159 controls of any packet on files changed since the merge
still find their text exactly once. I ran `bc15`, `bc16`, `bc17`, `bc18`, `bc19` and `bc20`: each red for its own reason, green again after. `bc21` (PostgreSQL) was read: it removes exactly the
line that names the records. `bc8`, `bc9`, `bc11`, `bc12`, `bc13` and the three moved older ones ran on GitHub BEFORE this round: run them
again with the batch, with the two of RATE-START-1 that now expect other words.

## Join notes for BATCH-258 (6a683b6d7: RATE-START-1, SUPPLIER-CREDIT-1, BOOKED-STAGES-1 are in it)
1. **EARLY-OUT-1 (4368ace3e).** Leave the checkpoint where it is under this setting; do not call `movedPeriodStart`. I ran a model of it: the
   start follows a corrected hand-over before the agreed start and the checkpoint stays: 11,198 presses, all right, and the one
   press later of the earlier review is gone (B3's fix offers the period). Moving it did no harm in my model either, but I did not run
   that packet's own code: the join keeps the PostgreSQL test and its control (out an hour early, billed on day 29, corrected to
   12 hours late, pressed on days 58, 90, 120 and 200: a bill each time).
2. **EARLY-OUT-1, silent:** `const now = structuredClone(evidence)` must stand AFTER `startService`, `serviceUseEnd` and `movedTermPins`.
   Copied earlier, "too much billed" is worked out from another start and other prices than the bills. `rate` keeps the "from the
   hand-over" words in both places, and `overBilledOf` needs them as well.
3. **BILLING-FOLLOWUPS-1 (in 257).** `options.owed` is set in one place there; `reviewCharges` has two returns that bill: set it in both,
   after the last change of the evidence, and take `owed: 'priceReached'` out of what `owedThrough` spreads. Else a line covers
   every day of its total. `refuseChargedBefore` must see ALL periods in `drafting`, for a list press and for the list.
4. **`chargeSetOf`** has a fifth argument on both sides (`overBilled` here, `service` there): keep both, `service` first, and do the
   same in `bill-at-cap-coverage.ts`. `!overBilled &&` stays in `closed`.
5. **GENERATE-POOL-1.** `withinHeldStaffSession` stands twice here (`billing-generate.ts:1250` and `:1292`, both under the coverage lock):
   `readsOnHeldConnection(...)` for both, and for `refuseStoppedCharge`. Then run `generate-pool` and `pool-of-one` with a list press.
6. **CREDIT-PART-1 (in 257).** Take credits already given off the amount in `overBilledOf`, and settle whether a credited part can be billed
   again; then change both sentences. Test: 200.00 too much, 200.00 credited, the hire has ended: the group is empty.
7. **BOOKED-STAGES-1.** Its limit goes into `CHARGE_STOPS` only with a flag for the read of the Cancel warning, else every Cancel shows
   the stop's sentence. Test: a quote stands under "Not charged now" with its own words, and Cancel still names its amount.
8. **DAILY-STEP.** Under this setting a record billed too much no longer REFUSES: Generate answers "nothing due". A daily run that waits
   for a refusal would mark it done. It must read `overBilled` and end as "needs a person". `outdated` drafts likewise.
9. **UNIT-EXCHANGE-1.** Units swapped during a hire (several legs) are right in the pure runs; one PostgreSQL case is enough.
10. **Numbers.** Migration 0237 becomes 0252 or later. Reader 148 becomes 162 or later (RATE-START-1's is 161 there); it merges
    silently: test that no two share one. Shards 228 and 229 are taken: 266 or later. Take both schema snapshots again.
11. Text conflicts with 258 in 14 files; by meaning `arrears.ts`, `quote.ts`, `billing-generate.ts`, `charge-so-far.ts`, `billing.ts`, `render.ts`,
    `surface-runtime.ts`, `billing-charge-set.ts`. RATE-START-1's test helper is called `rate-remade-world.ts` there.

## Not verified
- No PostgreSQL file, browser or whole suite was run; the pages, the press, the locks and the new PostgreSQL cases were read. The lane's last
  gates (typecheck of everything, production build, its PostgreSQL files, `regen-shared --check`) are not in the record yet.
- The joins above are from reading, and note 1 from a model. Full CI and the fresh-tenant replay have not run.
