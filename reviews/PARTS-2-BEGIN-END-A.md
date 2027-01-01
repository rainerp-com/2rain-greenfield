Verdict: REVISE
0e7334a7249b1aec3debba4655dc2cd4f2ece423

Git read of 13dd47c29c and 0e7334a724 on d83f99b7833ecaf023523174402b3721137fd5a2. It covers the writer and provisional 0522 together. No tests or source edits from this read.

## Must

1. On a first change to a company choice, 0522 part_company_review reported the current state as begun for the full design. In part-away-count.ts near 719 this made “Choose it for later” appear as begun. At the switch 0512 part_go_live uses the previous stored row. With none it actually writes chosen. The earlier review was wrong on the very question the owner agreed to. Follow-up 6796ce8294068ce2ba516377fdcca27bf5d175de now derives ifChosen and ifOmitted from the stored row, previous scope and previous release. It uses them in the owner’s sentence. The added first-choice case reads back the chosen and omitted companies. I accept that correction by inspection.
2. A calculation can read or overwrite a box in a company without the part. Take a field on a company-owned record. A company program always fills it from another field when the record is saved. At module-runtime-interpreter.ts around 34700 and 6158 the incoming request omits the closed field and passes. The calculation then runs and its output replaces the filler near 15295. In the other direction it can use a hidden prior value to fill a visible box. part-statement.ts around 166 restricts those dependencies only on shared types. parts-away.ts checks ordinary references only for the design-wide absence. Close those paths before setup or at both read and write. Include writes that assemble their own patch, including set updates near 9237.
3. The builder independently identified a second writer. The program login checks submitted keys in 0469 program_act_write and the whole-design absentInputs in 0520 program_keeps_parts. A per-company fixed value is outside that list. A create can omit the key altogether. Ensure the direct writer either gets the fixed value or refuses. Keep ordinary writes available when permitted.

## What held

- The check uses the shared part registration and record contract. The change introduces no trade or module exception. The real staff path stays closed. The company action checks the full directory read and the owner. The database checks the owner seat and excludes non-person principals. The three new SQL helpers grant no new access.
- The owner decision compares the exact change to a fresh question under the release lock. part_go_live checks the approval, its patch and the prior release within the switch. The non-paged company scan includes omitted and archived companies. Work counts and named examples use company scope. A page learns whether work remains, while only the decision can name examples and those require the full read. Unreadable endings remain visible.
- Edits use the locked company through the trust authorization callback before mutation. The new request snapshot check follows the write fence. Shared boxes use a permitted company and a pair that needs both must coexist in one company. An ending is still an ending for a press after its last open row goes away.

## Evidence to finish

Recheck the two writers, their negative controls, migrations and joined snapshot. Please measure the count with many companies. For a record source, 0522 currently parses the release and storage projection again for every company under the release lock. Use a bounded refusal if it cannot finish promptly. Keep the gate closed until the repairs and proof are in.
