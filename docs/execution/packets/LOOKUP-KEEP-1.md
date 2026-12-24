# LOOKUP-KEEP-1 — a field that starts from a linked record, may be typed over, and stays

Status: DESIGN (building; nothing below is proved yet)
CI tier: none yet
Branch `packet/LOOKUP-KEEP-1` from `origin/main` 28e63b0b0 (batches 251 to 268; EXT-FIELDS-1 is in it). Critical: money.

## What exists, what is missing
- **Exists.** `resolvedValues`: a price is looked up on the server when a line is saved, may be typed over, and keeps beside it what was looked up and where. It knows one source only, dated price lists, and Customize reaches it only for a new record type with priced lines.
- **Exists.** A stored formula reads a number of a linked record (EXT-FIELDS-1: a customer's own rate). It cannot be typed over, and its link can never be changed.
- **Missing.** An owner's "starts as ... of the linked ...", which a person may type over and which then stays.

## Design
1. **One engine, a second kind of source.** An entry of `resolvedValues` may be `kind: "start"`: target field, link, field of the linked record; and optionally *otherwise* (a field of another link, or a fixed amount), *bands* (a mark-up table) and *at least* (another field of the same linked record). The price list entry is unchanged, to the byte. The same function resolves both, in the same place of the write, so page, import, assistant, linked step and raised record cannot differ.
2. **When it fills.** On create, on an ordinary save, and when the link is changed. It fills a field that is empty. When the link changes it also replaces a value that still equals the looked-up one. Anything else stays. A save that does not change the link never follows a later price: 85.00 stays 85.00 after the customer goes to 90.00.
3. **What it says.** Two fields are added beside the target, written by the server only: "... looked up" (the amount) and "... comes from" (words: "Hourly price of Customer", "Set amount", "Cost of Part 20.00 plus 60 %", "Typed over: Hourly price of Customer"). They are on the record page and in the history. A person, a file or the assistant that sends them is ignored, as with price lists.
4. **Mark-up from the owner's own table.** A record type of the owner with an amount "up to" and a percentage. The row used is the one with the smallest "up to" that is not below the cost; an empty "up to" is the rest. The result is rounded once, half away from zero, to the field's places. 20.00 gives 32.00, 50.00 gives 80.00, 100.00 gives 135.00 or the list price when that is higher. Two rows for one amount refuse the save and name it. No row leaves the field empty and says so. Rows of another company are never read.
5. **Who may see it.** The target, both evidence fields and everything worked out from them are withheld by the mechanism of COST-HIDDEN-1 and EXT-FIELDS-1 when their source is (`agreed-prices.ts`, `item-costs.ts`). The compiler's rule for stored formulas applies as it is: every role that reads the target reads the source, or the change is refused in a sentence. So a price made from a cost is not shown to a person without the cost right.
6. **Currency.** Money starts only from money always in the same currency. Nothing is converted.
7. **Existing records do not move** when the rule is added, changed or removed: nothing is recalculated. So the check "a stored computation needs an empty table" does not ask about a start. An old record whose field is empty is filled when somebody next saves it, and says so.
8. **Customize.** One change kind, `declareStartingValue`, with a form and the assistant's draft from one schema. Closed in the real sign-in until its own review. No setting: an app without it keeps its release digests.

## Two trades at least
Repair (hourly price of the customer, mark-up on parts), rental (delivery charge of the site), distribution (agreed discount of the customer), fabrication (cost of a material marked up).

## Not in this packet
Following a later change of the source; a start from the header of a line; reading through two links; converting currencies; a start on a built-in record's own field.

## Numbers
No migration. Operation reader 211: an older server would ignore the rule, so it refuses the release. No permission, grant, account or tax.

## For the reader: questions I decide unless told otherwise
- A price worked out from a cost is hidden from people without the cost right, also after somebody typed over it: the release cannot tell one record from another.
- A person who empties the field and saves gets the looked-up value again; 0.00 is a value and stays.
