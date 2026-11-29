# X29-S2-STOCK-PROJECTION — current stock shortages

CI tier: pending full
Fixed F1–F6 at executable tip `b79fae27cfbc107d54e7d5339cac07d69f1a2b02`. The review covered silent shortages and source-read authority. Query reader 10, no migration. Files mode and all nine controls passed. [PostgreSQL, compiler and name guard](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46309873209) · [Nine expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46309873313)
A bicycle assembler, a repair shop and a printer can use the same declared list to net stock, holds, supply and open demand by item and location, with readable line detail. V1 deliberately refuses hold-owning demand until it can net each line’s own holds. Sources must be unfiltered and quantities in base units. Partial completion can overstate open demand. Before the first tenant, verify grants and read costs at representative scale and obtain the full-suite language reachability receipt.
Test it yourself by running the linked PostgreSQL case. Quarantining the depot shows all 15 units short and labels excluded supply “location not usable.” Unassigned demand has its own row with on-hand, reserved, projected and shortage labelled “location not assigned.”

- Checklist: pass 1. Source and company grants share one snapshot. Archived, foreign and unknown company refusals match.
- 2. Present declarations set the floor. Omission preserves the retained release bytes.
- 3. The need date is a civil date. No date-time was introduced.
- 4. Unmeasured quantities are absent, denied reads withhold dependent totals, and a fixture with an archived master and surviving holds and balance affects only its own item. Capped results expose `stockCoverage.hasMore`.
- 5. No SQL function replacement or drop. The expected-red runs exercise the live mutation targets.
- 6. The projection is read-only and runs through the registered semantic query.
- 7. `rg -l 'require own-hold netting|stock roles require (readable|unfiltered)|stock source requires a|unfiltered company-scoped direct list|Overlapping stock declarations|STOCK_PROJECTION_CONTRACT_MISMATCH' test -g '*.ts'` finds only `test/unit/stock-projection.test.ts`, covered in files mode.
- 8. Scope and filter operands remain bound. Each SQL mutation references every bound parameter.
