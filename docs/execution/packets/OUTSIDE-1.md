# OUTSIDE-1 — Show outside, the first block of the webstore and the customer portal

Status: BUILT, slice 1 of 9 (light gates in lane; the full CI has not run)
CI tier: pull request
Branch `packet/OUTSIDE-1` from main 8cbfe2c74a, on the side; in no batch and no queue. Design:
`docs/design-notes/OUTSIDE-1.md`. No migration, permission, grant, role, account, dependency or outside
service. Surface reader 273 is provisional: open branches use up to 282, so it is renumbered at the join.

## What a company gets
**Show outside** (`declareOutsideView`), in Customize by hand or by the assistant, on any record type: to
everyone or to the customer it belongs to, under which name, which fields in which order, in which stages,
and only records that say yes in a chosen field. A type can be shown in several ways.
**It is a choice only.** No site or portal exists yet, nobody gets a right, nothing reads it.

## Claims
1. A design without it, or with it taken off again, has the same bytes.
2. What everyone sees never is every record: it needs stages or a yes-or-no field. A type with stages always
   names them, so a stage or a field added later is not shown.
3. An item's standard cost and what is worked out from it is never offered. **A field a company made is not
   known to be a cost or a note**: the approver reads the name of each, and that sentence.
4. Every view "for the customer" points at one and the same kind of record.
5. A field, stage or link that is shown cannot be taken away first; the sentence says what to do.
6. A field hidden from a role of the company may still be shown to a customer, and the reverse.
7. In the real sign-in the kind stays closed until its own review; an older program refuses such a release.
8. The form starts from what stands, and proposes the same member as the assistant.

## RULE ZERO
No record type is named in the code; the proof is on made-up types. No catalogue was added. The stored parts
are tagged (`field` now) so lines, figures and pictures can stand beside them later. The general form of
Customize now shows what stands for ticks, choices and texts, for every kind that says it.

## Also touched
- `declareFirstPage`: its first line for the assistant is shorter. The assistant's first call was within a few
  bytes of its 16,384 limit on main; **the next new kind of change meets the same limit.**
- Customer B: the release is byte for byte the same. Its three digests of what Customize offers moved.
  Without the new kind all three gave the old digests exactly (run before that line was shortened).

## Controls
None in this slice: nothing is opened, read, booked or paid by it. The first come with slice 5.

## Gates (laptop)
- Typecheck of the whole repository clean; eslint and prettier on every touched file; `regen-shared --check`;
  language coverage.
- `outside-view-customize` 11 of 11, on made-up types. The other blocks' own tests: 372 of 372. Registries,
  assistant gates, form and customer B: green. Architecture: the eight files this touches, 90 of 90.
- Beside every other block (`part-pairs-generate`): all work but one. A link that "may be changed later" cannot
  be the link to the customer of a view: refused either way round, with a sentence. Slice 7 has to answer it.
- **Not run:** the full CI, PostgreSQL, a browser. Of `customization-upgrade` only the four cases that concern
  this ran (green). The ten `part-pairs` files were not run to a result here.

## Undo
Take the view off, or roll the release back. No record is touched.

## Limits
- A built-in type whose stage is a plain choice, not a set of stages, has no stage filter: use the yes-or-no field.
- A type with two sets of stages is not offered.
- The words "the customer" are checked as one kind of record, not yet that a contact belongs to it (slice 7).

## Test it yourself (five minutes, in the demo)
1. Customize, a record type you made: add a yes-or-no field "Show on the site". Approve, activate.
2. Customize, "Show outside", that type, to everyone: choose a name and two fields. Leave the yes-or-no field out:
   it is refused and says why. Choose it, draft the change, and read what the approver reads.
3. Open "Show outside" again: the form shows what you chose. Empty all the fields: it is taken off.
