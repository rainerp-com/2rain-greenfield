Verdict: REVISE
191bad1aa6981e145f624041a80eeb5dac98d231

# ROLE-CHOICES-1, first full review (read only, nothing run)

Base 28e63b0b0. The core is sound: rights, stock without cost, shared lists, who may tick, the owner's figures.
Two of the three points are about files, one about links the company added. All three are small to repair. Nothing is open in the real sign-in today (`roleChoices` waits in the form, the worker and the database).

## Blocking

### B1. "Opens files" gives a signed paper that the role may not read
- **Where:** `db/migrations/0130_contract_signatures.sql:1004` (`signature_staff_bundle`) and `packages/postgres-provider/src/document-attachments.ts:401` ask only: view and download of files, and the read of the record. They do not ask `document_generated_allowed`, which the ordinary list and download do ask (0060:362, 381). Until now only the owner's seat held these rights; the tick (`0294:64`) gives them to ordinary roles.
- **Promise broken:** the tick's sentence (`role-choice-words.ts:136`), which the approver signs, and the record's table: "not a paper made here from records this role may not read".
- **Example:** Tom, technician in company A, may view Jobs, not the price lines of a job, and has the tick "Opens files". Job J-1 has a contract PDF made from its price lines, signed by the customer. In the files of J-1 Tom does not see it. In the section "Signatures" of the same page he reads the file name, the signer's name and time, any reason for a void, and the link "Download signed receipt". The ZIP holds the whole PDF with the prices, and the signer's receipt.
- **Repair:** in `signature_staff_bundle`, and for `can_download` and `file_name` in `signature_record_lines` (last text 0232:88), ask that the person holds the read of every source of the paper. Do not simply ask `document_generated_allowed`: it also compares the design, so a later design change could close old signed papers to the owner. Then say in the tick's sentence that the signatures of a record (who, when) are seen, and the events of its customer links.
- **Test:** in `role-choices-files`, a signed job paper with lines the role does not read: no name of the paper, no link, the bundle refused by its ID; the owner still gets it, also after a design change. A control that takes the new question out.

### B2. "Makes the PDF of such a record" is not true for any staff role
- **Where:** `role-choice-words.ts:138` and the record's table ("the PDF of a record too").
- **Why:** each paper reads the company's name through `legal_entity_get` as a shared record (`document-company-brand.ts`, `companyId: null`). That needs the right in ALL companies: asked by the query gateway, by `authorizeGenerated` (scope 'shared') and by 0060's last lines. A staff role is always held in ONE company (0118:7), so all three refuse. The same check hides every paper made here from the person's file list, also one made only of records the role reads.
- **Example:** Carla, counter clerk in company A, has "Opens files" and "Adds files" and reads Orders with their lines. The approver signed that she makes the PDF. She presses "Generate PDF" on order O-7 and is refused; the PDF the owner made of O-7 is not in her list.
- **Repair, smallest:** say what is true: photos and files that people added; no paper made here, neither made nor opened. Or let a role read the name of its own company for its own paper: that is a new right, so it needs its own yes.
- **Test:** a one-company role with both ticks and all reads of the paper: generate and open, with the answer the sentence promises. No test of this packet makes or opens a PDF today.

### B3. A link the company added to a shared list is shown, while the form says own fields stay hidden
- **Where:** `packages/runtime/src/semantic-query-gateway.ts:2917` (`asksForSharedRecord` lets `relationLabels` and `relationTargets` through) and `:2949` (`sharedRecordResult` cuts `values` and `displayValues`, never `relationLabels`). The narrower box for names refuses every link (`asksForNamesOnly`, :2985). `keptHidden` / `ownFieldsNotShown` (`role-choice-words.ts`) name own fields only.
- **Promise broken:** "Fields your company added stay hidden, because they could hold bank details" (:117-118); request: anything a tick opens beyond its list blocks.
- **Example:** the owner added to Customers the link "Risk class" to an own shared type "Risk classes" (Customize allows it, `apply/link.ts:88`). Carla has the tick "customers" and may view Risk classes. Her customer list shows "Do not supply" beside Alpine Office, and she can sort and search by it. Without the right on Risk classes she gets no name, but the record's read may still state the linked record's ID.
- **Repair:** for a record shown by a tick, refuse or cut every relation that is not one of the platform's own on that type (list labels, targets, scope, sort), leave its column out, and name such links beside the own fields in the form and the approver's text.
- **Test:** own link on Customers and on Items: list, sort, search, record page, export for a person with the tick only; and the sentence names the link. A control on the cut.

## Checked and found good
- **Stock without cost:** review, page, slip, history and answer carry no amount, no zero, no coverage. The digest is made of the hidden book, not of an amount. Every refusal of the calculation is one fixed sentence, but for three that name no figure. READING a cost still asks `inventory_valued_route`, unchanged; only the calculation of a press and its booking ask `inventory_press_route`.
- **Restated functions:** all eleven start from the LAST text on main (28e63b0b0 and b2e761bc9 agree). I compared them line by line: only the declared additions. **No clause was lost.**
- **Shared lists:** hidden fields leave the query before search, sort, filter and sum. No totals, no list made of figures, no map or diary. Files, statements and customer links of shared records still ask the strict right.
- **Who may tick and give:** one scope at draft, request, review, signing and go-live. A manager who is not the owner gives a role only within the pairs they hold (0118), ticks included. A role inside a set is never admitted. A tick taken off is lost at go-live (0217 compares pairs), also on an open page.
- **Owner's seat:** only `staff-owner`, add-only, only report rights, no export.
- **Older controls:** the 42 older ones that changed keep their protection. All but three are only pointed at 0294; those three follow the changed text and still take the same guard out. Each original stands once in its file. The 16 new ones hit what they name.

## Smaller points
1. `0294:243`: the ticks for items, customers and locations stand in for the read of ANY stock press, also Receive and Send back, not only Take. The button's own right and the other reads are still needed, but the sentence says "Reads only; changes nothing" and the comment speaks of taking. Limit it to `issue` and `return`, or say it.
2. `staff-role-draft.ts:350`: a failure of `staff_role_waiting` is not caught, so a side note can stop the whole role form for every company. Catch it. The list also stops at 200 without saying so.
3. The form shows the closed sentence and the "newer version" note to companies that never used a tick. The grants are the same bytes; the page is not. Say so in the record.
4. With "reads figures", each new field or report makes a wider version, so the role must be given again each time. Say it beside the box.
5. A report over a list opened only by a tick stays closed (`linkShown` leaves the source out). The table says "each report over a list it may read". Safe, but correct the words.
6. `role-choices-files.test.ts:140`: `refused` accepts any error. The page of a customer reads `party_credit_get`, which the files service may refuse for another reason, so "the files of a shared record stay closed" may pass without proving the right. Ask for the exact refusal, and use a location or an item as well.
7. Worth a control each: reading a cost stays apart from pressing (put the press function in the slip's read); the seat's report rights go to no other role; a tick taken off is lost at go-live.
8. The record still has `@@GATES@@`, `@@CONTROLS@@`, `@@NOTVERIFIED@@`.

## For the join
- **`staff_part_waits`: a real trap.** BATCH-269 restates it in 0295 (`spreadCosts`; a customer link open for more than 24 hours). This packet carries 0293's text. Renumbered to 0302 as it is, it would quietly reopen both. Take the last text and add only the row `roleChoices`. Compare all eleven functions again with the then-last text.
- **`staff-review-kinds.ts`:** keep both changes: `roleChoices` in `partsHeld`, and 269's two new clauses in `onNoForm`. A tick is not an `onNoForm` part.
- **`staff_member_closed_part`:** not touched here, and no row is needed (a role is never a member of a set). CREDIT-LIMIT-2 restates it; keep that text.
- **Reader 219 is taken** in the operation table by `COST_SPREAD_OPERATION_READER` in BATCH-269: give `ROLE_CHOICES_OPERATION_READER` the next free number. READ-SCOPE-1's 219 is in the query table, no clash with this one.
- **READ-SCOPE-1, `current-policy.ts`:** it calls `rolesIn(result.rows)`. After this packet those rows also hold the ticks. It must use `granted` (also for the AI employee and scheduled work), or a role with only a tick counts as one that reads the type, and may lift another role's restriction. Test: a tick in one role, a hidden field on Customers in another, two companies.
- **READ-SCOPE-1, query gateway:** `hidden` must be the union of the withheld fields and `notShownFields`; `linkShown` must stand after its refusal of reports over own records. A person with own records only and "Opens files": a colleague's job by its address gives no list, no file, no signed bundle.
- **LOOKUP-KEEP-1:** it adds totals to `answeredFields`; keep that with `notShownFields`. A starting value read from an item or a customer by a person with the tick only must give shown fields only, never a cost; test it. Both packets use shards from 356 on: pack again.
- Renumbering 0294 also moves the file in every re-pointed control, the snapshot, the part pairs and the pins.

## Not verified
Nothing was run: no test, control, database or browser. B1 to B3 are read from the code, not reproduced. I did not follow every refusal of the kernel after a press, the assistant's answers and the notifications for a person with ticks only, or the packing of the shards. The gates and controls of the packet were still running.
