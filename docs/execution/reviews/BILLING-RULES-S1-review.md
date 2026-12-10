VERDICT: FIX (3 numbered production items, all small; no wrong-cents defect found)

Packet BILLING-RULES-S1, read at tip bc97b33f0 against merge-base 690af6c3a (X5-DOCGEN-2).
Static read only: nothing was run (no pnpm, no PostgreSQL); CI was not waited for.
Every claim below is from the source; items marked "not verified" say what I could not confirm.

PRODUCTION ITEMS

1. A6 writers list is not true for every writer, and prints a sentence naming nobody.
   packages/canonical-model/src/billing-rule-set.ts:453-471, packages/customization/src/render.ts:2347.
   The list counts only active createRecordEffect / updateRecordEffect operations on the type. A capability
   operation (registeredCapabilityEffect, schemas.ts:2877-2897) is not counted. X5's own Raise button is one: it
   creates a record of a company-owned type you built, copying header values "field to field of the same kind"
   (authoring-rules.ts:108), under the button's own permission, which the create permission does not give
   (render.ts:2311-2313).
   Scenario: a Raise button "New work order from quote" copies a yes/no into Warranty and is held by "Technician".
   The approval screen for "Warranty - no charge" lists Office and Owner. A technician raises the work order with
   Warranty ticked; Hose 85.00 + Labour 135.00 bills 0.00.
   When the computed list is empty the screen prints "... is written by: every role that can edit it."
   Section 6 calls this screen "the control" until per-field write grants exist.
   Not verified: I read the Raise rule text and the schema, not the Raise copy binder's field-kind table.

2. 0140 CHECK does not enforce what its comment says: a missing key passes.
   db/migrations/0140_open_item_supplied_adjustments.sql:10-15.
   Every term on a missing key evaluates to NULL, and a CHECK passes on NULL. `{}` passes; so does
   `{"grossCents":"100","netCents":"50"}` with no steps, and `{"steps":[]}` with no amounts.
   Scenario: a later supplier (slice 2 or 3) writes adjustments without netCents; the row is accepted and, being in
   the immutability comparison, can never be corrected. Evidence only, so no cents move, but the migration is
   forward-only once merged. Fix: require the keys (`adjustments ?& array['grossCents','netCents','steps']`).
   Same file :59: a non-object `adjustments` is silently stored as NULL rather than refused.

3. A1 does not release a 0.00 invoice issued before books start.
   db/migrations/0103_ledger_stock_gates.sql:241 records `booksNotStarted` ahead of `zeroTotal`;
   db/migrations/0102_ledger_cost_objects.sql:544-546 raises `openItemPost.voidBeforeBooks` unless the issue's
   disposition was `zeroTotal`. The executor change (executor:1825-1829) lets the void through to that raise.
   Scenario: warranty job, Hose 85.00 + Labour 135.00, billed 0.00 and issued while the company has no books start
   (Settled, booksNotStarted). Books start. Warranty is denied; Void raises voidBeforeBooks; Bill says nothing new;
   the 220.00 stays consumed, which is the case A1 exists to remove. The raise rolls the whole void back, release of
   the supplied rows included. While books are still not started the void works (0102:542).
   `voidBeforeBooks` is an existing, tested rule (test/postgres/open-item-posting.test.ts); this is its interaction
   with A1, not a reopened choice. Not run; read from the SQL. Narrow (pre-books issue only): if the orchestrator
   rules it out of slice 1, record it as a stop in the packet rather than leave claim 6 unqualified.

WHAT I FOUND CORRECT (so it is not reopened)

- Arithmetic (billing-rule-stage.ts:97-99, 218-247): exact bigint numerator/denominator, one half-up round of
  gross x prod(1 - p/100); each step is the difference of running rounds, so steps sum to gross - net exactly and no
  step is negative. 10.00 at 15%x3 = 6.14; 100% = 0.00; no cents overflow (bigint; CHECK allows 18 digits).
- Negative, over-100 and >4-place percents refuse the press; blank percent does not apply; 0 records no step.
- Three-valued conditions: blank or 'false' never matches (stage:115-127); blank choice is never in scope (:133-134).
- Rule order is kept: normalize.ts:567-569 sorts the sets by type and never the rules inside one, so the first
  matching no-charge rule (zeroLine or omit) is the authored first.
- A line whose own amount is 0 is still skipped before the stage (docgen-bill.ts:589-596); a rule-zeroed line is
  drafted at 0.00 and consumed (:676-719); omit drafts nothing and consumes nothing.
- Issue and posting never read adjustments: in packages/ and db/ the column is written at 0140:48-60 from
  docgen-bill.ts:847 and typed at executor:2337; no SQL selects it. Issue posts the stored nets; no discount leg.
- Header fence: every header operand is read through the same `fence:` cell that is fenced (docgen-bill.ts:330, 668),
  so a read header field cannot be off the fence. Customer cells are fenced on the customer record (:484-491).
- Lock order: customer FOR SHARE is the last row lock (:797-807), at the revision read. The counterparty lock in the
  open-item executor is an advisory lock (executor:898-902), so there is no row-lock cycle with it.
- Digest: absent without rules (document-generation.ts:727-728); issued rows `continue` before the stale test
  (docgen-bill.ts:513-521).
- A1 guard (executor:1825-1829): only settled AND total = 0 passes; applied figure and ledger sum must both be 0
  (:1835-1845). A void racing an apply serialises on apply's advisory and row locks, and apply refuses a settled
  target (`openItem.targetNotOpen`, :1660) and a non-positive amount (:1666).
- Migration 0140 is additive; the two functions are 0139's bodies plus the one column; CREATE OR REPLACE keeps grants.
- Authoring: the member is registered in patch.ts:764 and upgrade-diagnostics.ts:12 beside declareDocumentGeneration;
  it mints no operation and no grant.
- The 7 expected-red controls: each replacement changes a TypeScript expression only; none removes a predicate that
  carries a bound parameter, so none can go red through 42P18. Each declared kill message matches the assertion its
  mutation breaks (read, not run).

CONTROL AND TEST GAPS

4. Half-up is not pinned. Every tested value is exact or rounds down (6.14125); floor or half-even passes
   test/unit/billing-rules.test.ts. Add 10.05 at 50% = 5.03 (and 0.05 at 10% = 0.05, step 0).
5. Claim 6 second half has no test: "any other settled item still refuses notOpen". The design's own case
   ("paid 231.00: void refuses notOpen", C15) is absent from test/postgres/billing-rules-bill.test.ts. Removing
   `total === 0n` (executor:1827) turns nothing red; the applied check would still refuse, but as `openItem.applied`.
6. The customer FOR SHARE recheck (docgen-bill.ts:799-807) has no control: deleting it passes every test. The C4
   control only removes the fence cells. A control that drops `revision=$4` must also drop the bound parameter, or it
   goes red with 42P18, the wrong reason.
7. C17 asserts only `roles.length > 0` (billing-rules.test.ts:505-506). A filter that lists every role, or drops a
   real writer, stays green. Assert the exact role names, including one role that must NOT appear.
8. The press's `billingRules.fenceOverflow` refusal (docgen-bill.ts:246-252) is never exercised; the design names
   "13 cells: press refuses, nothing drafted" (C16). The "either apply" half of C16 edits the JSON and calls
   documentGenerationProblems directly rather than applying a declareDocumentGeneration member.
9. No test for: omit through the press, a rule-zeroed line beside a charged line on one invoice, 100% from a field,
   a blank customer Discount (cell fenced as null), an archived customer, or a header percent field.
10. C5 changes only a rule's label; no case edits a percent literal through a shipped change.
11. Neither schema snapshot carries `adjustments` or 0139's `header_fence` (db/schema.snapshot.json and
    test/postgres/fresh-tenant-full-replay-schema.snapshot.json: 0 matches). Inherited from X5 and regenerated by the
    evidence workflow, but the record does not list it under Gates.
12. test/architecture/test-reachability.test.ts:617 reserves shards 79-88 (ten numbers) in one line to reach 89.
    Each reserved number exempts a missing shard from the gap check; confirm those ten are really allocated.
13. A rule set is re-checked only by the compiler when another member changes under it (Bill button's customer link
    changed, a read field retired, a choice option removed). The button's own apply runs only billFenceProblem
    (document-generation.ts:706). It fails closed at compile, but claim 1's "one binder for apply and compiler" holds
    for the rule member only.

PERMISSIONS AND SCOPE (no item, stated for the record)

- Declaring rules mints no operation or grant; it rides Customize draft / approve / activate. Unchanged authority.
- Customer read: docgen-bill.ts:426-435 and executor fencedEntity (:196-203, 1558-1570) read by tenant, environment
  and record ID with no company predicate. Correct for a tenant-wide customer (the design's case, and the test's).
  The rule set's customer link must be the Bill button's own counterparty link (billing-rule-set.ts:218-219), so the
  record read is always the one the invoice is drafted to.
  Not verified: that a company-owned customer type cannot be linked from another company's record. If it can, add
  the company predicate when `customerEntity.legalEntity` exists.
- A presser who cannot read the customer's Discount field learns it from the net. Design section 6 accepts this.

FORM / DRAFTER PARITY

- Neither exists. The design's slice-1 row lists "screen panel; drafter"; the record moves both to Owed and the
  drafter to slice 2 (DRAFTER_EXCEPTIONS). apps/web/src/customize-screen.ts gains only a label (:1899). So there is
  nothing to compare; the member is reachable only as change JSON. This is a scope cut against the design's slice
  table and needs the orchestrator's acceptance, not a code fix.
- ai-draft-kinds.ts:468-473 says the member lands "by hand (screen form and JSON)". There is no screen form.
- Design section 6 says the press confirmation digest gains the per-line steps. Bill has no preview in X5 and none
  is added here; the slice-1 row does not list it. Not counted as a defect.

WORDING

- Claim 4 "a rule edit re-drafts drafts": only on the next Bill press. The digest is never compared at issue (0139
  header, N3), so a draft made before a rule edit still issues at the old rule until Bill is pressed again. By
  design; say "on the next press".
- Record: base `5a07d238` and head `42c273b5` are stale. Merge-base is 690af6c3a, tip bc97b33f0, and X5-DOCGEN-2 has
  moved to 089708311 (one commit the packet does not contain).
- `billingRules.percentBlank` is the code for an out-of-range or malformed percent, not a blank one (a blank is not
  refused at all).
- billing-rule-stage.ts:169-179 reads every percent rule's rate before any condition or scope is tested, so a bad
  percent in a field refuses the press even when that rule would not apply to any line. Fail-closed; say so.
- An all-omit press ends "Nothing new to bill on X" (docgen-bill.ts:737-744) and drops its "not shown" notes;
  claim 3 says the press names each effect.
- 0140 header comment says the CHECK holds `netCents >= 0, grossCents >= 0`; true only when the keys are present
  (item 2).
- Record claim 4 says the customer is "held FOR SHARE last". writeSuppliedDraft also takes a FOR SHARE on the
  invoice row (executor:2238-2241) before it; harmless, but "last row lock" is the accurate phrase.

## Orchestrator ruling (2026-12-10T12:57Z)

FIX all (FULL, money):
1. The A6 writers list misses the Raise capability operations: add them, and test that each is covered.
2. The CHECK in the billing-rules migration lets missing keys through (CHECK passes on NULL): require the keys explicitly; PostgreSQL test that a direct insert without them is refused.
3. The pre-books 0.00 void: widen it to any document whose total is 0.
4. Close every test gap the review names, or record honestly why not.
Merge the confirmed X5-DOCGEN-2 tip (origin/packet/X5-DOCGEN-2, confirm read = MERGE) before the fix round. Keep this branch's migration numbers contiguous after X5's; final numbers are assigned at integration (planned: X5 0141, BILLING 0143).
