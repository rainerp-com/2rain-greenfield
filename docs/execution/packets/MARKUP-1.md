# MARKUP-1 — Cost plus a mark-up for more than parts, and outside work at the price of its order

Status: BUILDING
CI tier: pending full
Branch `packet/MARKUP-1` from `packet/BATCH-274` 2d55460ef. Critical: money. All names and amounts are invented. No question for the owner; no new role, permission, ledger role, account or tax rule; no new kind of change.

## Exists and is reused
- **"What a field starts as"** (`declareStartingValue`, LOOKUP-KEEP-1): cost plus the owner's mark-up table, typed over, kept, withheld with its cost; READ-SCOPE-1's tick shows the price without the cost.
- **"Ordered cost"** (`declareOrderedCost`, SMALL-GAPS-271): 120.00 from the order on, 135.00 once the bill is issued ("15.00 more"), 110.00 ("10.00 less"), 120.00 again when the bill is void. S33's cost side is this; the shop of the proof never added it.

## Missing, and what is new (all inside `declareStartingValue`)
1. **A cost on the line itself.** Today the source must stand on a linked record. New: a field of the same record. It may be typed, worked out (48 km x 0.65), or itself start from a link (the ordered line).
2. **"Plus so many percent"** instead of a table: `percent`, never both. 0 is refused.
3. **Money whose record names its currency** (orders, jobs). Today refused. New: the currencies are compared when the record is saved; if they differ the field stays empty and says so. Nothing is converted.
4. **The cost changes afterwards.** The price stays. The note beside it says what the cost is now and what that would make; a person empties the price to take it.

## Doors and functions that change
- `starting-value-schema.ts` (`relationId` optional, `percent`, compiled `currencies`), `starting-value.ts` (`startingValueOf`, the note), `line-totals.ts` (`startBinding`, order of the rules), reader rung for the new forms only.
- `module-runtime-interpreter.ts`: `resolveStartingValues`, `readStartingValue`. All writers already go through them: page, line fill, button, step, assistant.
- Customize: `starting-value-offers.ts`, `declare-starting-value.ts` (kind and apply), the approver's sentences. Form words: `starting-value-words.ts`.
- Rights: `startingValueCopies` (a percentage is a mark-up), `role-reads.ts` for the tick.
- No migration is expected. Closed in the real sign-in already (`STAFF_KINDS_AFTER_OWN_REVIEW`).

## Figures the tests hold
- 120.00 plus 25 %: 150.00. Travel 31.20 and freight 22.00 at 30 %: 40.56 and 28.60. Outside 120.00 at 20 %: 144.00. One invoice of 395.16.
- Ordered 120.00: cost 120.00; billed 135.00: 135.00, never 255.00, "15.00 more"; billed 110.00: "10.00 less"; void: 120.00. Price and issued invoice stay as they were each time.
- Margin counts posted cost only, planned cost posted cost only: each amount once.
- Two trades: a repair shop (outside work, travel) and a maker or hirer (subcontract, delivery).

## Older applications
A rule without the new parts compiles to the same bytes and the same rung; company B gets nothing but words in the list of offers.
