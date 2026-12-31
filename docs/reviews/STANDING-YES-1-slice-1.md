# Fresh read of SLICE 1 of STANDING-YES-1, b4343bd47d..aa2877782a

ACCEPT WITH MUSTS

Everything here is by reading only: no test, type check or database was run. Paths are under the repository, lines at aa2877782a. I found no way that an act happens twice, that books and stock come apart, or that a right, period or approval is skipped.

MUSTS
1. The person is not told what the program stated; for an email the review says the opposite.
   - Order 447bf8efe8, ruling 3: "the review shows it as stated by the program". The record tells the owner: "the person reads them as stated by the program and may change them".
   - The code only prefills the boxes (packages/postgres-provider/src/prepared-act-gateway.ts:120-127, 147, 166). The parts added in workflow-acts.ts:390-427 and 448-463 are "Prepared by the workflow" and "The workflow says", which is the program's own text. No sentence for a person says "stated".
   - Steps: a workflow proposes `northstar.steps:act.email_paper` with `answers: {address: 'someone@else.test'}`. The person opens Say yes, leaves the prefilled box and goes on. The review says "This address: Typed by you, not the address of Ona."
   - Why: packages/runtime/src/document-email-words.ts:66-76, called at send-paper.ts:515-521. `byButton` holds only what the company put on the Say yes button (step-engines.ts:2154-2156), never the program's value.
   - It is the value that decides who gets the paper. No test states an address.
   - Smallest cure: `prepared.read` returns which asks still hold the stated value. `readEngine` adds a facts part "Stated by the workflow: <label>: <value>" on form and review, and the address line gets a third wording. One test with a stated address.
2. (Small. Only tests read `nature` today, so no harm yet.) Two catalogue rows are wrong, against order 2b1cd1f1ba point 1 (a third answer, "the design decides").
   - `issueBill` gives only money, so stock counts as no (packages/canonical-model/src/step-catalog.ts:2115). Issuing a supplier's bill whose price follows the goods changes the value of stock (db/migrations/0348_bill_price.sql:377-445, bill_price_book 1436-1454).
   - `fillLines` is `nature('none')` (2621), though it writes lines on whatever type the design names; those may carry money or stock.
   - Cure: `stock: 'design'` for the first, "by design" for the second. Slice 4 will sign standing yeses by these words.

SHOULDS
- A. SQL asks `preparesMore` only at doing (workflow_take_proposal, 0445). `workflow_open_proposal` (0394:129-158) and `program_ask_open` (0441:1511-1552) do not ask it, nor do the rows functions. The day answering workflows opens, new acts will be prepared, listed and shown with figures, and only the last press says "closed". workflow-prepared-acts.test.ts:297-320 shows exactly that. Ask the word there too.
- B. Control `sy1-prepares-more-closed` probably expects the wrong word. If the act goes through, the test fails at line 318 with the printed answer `{"kind":"done",...}`, which has no "refused" in it. The runner matches that message (test/helpers/expected-red.mjs:712-718). I could not settle it by reading, and the record does not say either control was run red. Run it once before joining.
- C. The prepared review of an Issue tells less than the ordinary page: no credit-limit words, no "billed record not in a billed stage", no held warning, no expiry days of arriving lots (surface-runtime.ts:12222-12261, 12371-12423, against workflow-answers.ts:1197-1209, 1361-1371).
- D. An Issue that needs an approval can be prepared. workflow-rests.ts:87 looks only at a move's approval or `changeApproval`. It is refused at the press unless approved (open-item-capability-executor.ts:1795-1832), so nothing is skipped, but this path does not lead the person to asking for it. Refuse it at preparing, or say where to ask.
- E. With several cash accounts the ordinary page asks which one (surface-runtime.ts:12450-12466). The prepared act has no such question and is refused every time.
- F. `recordLines` stops once more than 500 lines are found (record-lines-read.ts:106) and `pressed` does not look (workflow-answers.ts:1301-1323), so "Its lines: N" can name too few. The digest still covers all.
- G. Someone who may send only to the address on record is stuck when the program states another: send-paper.ts:349-351 refuses it, the box is closed, and the stated value comes back each time. Drop a stated value whose box is closed.
- H. An owner can tick for an app the right to ask for a slip, but each such ask answers "not here": app-alone.ts:186-188 uses the host type, SQL 0441:1527 the slip type.
- I. An engine act that nobody in the company may do waits for ever and nobody is told. Only the comment in 0445 says so; the record should.
- J. `disposeOfAsset` may be prepared, though 447bf8efe8 ruling 10 says it "stays closed". The design reads that as closed for a standing yes only. Ask whoever gave the order.

THE TEN QUESTIONS
1. CLOSED: yes, today.
   - Doing is shut in SQL twice (0394:196 and the new word). Listing and showing are shut for workflows (0394:408, 421, 435, 497, 529) and apps (0441:1586).
   - Preparing has no SQL check of its own. It is shut because `saveWorkflow` can never be opened there (0277:16, 0326:915) and app connections are closed outside demo.
   - Move, set a field, archive, restore and make once are not "more" and work as before. The assistant gets nothing new. Apps may now ask for the design's issue, bill and stock acts, as the record says.
2. ONCE: yes.
   - The proposal is taken under a row lock; act, receipt and "done" are one transaction (0394:239-276). The proposal's id is the key, or the key is derived from it. That covers a double press, two people and a crash.
   - Every listed engine joins that transaction. The only writes on another connection are approval attestations, bound to the attempt (open-item-capability-executor.ts:1374-1394); after a rollback they are unusable.
   - An email is queued in the same transaction, so a rollback removes it. Only the PDF made for the review stays.
3. WHO: rights are asked at the press, not taken from preparing (prepared-act-gateway.ts:75-87, workflow-answers.ts:976-997), and `invoke` asks again. The company is forced to the proposal's own. Lines the person may not read withhold the whole review (1285-1308).
4. READ = DONE: yes.
   - Design acts are run again and the digest compared (1376-1408). It covers release, revision, seen records, changes, figures and made lines. Engine acts compare again under their own locks (`stillAgreed`).
   - `person` values are dropped at preparing, at reading and in the input. I found no spelling that gets a reason or acknowledgement through. A stated value is not shown as stated: must 1.
5. MONEY AND STOCK: same writers and executor as the ordinary button; closed periods, currency and approvals hold. An unanswered "bill again?" on a credit becomes "not billed", and the review says so. The gaps are in what is told (C, E).
6. CATALOGUE: `nature` and `said` stand once. I compared more than fifteen entries; two are wrong (must 2). An act without `nature` returns null (workflow-rests.ts:133-163), but no shipped code yet turns that into "money, stock and a right". It may not be prepared, so it is harmless now.
7. OLDER THINGS: buttons and copies are unchanged; the copy still checks its line limit.
   - Two visible changes: move questions now come in label order, not declared order (act-asks.ts:109-114); number, money and quantity questions get a form where there was none.
   - The changed older tests follow the order: company-rule leaves the new marks out of its digest, lost-unit-design now accepts money, told-doors has a new door. The G12 control text stands once.
8. TESTS: not shown by any test are "read as stated by the program" and a stated address. `sendReminder` was never run joined, though the record says every other act was. Asset disposal, bank line, cost waits, over-time recognition and link change were only thrown away, never kept. Both new control texts stand once in their files. Control 1 breaks what it claims; control 2 see B.
9. RULE ZERO holds: gateway, catalogue and migration name no page or type. Speed: offers are worked out once per release; an ordinary press pays one lookup; a company without programs pays nothing. An older page server beside the new database shows nobody the new rows. An older worker I did not check.
10. LANDING, against origin/packet/BATCH-298 at fd688a6a0e:
   - 0445 is taken there, numbers run to 0452, and the program door is now 0450. This migration must come after both. Change the control's `file` and the schema snapshot with it.
   - Its text exchanges raise if another batch changed the same place. That is good: do not loosen them.
   - workflow-answers.ts collides in meaning. 298 adds the company's warnings to the digest in `read` and `yes`; here `yes` was rebuilt around `taking`. Put the warnings in both digests.
   - `CLASSIFIED` is 3053 there and 3009 here: count again. Also merge step-catalog.ts, surface-runtime.ts, serving-gateways.ts, package.json, run-matrix.sh, ci.yml.
   - A live workflow that proposes an act that asks something is suspended at the update (1A record). Tell the owner.

NOT CHECKED
How an older worker treats an engine act it does not know; whether every refusal inside a joined transaction reaches the person in words; the page in a browser; ci.yml and the schema snapshot; run times.
