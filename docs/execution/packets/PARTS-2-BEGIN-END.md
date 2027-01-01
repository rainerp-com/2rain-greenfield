# PARTS-2 BEGIN-END chooses where an existing part starts or ends

Status: CODE FINAL (checks pending)
CI tier: pull request
- A kite shop can keep Lending in one company while another finishes the loans already out. A new company receives no part row when it is made. A first choice for later waits for the first act. A part already begun keeps going.
- In a company where the part is ending a new record gets its fixed value. A different value from an old page or file is refused. A finishing action can supply its own value and an existing record can be edited. An empty list decides only whether to keep showing the part.
- This is a general mechanism. The examples register test parts only. No production registration, staff sign-in opening, login, application permission or decision about money, tax or stock.

## What has to agree
- The issued Customize form carries all eligible companies. The owner chooses each once. The approved change stores the selection. The release stores what the part contains so the company rows remain authoritative across a step back. An upgrade does not start a part for another company.
- The review counts the work of each company and names records only with the required read. On the locked switch the database compares the approved count and company states. After the first approved change the owner may also review one company, then say yes to that change alone with the live release locked.
- Ordinary pages get only a yes or no for an ending. Missing or unreadable stays visible. The writer keeps field values in a private map. It checks the recorded part and the actual company, including any shared-field agreement. A change after a form was opened requires a fresh press. Edits from a set use the same check. A calculation or check that would still use a hidden box refuses the setup.
- The database scope uses the existing `part_boxes_held`, `part_reads` and `part_go_live` entry points. Provisional migration 0522 adds internal helpers `part_work_directory`, `part_work`, `part_still_open`, `part_company_review` and `program_company_fills`, executable by postgres only. The ordinary program writer checks the required fixed values for this company even on direct calls. The application and `staff_member_closed_part` both close company choices and their saved review.

## Checks and limits
- The claim starts at `d83f99b783`, the isolated merge of approved STATEMENT, WALL and AWAY code. Keep operation reader 424 distinct. Renumber 0520 through 0522 as needed and preserve the customer, stock and opening checks at integration.
- On this branch the count supports open work expressed by the records of one company list and the shared sorts counted by `under_way`. A source needing a different reader cannot be approved until it has one. No real part has been turned on.
- Local checks passed three-company writes with a stale view, 25 form and read checks and 17 staff checks. The loader read 522 migrations. The migration controls passed all 13 architecture cases at `d40144c42b` after the inherited list was sorted. All 10,510 deliberate breaks still name live text.
- Independent review accepted `d40144c42b` after checking first choices, calculation reads and writes, set edits and direct program writes. The replay snapshot follows in `b0ca9ef944`. The joined branch regenerates it separately. The approval resolves the list once before counting companies.
- At `13dd47c29c`, 53123830943 passed both files, build and type checks. Both controls passed on 53123835791. At `0e7334a724`, 53124972761 passed the six targeted files, build and type checks. Five controls passed on 53124977350. The two early company breaks also stopped later steps of the same sequence.
- In 53126122545, the first choice and calculation controls passed. The program baseline failed before reaching the writer because the compiler compared the release’s sorted boxes with the registration’s original order.
- At `88c50385c9`, both use the release order. Reversed boxes gave the same release. Duplicate boxes and a changed fixed value failed as required. Both company breaks have a separate, complete first choice to exercise. Independent review accepted this correction.
- In 53127486811, the three company and order controls passed. The program setup tried to move to company choices without the owner's list. The database refused it. At `a7d6c3f8e5`, the fixture uses the owner's approval and verifies that the selected company is still waiting to begin before testing the outside program.
- 53128200249 passed both design-wide cases and refused the company case. The sandbox compiler cannot see a registration made in a test process. The fixture at `eae46151a6` supplies the declaration to the active test database as other test engines do. The signed app cannot choose either box. The owner's ordinary database call chooses this part for later and the test checks the actual state. Independent review accepted this as proof of program writes. The separate first-choice tests cover the activation path.
- The company program control was requested under 53129171467. Its result remains due.
- Reproduce with unit `part-put-away`, `parts-away`, `part-reads`, `staff-review-kinds` and PostgreSQL `part-go-live`, `part-reads`, `part-put-away` and `parts-away-program`. Full browser, timing, restore and joint suites remain with integration.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "PARTS-2-BEGIN-END", "base": "d83f99b7833ecaf023523174402b3721137fd5a2", "head": "eae46151a6ba20e26541cb21abf03f6bc8e6ac30",
 "changedPaths": [
  "apps/web/src/customize-screen.ts", "db/migrations/0522_part_company_review.sql", "db/schema.snapshot.json", "packages/canonical-model/src/normalize.ts", "packages/canonical-model/src/part-order.ts",
  "packages/canonical-model/src/part-statement.ts", "packages/canonical-model/src/parts-away.ts", "packages/customization/src/change-kinds/declare-engine-part.ts", "packages/customization/src/engine-part-plan.ts", "packages/customization/src/part-away-words.ts",
  "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/part-away-count.ts", "packages/postgres-provider/src/part-read-states.ts", "packages/postgres-provider/src/part-write-boxes.ts",
  "packages/postgres-provider/src/release-activation-service.ts", "packages/postgres-provider/src/staff-review-kinds.ts", "packages/runtime/src/part-reads.ts", "test/architecture/expected-red-live-target.test.ts", "test/evidence/PARTS-2-BEGIN-END.expected-red.json",
  "test/helpers/part-rows-world.ts", "test/helpers/staff-kind-fields.json", "test/postgres/part-go-live.test.ts", "test/postgres/parts-away-program.test.ts", "test/unit/part-put-away.test.ts",
  "test/unit/part-reads.test.ts", "test/unit/parts-away.test.ts"
 ],
 "symbols": [
  {"path": "packages/customization/src/engine-part-plan.ts", "name": "enginePartPlan"},
  {"path": "packages/postgres-provider/src/part-away-count.ts", "name": "companyQuestion"},
  {"path": "packages/postgres-provider/src/part-away-count.ts", "name": "decideCompanyPart"},
  {"path": "packages/postgres-provider/src/part-write-boxes.ts", "name": "partBoxesAway"},
  {"path": "packages/postgres-provider/src/part-write-boxes.ts", "name": "requireBoxesCurrent"}
 ]
}
```
