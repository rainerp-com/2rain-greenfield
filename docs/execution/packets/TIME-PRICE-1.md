# TIME-PRICE-1 — a price for a block of hours, when a repeating fee ends, and a bill line worked out from the other lines

Status: BUILDING
CI tier: pull request
Branch `packet/TIME-PRICE-1` from `packet/BATCH-296` b20d36da9. Critical: money, one migration.

## Plan, before code
**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Blocks that stand, widened: the price rule (`addRatePlanVersion`, `bindRatePlan`) and the bill button (`declareDocumentGeneration`, what its lines are). Yes, on any record type it makes itself. No page, block, kind of change, login or right is new.
1. **Block of hours:** a sixth price period, `hourBlock`, beside hour, day, week, 4 weeks and month, with its number of hours on the time price. The search for the cheapest mix takes it as one more price. A started block is charged whole.
2. **When a repeating fee ends:** one answer on the binding of a rule that charges only amounts that repeat. The service of that rule then ends at that moment, so periods, bills and corrections go on as they are. The moment and what ended it stand in the evidence of the bill.
3. **A line worked out from other lines:** a part of the rules of a bill button (`rules`). It counts the lines on the same draft, of this button and of others the owner names, in the currency of that draft. It is worked out again at each press and asked again at Issue.
- **Calculation:** 1 and 2 are version 6. A plan without them keeps its bytes, digest and version.
- **Files:** `canonical-model/billing*.ts`, `domain/billing/cover.ts` and `quote.ts`, `postgres-provider/billing-quote.ts`, the bill buttons (`docgen-*.ts`), Issue; Customize form, approver's text, assistant; one migration for the parts that stay closed.
- **Not built:** a percentage over rent and other lines together (a price rule has percentages of its own time); two sizes of block in one rule.
