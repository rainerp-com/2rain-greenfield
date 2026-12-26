Verdict: REVISE
dbab1e0b071db76d101a3c93d0efd0d9c3ad8435

Code review of ONE-SHOP-ROLE-1, by reading only; nothing was run. Names and amounts are invented. BATCH-278 was read at 5201e4258, ROLE-PDF-1 at 4305736a3, READ-LINK-90-1 at 67d4a2943.

In one sentence: nobody learns too much, and the three points of the design read are built, but no company can use the page for the shops it already has, because nothing in the product can put a manager on a saved shop or change one. One point, below. The rest needs no second reading.

## The one point

**P1. A saved shop can never be given a manager, and a manager can never move.**

*Today, on this branch.* A link is chosen when a record is made and never after: "existing records keep it empty and cannot be given it yet" (packages/customization/src/apply/link.ts:123), and links are taken on a create only (packages/runtime/src/semantic-operation-gateway.ts:9055). "Result by..." offers a link and says "from the moment it does" (packages/customization/src/result-mark-words.ts, personSentences), but no button writes it.
Scenario: a company has North and South with two years of figures. It adds "Manager" to Shop, chooses it in "Result by...", ticks the box and gives Ben the role. North's Manager is empty and stays empty. Ben reads "No shop in use names you ... Whoever keeps the list can choose you there" (apps/web/src/my-result.ts, noOwnResult), and nobody can. Only a shop made new after that day works, without the old figures, and its manager can never be replaced.
The tests do not see it: `named()` in test/helpers/own-result-world.ts writes the column with an SQL UPDATE, so "moved to South he reads South from then on" is proven for the read, not for the product.

*After the join with 278 it is still closed.* LINK-SET-LATER-S3 brings "May be changed later", and `ledgerDimensions[].personLink` is `emit` in the shared list, so the link is offered. But a link to a type the company deals with asks for everything, whatever the link itself is used for (packages/canonical-model/src/link-later.ts, `DEALS_WITH`, `laterLinkOf`). A manager is a contact, and invoices are made out to contacts. Then every live bill that names the shop counts as standing on it (packages/postgres-provider/src/link-rests.ts, `namedByOthers`: a money document is `certain`, whoever it is made out to), and the write is refused, for an empty link too (module-runtime-interpreter.ts:16740 and after, `if (rests.length) throw`).
Scenario: one invoice of 5,000.00 names North. "Change Manager" from nobody to Ben is refused because North is billed, and the way out it offers is to void the invoice. A shop that has a result is exactly a shop that has bills.

*Cure, on top of 278.* Merge `packet/BATCH-278` into the lane and let the link of `personLink` ask only for what rests on that link by its own uses and by what it is copied into, not for everything its target's type asks for. A bill names the shop, not its manager, so nothing rests on it. If the same link is also used by a bill, a price, a paper or a signature, or is copied into such a link, it asks what that use asks, as today. `asks` is stored with the operation and worked out again by the compiler: choosing or changing the person in "Result by..." after "May be changed later", and the other way round, must both give a design that compiles.
*Evidence.* One PostgreSQL test through the product's own page: North has an issued bill; its empty Manager is set to Ben with the yes, and Ben reads 1,800.00; it is changed to somebody else, and Ben's next press shows no figure. One unit test: the person link asks nothing, and the same link used by a bill still asks for it. One control for the second, since it guards money: without that part, a link that a bill goes by would change under the bill.
Until that is in, the record must not say that a person who is moved reads the new shop.

## Checked and right

- **Wages.** One row for each entry (`GROUP BY`, 0353 line 150): 4,500.00, never 2,400.00 and 2,100.00. No line number in the answer, in the address or in the "next" key; paging by day and entry is complete with it. The words of the tick say when a single pay is seen. Test and control.
- **Real sign-in.** `ownResult` is a name of its own for the tick and for the person of "Result by...", alone or in a set, in SQL and in TypeScript alike; form, preview, saved draft and database refuse with `roleChoices` alone. Test and control. `declareResultMark` stays on the list that is never opened.
- **Doors.** The bookkeeper's walk of 130 addresses meets every foreign figure, and the person reads none at the same ones, nor from the assistant. By reading: no older function, report, export, paper, search or file asks for the new right, so it opens the three new questions only. No request names a shop.
- **Subtraction.** No total of the company, no count, no "not marked", no entry number. Where goods are withheld, the total cost and the result are withheld with them, on the page and in the entries.
- **Two companies, tick off, archived, renamed, only-create.** Each is asked in the database at every press, and tested. Who may change the list by any right, the "Change" of 278 included (its operation names the link, and `personWriters` collects its right), is shown nothing.
- **Functions stated again.** `staff_choice_grants` differs from 0301 by one line and `staff_part_waits` from 0352 by one row; nothing is lost.

## Filed (no round)

- The person in the doors test holds nothing but the tick. One who also reads invoices or the list reads those as before; the words say so.
- The walk holds no CSV or PDF address by name; the claim for them rests on reading.
- A company with an account for each employee shows each pay by account, as a journal for each person does.
- A correction of one person's pay in an entry of its own shows that amount.
- Nine older controls were moved to 0353 and not run red; they belong in the batch's run.

## Join notes

**ROLE-PDF-1 first.** Both state `staff_choice_grants` and `staff_part_waits` again as whole texts. Git sees no conflict, and the later file silently drops the other's line.
1. `staff_choice_grants`, one last text: 0301 with the `ownResult` line and the `makePapers` line.
2. `staff_part_waits`, one last text: 0352 with the rows `ownResult` and `rolePapers`, and the changed line of READ-LINK-90-1 (`maximumLifetimeHours > 24 || exists(@.readableDays)`), and whatever 279 adds. If one is lost, that part opens in the real sign-in with somebody else's yes.
3. Test a role with both ticks and one with each, for the rights given and for the waiting: `ownResult` open and `rolePapers` closed, and the reverse.
4. TypeScript: `ROLE_CHOICES`, its order and words, `STAFF_PARTS_OPENABLE`, `partsHeld` keep both. In `staff-role-draft.ts` both write `waits`, `ticksOffered` here and `papersOpen` there: use one list of ticks offered, with both filters. `roleTicks` in component-registry.ts likewise.
5. `role-choices-role.test.ts`: the loop here expects every label but `ownResult` on the form; with ROLE-PDF-1 `makePapers` is absent too until its own yes.
6. The older controls on these two functions (twelve here, the same ones in ROLE-PDF-1 and READ-LINK-90-1) must all name the file with the LAST text, and so must `own-result-its-own-yes`. A control that breaks an earlier text breaks nothing and is not red.

**278.** 0353 to 0355 and shards to 734 are taken there, reader 261 too (`LINK_LATER_OPERATION_READER`). Here 0353, 261 and shards 729 to 731 move. `link-set-dependents.ts` keeps the `personLink` row.
**Readers.** 261 is claimed by 278, ROLE-PDF-1, READ-LINK-90-1 and this one: each needs its own number, in order in `reader-rungs.ts` and `line-host.test.ts`.
**JOURNAL-READY-1, SOLE-GIVER-1.** No shared function. `learn-tour.test.ts`: both button lines stay.
**279.** No branch yet; look for `staff_part_waits` there first.
**Made anew on the joined text:** the schema picture, the fresh-tenant picture, `company-rule-pins.json` (both pins move with each new tick), shards.
