Verdict: ACCEPT
c12649b26bd76caa963f00e351e92be5220d24a7

Round 2. Read: the four commits after 6eb7d0592, by reading only; nothing was run. The last one
(c12649b26) changes three lines of the record and no code.
Both blocking defects of round 1 are closed at the cause. No new blocking defect was found.

## Defect 1, a cost shown to a person who may not read that receipt: closed

- The page no longer takes the first book any action gives. The new read-only database function
  `inventory_value_costs` (0219) checks each stored movement against the action that posted it, with the
  existing `inventory_valued_route` (this person, this company, the active release). A cost this person
  may not read comes back as an id without a figure.
- `readableCostBook` then leaves out every stored cost of an item that has one withheld cost. That is
  needed: a slip's stored cost would give away the average of the arrivals.
- The round 1 scenario now gives: arrival at CAD 2.50, arrival read revoked, slip still readable, page
  shows the units as unvalued with no average.
- Built-in receipts and shipments are given to anyone who may read one valued action. This is right: the
  compiler puts the built-in cost reads on every valued action (`document-stock-dependencies.ts`,
  `costReads`). With no readable action the function answers nothing at all.
- An action not enabled for stock accounting no longer hides its cost. The person's own reads are still
  required, so this gives nobody a cost they may not read.
- Test: `document-stock-issue`, both priced receipt tests, revokes only the arrival's read and expects
  `['0.00', null, '5']`, and also the other way round. Without the fix the slip's read would show CAD 20.00.

## Defect 2, freight dropped under a sentence saying it was allocated: closed

- The figure stays the posted cost and the sentence follows the figure. It uses the same `stored` map the
  replay uses, so the two cannot disagree. All three cases are true: no charged receipt has a stored cost,
  all have one, or some have one.
- Tests: the unit test covers CAD 90.00, CAD 80.00 and the mixed CAD 165.00 with their sentences;
  `surface-data-binding` covers the page answer. Both fail on the old sentence.

## Migration 0219, line by line

- One new function; nothing is replaced. SECURITY DEFINER with a fixed search_path, STABLE, no write, no
  lock. Tenant and environment come from the trusted context, and the company filters every table.
- PUBLIC is revoked. EXECUTE goes only to `north_star_module_runtime`, which already runs
  `inventory_book_history`.
- The damage check is that of 0166, plus one stricter comparison (issue and return must also match the
  grant's action). Every posting writes the grant's own action, so healthy data is not affected.
- The function body in `db/schema.snapshot.json` is identical to the migration.

## Non-blocking notes

- Claim 4 of the record ("the value equals the ledger where receipts have a posted cost") is too wide. The
  book is read only when the company has at least one owner-built stock movement and the reader may read
  one valued action. Otherwise the page still shows CAD 90.00 with charges beside a ledger of CAD 80.00.
  Its sentence is then true, so nobody is misled about what is in the figure.
- An item with stored costs and a bill charge that cannot be allocated shows "Unstated", although the
  charge would not be in its figure. This is loud and errs on the safe side.
- The comment "by the same comparison as 0166" should mention the stricter line.
- `value-page-loses-owner-cost` was moved to the new line; by reading, it still removes the read and fails
  with the declared message. The record now says it was run again.

## Controls

- All eight `original` texts of this packet occur once, and the 48 controls in the repository that point at
  files this packet changed still match exactly once. No older packet's control was edited.
- The three new controls are genuine: `value-page-one-action-vouches` restores defect 1,
  `value-page-claims-bill-charges` restores defect 2, `value-page-beside-a-withheld-cost` removes the
  item rule. In the last one the value happens to be CAD 90.00 with and without the mutation; only the
  unvalued quantity (8 against 4) makes it red. Different figures would make it stronger.

## Join notes

- IMPORTANT: 0221 (unit stock custody) teaches `inventory_book_history` that a booked unit's own transfer
  carries a document grant and no legacy row. `inventory_value_costs` needs the same branch, or one such
  transfer makes the page treat the whole company's book as damaged and show every owner-built unit as
  unvalued. BATCH-252 has the branch (its 0225). The copy on `packet/BILL-TAKEN-1` (0223) does not, although
  that branch holds 0221. `packet/OWNER-COUNT-1` holds the original 0219. Keep the BATCH-252 text.
- 0219 is also `staff_settle_failed_go_live` and `open_item_plan_intercompany` elsewhere. Renumbering must
  also change the `file` of `value-page-one-action-vouches` and the record.
- `CLASSIFIED` (1503 here) must be counted again at the join; the shard 180 clash of round 1 still stands.

## Not verified

- No test, control, type check or CI run was made. The gate results are the record's claims.
- The record says the clicked journey's first round 1 run was red (a font file answered 502) and its second,
  run alone, was green. Three snapshot comparisons in `migrations` are red in the lane's sandbox, blamed on
  sort order. A green full CI run must settle both before merge.
