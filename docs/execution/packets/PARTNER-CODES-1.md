# PARTNER-CODES-1 — a code or a name that belongs to one partner

Status: DESIGN
CI tier: pull request
Branch `packet/PARTNER-CODES-1` from `packet/BATCH-286` 95b47e264.

**Which blocks make this, and can a company build the same without us?** Yes. The codes are rows of a record type the company makes itself (two links, a text). One new block, "Codes of a partner" (`declarePartnerCodes`), says how those rows are read. Nothing names a trade, a type or a field.

**Grants: none. Migration: none.** Every read goes through the lists people have, as the person; a new code is saved by the type's own create.

## Look first
- Already there: the type with two links and a text; its list, import, papers, history and rights; finding a record by a child's text (`searchChildren`), for lines only; exact search, scope by a link and a set of IDs in the shared list.
- Missing: the partner as context wherever a thing is picked, searched, scanned, imported or printed; "one code of one partner, one thing"; learning a code.
- Not widened: `declareRecordCodes`. There a code belongs to a thing and names it for everybody; here it belongs to a pair, is a record with rights of its own, and may be the same at two partners.

## What it does
1. **The part of the design** (`partnerCodes`): the type, the link to the partner, the link to the thing, the text of the code, and a text for their words. Without it a design compiles to the bytes it had. Reader 292.
2. **One lookup** (`partnerCodesNamed`): the text exactly, without capitals and spaces; with partners given, theirs only. Everything below asks it.
3. **Whose partner?** Any link of the record, or of the line first and then its record, to the type at the partner link. No setting.
4. **Boxes**: that partner's codes first, marked "4711 at <partner>". Without a partner every partner's match is shown, marked.
5. **Search, scan, assistant**: the same rows. One thing: used. Several: asked.
6. **Import**: a cell of a link column is looked up as a code of the row's partner, then by name. Where both name different records the row is refused in words, never guessed.
7. **Papers**: "Their code" and "Their words" among the fields to choose, for the partner the printed record links to; nothing where there is none.
8. **Learning**: choosing a thing after typing a code that partner does not have offers "Remember 4711 as Hinge". One press saves it by the type's own create and right.

## Refusals and edges
- A second thing for one code of one partner: refused at add, change, link change, restore and import, by the database transaction of the write, under one lock for the type and company. Two people at once: the second is refused.
- Codes that stood twice before the block was turned on stay, and are asked about.
- Undo of learning: the row is a record; archive it. Taken off in Customize: rows stay, nothing is found by them.
- A partner or thing the person may not open: the row is passed over, as if the code were unknown.
- A company-owned type: its own codes in each company. A shared type: shared, as its records are.

## Cost
Two reads for a lookup, measured on 20,000 codes in the test.
## Left out
Prices or pack sizes by partner; a code of a batch; guessing by likeness.
