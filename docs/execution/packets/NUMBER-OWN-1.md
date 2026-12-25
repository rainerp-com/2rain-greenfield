# NUMBER-OWN-1 — records an owner builds number themselves

Status: BUILT (review round 4 ACCEPT; joined in BATCH-270 from 7dda64381. The text below is still the design: its lane had not written the record when the batch took it; what it must say stands in reviews/NUMBER-OWN-1.md)
CI tier: pending full
Branch `packet/NUMBER-OWN-1` from `origin/main` 28e63b0b0. Critical: identity of a record, two people at once, two companies.

## What exists, what is missing
- **Exists.** `numbering` on a field (DOCUMENT-NUMBERS): the server gives the next number when a record is created, under one lock for each series held to commit. The next one follows the highest number of that prefix among all records, archived ones too. The field leaves every input. A repeated request keeps its number. Release verification uses `V-` values and takes no real one.
- **Exists.** The same declaration with `assignOn` for invoices: given at Issue, counted for each company (OPEN-ITEM-1).
- **Missing.** Customize can ask for it only through a bill or invoice. The number given at create counts over all companies together, and needs a required field with a unique key, which an existing record type cannot get.
- **Searched.** `packet/NUMBER-FREE-1` is about reader numbers, `BOOKED-NUMBER-1` about serial numbers: neither does this.

## Design
1. **One engine.** A create-time number may name its `scope`: `legalEntity` (each company its own series) for a type that belongs to a company, `tenant` for a shared one. The same allocator reads it. A declaration without `scope` (every built-in one) is unchanged, to the byte.
2. **Which field.** Either a text field the type has already ("Job number", typed until now), or a new one the change adds. A new one is optional in storage and unique within the company. An existing field keeps its shape, so no storage changes: from go-live nobody types in it, and the allocator alone gives numbers.
3. **Prefix and start.** `J` and `0101` give J-0101, J-0102. The start's own zeros say how many digits are shown. If records already carry J-0150, the next is J-0151: it follows the highest, never below the start.
4. **Records that are there already**, the owner's choice, both told to the approver:
   - *keep*: a typed number stays as it is; a record without one stays without.
   - *in order*: a record without one gets it. They are numbered all together, in the order they were made, **when the next record of that company is created**, before the new one gets its own. A typed number still stays.
5. **Why at the next create, and not at go-live.** The go-live step can write one fixed value into a column, and a go-live that fails after writing leaves the column blocked for an operator. Numbering under the allocator's own lock needs none of that, also catches a record saved by the old release at the moment of the switch, and cannot give a number twice.
6. **The record's name**, if the owner wants: the number becomes the first name key of the type, so page, lists, search, links and pickers show it. The old name still finds the record, and stands in while a record has no number.
7. **Undo.** Taking numbering off (or rolling back) leaves every number where it is; the field can be typed in again. Adding it again goes on after the highest.
8. **Customize.** One change kind, `declareNumbering`, one schema for the form and the assistant's draft. Closed in the real sign-in until its own review.

## At a named stage
Second slice, if the moves of an owner's type can give a number at one place for every way a stage is reached. If a way exists that would skip it, I leave it out and say which.

## Two trades at least
Repair and fabrication (jobs), rental (agreements), service (visits), property (inspections).

## Not in this packet
A year or a branch in the number; one series over two record types; numbers for lines; renumbering.

## Numbers
No migration, permission, grant, account or tax. Operation reader 210: an older server would count all companies together, so it refuses the release.

## For the reader: decided unless told otherwise
- No table keeps the last number. If numbering is taken off, somebody types over the highest number, and numbering is added again, that number can be given again. A counter table would need a migration.
- An existing field gets no unique key in the database: two old records typed alike stay alike. New numbers differ from every stored one.
- Numbering old records writes no history line for each of them; the approved change is the evidence.
