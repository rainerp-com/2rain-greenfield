# X29-S2-STOCK-PROJECTION — current stock shortages

CI tier: pending full
Status — verified on the packet branch at `2a84f2ca1235935a52974841f53d55176062e821`, query reader 10, no migration. [PostgreSQL](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305354244) and [five expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305354035) passed. [Architecture and PostgreSQL](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46303757285) also passed before the test-only fixture correction.
A bicycle assembler, a repair shop and a printer can declare their own open demand and supply and read shortages by item and location, with the readable demand lines behind each position.
The query reads posted balances and all live holds for usable positions. V1 uses the item’s base unit and current open quantities on lines without their own holds. Allow for partial completion until quantities are updated. Before the first tenant, verify grants and read costs at representative company sizes. Standalone language coverage awaits a full-suite reachability receipt.
Test it yourself with the linked PostgreSQL run. Its shared list shows 12 on hand, 5 reserved, 4 incoming, 15 demanded and 4 short. Omitting supply displays “not included”.

- Checklist: pass 1. One company and snapshot, with independent read grants and identical archived, foreign and unknown refusal bytes.
- 2. Declaration presence sets the query floor. Omitting both collections preserves definition, catalog and manifest bytes.
- 3. The optional need date is a civil date. The projection introduces no date-time value.
- 4. Missing grants and malformed quantities withhold dependent totals. Undeclared incoming stays absent.
- 5. No SQL functions replaced or dropped. Preflight checks live mutation targets.
- 6. The projection has no writer path. Callers use the registered semantic query.
- 7. `rg -l 'Overlapping stock declarations|STOCK_PROJECTION_CONTRACT_MISMATCH' test -g '*.ts'` finds the stock projection unit test. PostgreSQL exercises the public refusal.
- 8. Scope and filter operands are bound. The cross-company control retains its company placeholder.
