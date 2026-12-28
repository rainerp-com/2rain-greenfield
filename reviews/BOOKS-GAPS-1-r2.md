Verdict: ACCEPT
547216f55bb38e806117f779202eab0382589ee3

Read with git only: `9f39346f5..547216f55` without what comes from BATCH-283, plus the merge. I ran no test; every statement is from the code. B1, B2 and B3 are cured. Nothing below blocks.

## Findings, worst first (all filed)
1. **No test covers the call at Issue itself.** `open-item-capability-executor.ts:4265-4266` asks `refuseWriteOff` when a write-off is issued. The new test and control (`test/unit/write-off.test.ts`, "issued or used ..."; `bg1-write-off-that-carries-tax`) call the function directly with a stand-in database. In `books-gaps-write-off.test.ts` the person without `journal_post` is stopped earlier, by the act's own question. So if the call in `#issue` were deleted, I see no test of this packet that turns red. Cure: one PostgreSQL case, a hand-made write-off issued by somebody without `journal_post`: refused and still a draft.
2. **"A write-off type never carries tax" is held by the server, not by the database.** Customize refuses it, and the executor refuses it at Issue and at use. The SQL function is told only about the invoice (`0394_books_gaps.sql`, `open_item_write_off_refusal`), and the posting SQL does not know the rule. I found no way for a person, a workflow, a list or company code to get past the executor, which is the only writer. If you want the database to say it too, pass one more flag for the credit's type to that function.
3. **Tax the system does not know about cannot be refused.** A type without sales tax switched on may hold tax inside its amount: an old invoice of 110.00 carried in, or a line somebody named "GST 10.00". It is written off as 110.00 without a word. The books hold no tax for it either. A sentence on the form would do ("If there is tax inside this amount, ask your accountant first").
4. **The bank list now also answers to the tick "prepares the month".** That is the rule 0378 already has for reviewing a match, and only for the company of the tick. It is no new grant, but it is a wider reader than at 9f39346f5 and the record does not say so.
5. **The record is behind the code:** `Status: IN BUILD`, `UNIT_HERE`, "8 of 8" controls (there are 10), and nothing on the three cures.
6. BATCH-283 has moved on by two commits since 60c93ea75 (tests and record, by their titles). Not read.

## Your six questions
1. **Everywhere, and by the database.**
   - B1: `apply/document-tax.ts` and `apply/open-item-posting.ts` refuse tax and write-off on one type in either order. The sales tax form and the assistant's list no longer offer it, and the act is not offered on such a type. The executor refuses at Issue and at use even in a design no form would let through.
   - B2: the executor tells the database that the invoice's type declares tax. The function refuses every carried-in invoice of such a type, also when it is not told (`IS NOT FALSE`).
   - B3: Other expense is admitted alone only. `isWriteOff` now asks "is it among them", so a mixed design would fall under the stricter rules.
   - Page, ticked rows, workflow, company code and direct calls all end in `#issue` and `#apply`. For the invoice's tax and for the right, the answer comes from the database in the same transaction.
2. **Slipping through.** The question is whether the issued tax is other than 0, so currency, part payment and earlier credits do not matter. Zero-rated passes, with 0.00 of tax. An issue combined with a use keeps the same two checks. A type issued by its application cannot carry in at all. The one limit is finding 3.
3. **Honest cases.** An invoice issued here without tax passes, also when its type has tax switched on. A carried-in invoice of a taxed type is always refused, even if it had no tax. That follows your ruling, since nobody can say.
4. **Grants.** No new right, role or table. The same seven functions as in round 1; two have one more argument, and both are again taken from PUBLIC and given to the same single role.
5. **Migration and merge.** 0394 stands above 283's `0393_links_in_one_question.sql`; no reference of this packet to 0393 is left; the snapshot has the new signatures. The merge had two conflicts, the count of controls and the two digests, and the last commit set both again. Against 60c93ea75 only files of this lane differ, so 283's side is whole.
6. **Tests and controls.** The carried-in control bites: it runs in a company with no tax paper at all, which was the hole. The mixed account and both orders of tax and write-off are tested. The gap is finding 1.

Round 1's filed points 1, 2, 3, 4 and 6 are answered too. Unknown refusals of the books are told in words, and only for the engines' own codes. The list of papers names what it covers and what it does not. The bank question is asked only for entries that can net each other, with the same answer as before; its speed is still not measured.

## Not read
`ci.yml`, the snapshot beyond the two signatures, the package.json test lists beyond the one line, what 283 brought, and the results of any run.
