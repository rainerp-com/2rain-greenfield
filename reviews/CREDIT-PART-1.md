Verdict: REVISE
7b829dbc75907d282aaa5190d6424548cd4d5f71

Round 2. Read only: no test, control or migration was run. Read: the eight commits after 54e7ccbdd (no merges among them), the ruling in ROUND-254 lines 64-65, the record. The first review is kept as CREDIT-PART-1.r1.md. The counted part of round 1's defect is closed at the cause, in both orders. One part of the ruling is not done, and it is the ordinary case of a paid invoice.

## Blocking

**B1 (rest of round 1's B1). A typed credit that was paid back is not mentioned, so a paid invoice can be credited and refunded twice without a word.**
- Where: `packages/postgres-provider/src/open-item-capability-executor.ts:1575-1611`, `#unusedCredits`: it reads only credit notes in state `open`. A refund makes the credit note `settled` (a part refund: `partially_settled`), so it drops out. It is not in the counted list either, because a refund is not a use on the invoice.
- Scenario: invoice CAD 100 (lines 35 and 65), paid in full. The goods come back. A typed "Goodwill credit" of CAD 100 is issued. It cannot be used on the invoice, which owes 0, so it is paid back with the refund block: CAD 100 out. Later someone makes a line credit 35 + 65 on the same invoice. The database counts 0 earlier credits and allows it (right: nothing ties the first one). The Issue review names no earlier credit at all and says "The invoice owes nothing now, so the whole credit stays the customer's: refund it or use it on another invoice." Another CAD 100 goes out: 200 given back on an invoice of 100.
- Why it counts: the ruling says "A typed credit used on no invoice yet is named as a warning when it is the same customer's, never counted". A refunded one is used on no invoice. For an invoice paid in full a typed credit can never be used on it, so this warning is the only protection there is, and credits made before this block existed usually ended this way. The record lists the gap under "Decided here"; the ruling does not leave that choice to the lane.
- Fix expected (review words only: no new limit, no change to 0231): name every issued, not void typed credit note of the same customer and currency for the part that is on no invoice: its total less its live uses on invoices, whatever its state. Say "paid back" where it was paid back, for example: "This customer also has credit not used on any invoice: GC-1 (CAD 100.00, paid back)". To keep it short, leave out credits dated before the invoice and keep the limit of 20 names. Same read rights as now. Then remove the sentence under "Decided here" and correct claim 2.
- Tests, red first, in `credit-invoice-typed`: (a) paid invoice, typed credit refunded in full, line credit reviewed: it is named; (b) typed 100, 40 used on another invoice, 60 free: named with 60; (c) a voided one is not named. One control that puts the `open` filter back.

## Not blocking, one line each (do the first four with B1)
1. When the books have not started, `open_item_post_plan` returns before it adds `otherCredits` (0231, the `disposition` return). The limit still holds, but the review names no earlier credit, while claim 2 says it names each. Add the list there too, or say it in the record.
2. The gates name `tsc` but not the production build (`pnpm build`, `tsconfig.build.json`). Run it and write it down.
3. The record does not say that 0231 now adds one SECURITY DEFINER trigger function. It is right (pinned search path, execute revoked from PUBLIC and both runtime roles, reads only), but round 1 said there was none. The kernel page names it.
4. `surface-runtime.ts`, `submitHeldUse`: every `openItem.*` key now reads "The held money or the document changed", also `openItem.policyChanged` and `openItem.approvalRequired`, where it was the right to press that changed. Limit it to the keys of a changed record.
5. A typed credit used on an invoice at the same moment as a line credit is issued has no race test. By reading it is safe: both lock the invoice row before they count.
6. No page test reads statement, ageing or customer balance after a credit; only the ledger and the records are compared.

## Round 1, point by point
- **Used credits:** closed. All credits together are held to the invoice's total in the function that the review and the post share, and in a deferred trigger for a typed credit used afterwards. 100 then 100, 40 + 60, one cent more, both orders and "used between review and Confirm" are tested. Payments, deposits and money straight to the bank are not counted. A line credit counts whole on its own invoice, and on another invoice only for what is used there.
- **Released, voided, used again:** the count follows (released uses are archived, void credits are left out).
- **"Owes nothing now":** said only after the balance was read as zero; otherwise "could not be read", and the invoice is not lowered. Tested without the read right.
- **Stays billed:** said on the form, in the review and in the record. A credit frees no goods, rental days or hours; only voiding the invoice does.
- **Several accounts, retired account:** each has its own true sentence at the review. Invoice lines cannot be negative, so "exactly two accounts" refuses no ordinary invoice of these types.
- **Five missing cases and the split files:** present; sandbox times 101 to 186 s.
- **Tax, currency:** taxed invoice types are still refused in either order; other currencies are refused. No owner's choice was taken.
- **Rights:** no permission or grant was widened. The review asks what a person may read first, so it writes no false denied row, and an unreadable credit is said without details.

## Tests and controls
- Ten controls: each `original` occurs once, each named test exists and holds the declared words. The three new ones remove what they name. `credit-on-todays-account` and `held-use-all-or-none` moved with their assertions, same mutation.
- 174 older controls that point at files changed in this round still match exactly once. The assertions taken out of the two long files are in `-after` and `-refused`. I found nothing weakened.
- **Renamed functions:** 0231 calls the older bodies under new names, so all older callers (0093 to 0198, the bill functions, the receipt review) go through the wrapper and keep every clause; without `credits` they return the older result unchanged. The snapshot's function texts equal the migration's. The one other line that moved is the order of two functions of one name (`attest_booking_approval`), no change.
- The record-claim block equals the real diff; only the record changed after its head.

## Join notes
- **Order:** 0231 becomes the next free number. BATCH-255 ends at 0238, and its `0238_money_to_bank` replaces only `open_item_post_account_plan`, which lies below this wrapper: both survive in either order. SUPPLIER-CREDIT-1 (0240) wraps the same two functions under other names (`..._base_facts`, `..._base_plan`): they stack in either order. A later migration that REPLACES `open_item_post_facts` or `open_item_post_plan` instead of renaming removes the credit limit silently: compare the final bodies.
- **BATCH-255 (a3a0b8d19), conflicts that need meaning:** `open-item-capability-executor.ts` in the catch of `#reviewVisibleDraft`: keep both, the credit refusal first, then the cash account choice. `linked-document-draft.ts`: the same argument place is `credited` here and `straightToBank` there: two arguments, both passed in `draftSettlement`, both in `matchesLinkedDocument`; re-run both rebuild tests. `three-in-one-setup.ts`: keep `composeSteps` and `initialOf` and the batch's `extra` steps. Also the distribution and repair journeys. Lists only: ci.yml, package.json, run-matrix, reachability producers, CLASSIFIED.
- **Reader number:** 145 is taken in BATCH-255 (part return), which uses up to 149. SUPPLIER-CREDIT-1 and HOURS-TO-BILL-1 also use 145. Shards 208 to 213 clash as well.
- **SUPPLIER-CREDIT-1:** conflicts in `open-item.ts`, `open-item-schema.ts`, `posted-amounts.ts`, `document-posting-engines.ts`, `open-item-role.ts`, `ai-draft-kinds.ts`, `linked-document-draft.ts`, `component-registry.ts` and the executor: `credits` (customer) and `returned` (supplier) are two separate members, keep both.
- **BILL-TAKEN-1:** conflict in `plain-refusals.ts`. When Unit and quantity join, limit the credited quantity too.
- **HOURS-TO-BILL-1, BILLING-FOLLOWUPS-1:** only lists and journey files clash. Credited hours and days stay billed, the same rule on both sides. "Invoiced from this record" still shows the full amount after a credit: say so there.
- **RETURN-PART-2:** only lists clash. Its offered credit draft gets this review's words by itself; the returned goods are usually paid for, so B1's warning matters most there.

## Not verified
Nothing was run: tests, controls, migration replay, the production build, GitHub times. The build lane's figures are taken from its record.
