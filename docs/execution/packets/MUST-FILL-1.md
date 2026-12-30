# MUST-FILL-1 — what fills a field by itself cannot leave a field empty that must be filled

Status: BUILT
CI tier: pull request
Branch `packet/MUST-FILL-1` from `packet/LOGIC-MUST-1` 3916567b4. No migration, right or page.

**The fault, in one example.** A tag must have a colour, which starts from the paint it is linked to. A paint whose shade is three blanks gave a tag with no colour, and the save succeeded. Now nothing is stored: *“Colour” starts from “Shade of Paint”, which is empty there, but “Colour” must be filled.*

**RULE ZERO.** Which blocks make this? Those that are there; nothing new is built. The tests run on types the code never names.

## The one check
`refuseEmptiedText` (`module-runtime-interpreter.ts`), asked in `prepareMutationBody` once the values are final: once for a new record, once for a saved one. A text that must be filled and is nothing or only blanks refuses the write with `MODULE_REQUIRED_FIELD_EMPTIED` and the field's label, never a value. Which texts must be filled is read with the labels from the definition of the release, which every write reads already: no new question to the database.
Not hurt: a field the write does not change, or that held nothing before; a field that may be empty. The check of a release is skipped, as for calculations. The sentence of LOGIC-MUST-1 and the create's own refusal of a person's blank text come earlier and stay.

## The ways in, on PostgreSQL (`test/postgres/must-fill.test.ts`)
- Cured, seen red first: a start from a linked record (new record, line, row of a file, the form); a change and an action's value sent past the form with nothing or blanks; the same on a line and on an old record.
- Refused already, now held by a test: a button that makes a record.
- By the same call, not tried apart: a copied record, a template line, a workflow's write, ticked rows.

## A FORMULA IS NOT CURED: the design forbids the case (for the orchestrator)
A formula put on a field that must be filled makes that field one that MAY be empty (PRICE-LIST-ANY-1, `apply/derived-value.ts`), and tells the approver so. The compiler refuses a formula on a field that must be filled, and a rule "must be filled" on a formula's field. So LOGIC-MUST-1's case 1 saved nothing into a field that by then might be empty. The brief also says such a field is not to be hurt, so nothing is refused; a test holds it. To refuse there, the owner first has to decide that a formula keeps "must be filled".

## Shipped
No starting value or formula of the shipped application or its starters fills a text that must be filled.

## Gates
82 PostgreSQL files green: all `logic-block*`, formulas, starts, copies, files, ticked rows, lines and more; the new file green. Control `must-fill-last-check` run red and restored. Both type checks, eslint, prettier and `check-expected-red.sh` green. Preflight: 17 of 19 steps green; `records` failed on the shallow copy only and passed once the history was there; `lock-observability` has the two tests that need a user who is not root (`the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`), as in LOGIC-MUST-1. `ci.yml` changed by the generator only (one test file more). Not run: the whole suites.
1,000 new records, each way twice: before 10.0 and 10.7 s, after 9.6 and 9.5 s; no more questions to the database than before.
