VERDICT: FIX (8 numbered fixes below; 1-5 block the merge, 6-8 may be fixed or honestly owed in the record)

PLAIN SUMMARY (for the owner)
The safety core is sound: the AI gets no tools, sees only field names of a form this person may save, never record data, and nothing is saved without a person pressing Save.
Files go through the existing virus scan, only the uploader can read them, and they are wiped when the fill ends; the database part is tight.
It is not ready to merge: the button appears on every form even where the feature is not switched on, bank/payment fields are not kept out as the design promised, and one path drops the "Check this" mark from an AI-read number.
Several promises (pop-ups, edit forms, other-company refusal) have no test, and the "send files to the AI" switch is a fixed value in code that no owner can change yet.

Read on origin/packet/FILL-FROM-FILE-1-S1 (head c8ccc2684, base aae9fe1a0): the record, the amended note, the design read with
its ruling, 0138 in full (and diffed against 0136), form-fill.ts, file-read.ts, file-read-store.ts, the adapter changes, the
browser block, the wiring, all three test files and the expected-red file. Read-only; nothing run (no pnpm, no Docker by
instruction), so every statement about a control going red is from reading the code, not from a run.

=====================================================================================================
FIXES
=====================================================================================================

1. The button is offered where nothing is behind it (blocks; question 9).
   - renderFillButton is called unconditionally on every record form (apps/web/src/component-registry.ts:2241) and every
     pop-up entry step (apps/web/src/surface-composition.ts:2949). The route exists only under LOCAL_DEMO with a scanner
     (apps/api/src/composition-root.ts:291-306) and only when there is no staff transport (apps/web/src/app-server.ts:156-157).
   - Traced: everywhere else the POST falls to the ordinary page handler. That handler reads a body only when its type is
     application/x-www-form-urlencoded (app-server.ts:1012-1018); the fill sends the file's own type or JSON, so the body is
     ignored and nothing is written. The person gets the page's HTML back and the button shows a parse error. Not harmful,
     but a visible button that cannot work, on every form of every non-demo install.
   - Pop-ups: the route calls availablePopups without the booking resolver (form-fill.ts:379-385), so a pop-up whose
     condition is a booking read shows the button and always answers 404.
   Fix: render the button only when the route is composed for this request, and pass the same resolver the page uses.

2. Bank and payment fields are not kept out, and the record does not say so (blocks; questions 5, 6, 9).
   - Note section 3.2 subtracts the neverFill list and section 3.8 names it as an injection defence (bank account, IBAN,
     payment terms). fillableFieldIds (form-fill.ts:102-129) has no such subtraction, and the owed list (record lines 71-72)
     does not mention it.
   - Enum and yes/no values skip the "value appears in its snippet" check (packages/runtime/src/file-read.ts:329-332), so
     they come back "sure" and unmarked. The Contact record type carries payment terms as an enum
     (packages/domain/src/party/definition.ts:120, party/workspace.ts:363-369). I did not confirm it is in party_form's
     fillable set; if it is, a forged invoice can set it with a plain "From file" mark.
   - "Identifier" is guessed from English words in the field id (file-read.ts:235-249). It catches tax_number, iban,
     account; it misses ids such as phone, email, licence, plate, vin, po, and any id using "-" as separator.
   Fix: ship the Recommended neverFill preset in s1 (a constant beside FORM_FILL_RECOMMENDED is enough), or list it as owed
   and mark every enum value on a money-related field "Check this". Say in the record that identifier marking is a name guess.

3. "Check this" is lost when the person takes the file's value over an existing one (blocks; question 6).
   In the browser's mark() (apps/web/src/surface-client.ts, the branch "File says: ..."), a field that already has a value
   gets a button; pressing it sets the value and then clears every mark. An AI-read amount lands with no highlight and no
   "Check this". The source line is appended hidden and nothing in that branch ever shows it, so the person cannot see the
   words it came from either. On edit forms this is the normal path.
   Fix: after the replace, mark the field exactly as a fresh fill (check tone, source reachable).

4. Read stages leak and can lock a person out for an hour (blocks; question 3).
   - start() retires stages only inside the try that opens at form-fill.ts:544. Refusals before it (target 404/403 at 531,
     owner switch at 535, wrong file count at 539) leave the stages live.
   - The browser stages files one by one; if file 3 is refused (virus, type, size), files 1-2 stay live and nothing retires
     them: the fill route has no "discard" action.
   - 0138:236-243 allows 5 live read stages per person. Two failed attempts and the person reads "You are already filling
     from as many files as one fill takes" for up to an hour, with nothing to close.
   - Record line 72 admits only the owner-switch case, which is the one case that cannot happen (staging is refused too).
   - Expired bytes are nulled only when someone in that business next stages a file (retire_document_upload_staging(NULL),
     0138:109 and :232). No sweeper was found. An expired stage cannot be read, but its bytes can sit in the database.
   Fix: retire on every exit of start(); add a discard call the browser uses on a partial failure; state the sweep rule.

5. Critical claims without a test or a control (blocks; questions 8, 9).
   - C8 (company from the page, not the request): no control and no test. The only form tested (party_form) is "shared",
     so the company path never runs. The note's slice table assigns C8 to s1a.
   - Claim 3 (pop-ups: userEntry only, only when offered) and the pop-up's own 403 (form-fill.ts:388-389): no test at all.
   - Claim 4 on edit (record read as the person, precondition, form-fill.ts:415-424): no test at all.
   - C3 and C1 have tests but no expected-red entry. C1's test compares the rendered marks with the offered set on one form;
     the note's mutation (drop the inputFields intersection) is not recorded.
   - fill-c5: with 'read' admitted the call is still refused (random record id, and the shape CHECK would refuse the insert);
     the test goes red only because the hint changes. It proves the kind list, not "the fill writes nothing". The note's C5
     mutation (the route invokes the operation, record count +1) is missing; the unchanged-counts assertion has no control.
   - fill-c2's subtest replaces the gateway's previewTaskEligibility with a stub that answers "ineligible". It proves the
     route asks the gateway and obeys; it does not show a real person without the role being refused.
   - The pool subtest asserts only the 5-file cap and depends on stages left over by earlier subtests. The 10/12/16 MiB
     limits and "outside the form pool" are asserted nowhere.
   What holds: fill-c2, both fill-c4 and fill-c9 are real discriminators. Each removes one refusal and its named subtest
   fails on its own message. In both C4 mutations the function's parameters stay referenced (policy and upload are still
   used; the dropped term is i.principal_id, not a bound parameter). In the C5 test all eight bound values are referenced.
   Fix: add tests and controls for C8, pop-ups and edit; add C3 and the real C5; assert the pool limits on a clean state.

6. With a stored layout, or a collapsed section, the fill and the form disagree (question 1).
   - With a layout the renderer draws only the fields the layout places (component-registry.ts:3305-3320), but the model's
     schema and data-fill-fields use the whole set. The AI is told the label of a field this form does not show. No value
     can land (the browser finds no control), and no first-party form has a layout today; a Customize layout would.
   - Fields under "More details" are filled while the section stays closed, so a person can save a value never seen.
   Fix: intersect with the layout's placed fields in fillableFieldIds; open the section when a field inside it is filled.

7. Spend metering is soft (question 7, usage rows).
   - A stopped or failed read logs 0 tokens and 0 cost (form-fill.ts:609-646), though the provider has billed the input.
     Closing the page early keeps a person under the daily cap for ever. One stage set can also feed parallel starts.
   - fileReadCost uses the under-100K Haiku price always; the adapter's own comment gives 5x above 100K tokens, which is
     where large PDFs sit. The 20-page cap is owed, so large PDFs are possible.
   - A reply cut off at the output limit is reported as a complete fill, with no notice.
   Fix or owe: count a started read against the cap (a floor from file size is enough), price by tier, say when cut off.

8. Record corrections (question 9).
   - "If the owner turned off 'send files to the AI provider', the button says so" (record lines 16, 27-28): no owner can
     turn it off. The value is a constant, and the renderer is never given the injected settings, so with the switch off
     the page would still draw the live button and the reason would appear only after a file is picked (inferred from
     the code; the test looks at the page only after switching back on). Line 43 says this; the owner paragraph should too.
   - "Never the body" (line 25): the company is resolved from the "page" string the browser sends in the body or query,
     then proved against the person's workspace entry. That is as safe as the page itself; the wording overstates.
   - A9 provider facts (structured output with files, streaming, effort, model id, prices) have no evidence in the packet:
     no live run is recorded and the eval is owed. The real adapter path is unproven until s1b's first live case.
   - The pop-up's field labels are derived from field ids, not the pop-up's own labels (form-fill.ts:398-404).

=====================================================================================================
ANSWERS TO THE NINE QUESTIONS
=====================================================================================================

(1) Field filter. Sound, with fix 6.
 - Entry point: previewTaskEligibility (form-fill.ts:364-371), and it is the right one. It is what offeredSurfaceOperations
   uses (surface-runtime.ts:1666); previewEligibility would refuse every form whose operation needs human confirmation.
   The fill route is stricter than the form: the form previews only role-restricted operations, the route always checks.
 - What is filtered is the renderer's real source: formFieldIds(surface) filtered by operation.inputFields, then the
   contract's writableFieldIds, minus assigned, derived, resolved and (on edit) create-only fields, zone-bound date-times
   and non-fillable kinds. The renderer and the route call the same function.
 - Other role: 403 before staging, reading or the model, on both stage and start. Other company: the company must be the
   person's own selected, active one, and on edit the record must be readable in it, else 404. Not tested (fix 5).
 - Read-only: no such layout concept exists on main; stated honestly at record line 46.
 - The server admits back only keys f1..fn of that list. The model sees field labels, help text, types and, for enum
   fields, the option ids (file-read.ts:199); it sees no field id and no record value. The unit test checks field ids only.
 - Storage floor (document_operation_granted) is deliberately loose: any tier-o0 operation on the record type. The route
   is the exact check. A form whose only operation is not tier o0 would pass the route and be refused by the floor.

(2) Nothing saves without the person. Holds.
 - The route calls no operation invoke; it writes read stages and fill log rows only. The browser never submits.
 - The synthetic "change" event the fill fires only marks the record form dirty. In a live-review pop-up a filled select
   starts the pop-up's existing "prepare" request, the same one a person's own change starts; it is sent only when the
   form has a prepare button, and applying still needs the person's click. Filled text inputs do not refresh a review
   already on screen. What prepare stores on the server was not read. Worth one test with fix 5.
 - A read stage cannot be claimed by a record write: stage_document_upload refuses the kind, publish refuses any non-attach
   kind, apply_form_documents needs formCreate/formEdit and a record id.
 - Outside the demo the unhandled fill POST writes nothing either (fix 1, traced).

(3) Files. Sound, with fix 4.
 - Path: validateDocumentContent (PDF, JPEG, PNG only), then stage_read_upload, then the existing scanner with its own
   branch. Limits: 10 MiB a file, 12 MiB and 5 files a person, 16 MiB a business, under the 40 MiB cap; 5 files a fill.
 - Who can read it: only read_read_stage, only the uploader, same tenant and environment, live, clean for the current
   scanner policy, same release fence and policy epoch. The runtime role has no table access. The route also refuses a
   stage staged for another record type or company (form-fill.ts:549-553). Another person or tenant cannot reach it.
 - Life: 1 hour; wiped when the fill ends. Exceptions are fix 4.
 - 0138's rewrite of stage_document_upload differs from 0136 in exactly three lines (the two pool sums and the 20 MiB
   share); the scanner function gains only the read branch.

(4) Owner setting. Honoured on both server paths: stage (form-fill.ts:504) and start (:535), before any byte is read, the
 model built or a log row written. There is no third path to the provider. But see fix 8: it is not yet a setting.

(5) Prompt injection. Contained to "wrong text in an unsaved field".
 - The read call passes no tools. Output is schema-closed; a key outside the list, a duplicate key, a malformed object or
   a value the field's type refuses is dropped. Nothing the model returns is executed or used to choose a field, a file,
   a route or a model. The browser writes values, snippets and file names with textContent and .value only.
 - What a hostile document can do: put any text that fits into any offered text field, and pick any enum option, marked
   "sure" when it writes a matching snippet. That is why fix 2 matters.
 - The file name (120 characters, attacker-chosen) is placed in a text part beside the file. Low risk; noted.

(6) Numbers. Money, quantity, decimal and whole-number fields are always "Check this" when the setting is on; a value not
 found in its own snippet is "unsure". No number is rewritten by the server: "1,200.00" and an over-scale value are
 dropped, never rounded. Gaps: fix 3 (mark lost on replace) and fix 2 (identifiers by name guess).

(7) Migration. Sound.
 - form_fill_log: RLS enabled and forced, no policy and no grant, so no role reads or writes it directly; the two
   SECURITY DEFINER functions are the only door. This works only because the functions' owner bypasses RLS, which the
   staging table already relies on; if the owner did not, the first log write would fail and the fill would stop (it
   fails closed). Tenant, environment and person come from the request identity, never from an argument. A usage row
   needs its own sent row by the same person for the same form. Update, delete and truncate are refused by trigger. The
   sent row is written before the provider call (form-fill.ts:583).
 - Every new SECURITY DEFINER function sets search_path = pg_catalog, pg_temp, qualifies platform objects, is revoked
   from PUBLIC and granted to north_star_runtime only. document_operation_granted is revoked from PUBLIC, not granted.
 - Number 0138 is provisional (record line 8); renumber at integration. db/schema.snapshot.json was not reviewed.

(8) Controls. Four of five are real; fill-c5 is weak; C1, C3, C8 and the real C5 are missing. See fix 5.

(9) Claimed and not shown; owed items.
 - Not shown: pop-ups, edit forms, company refusal, pool sizes, the live provider call (fixes 5 and 8).
 - Owed items at lines 42-44 and 71 are honest as far as they go (eval, speed, page cap, settings from ai_settings).
   Missing from the list: neverFill (fix 2), the stage leak beyond the owner-switch case (fix 4), metering of stopped
   reads (fix 7). Half-offered to people: the button itself (fix 1) and the owner switch wording (fix 8).

NOT VERIFIED
 - No test was run. Provider behaviour, model ids and prices were not checked against the provider.
 - What the pop-up's "prepare" stage stores on the server.
 - Whether payment terms is in party_form's fillable set; whether a layout must place every form field (no rule found).

## Orchestrator ruling (2026-12-11)

FIX: apply 1-5 (blocking) and 6-8 in the same round where small; anything left in 6-8 is named in the record as owed. Bank and payment fields stay out of the AI as the design promised. The "send files to the AI provider" switch: the owner settings table (ai_settings) arrives with AI-EMPLOYEE-S1, not yet merged; until then the fixed value must equal the Recommended preset (on) and the record says the switch becomes an owner setting in the slice after AI-EMPLOYEE-S1 merges. Confirm read (Mythos) after the fix round, then a train.
