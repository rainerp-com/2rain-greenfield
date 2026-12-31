# MUST-FILL-1 — what fills a field by itself cannot leave a field empty that must be filled

Status: BUILT
CI tier: pull request
Branch `packet/MUST-FILL-1` from `packet/LOGIC-MUST-1` 3916567b4. No migration, right or page.

**The fault, in one example.** A tag must have a colour, which starts from the paint it is linked to. A paint whose shade is three blanks gave a tag with no colour, and the save succeeded. Now nothing is stored: *“Colour” starts from “Shade of Paint”, which is empty there, but “Colour” must be filled.*

**RULE ZERO.** Which blocks make this? Those that are there; nothing new is built. The tests run on types the code never names.
## The one check
`refuseEmptiedText` (`module-runtime-interpreter.ts`), asked in `prepareMutationBody` once the values are final: once for a new record, once for a saved one. A text that must be filled and is nothing or only blanks refuses the write with `MODULE_REQUIRED_FIELD_EMPTIED` and the field's label, never a value. Which texts must be filled is read with the labels from the definition of the release, which every write reads already: no new question to the database.
Not hurt: a field the write does not change, or that held nothing before, also one that was added later and stands empty on old records; a field that may be empty. The check of a release is skipped, as for calculations. The sentence of LOGIC-MUST-1 and the create's own refusal of a person's blank text come earlier and stay.
## The read's two musts: a text added LATER to a type in use (`must-fill-later.test.ts`)
Its column may be empty for good, so whether it must be filled is asked of the design alone (`mustHoldText`).
1. **A changed link** whose record gives nothing, or only blanks, keeps the old value and says so (*Stays as it was: it must be filled in. Nothing in “Shade of Paint”*), on the record and its line; with the next link it follows again. Seen before the cure: the link did change, but by the second try that fills in nothing, so NO value followed and none said why. An old record that stands empty goes on.
2. **A new record** with the field ticked "leave empty", or sent as `leftEmpty`, is refused by the field's name. The should with it: where the linked record has nothing, the sentence adds *Nothing in “Shade of Paint”.*
**How a type gets there:** not by Customize today. The compiler refuses a must-be-filled field added to a type in use (`COMPILER_BACKFILL_INADMISSIBLE`) unless the design says what is read where a row has none, and no change kind writes that. The test writes it into its second release. Blanks reach a field of the first day too.
## The ways in, on PostgreSQL (`test/postgres/must-fill.test.ts`)
- Cured, seen red first: a start from a linked record (new record, line, row of a file, the form); a change and an action's value sent past the form with nothing or blanks; the same on a line and on an old record.
- Refused already, now held by a test: a button that makes a record.
- By the same call, not tried apart: a copied record, a template line, a workflow's write, ticked rows.
## A FORMULA IS NOT CURED: the design forbids the case (for the orchestrator)
A formula put on a field that must be filled makes that field one that MAY be empty (PRICE-LIST-ANY-1, `apply/derived-value.ts`), and tells the approver so. The compiler refuses a formula on a field that must be filled, and a rule "must be filled" on a formula's field. So LOGIC-MUST-1's case 1 saved nothing into a field that by then might be empty. The brief also says such a field is not to be hurt, so nothing is refused; a test holds it. To refuse there, the owner first has to decide that a formula keeps "must be filled".

**Shipped:** no starting value or formula of the application or its starters fills a text that must be filled.
## Filed, not cured
- A blank first place never lets the next place be asked (`readPlaces` skips only an empty text).
- A number, day or choice that must be filled and was added later is still judged by its column (texts only were ordered).
- A text with a default of its own (`declaredDefault`) stops the next release: `CATALOG_DRIFT`, the stored default reads back as `'plain'::character varying`. Nothing here writes one.
## Gates
Second round: 37 PostgreSQL files green (`must-fill*`, all `link-start*`, `link-later*`, `starting-values*`, `mark-up*` and neighbours); three controls run red and restored; both type checks, eslint, prettier, `check-expected-red.sh`, `regen-shared --check` green. Preflight: every step green but `lock-observability`, with the two tests that need a user who is not root (`the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`), as in the first round. `ci.yml` changed by the generator only. Not run: the whole suites.
First round (297ac02ac6): 82 PostgreSQL files green; 1,000 new records before 10.0 and 10.7 s, after 9.6 and 9.5 s. No question to the database was added since, so it was not measured again.
