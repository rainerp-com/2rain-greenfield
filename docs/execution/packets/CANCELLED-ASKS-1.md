# CANCELLED-ASKS-1 — A cancelled record asks for nothing more

Status: BUILDING
CI tier: pending full
Branch `packet/CANCELLED-ASKS-1` from `packet/BATCH-277` at `13bc904ac`. No migration, permission, grant, role, account or tax rule.

## Question for the owner
1. **A price by time or a recurring fee, whose billing is not limited to any stage, goes on being billed after the record is cancelled** ("Charge so far", "Ready to bill", the daily run's draft). A button that bills lines already stops there. Time really used before the cancelling may be owed, so it is not decided here: the figure and the press agree today and stay as they are. May a cancelled record stop there too, except for the days before it was cancelled?

## What exists and is reused
"Cancelled" stays the one rule: `isCalledOff`, by `cancelledStagesOf` and `firstStageOf`. Only marks count, never a name. A finished record is not touched: no mark says that it needs nothing.

## What a record says (from the code)
| Figure | Where | Cancelled, before | Closed | Draft |
|---|---|---|---|---|
| Still to order; needs, what comes is held | `ordered-for-read.ts` | asks: cured | asks | asks |
| "Still needs" before an order is saved | same, `beyond` | asks: cured | asks | asks |
| What an order's lines are for, order cancelled | same, `purposeOf` | "is held": cured | nothing more | right |
| Still owed (to take) | `line-stock-position-read.ts` | asks: cured, what is out is to put back | asks | asks |
| Still to bill by button | same | asks, the button refuses: cured | as the button | right |
| Committed, On order, To buy, plan, reserve | item flow's stages | 0 at an end; counted with a way back: cured | 0 | 0 |
| Open to ship, Open (to arrive), built-in orders | `fulfillment-`, `commercial-read-model.ts` | asks: cured | 0 | whole |
| Billed so far, "is still to bill" | `unbilled-lines-read.ts` | asks: cured | as the button | right |
| Due again | `due-again-read.ts` | asks: cured | asks | asks |
| Customer's page: Approve, Decline, Sign | contact page | being looked at | | |
