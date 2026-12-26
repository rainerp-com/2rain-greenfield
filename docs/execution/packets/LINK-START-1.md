# LINK-START-1 — every kind of field a person fills in may start from a linked record

Status: BUILDING
CI tier: pending full
Branch `packet/LINK-START-1` from `packet/BATCH-275` 3042aa2e4. Critical: rights, company separation. Names and amounts are invented. No migration, permission, role or account.

**Stays closed (owner to read):** a link that decides what somebody may see or do, or that books, stock, bookings, bills, approvals, rules or formulas read, never starts by itself. The list is closed: a use nobody has ruled on counts as "more than a name".

## Kinds of field
| Kind | Today | Here |
|---|---|---|
| amount, number, decimal, quantity, date, yes/no, long text | starts (LOOKUP-KEEP-1, MARKUP-1) | also from several places and one link further on |
| duration, phone, email, web address | no kinds of their own: a number or quantity, and one line of text | as those |
| one line of text | engine only | added, not where it must be unique |
| link to a record | no | added, when it is no more than a name |
| choice (one) | no | added: matched by the words of the list; the target list has them all |
| date with a time | refused | added, when both keep time the same way |
| address | no | added, with its pin |
| currency | no | added when a record is made; never changed afterwards |
| several choices, time of day | Customize cannot add them | nothing to fill; the test fails when it can |
| file, photo | no | filed: the copy would need the rights of the file's own record at each opening |
| total, formula, automatic number, stage, evidence, signature | written by the system, or given by a person | never |

## Reused
`resolvedValues` kind `start`, its evidence field, `resolveStartingValues` (every create and edit), `refillAfterLinkSet`, `declareStartingValue` (form and assistant), the collector of link uses (LINK-SET-LATER S2), the read check of a link's target, READ-SCOPE-1.

## New
1. The rule: `through` (one link further on), `next` (places in order), no second evidence field for the new kinds. The compiler writes `places`; a rule without them keeps its bytes, reader and path.
2. `link-start.ts`: which uses of a link are only a name.
3. The writer: each place is read by the writer's own right (type, field, own records) in the record's company. Archived or another company's: the next place. Nothing usable: empty, and why, never the name.
4. A link changed or cleared: what nobody chose follows from that place on; what was chosen, and what a person cleared, stays.

## Doors and functions that change
`starting-value-schema.ts`, `starting-value.ts`, `line-totals.ts` (binder), `role-reads.ts`, `projections.ts` (a link that starts is not required of the caller), `module-runtime-interpreter.ts` (`resolveStartingValues`, `refillAfterLinkSet`, `updateRecord`), `former-starting-values.ts`, `starting-value-offers.ts`, the change kind and its apply, `starting-value-words.ts` (forms). A new operation reader.

## Questions
None so far.
