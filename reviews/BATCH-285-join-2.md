Verdict: ACCEPT
81b034ae789ef1cbb069a68f85711eac6d66c2a7

Read: what is new since 1fcb3b7e7 and is neither side's text, and the places where the pieces meet batch 284 (5115246c4) and the screens (main c846b14d4). By git reads only; no test was run. No fault gives a wrong amount, a wider right or another person's data.

## Take along (small; T1 first)

**T1. A bank file made from a company's own query gets a column the bank does not know.** `apps/web/src/list-declaration.ts`, `declaredListCsv`: batch 284's `said` adds a heading ("Worked out by “X”, a program of your company, as at ...") and an empty last cell to every row, also where BILL-CONTROL-1's `file` says that the view is a file for another program. A view over a source may be such a file (`customization/src/apply/list-view.ts`, `patch.fileDates` with `overSource`).
Case: a company lists "Payments to make" by its own query and saves the view as its bank's file: account, name, amount, day. The file leaves with five columns, and the bank refuses it. With an ordinary list it has four.
Cure: leave `said` out where `file` is set; the page says it beside the download already (`data-worked-out-by`). One unit case.

**T2. The warning about empty places in a bank file goes away with a hidden column.** `apps/web/src/component-registry.ts`, `renderDeclaredList`: `fileGaps` and `fileQuotes` go over `columns`, which since the screens are only the columns this person chose to see (`state.shown`, which the browser may remember). The file always has all columns of the view.
Case: Mia hid "Account number" under Display. One supplier has none. The page no longer says "Nothing stands on this page in: Account number (1 row)", and the file goes to the bank with an empty account.
Cure: go over `offered` in both.

**T3. A drawing over "Find anything" does not say that it shows a part.** `apps/web/src/surface-runtime.ts:9327`: the frame takes `on`, `partly` and `workedOut` from the coverage, not `more` and `unread`, which FIND-AND-NOTICE-1 added. The comment there promises "the same sentences as on the list's own page".
Case: a company draws its search list; "steel" finds more than one look holds, or the parts list cannot be read just then. The full-screen drawing shows what came as if it were all; the list and its download say it.
Cure: add `BEST_FOUND` and `unreadWords`, as `exportDeclaredList` does. Only this source sets the two; notices use `partly`, which is said.

**T4. The skipped hour is still asked about first where the company's calendar gives the zone.** `packages/canonical-model/src/far-dates.ts:69`: `noHour` needs a `zone` in the value. A field on the company's calendar never sends one, nor does a field left at "Company calendar zone".
Case: 9 March 2031, 02:30, on such a field: "Check that it is the date you mean", and the refusal only after the yes. Nothing wrong is saved. `farDatesTyped` knows the company's zone; hand it on.

**T5. Words.** `component-registry.ts:8453-8457`: the comment of `operationNotRefused` now stands above `OWED_TO_SUPPLIERS`. The record says "an hour the clocks skip"; the code also passes over a doubled hour until its offset is chosen, which is right.

## The six questions
1. **F1 is cured.** Offered (`bills-paid.ts`, only `receivable`), counted and named (`bills-paid-fact.ts`, `isHeldMoney`), measured (`held-worth.ts` at both places, and `#heldWorthPlan`). `holdsMoney` is still asked where a supplier's money belongs: the release of a hold, the page of a payment, a link that is changed. The joint test has the 500.00 paid ahead and still misses 1,042.00, with every kind ticked and with none.
2. **`noHour`:** a skipped hour with its zone is refused by the save and not asked about. A doubled hour is first asked for its offset; with the offset it counts as any date. A zone without summer time has one answer for each hour. A day alone is a text and never comes there. See T4.
3. **Batch 284.** A company's query and workflow cannot read "Find anything" (`ownStep`, and `judged` besides) or notices (`rows: 'mine'`). `ownStep` alone keeps the search out, so dropping `answersText` from `readsWhole` loses nothing. Bills paid, held money and approvals by lines are no source or figure, so no program is handed them. A workflow cannot propose a move that needs an approval, by lines too, and Issue is not among the acts it may prepare. A drawing gets the list as the person reads it, with kept values marked as kept.
4. **Screens.** Colours and hidden parts are judged on the values the gateway gives, so a cost kept from a role colours nothing. The archive button keeps both its rule and its place. The two list bars were joined with every note of both sides. See T2.
5. **Migrations and rights.** 0395, 0396 and 0397 are byte for byte the pieces' files; 0394 is batch 284's and states none of their functions. Against batch 284 the snapshot differs in exactly ten function texts. Grants, default grants, policies, tables, columns and triggers are the same. Every earlier migration is unchanged. No new grant, right or role.
6. **RULE ZERO.** No new page, heading or address. `general-blocks.baseline.json` has one line more than batch 284's, `declare-far-dates.ts`, seen in the first review. The new names (`billsACustomer`, `customerBills`, `recordTable`) change no behaviour.

## The builder's list of 115 lines
My comparison (every changed file against the seven pieces, main and 5115246c4) finds the same places. It left out four lines, each beside a listed one and none of weight: `component-registry.ts` 8455 (comment), `bills-paid.ts` 79 (comment), `booking.ts` 115 (the number 279), `held-worth.ts` 207 (`return [];`). The other way round, every line that batch 284 has and this tree has not was taken out by a piece or stands in the list; in tests only shard lines, the date of `refused-edit-keeps-record` (2031 to 2027, so that it is not far away) and one browser sentence that SMALL-CURES-1 changed.
Also counted: 8,640 controls, each text once in its file, no name twice; reader numbers 284 to 286 and 277 to 280, no two alike in one family.

## Not read
The insides of the pieces, of batch 284 and of the screens where nothing meets (their reviews stand); the pins and golden pages (only a run can tell); package.json and ci.yml beyond what changed; behaviour under load.
