# READ-SAY-2: what I expect, written and pushed before the check ran

The company has a calendar; its stock is outside the books, but for R2. Invented workshop, invented names. I had read the four files of statements and the engine; the packet's record I had not opened.

## Four designs

| Design | Right? | What the engine does (from its code) | What the check ought to say | What I think it says |
| --- | --- | --- | --- | --- |
| R1 repairs that hold their parts, and sales over the counter that hold nothing | right | goes, hold, slip and goods back | nothing found of the two types | nothing found |
| R2 builds that take parts at cost, the stock in the books | right | goes, once each act is switched on for the books | nothing found, once told what is switched on | nothing found |
| W1 the builds of R2 outside the books, and a role Bench that confirms slips and may not see costs | **wrong** | Bench is refused: `INVENTORY_DOCUMENT_UNAVAILABLE`, `{"missing":"stockCost"}` | that Bench cannot | **Bench is among those who can** |
| W2 a check of the company holds what is asked to below nothing | **wrong** | "Take from stock" is refused on every record: nothing is left to take | a fault, or not known | **nothing found**: "above nothing" is a "limit", held against no check |

## Acts, from the press to the last function, and what I find unstated by reading

| Act | Refusal of the engine | Stated? |
| --- | --- | --- |
| The record is edited while it holds (`roleOf`, `'location'`, line-stock-hold.ts:254) | another place on the record: `LINE_STOCK_HOLD_REFUSED` | **no**; archiving and the lines are |
| A slip is confirmed (`postDocumentIssue`, inventory-posting-service.ts:7335) | the goods lie there and are held for another record: `FULFILLMENT_RESERVATION_SHORTAGE` | **no**; only "has to lie there" |
| The same, at a cost (`readCostBook`, `requireDocumentReads`) | whoever presses may not read costs: `missing: stockCost` | **no** |
| The same, a place or ware put away since (inventory-posting-service.ts:6530, :6559) | `INVENTORY_DOCUMENT_UNAVAILABLE` | **no** |
| What comes back is confirmed at a cost (`withTick`, :4094) | the same read of costs | **no** |
| Orders from a list (`make`, buying-orders.ts) | withheld, changed, what the forms ask | yes |

Each is pressed beside the check (`press.proof.ts`), and looked for in the needs of the act and in every "not known" of its type.
