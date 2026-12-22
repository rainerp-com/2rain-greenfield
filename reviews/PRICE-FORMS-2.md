Verdict: ACCEPT
ba2fd8cfa3839307586ded08ce5fd30183f5933c

Round 2. Read: the commits after b29cb25c3 (both sessions' lines and their merges), the merge of packet/RENTAL-FORMS-1 06c438549, and the engine, publication SQL and Task code they touch. Reading only; nothing was run.

## Blocking
None.

## B1 of round 1 (a price with a last day ends the earlier one for good, unsaid): closed at the cause
- The confirmation now goes through every later day on which a price or list starts or ends and asks the billing engine's own `selectTable` what applies then (`changesAfter` in `rate-prices.ts`). For own 40 open, own 30 for February, everyone 45 it says: from 2026-03-01 CAD 45.00 per day, why, and "The earlier CAD 40.00 per day does not come back."
- All five shapes named in round 1 are covered: an own price, a list given again with a last day, a list price with one (also said for customers who hold the list when this record's customer does not), a price entered before an already published later one (customer and everyone), and a new list after an ended price.
- The page's sentence uses the same code, and the table gives the day an entry was really replaced ("2026-01-31, then replaced") instead of an empty last day.
- The engine's rule is unchanged: `instant`, `headsAt` and `selectTable` moved to `canonical-model/src/billing-selection.ts` word for word, and the engine imports them from there. No second copy exists.
- The new PostgreSQL test reads the review, the page and the table, then generates and confirms a March record and finds 9000 cents in the ledger. Without the fix its first assertion fails; `pf2-after-last-day-hidden` removes exactly that call.

## The other notes of round 1
- N1 closed. A retry works the figures out again. A first try that committed is found by its own request key under the same person and action, and is replayed. A retry that cannot be looked into stays a retry. The new request keys after a new review cannot charge twice: the coverage rows still refuse a period already drafted.
- N2 closed in words ("this record's customer" or "another customer, not this record's customer"); see note 2 below for the rest.
- N3 closed. A confirmation whose words or list standing no longer hold is refused with nothing published. A second press of one already published is replayed.
- N5, N7, N8 closed. N4, N6 and N9 are listed in the record.
- RENTAL-FORMS-1's newest tip is merged. "per unit" and "with the rule's other terms" are in `rate-price-words.ts`, and the company check runs before all four kinds, at the review and at the confirmation. Its files outside this packet's topic are identical to its tip.

## Non-blocking
1. The later sentences say "From 2026-03-01 this customer is charged CAD 45.00 per day". The engine picks a price when a pricing period opens, by default each month from the start of the time billed. A record opened on 2026-02-15 stays at CAD 30.00 until 2026-03-15, 14 days longer than that sentence reads. The first sentence says "For a period that starts on", and the Prices page explains the rule, but the confirmation does not. Say "For a period that starts on or after 2026-03-01 ..." in `changesAfter` and `basePriceReview`.
2. A person who may publish but not edit still uses the bare Override or Assign command. It shows the amount, for whom and the last day, but not what follows that day. The person who entered it saw the full review. List it as a gap, or show the same sentence there.
3. The price for everyone is not compared again at its confirmation, unlike the other three kinds. If a later price for everyone is published in between, "then takes over" is missing on the page confirmed.
4. For a list new to the customer the review says its price "comes before the price for everyone". It also comes before the lists given earlier; the sentence that follows shows it only when the list has a last day.
5. The takeover sentence for the price for everyone, and the sentence for a list given again, are tested but have no control of their own. The three controls on the shared parts are enough for this packet.
6. The database read stops at 129 lists and 257 prices for one rule. The page does not say so when it is cut there, so its reason could then be untrue. This is older code and far from any present use.

## Controls
The eight new controls each remove the protection they name, and each `original` occurs once in the tip. The re-pointed `pf2-price-of-another-customer`, `pf2-reason-is-the-price`, `rf1-price-cents-shown` and `rf1-price-without-permission` keep their mutation. Not genuine: none. No existing test, limit or control was weakened. No migration, grant, permission or AI exception was added, and no industry word is in the runtime code added.

## Join notes
- A trial merge with packet/BATCH-252 conflicts in four files only: `ci.yml`, `package.json`, `run-matrix.sh` and `packages/runtime/src/semantic-operation-gateway.ts`.
- In the gateway keep BOTH sides: `previewUnitStock` from BATCH-252, and `previewTaskStep` answering `TaskStepPreview | null` from here. Without `| null` a committed try cannot be told from one that did nothing. `serving-gateways.ts` passes the new `retryOf` through as it is.
- PostgreSQL shard 187 is taken on BATCH-252 and BATCH-253: renumber and regenerate.
- `terms.ts` and `calendar.ts` are unchanged on BATCH-251L, 252 and 253, so moving the selection rule has nothing to lose there. A lane that edits `selectTable` later must edit `billing-selection.ts`.
- `engines.manifest.json` gains one line and is a Critical path; keep it.

## Not verified
- No test, control, typecheck or browser run was made. The lane's counts are its own claims. By its record, some files last ran on commits just before the tip (`rate-price-form` and `owner-clicks-rental` on 8b503e015, the three billing binding files on 394aa3baf); full CI must cover them.
- Two Retry presses at the same instant: read only. The request key and the coverage rows make a second charge impossible, but the page the second press gets was not worked out.
- The size of the test database during `customer-price-form.test.ts`.
