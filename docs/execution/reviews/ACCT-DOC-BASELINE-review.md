VERDICT: FIX

I could not execute anything: `node` test runs were denied in this session, so every finding below comes from reading the code, and the "stays green" examples are traced by hand, not observed.

1. **`docs/execution/packets/ACCT-DOC-BASELINE.md:61` — "Change any figure … and both go red naming it" is false.**
   - Example A: change `dueAfterDays` 30 → 31 at `test/helpers/acct-doc-baseline.ts:112`. The unit test never reads it, so it stays green.
   - Example B: change `SUCCESSOR_TARGET.dimes.tax` `'0.02'` → `'0.01'` at `acct-doc-baseline.ts:284`. `test/unit/acct-doc-baseline.test.ts:193` only asserts it is not `0.03`, and the PostgreSQL test does not import `SUCCESSOR_TARGET`, so both stay green.
   - The unit test also never reads `matchAfterBill`, `toInvoiceAfter`, `receiptUnitCost`, `LEGACY_TAX_CODE`, the credit `status` or the refusal codes.
   - Fix: correct the sentence to say which test pins which figures, and close the holes in findings 2 and 6.

2. **`test/unit/acct-doc-baseline.test.ts:164-199` — the successor figures are checked only by sums, so offsetting errors pass.**
   - Example: set `gst: '10.40'`, `pst: '14.80'` at `acct-doc-baseline.ts:273-274`. Line 166 still sums to 25.20 and the test is green, while the journal still says 10.50 / 14.70.
   - The same holds for the credit split (19.00 / 2.00 / 1.40), `recoverableGst` / `nonRecoverablePst`, and journal legs 6000 / 1300; no journal leg is tied to its component.
   - The current values do match the X35 note at d93e125cc (lines 74-80); nothing keeps them matching.
   - Fix: derive each figure with `taxOn`:
     - sale GST = 5% of 210.00, PST = 7% of 210.00;
     - credit GST and PST = 5% and 7% of 20.00;
     - dimes tax = 5% of 0.30, asserted equal to `0.02`;
     - bill GST = 5% of 120.00, PST = 7% of 120.00;
     - `journal['2100'] = -gst`, `['2110'] = -pst`, `['4000'] = -subtotal`, `['1300'] = recoverableGst`, `['6000'] = 120.00 + nonRecoverablePst`.

3. **No replayable expected-red control; `test/evidence/ACCT-DOC-BASELINE.expected-red.json` does not exist.**
   - The only control is one hand-run, reverted mutation of a fixture value (record line 46). It shows the PostgreSQL test reads `landed[1]` and nothing else.
   - Sibling ACCT-DOC-COVERAGE commits its manifest.
   - Fix: commit a manifest with at least these production mutations:
     - `packages/postgres-provider/src/commercial-amounts.ts:41` `>=` → `>` (half-down): dimes tax must red at 0.00.
     - `settlement-capability-executor.ts:1069-1072`: drop the charges' `taxCents` from the tax sum; bill tax must red at 12.00 and total at 132.00.
     - `settlement-capability-executor.ts:1307` `amount > balance` → `amount > balance + 1n`: the 112.81 and 84.41 refusals must red.
     - `settlement-capability-executor.ts:1085` `stated !== total` → `false`: the 134.39 refusal must red.
     - A control for the zero-rows check at `test/postgres/acct-doc-baseline.test.ts:727`, for example inserting one `platform.ledger_entries` row mid-journey.

4. **`ACCT-DOC-BASELINE.md:9-11` — "every figure the settlement executor produces today for X35's two journeys" overstates what is pinned.**
   - Invoice margin and cost of goods are missing. The legacy read exists (`packages/domain/src/inventory/valuation.ts:266`, `:319-330`, `metric.product_margin` on the invoice and order). X35:48 requires "invoice margin" to survive the switch, and the design note (S1, line 250-252) re-binds margin.
   - Example: a successor that reports margin on tax-inclusive revenue passes the whole comparison.
   - Void is missing: the PostgreSQL test has no void step. X35:80 and :103 include "void a separate unsettled bill and inspect valuation" in the payables journey.
   - Example: a successor void that leaves the freight allocation in landed value has no predecessor figure to disagree with.
   - Fix: pin `product_margin` / `cost_of_goods` for the 235.20 invoice and its order. Add a second unpaid bill, void it, and pin state, balance, to-bill quantity and landed value. Otherwise narrow claim 1 and file both gaps against ACCT-DOC-RECEIVABLES / PAYABLES.

5. **`test/unit/acct-doc-baseline.test.ts:150-158` — the landed-value check proves nothing about remainder placement.**
   - It compares the fixture with a formula written in the test (truncating BigInt division), not with `inventory-landed-cost.ts`. An 80/20 split of 20.00 has no remainder.
   - Example: an allocator that drops the odd cent (20.00 over three equal portions giving 6.66 / 6.66 / 6.66) passes both tests.
   - Fix: add a three-portion receipt with a remainder to the PostgreSQL journey and pin where the cent lands per ADR-0067. Otherwise state in the record that remainder placement is not baselined, and delete the re-derivation.

6. **`test/helpers/acct-doc-baseline.ts:214` — "supplier total one cent off" is pinned by neither test.**
   - Example: change `stated` to `'100.00'`. The unit test (`:141`) checks only `supplierTotal == total`, and the engine refuses any mismatch, so both stay green.
   - Fix: assert `cents(supplierTotal) - cents(refusedSupplierTotal.stated) == 1n`, as `:142-148` does for the payment.

7. **`test/helpers/acct-doc-baseline.ts:48-58` with record line 16 and 34-35 — "no ledger, open-item or document-tax row" is checked on nine of the tables that exist.**
   - Not counted: `document_tax_withdrawals`, `open_item_number_counters`, `open_item_supplied_lines`, `open_item_approval_grants`, `ledger_entry_counters`.
   - Example: a writer that bumps `open_item_number_counters` for an INV- number goes unseen.
   - Fix: add them, or reword the claim to name the nine.

8. **Gates (`ACCT-DOC-BASELINE.md:4`, `:49-56`).**
   - Full CI was not dispatched, the tier is pending and there is no PR run URL. Under AGENTS §5 the packet is not queue-eligible; the record says so itself.
   - The "15 pre-existing unit failures" and the timing red are asserted, not evidenced; I could not rerun them.
   - Fix: attach the run URL and the base-run comparison before queueing.

9. **Nits.**
   - Record line 19 says "four kinds of change"; the helper lists six (`:303-310`) and the unit test (`:200`) requires four. Require all six.
   - `test/postgres/acct-doc-baseline.test.ts:72`: `input('100')` returns `'1'`. No current input triggers it; anchor the regex on a decimal point.

For the owner:
The pinned numbers themselves are right and match the engine and the X35 note, but the record promises more protection than the tests give: several figures can be changed without any test failing, and there is no repeatable proof that a broken engine would be caught.
Before the Sales and Purchasing switch-overs rely on this baseline, it needs the missing margin and void figures, tighter checks on the successor numbers, and a committed set of deliberate-break tests.

## Orchestrator ruling (2026-12-11)
FIX: every numbered finding is adopted; a fix lane runs on this branch. The reviewer could not execute tests, so the fix lane must run the new controls and record that each one reds.
