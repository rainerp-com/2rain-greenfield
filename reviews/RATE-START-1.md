Verdict: ACCEPT
48c013864368e4dd96437116d6d9526202a263bf

Round 3, a short re-read. Read: the packet's own six commits after 7854c738e (no merge among them). The pure functions of this SHA were run in a folder of my own (node directly, no pnpm, no database). B3 is closed. No new silent defect was found in this diff.

## B3, closed at the cause
`otherFormLines` is asked in `reviewChargeBinding`, before any price is looked up, so Generate, its preview, the charge so far and every later period get one answer. The stored lines are read under the coverage lock.
- My own small Generate over the pure functions, in the order of the real one: 288 cases. Three forms (one price, month by month, one stretch) each remade as each of the three; billed once and weekly; on time and an hour late; one and two units; nothing moved, hand-over ten minutes later, agreed start an hour later or earlier; dearer prices.
  - Every change to or from "one stretch", one-price rules included: refused, nothing drafted.
  - One stretch remade as one stretch with other choices: refused aloud, because the kept price list is not the new rule's.
  - One price and month by month among themselves: refused aloud too, unless the AGREED start moved as well. That path is older than this packet; see "Outside this diff".
  - After the void, all 288 end at the exact total of a fresh hire at the new prices.
- Random histories (rules remade up to 12 times, put back to an earlier version, issued, voided, hand-over moved, agreed start not moved; five seeds): an issued bill of an earlier version was never priced anew. 1,167 finished totals compared: 0 wrong. 176 times the void was the way out: it always opened.
- By reading: a rule under another name is refused by `unknownCoveragePlans`. A credited line stays live, so it is refused too. A draft never issued is withdrawn and drafted again.

**No ordinary record is refused now.** Random records whose rule was never remade (new prices, voids, corrected hand-overs, one to three units), with and without the two new functions: 0 differences. `usablePins` compares the digest the quote itself stored, and price lists are never deleted, so an ordinary voided bill keeps its first prices. A rule remade from the form with the same choices has the same version and digest: its old prices are still there. A line made before the key existed (only the unmerged round 0) is refused aloud.

**With everything voided:** the prices are those of the rule as it is now, on the day the charged stretch opens (for the other forms, the agreed start or the period). The page now says "under this form of the rule", which fits.

## Words
The sentence on the prices page and in the confirmations is true. The Customize texts for going live and rolling back make no promise about prices (read). The Prices intro is right.

## Tests and controls
- `rs1-other-form-billed-anew` is genuine: its text occurs once, it removes only the refusal, and its four expected texts follow (on time: another refusal; an hour late: 210.00 more).
- `rs1-billed-prices-not-kept`: the change is honest. Without the key the new refusal now speaks first in the two "more time" cases; in the two "ten minutes" cases the page check fails as before. It still proves that the key is written.
- With `otherFormLines` made to find nothing, the new pure test goes red. All 11 `original` texts occur once. `rate-start`, `-lengths`, `-search`, `-other-form`, `rate-card`, `billing-many-bindings` and the integration file `billing-drafts` pass here.
- `billing-binding-rollback.test.ts`: only its set-up moved; its cases are unchanged.

## Outside this diff, but it needs an owner in the queue
**A corrected AGREED start prices billed time anew under a one-price or a month-by-month rule.** Their price lists are kept under the exact moment of the agreed start. Run here: 21 days, billed and issued, dearer prices (100 to 120 a day) published with an earlier "Applies from", agreed start corrected by one hour: one price 2,100.00 billed, 420.00 more drafted; month by month 1,000.00 billed, 200.00 more. One stretch: nothing. No rule needs to be remade for it; remaking such a rule with other choices opens the same path.
- It is older than this packet, whose ruling says those two kinds stay unchanged. So it does not block. But it breaks the same rule (corrections keep the original rates).
- EARLY-OUT-1 already has the remedy (`fence.startedAt` and `movedTermPins`), only for "charge from the hand-over". Suggest one small packet that uses it for every rule.

## Non-blocking
- The refusal says "Void that invoice". A void is refused while a payment or credit is on the invoice. In the join use BATCH-256's `voidingWords(...)` and its "or put the earlier billing rules back": that is a true way out here too.
- It does not say that the new bill uses the new rule's prices. Three words would do.
- A start fee invoiced alone before the unit went out: with only the time invoice voided, the answer is "no published price applies on the date it needs one" until the fee invoice is voided too. Loud, but it does not say so. List it.
- One stretch remade as one stretch with other choices gives that same unhelpful sentence. Voiding works.

## Join notes for BATCH-258 (on BATCH-257 e6a60db35)
- **Order.** EARLY-OUT-1 (55c2cab88) already holds the hand join of BATCH-256 with 7854c738e and conflicts with BATCH-257 only in lists. Take it first, then this tip, then BILL-AT-CAP-1. This tip straight onto BATCH-257 repeats that work: 12 conflicts.
- **Surface readers.** 147 is `LAYOUT_FILL_SURFACE_READER` on BATCH-257, in another file: no conflict shows it. Keep `BILLING_LINE_WORDS_SURFACE_READER = 149`. EARLY-OUT-1's 153 and 154 are now taken as well (`DOCUMENT_SENDING` 153, `STOCK_NUMBERS_SURFACE` 154, operations up to 156); BILL-AT-CAP-1's 148 and BOOKED-STAGES-1's 153 too. Start at 157, each once. `reader-rung-registry.test.ts` goes red for two of one family (147 and 154 here), so a missed one is loud. Correct "30 !== 147" ("30 !== 153" in EARLY-OUT-1), "54 !== 154" and BILL-AT-CAP-1's own.
- **`billing-generate.ts`.**
  - Before the quote is read: BATCH-256 removed the `unknownCoveragePlans` lines; keep that, and keep the three `otherForm` lines. Keep `redraft.has(...)` in `edited` and `usablePins` around the coverage. All of it goes before `unaccountedLines` and `countedFromOtherStart`.
  - The written fence needs all: `{ ...lineFence({ plan, due, current, reviewed }, line.componentId), quantity }`. Without `lineFence` every second bill of a one-stretch rule is now refused, so a mistake here is loud.
  - Imports: `usablePins` AND `type BillingChargeLine`.
- **`billing-charge-set.ts`:** both sides whole; the conflict cuts through function ends, so check the closing braces.
- **`quote.ts`:** as in round 2 (`lengths`, `explained &&`, `from`).
- **GENERATE-POOL-1:** `reviewChargeBinding` runs inside `readsOnHeldConnection`; both new functions are pure, nothing to do. But BILL-AT-CAP-1's press for several periods still says `withinHeldStaffSession(...)` around `untilNothingIsDue`, and that import is gone. Do NOT bring the import back: it asks for a second connection while one is held. Use `readsOnHeldConnection(ctx.pool, r.context, client, ...)` there too.
- **Test helper with the same name.** BATCH-256 has another `test/helpers/billing-rollback-world.ts`, used by nine files. Keep BATCH-256's file and its `billing-binding-rollback.test.ts`; put this packet's helper under a new name and point `rate-rule-remade.test.ts` to it.
- Shards 221 to 223 are taken; BATCH-257 goes to 256 and BOOKED-STAGES-1 to 257. Take 258 or later. RATE-CARD-1's record and `rate-card.test.ts`: as EARLY-OUT-1 resolved them.
- **BILL-AT-CAP-1 (796f490a4):** merges with this tip, conflicts only in the four lists. `otherFormLines` looks at the component and the kept price, never at a period, so the shortened periods do not matter; every period of one press goes through `coverageAfter`, which keeps the key. The list press shows the new refusal without its code. Its record's "To move one, publish a new rule" has to follow this one's point 3. Add one case: billed early, the rule remade month by month, pressed on "Ready to bill": refused in words, not counted as due.
- **EARLY-OUT-1:** its `countedFromOtherStart` stays after `usablePins`. A draft counted from the other start is refused there, a draft of the other form is made again here: both safe. Add one case where both choices change at once.
- **BOOKED-STAGES-1 (54d3aff4c):** the same 12 conflicts and the import list of `booked-record-draft.ts` (keep both). `refuseChargeStage` runs before the review, so a closed stage is said first.
- **CREDIT-PART-1:** no conflict in code. A credit frees no charge, so after a credit the old form still refuses; see `voidingWords` above.
- **THREE-IN-ONE-1:** the four `why` texts stand unchanged on BATCH-257: `three-in-one-long-rates.test.ts:18` and `:26`, `three-in-one-rates.test.ts:23` and `:50`. BOOKED-STAGES-1 has the same four. `owner-clicks-rental-designs.ts:86` stays.
- After the join run: `rate-rule-remade`, `rate-start-corrections`, `billing-binding-rollback`, `billing-plan-id-reused`, `early-out*`, `bill-at-cap*`, and the last three `rs1` controls.

## Not verified
PostgreSQL files (`rate-rule-remade` 9, `rate-start-corrections` 10), the controls on PostgreSQL, the clicked journeys, typecheck, production build and full CI: read, not run. `rate-prices.test.ts` could not start here (a font package is missing in my folder). My model leaves out grants, storage and customers with their own price list.
