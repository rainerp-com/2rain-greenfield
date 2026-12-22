Verdict: REVISE
b29cb25c3e819458a035bc89e8f1eb7f6226f6af

Read: the four commits of 61146fa4a..b29cb25c3, plus the existing price engine, publication SQL and Generate code they call. Reading only; nothing was run except a small hand-written model of the selection rule.

## Blocking (1)

### B1. A price or list with a last day silently ends the customer's earlier one for good, and nothing says so
Where: the "last day (optional)" boxes in `ratePricePanel`, `customerPriceReview` in `apps/web/src/surface-runtime.ts`, and `whyWords`, `after()` and `rows` in `packages/postgres-provider/src/rate-prices.ts`. The engine rule is in `packages/domain/src/billing/terms.ts` (`headsAt`, `selectTable`): "An ended successor never revives an older override."

This packet puts an end day within reach of a click. The engine rule is old, and it is the opposite of what a person expects of a temporary price.

Scenario, daily rule:
1. Everyone pays CAD 45.00 from 2026-01-01. Harbour has its own price of CAD 40.00 from 2026-01-01, no end.
2. A person enters a February offer for Harbour: CAD 30.00, from 2026-02-01, last day 2026-02-28.
3. The confirmation says only what applies on the FIRST day: "For a period that starts on 2026-02-01, this customer is charged CAD 30.00 per day, because a price of their own comes before ...".
4. A Harbour record whose period starts on 2026-03-01 is charged CAD 45.00 per day, not CAD 40.00. Over 31 days that is CAD 155.00 too much against the price agreed. Prices are append-only, so the CAD 40.00 has to be noticed and entered again.

The page then misleads too. Its table still lists "This customer, 2026-01-01, (no last day), CAD 40.00 per day", and in March the sentence above it says "they have no price of their own".

Same cause, other shapes:
- A list given with no end, then given again with a last day: after that day the customer has lost the list, not gone back to it.
- A list price with a last day entered over an open one: every customer on the list falls to the next price after that day.
- A price entered from an EARLIER day than one already published: the confirmation says "Last day: No end", but the later price takes over on its own day. With CAD 40.00 published from 2026-03-01, a new CAD 30.00 from 2026-01-01 stops on 2026-02-28.
- `after()` treats an older open price as still in force when an ended one has replaced it. It then says a list new to the customer has no price, which claim 5 says never happens.

The brief asks that which price applies, and why, is said before a person confirms. Here the half that costs money is left out.

Fix expected (words only; do not change the engine's rule, that would be a ruling):
- After the first-day sentence, say what applies next when the stored proposal has a last day, or when a later price or list entry already takes over. Use the same `selectTable` at that instant: "From 2026-03-01 this customer is charged CAD 45.00 per day, because ...; the earlier CAD 40.00 does not come back."
- For a list price, say it for the customers who hold the list, also when this record's customer does not.
- In the table, show the day an entry was really replaced, instead of an empty last day.

Test that would catch it: own 40 open, own 30 for February, everyone 45. The review must name 2026-03-01 and CAD 45.00, the March sentence and table must agree with it, and Generate on a March record must charge that amount. Repeat for a list given again with a last day. Today no PostgreSQL test publishes any price or list with a last day; the only use of one there is a refusal.

## Non-blocking
- N1. Retry: `surface-composition.ts` compares the figures only before the FIRST confirmation. If that try fails without committing and the price then changes, "Retry same request" charges the new price unseen. Claim 6 ("a retry ... is replayed") holds only when the first try committed. Compare again when no receipt exists, or list it beside the race already listed.
- N2. A person who may publish but not edit still gets the bare Override and Assign commands. The page now says "for one customer" where the raw text had the customer's ID. If the record's customer was changed after the proposal was stored, they publish for the earlier customer without being told. Name the customer in the words, or say it is not this record's customer.
- N3. The sentence and the list priority are fixed at the review. If another list is given before the confirmation, the older page still confirms and "the list given last comes first" is then untrue. Equal standing refuses loudly; a lower one does not.
- N4. List names are now stored in capitals. A list entered earlier as JSON text in small letters ("gold") is a different list from the form's "GOLD".
- N5. "This record names no customer yet" is also shown when the person may not read the prices or the customer.
- N6. A list price can only be entered from a record that names a customer, though it does not concern that customer. The record lists this only for customer prices.
- N7. The claim that a price stored for another customer is refused (`row.customerId !== own.customerId`) has no test and no control. The no-permission test checks prices and lists, not that the record's revision stayed the same.
- N8. The record still holds CONTROLS_RESULT, GATES_RESULT and NOT_VERIFIED as placeholders under a status that says gates are green. They must be filled before the join.
- N9. Not building a price for one record is right: ADR-0083 line 48 fixes the order, and a new rank is the owner's to rule.

## Checked and found sound
- The customer is never posted; it is read as the quote reads it. The amount, unit, days and list shown come from the stored text. The grant binds the action, the record and its exact revision, and the publisher and the database check the stored text again.
- Posting another `priceKind` with a grant fails: the action differs, or it is the same action on the same stored text.
- Prices are read through `billing_quote_terms` under the person's own grants, per company and per customer. No migration, grant, permission or AI exception was added.
- Issued charges keep their price through the engine's pins.
- The changed-price check compares everything the preview shows, voids the earlier review, and two presses at once do not charge twice.
- No industry word is in the runtime code added.

## Controls
All six new controls remove the protection they name, and each `original` occurs once. The three re-pointed RENTAL-FORMS-1 controls keep the same mutation. Not genuine: none. `pf2-price-without-permission` and `rf1-price-without-permission` are now the same mutation, killed by different test files. Missing: one for B1.

## Join notes
- RENTAL-FORMS-1 has moved on to 4f929bf17, which this branch does not have. Conflicts: `surface-runtime.ts`, `rate-prices.ts` and `RENTAL-FORMS-1.expected-red.json`.
- MONEY in that merge: 4f929bf17 changes `slotWords` to `planPriceWords` ("per unit", "with the rule's other terms"). This branch moved `slotWords` to `rate-price-words.ts`, which has no textual conflict and still uses the old words. Port the change there, or a price multiplied by quantity is confirmed as a plain "per day". Keep that commit's company check at the top of `submitRatePrice`, for all four kinds.
- That commit also changes the charge preview's columns. The comparison here is of the whole preview, so it carries over.
- Shard 187 is taken by `linked-step.test.ts` on BATCH-252 and by `booking-times.test.ts` on BOOKING-TIMES-1. `ci.yml`, `package.json` and `run-matrix.sh` conflict; renumber and regenerate.

## Not verified
- No test, control, typecheck or browser run was made. The numbers in B1 come from reading the code and the hand-written model of it.
- Whether the bare Generate command can be reached without the reviewed Task (older code, not this diff).
- The size of the test database during the new PostgreSQL file.

