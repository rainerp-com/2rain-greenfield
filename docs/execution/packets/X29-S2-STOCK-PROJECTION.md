# X29-S2-STOCK-PROJECTION — current stock shortages

CI tier: pending full
Fixed N1 at executable tip `41f80933814a35a34d56fe396f819cbd7027a06f`. The targeted check found lost demand after F4. This fix adds no migration or reader rung. The packet uses query reader 10. Both stock projection test files and all ten controls passed. [PostgreSQL and unit tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46312284279) · [Expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46312284322)
A bicycle assembler, a repair shop and a printer can use the same declared list to net stock, holds, supply and open demand by item and location, with readable line detail. V1 deliberately refuses hold-owning demand until it can net each line’s own holds. Sources must be unfiltered and quantities in base units. Partial completion can overstate open demand. Before the first tenant, verify grants and read costs at representative scale and obtain the full-suite language reachability receipt.
Test it yourself in the linked PostgreSQL case. Archive the item with a single open line for 15 BOX. Its row keeps that line and withholds the totals. The unrelated item still shows 8 short. Archive that item's location and its demand remains 8, with supply and shortage withheld.

- Checklist: pass 1. Source and company grants share one snapshot. Archived, foreign and unknown company refusals match.
- 2. Present declarations set the floor. Omission preserves the retained release bytes.
- 3. The need date is a civil date. No date-time was introduced.
- 4. A missing item master withholds the base-unit demand total and preserves the line's quantity and unit. A missing item or location withholds unmeasurable supply and dependent totals on the affected row. Capped results expose `stockCoverage.hasMore`.
- 5. No SQL function replacement or drop. The expected-red runs exercise the live mutation targets.
- 6. The projection is read-only and runs through the registered semantic query.
- 7. `rg -l 'require own-hold netting|stock roles require (readable|unfiltered)|stock source requires a|unfiltered company-scoped direct list|Overlapping stock declarations|STOCK_PROJECTION_CONTRACT_MISMATCH' test -g '*.ts'` finds only `test/unit/stock-projection.test.ts`, covered in files mode.
- 8. Scope and filter operands remain bound. The archive fixture binds and uses tenant, environment and record IDs.
