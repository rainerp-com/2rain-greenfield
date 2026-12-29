Verdict: REVISE
85e9af18d7ec0a2a0b83211f872a47597bde8984

Read by git only: the design, its brief, BOOKS-PLAN, `spread.ts`, `fixed-asset-depreciation.ts`, 0191, 0206, 0344, 0406. The amounts below were worked out apart from the design. The plan is sound and small. Four things to settle first; each is a few lines.

**RULE ZERO: kept.** Ways are rows, the button stands on any type, a group is an account, nothing in `workspace.ts`. Without a choice every screen and every cent stay.

## Musts
**1. "Half in the first year" must mean the company's financial year** (this answers the question to the reader). The first twelve months of the asset is not the rule accountants know by that name, and it gives a yearly figure nobody expects. 12,000.00 over 60 months, ready on 10 October, year ends in December:

| | first financial year | second |
|---|---|---|
| the design | 300.00 | 1,500.00 |
| half of a year's wear | 1,200.00 | 2,400.00 |

*Cure:* m = months from the month it is put in service to the end of that financial year (1 to 12). `calendar_for_civil_day` and `ledger_fiscal_start` (0106) know it. Keep m with the asset, so a later change of the calendar moves nothing. Those m months share half of what the way gives in its first twelve; from month m+1 the way starts again on what is left, over life less 6. The end is month m + life - 6. With m = 12 this is the design as it stands. An asset put in service in the last month of the year takes six months of wear in it: the review shows that. Test m = 1, 3 and 12, and a year that ends in June.

**2. Say which sum is compared with which, and how half is rounded.** The equal way of the register is not the one in `spread.ts`: 1,000.00 over 36 months is 35 x 27.78 and 27.70 in 0191, but starts 27.77, 27.78 in `spread.ts`. "SQL against `spread.ts`" fails there, or tempts somebody to change the old sum. Half stands in no TypeScript at all.
*Cure:* equal way against `fixed-asset-depreciation.ts`, falling against `spreadDecliningBalance`. Half is written once in TypeScript over any way, and in SQL: total through month j of the first m = floor(Y x j / (2 x m)), Y being the way's first twelve months. Then the first year is exactly half, and only the way itself is asked again for the rest.

**3. The length has to come from one place too, not only the amount.** With half the wear runs longer than `life_months`, and that column is asked directly in: the preview, the posting (`fullyDepreciated`, `totalMismatch`) and the disposal of 0191; the review of a disposal (0344); "fully depreciated" in the register (0206); back into stock (`wearDue`, 0406). One forgotten: 1,200.00 over 24 stops at month 24 with 300.00 never worn, or an asset in its last months cannot be sold.
*Cure:* one function `fixed_asset_last_month(asset)`, those six places named in the record, and a test that books, sells and puts back into stock after month `life_months`.

**4. "Undo: choose the way of before" is no undo.** The falling way starts a new year at the change. 10,000.00 at 30 %, 18 months booked: the next month is 175.00. Changed to equal and straight back, it is 148.75.
*Cure:* while no month is booked under a change, it can be taken back: one more row that says so, and the schedule before it holds again to the cent. Later, choosing again is a new change, and is called that.

## Shoulds
- The sum takes terms (cost, value left over, life, way, rate, m, month), and the asset's function calls it. "Becomes own equipment", the example of 1,000.00 and the "then" column ask before an asset or a change exists.
- Work the falling way out in `numeric` with whole division: cost x rate x month does not fit `bigint` for very large amounts.
- The function of a way: a checked reference to an internal function, written by migrations only.
- The digest of "Becomes own equipment" holds the way, rate and m, so a choice made in between is refused there. "Put asset in service" says in its answer which way the asset took.
- Tell the owner in the list on top: no new right, but whoever has `assets_configure` can now also change the coming wear of an asset in use. Say where the button is closed in the real sign-in, and test it.
- State the order of locks: asset row, then books row, as the run and 0406 do.

## Two examples by hand
**Falling 30 %, 10,000.00, 1,000.00 left over, 60 months.** Years: 12 x 250.00, 12 x 175.00, 12 x 122.50. Month 37: falling gives 85.75, equal months 2,430.00 / 24 = 101.25, so it changes: 24 x 101.25. Total 9,000.00, last month like the one before. No jump.
**The same with half, ready on 10 October, year ends in December (must 1).** 3 x 500.00 = 1,500.00; then on 8,500.00: 12 x 212.50; 12 x 148.75; then 104.12 against 3,165.00 / 30 = 105.50, so 30 x 105.50. Total 9,000.00 in 57 months. As designed: 12 x 125.00, the same after that, 66 months; the first financial year holds 375.00 and not 1,500.00.

## What was asked
- **Purchase in the middle of a month:** the whole month counts, the month of a sale none, as today. Right.
- **An asset in use:** from the first month not booked, on what is left, to the same end. Booked months stay. The first example after 12 months, changed to equal: 6,000.00 / 48 = 125.00. Sold in month 20 for 6,500.00: worn 3,875.00, books 6,125.00, gain 375.00. Right. "The last change said counts from its month on" also holds when months are turned back.
- **Refused within the half year:** fine; with must 1 that is until the financial year ends.
- **Withdrawing, selling, back into stock:** all add up the booked months, so the way does not matter to them; only the length does (must 3).
- **Two people:** right. The digest is worked out again under the row lock that posting takes. A run left half done with an old amount is refused, and a new run of that month clears it, so the month can close.
- **Migration:** posted wear is not touched, old rows get no rate and no half and keep 0191's sum. Prove it with assets set up before the migration, every month to the end.
- **Who may choose:** `assets_configure`, in that company. Right.
- **Too big?** No. If it has to be cut: first the ways, the choice for an account and own equipment; then the change of an asset in use, with its undo. Wear by use, another life and the tax table can wait, as it says.
