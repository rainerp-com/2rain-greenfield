# G12-S3-PAYABLES — Supplier bills and credits post input tax
**Rule 17.** Clinics, rental shops and distributors credit supplier control for a bill, debit each line’s cost including its allocated input tax, and debit recoverable tax by component. Supplier credits swap sides.
Migration `0093_open_item_payable_posting.sql` uses the stored line allocations. A historical NULL refuses `openItemPost.allocationMissing`. A positive recovery without its exact binding refuses `ledger.unmappedRole` with the component.
Operation floor 25 covers payable posting. Landing B uses operation floor 24. Payable inventory and cost-of-sales roles refuse at compile until X22 (INVENTORY-POST-BIND).
**Test it yourself.** The PostgreSQL case checks CAD 112.00 against 64.20 and 42.80 of cost and 5.00 GST recovery, the unregistered 67.20/44.80 split, both voids and the three-line PST residual.
The credit uses its own line UUIDs and declared original tax point. A new tie break can move a cent between costs, and a different tax point can change the recovery. Correct a later backdated registration by void and reissue. Advance billing on a posting type awaits deferral.
Before the first tenant, run the preceding binary against map-only, taxed-receivable and payable releases, verify the named refusal and a supported query, and rehearse migration and rollback with pre-0085 NULL evidence. The product confirmation surface still owes the posting digest.
PR: #166 https://github.com/rainerp-com/2rain-greenfield/pull/166
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46409282472
Pre-stack evidence on 9b3cd7c2b passed. PG files 46275975374, hygiene, reachability and reader rung 46275982476, five controls 46275990016, and snapshots 46275957581. Fable recommended MERGE (G12-S3-PAYABLES-review.result.txt). X22 owes a SQL-side gate when it lifts the inventory-role refusal.
