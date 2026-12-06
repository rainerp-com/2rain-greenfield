VERDICT: MERGE
Confirming review, BILLING-BINDINGS-1A fix round 1 (code 750cc66ab; record at tip fcb6ae57b). Read-only, nothing run.
D1-D5 and the button ruling are fixed in substance; no new silent harm found. One record phrase should be corrected
with the merge (item 7); 8-10 are follow-ups. Code paths at 750cc66ab, record lines at fcb6ae57b.
1. D1 fixed. docs/execution/packets/BILLING-BINDINGS-1A.md:56 shows a complete `ids` object (stem + seven IDs, the
   required keys in packages/customization/src/billing-binding.ts:32-40) and says a bare `{}` fails the parser.
   R16 runs before apply (packages/postgres-provider/src/customization-service.ts:1776-1782), so the order holds.
2. D2 fixed. Record :13 and :42: the company control kills the unit compile case; the South proof has no control.
3. D3 fixed. test/postgres/billing-binding-button.test.ts:283 drafts the example through the real service and reads
   the member-built quote: closed 48-hour order due at 90.00; open order not due, 0. No control guards it.
4. D4 fixed as asked. packages/customization/src/render.ts:1514-1524: one clause per component that states timing;
   asserted for advance + keep (test/unit/billing-binding-customize.test.ts:662).
5. D5 fixed. button.test.ts:89 calls CustomizationService.draft with IDs and gets the exact refusal; control
   bb1a-r16-service-unwired (test/evidence/BILLING-BINDINGS-1A.expected-red.json:135-151).
6. Button ruling met. No apps/web file changed. With drafts, bindRatePlan labels the four actions and adds one
   single-step record Task, recordId and revision from the record (packages/customization/src/apply/
   billing-binding.ts:412-420, 494, 512-552); the existing block offers it (packages/canonical-model/src/
   popup-actions.ts:254-309) on the existing screen (apps/web/src/customize-screen.ts:2202). Tests: unit :275
   (offered; the owner's button compiles; control bb1a-generate-task-dropped) and button.test.ts:305-393 (offered,
   activated, nothing drafted before Confirm :383, then 90.00 :393). Only Generate gets a Task (record :27, sound).
NO NEW HARM (by reading)
- Grant: the Task adds no permission; Generate keeps its own. Person: Generate stays o1 + humanRequired as literals
  (billing-binding.ts:495-496); the invoke grant check is untouched (packages/runtime/src/semantic-operation-
  gateway.ts:1306); the A14 control still kills. The assistant can draft a button, but a person approves and presses.
- Replay: Task and step IDs are the recorded Generate ID with `:operation.` swapped (billing-binding.ts:519, 538),
  never the stem; a clash refuses before anything is saved (:520-524).
- Amount, company, timing: no pricing or scope code changed; timing is still only what the business writes. The
  main merge 07c16c7c7 hand-resolved one line (package.json test:unit keeps both sides' test files). Benign.
RECORD AND FOLLOW-UPS
7. Record :58 (step 6): an order "from two days ago to yesterday" drafts 90.00. The test proving 90.00 runs three
   days ago to yesterday, same clock time (button.test.ts:219-222). Billing counts elapsed days (packages/domain/
   src/billing/cover.ts:38-49), so at equal clock times the record's order is one day: 45.00 by my reading.
   Fix the phrase: "from three days ago to yesterday, same time of day".
8. render.ts:1518 prints nothing for a component with no timing, so the shipped example's preview stays silent on
   when it bills (arrears). Smallest fix: print "bills in arrears" there too. Arrears and refund wordings untested.
9. A9 (billing-binding-customize.test.ts:735-743) checks replayed operation IDs only, not the Task or step ID.
10. In the rental walkthrough as written, S22 is accepted at apply but still refused at compile (invoice made in
   an earlier change; record :29). Honestly recorded; owed before the first tenant.
GATES: full CI 47622448008 green on 71981e611 (750cc66ab + record-only commit; 81 passed, 2 skipped by design); tip
adds one more record-only commit. 47621391194: ten controls green; 47621387398, 47621389251 green, all at 750cc66ab.
COULD NOT VERIFY
- Nothing run locally: item 7's 45.00 and the A1/A3 byte equality rest on reading and CI.
- "Kills exactly": control logs show only the checker's line (killed as declared, restored), no per-test list.
- Whether the web Confirm in the button test is the humanRequired grant step or the plain Task review; who sees the
  button (I read the eligibility rule, gateway :1099-1106, not its caller); an assistant session end to end.
