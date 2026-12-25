Verdict: ACCEPT
b07ff7aaaaa54553c9973ec4a59f6859f9876520

# Round 2, the three repairs (50bda0f31..b61e60498) and the commits after them (to b07ff7aaa)
By reading only; nothing was run, so I did not see the tests green or the controls red.

**No blocking point is left. B1, B2 and B3 are closed at every door named in round 1.**

- **B1, "Changes" by a tick: closed.** `record-changes-read.ts`: who reads the type by a tick alone is shown only the links in `sharedRecordRelationIds`; the record and each kind of line ask it separately. The rest says "left out", and an action that did nothing else is not named either. Who holds the right itself gets every link as before: `previewSharedRecord` answers only where that right is refused.
- **B2, the credit limit: closed.** `countsOthersRecords` stands in `#grantedReads`, the one place that gives `CREDIT_AMOUNTS`. Review, stop, warning, let-through, refusal and the edit of a line all get their rights there. It asks about the customer, the work, its lines, the charges and their lines, in the record's company. If the policy cannot be read, everything stays hidden.
- **B3, "Give numbers": closed.** Who sees only own records of the type is told `notAllowed` before anything is counted, in the list's notice, on the page and at the press. A hidden number is not told in the offer. A single record that is refused is left out, and the press goes on past it.

**Nothing that was right is broken, by reading.** The one new condition is true only for a person of whom every role that reads the type is kept to own records. A second role without that restriction lifts it, as elsewhere. All others keep the full sentences, all links, and the offer with first and last number; the older tests of those words are unchanged. The page's refusal has new words, and no test looks for the old ones.

**Tests.** Each says what it holds, and each has the full reader beside the restricted one (Ana reads "Normal → Do not supply", "CAD 4,800", the numbers; Ben does not). The credit test asks review, refusal, warning, line edit and let-through, and a colleague's deal without a price. Three tests for the notes' own list are in as well: a hidden field in "Changes", a tick beside a hidden field, a hidden number with two old records.
**Controls.** All seven of BATCH-270 and the changed `no1-right-to-press` match exactly once; over the whole tree (at b07ff7aaa) 7,205 places, none missing or double. Each takes away the very condition its test needs.

**The commits after b61e60498** (they came while I was writing; packages: two files, no apps, no db) are right too.
- `limitsEmptiedOf` now has its caller. The emptied limit is put among the documents as a change of the limit field, "0" to empty, by "automatic", at its own time. So it passes the same question as any other value: who may not read the limit reads only "left out". The function's own sentence is not printed. It is not shown when it stands behind older changes that are not on the page. The function is granted to the login that calls it. With its unit test, PostgreSQL test and control.
- The joined tests of the notes are in: a starting price in "Changes" with the rule on and off, and a colleague's files by their address with "Opens files" and own work only.

## Smaller points of round 2
1. **One door I did not name in round 1: Confirm of the built-in sales order** (`settlement-capability-executor.ts:1736-1754`). It adds the own types' agreed work and says by how much the limit is passed. Example: limit 5,000.00, Anna's deal 4,800.00, no invoice or other order. Ben, who sees only his own deals, confirms a sales order of 600.00 and reads "exceed the customer's credit limit by 400.00 CAD"; who knows the limit works out 4,800.00. It names no record. Not blocking: this sentence has always told its sum without asking who may read what is in it, and the bare yes or no can be tried out with other amounts too. The repair is small and best made in this batch: leave the amount out when the person sees only own records of a type that counts.
2. With rules for two kinds of customer, being kept to own records in one hides the figures of the other as well, and such a person cannot let that one through. Too strict, never too open; hidden fields already work that way.
3. The B1 test has a link on the record, none on a line (an address). Same function, so by reading right.
4. In the files test the signed bundle is asked with a made-up ID, so that one line could be refused for another reason; the list, the file and the added file prove the rule.

# Round 1, on 50bda0f319dcf60290d2558b9bb4d6e80eda4960 (Verdict: REVISE)
The join itself lost nothing of any piece. Three places where two pieces meet are open. All three were asked for in the pieces' own reviews; the list of joined work in the notes does not have them. Everything here comes from reading; nothing was run.

## Blocking points

**B1. "Changes" shows a link that a tick may never show (HISTORY-1 with ROLE-CHOICES-1).**
`packages/postgres-provider/src/record-changes-read.ts:771-778` (`readableOf`) counts every link of the type as readable. Who reads a shared record (Customer, Item, Location) only through a tick is not to be shown a link the company added: the page and the list leave it out (`sharedRecordRelationIds`), and the approver was told so.
Example: Customer "Zinnia Trading" has the company's own link "Supply rule", changed from "Normal" to "Do not supply". Sam holds only the tick for customers, and may read supply rules. The customer page does not show the link; "Changes" on the same page says "Supply rule: Normal → Do not supply". If Sam may not read supply rules, it still tells that the link was changed, when and by whom.
Repair: when the record is read by a tick (`previewSharedRecord` answers), only the links in `sharedRecordRelationIds` are readable, for the record and for its lines; otherwise "left out". One joined test, one control.

**B2. The credit limit tells the money of colleagues' records to somebody who sees only their own (CREDIT-LIMIT-2 with READ-SCOPE-1).**
`packages/postgres-provider/src/credit-limit-fact.ts:150-180` (`mayRead`, and the title of a record without an amount), fed by `module-runtime-interpreter.ts:5236-5247` (`CREDIT_AMOUNTS`). They ask for the read rights and the hidden fields, never whether the person reads only own records. Customize lets both stand on one type (`STAGE_CHANGE_KEYS.conditions` is `named` for own records).
Example: Projects are kept to own for the role Seller; Confirm has the limit; the customer's limit is CAD 5,000.00. Ben confirms his project of 600.00. The refusal says "agreed and not billed CAD 4,800.00", together 5,400.00: those 4,800.00 are Anna's projects, which Ben may not see. If one of Anna's projects has no price, the refusal names that project.
Repair: when the person reads only own records of any counted type (the work, its lines, the charges), do not add `CREDIT_AMOUNTS`, so that only "the limit is reached" is said, without amounts or names: in the review, the refusal, the let-through and the edit of a line (interpreter about 9617-9636) alike. One joined test, one control.

**B3. "Give numbers" counts colleagues' records and then sticks on the first one (NUMBER-OWN-1 with READ-SCOPE-1).**
`packages/postgres-provider/src/give-numbers.ts`: `offer` and `give` ask only for the right to edit (`mayGive`), and the list of records (`bare`, `following`) is every record of the company. For a record of somebody else the gateway throws `SemanticOperationPolicyDeniedError`; `reasonOf` (95-113) does not know it, so the press ends as a fault, and the record is not counted as tried. Nothing in Customize refuses the two together.
Example: jobs are kept to own for the role Technician. Ben has 2 jobs without a number, Anna 14 older ones. Ben's list offers 16 records with their first and last number. He presses: 0 are given, "stopped". Every further press starts at the same job of Anna's, so Ben's own two never get a number from him.
Also in `offer`: the first and last number are told to a role from which the number field is hidden; only `give` keeps them back.
Repair: `notAllowed`, before anything is counted, for who sees only own records of the type; no first and last number for who may not see the field, in the list's notice and on the page. Joined tests for both, one control. The test in the notes (hidden number, two old records) does not cover this.

## Known, still owed by the lane (product code, not only tests)
- `limitsEmptiedOf` (`credit-limit-zero.ts:191`) is called by nobody yet, so an emptied limit has no line in "Changes". The notes list it. It must ask for the right to the limit field and never print the function's own sentence by itself.

## Smaller points
1. Hidden fields in "Changes": by reading, the old and new values are already left out, because the page reads through the query gateway and what it withholds does not count as readable. The joined test of the notes is still needed: hide a price, change 85.00 to 90.00, neither number may come.
2. Own work only plus "Opens files": I found no way round, but did not follow every address of a file. Keep the joined test of the notes (list, file, signed bundle).
3. Eight older controls on texts in 0155, 0182 and 0198 look superseded by name (OO-1, BILL-CLAIM-VOID-1, DEFERRED-REVENUE-1). For OO-1 the text stands in a function that 0181 renamed. The other six were so on main already. I did not follow each one; `expected-red-live-target.test.ts` follows renames and will say.

## Compared and found right
- **Migrations 0297 to 0303**, no gap. 0297, 0298, 0299 and 0302 are their branches' texts byte for byte; 0300, 0301 and 0303 differ only where they had to. Only two functions are stated twice from 0294 on, and both last texts hold every earlier clause: `staff_part_waits` (0303: all rows of 0295 with prepaid costs and links over 24 hours, plus `approvalAmount`, `roleChoices`, `correctedTime`; the credit limit's branch had no row for it, its row is in `staff_member_closed_part`) and `inventory_book_history_movements` (0301 with COUNT-BOOKS' arms). `staff_member_closed_part`, `require_record_archivable`, `move_approval_stands` and its neighbours, `time_apply`, the functions of COUNT-BOOKS and ROLE-CHOICES and the posting functions of T3A: no clause lost.
- **TypeScript and SQL agree:** `onNoForm` and `partsHeld` against `staff_part_waits`; readers 209, 210, 211 and 221 to 226, each once, all in `reader-rungs.ts`.
- **All 18 merges**, hand-made resolutions in packages, apps and db: both sides kept. One `asRead`, READ-SCOPE's, with the company. `rolesIn(granted)` for a person, the AI employee (both sides) and scheduled work (both sides), so a tick lifts no restriction.
- **Pieces together:** a tick with own records or a hidden field; approval by amount with a hidden amount (Approve is refused) and with a credit limit (both are asked in the press, under the lock); reports over own records are withheld whole; the buying list and document tax are refused beside own records and beside a hidden field they name; a credit for corrected time names the invoice line, so T3A reads its tax from the invoice; a prepaid cost keeps its plan under T3A's; a count difference in a closed month is refused (`stock_difference_day`); the assistant is sent to the page for a posting with stock figures.
- **Real sign-in:** every new kind stands in the list of kinds that wait for their own review, the three new parts are closed until opened by name, the tax page is in the local demo only.
- **Tests and controls:** no control of any piece or of main is missing by name. All 7,197 places that controls change are found exactly once in the joined tree. The three controls of `staff_part_waits` name 0303. Of the tests, two names are gone, both rightly: "an invoice with sales tax is refused in words" (T3A makes it possible) and one widened and renamed by LOOKUP-KEEP-1 itself.

## Not read
Nothing was run. The `asked` list of the standing authority: I found no list by that name in packages or apps; `standing-authority.ts` is not changed by the join, so I compared nothing there. Not read in full: `customize-screen.ts` and `customization-service.ts` outside the resolved conflicts, generated files (snapshot, pins, part pairs, shards), the browser journeys, and everything the lane writes after this SHA.
