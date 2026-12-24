# LOOKUP-KEEP-1 — a field that starts from a linked record, may be typed over, and stays

Status: BUILDING (code final not declared; open gates are named below)
CI tier: none yet
Branch `packet/LOOKUP-KEEP-1` from `origin/main` 28e63b0b0 (batches 251 to 268, EXT-FIELDS-1 in it). Critical: money. Design b40544ac1, read and ACCEPTED with rulings D1 to D7; all are built in.

**Open question for the owner.** A selling price made of a cost is hidden from people without the cost right, also when somebody typed over it. May such people see the selling price, never the cost, the mark-up or the evidence? That is a wider sight, so it is not built. The evidence is withheld on its own, so it can be added without a change of the engine.

## What it is
`resolvedValues` has a second kind of source, `kind: "start"`: a field, a link, a field of the linked record; and optionally a mark-up table of the owner, a lowest value (another field of the same linked record), and what applies where there is nothing (a field of another link, or a set amount). The price list kind is as it was. Customize writes it with one change kind, `declareStartingValue`, by form or by the assistant.

## Claims
1. A customer has 85.00: a new job starts at 85.00. One without: the set amount, 95.00. An agreed 0.00 stays 0.00.
2. 80.00 typed over it stays 80.00, also after other edits. The looked-up amount typed back in counts as looked up again; the field's help says so.
3. The customer goes to 90.00: a saved job stays at 85.00 and 3 of its hours at what they were; a new job gets 90.00. New bands or a new cost change no saved line.
4. Mark-up: 20.00 sells at 32.00, 50.00 at 80.00, 50.01 at 67.51, 100.00 at 135.00 or at a list price of 140.00. Two rows for one cost, a row without a percentage and one below -100 % are refused in words that name no amount. No row: the field is empty and says so.
5. A saved record is filled only when its field is empty, and never where a value may not change (D1): not while the record or line stands on a drafted or issued invoice; and where any lock, agreed figure or rule refuses what would be filled in, the save is made as before this packet, without it.
6. The link is changed or cleared: a value nobody typed over follows, with what is worked out from it, in the same transaction; a typed one stays.
7. Page, button, step and assistant give the same, because all go through the record type's own create and edit. Nobody can write the evidence.
8. Another company's table never prices a part here. Money starts only from money in the same currency.
9. What tells a cost or an agreed price is withheld with it: the field, the evidence, formulas and totals made of it. Every role that reads the field must read its sources, or the change is refused.
10. An app without the rule is the same to the byte: three compiled applications have the same digests on 28e63b0b0 and here.

## Trades
Repair (hourly price, parts), rental (delivery charge of a site), distribution (agreed discount), fabrication (material marked up).

## Decisions
- An old record whose field is empty is filled when somebody next saves it (the approver reads this).
- A source with more decimals is rounded once to the field's places; an item's own prices keep eighteen.
- The two evidence fields are on the record page, on no form and in no list. Taking the rule off keeps them and all values.
- Beside a guarded amount a total was always refused; one over started values is now allowed, and is withheld on read with them.
- Invoices and their lines cannot start from a record: the platform writes them from what is billed.
- One line of text is not offered (the link shows a name); the engine can copy it.
- Closed in the real sign-in (`STAFF_KINDS_AFTER_OWN_REVIEW`).

## Limits
- Customize has no action yet that changes the link of a saved record (LINK-SET-LATER S3). Claim 6 is proved with that operation written into the design by hand.
- An import cannot name links today, so an imported job gets the set amount. It uses the same create; not run here.
- Undo is typing the earlier amount back; no separate undo was built or tested.

## Company B (`company-rule-pins.json`)
Both texts were printed and compared with main. Release, assistant's prompt and approver's text: the same bytes. New are only `startingValueOffers`, this kind's schema and sentence, and its name in the list of kinds.

## Numbers
No migration. Operation reader 211. PostgreSQL shards 356 to 359. No permission, grant, account or tax. The pair list has one new part, `record.starts`: tried with every other part in both orders, no new refusal.
