Verdict: REVISE
9f39346f5f6fe44b3972a929fc9df89628fa0752

Read with git only. No test was run by me; every case below is read from the code, not executed.
The ledger part (turn back, own money), the grants and the four lists hold. The three blocking points are all in the write-off, and each cure is small.

## Blocking

**B1. Sales tax can be given back by the write-off credit note itself, so "refused by every door" is not true.**
- `packages/postgres-provider/src/open-item-capability-executor.ts:4242` (`#issue`) asks `refuseWriteOff(client, company)`: only the right, nothing about tax on the credit's own type.
- The shipped form leads there. `packages/customization/src/document-tax-draft.ts:100-147` (not changed by this packet) lists every other customer credit under "Sales tax on <invoice>", so it offers the tick "Never paid too. ... its tax code and the day of the original invoice are typed by hand".
- Case: the company turns on tax for "Mooring invoice" and ticks "Never paid too". Invoice 100.00 + 10.00 tax = 110.00, never paid. Using a write-off on it is refused. But somebody writes a "Never paid" note by hand, 100.00 with the 10% code, and issues it: Other expense 100.00 debit, Sales tax payable 10.00 debit, Receivable 110.00 credit. The customer's account nets to 0.00 and the tax return is 10.00 lower. That is the decision the record leaves to the accountant.
- Side effect: with that tick on, the act writes a line without a tax code (`write-off-step.ts` knows no tax field), so its Issue should stop on every invoice of that type, also untaxed ones.
- Cure: in `#issue`, refuse `taxed` when `isWriteOff(binding.item) && binding.tax`. Leave write-offs out of `otherCredits` and `documentTaxTargets`, and refuse `declareDocumentTax` on one in `apply/document-tax.ts` (and the posting on a taxed credit). Test: Issue of a write-off type that has tax.

**B2. An invoice carried in with tax is written off as long as the company has no taxed-type invoice of its own yet.**
- `db/migrations/0393_books_gaps.sql:227-231`: "a type that has tax" is read as "an assessment of this type exists in this company". It does not ask whether the type declares tax.
- Case: a company moves in, tax is on for its invoice type, and it carries in an old invoice of 110.00 (10.00 of it tax). Before it issues its first own invoice of that type, "Write off what is left" is accepted: Other expense 110.00, no word about the 10.00. After the first own invoice the same press is refused. The record says it is always refused. A carried-in invoice never has tax evidence (0155), so nothing else catches it.
- Cure: the executor knows the design. Pass "the target's type declares tax" to the refusal and refuse any 'opening' invoice of such a type. No test covers a carried-in invoice; add one with no other invoice in the company.

**B3. A customer credit may now carry Other expense BESIDE income accounts, and then neither the right nor the tax question is asked (weakened check).**
- `packages/customization/src/apply/open-item-posting.ts:286` adds `other_expense` to the allowed roles of any lined customer credit. `packages/canonical-model/src/write-off.ts:12-26` calls it a write-off only when EVERY role is that one.
- Case: `declareOpenItemPosting` with default `revenue`, allowed `[revenue, other_expense]`, `lineChoosesAccount: true`. The base refused it (CUSTOMIZE_POSTING_CONFLICT); now it applies. A clerk without `journal_post` then issues a credit of 100.00 whose line says Other expense and uses it on an invoice with 10.00 tax: 100.00 goes to cost, nothing refused.
- Reach, honestly: the form does not show this choice (`postingRoles` alone). It takes a change written by hand or by the assistant, or a changed form post, and this kind alone is never opened in the staff sign-in. But `apply` is the gate, and it was closed before.
- Cure: admit `other_expense` on a customer credit only alone (`allowedRoleIds.length === 1`, no line choice). Add a refusal test beside `open-item-posting-customize`.

## Filed (none blocks)
1. `journal-turn-back.ts` `lastWord` and `write-off-step.ts` `whyNot` rethrow what they do not know. Example: the ledger's refusal for a journal whose cost is an asset in service (0344). Nothing is written, but the person gets a general error instead of words.
2. `standing-open-sources.ts` `unpostedTypes` silently leaves out a type whose list is not named `<type>_list`. "Papers not in the books" should say which types it covers. Stock documents are not in it either.
3. `bank_source_not_matched` asks `bank_entry_netted_as_of` for each line, and before a first completed statement it lists every line of the account. I found no measurement with thousands of lines.
4. The bank list asks `bank_reconcile`. Somebody who prepares the month only by the role tick of 0378 may get an error or "not shown". Not followed to the end.
5. A hand-made write-off that is issued but never used still lowers the customer's total, also beside a taxed invoice. No tax moves. Worth a sentence for the accountant.
6. `write-off-step.ts` `moneyOf` shows two decimals also for a currency that has none.
7. The record still says `IN BUILD`, `GATES_HERE`, `NOT_HERE`.

## Right
- **Ledger.** The reversal goes through the one writer (`ledger_write_entry`): balanced, own company and currency, closed month refused. Once only: row lock, one row for each entry, and `ledger_entries_reversal_key`. It finds only a `manual` entry of that very journal, so a reversal, a paper's entry, an opening or a year-end entry is not reachable. A journal with its own "Reverse on" keeps it. Accounts closed since are mirrored on purpose, as 0278 does.
- **Own money.** One transaction, one journal; another currency on either account is refused; a second press of the same form books nothing.
- **Write-off amounts.** What is left is read again under lock, so part payments count and a second write-off is refused. Tax on an invoice issued here is refused at every use, whoever calls it, because the check sits in `#apply`.
- **Approvals.** No second person's yes is passed by. The compiler admits no approval on a journal (a posting block moves it, `compiler/src/move-approvals.ts`) nor on the edge a capability such as Issue moves. So there is none on either to go round.
- **Lists.** Rights are asked for the company of the page, again in the read's own snapshot, and a missing right is said as such.
- **0393.** Only new functions, no restated one, all with a fixed `search_path` and taken from PUBLIC.
- **RULE ZERO.** Acts and sources are catalogue entries; I found no type or page known by name.
- **Older tests.** The three named tests are untouched. The changed ones gained entries and lost no assertion.

## New grants and rights by name
- Rights or permissions: none.
- EXECUTE to `north_star_runtime`: `platform.ledger_turn_back_review`, `platform.ledger_turned_back`, `platform.ledger_apply_turn_back`, `platform.ledger_own_money`, `platform.open_item_write_off_refusal`.
- EXECUTE to `north_star_module_runtime`: `north_star_internal.bank_source_not_matched`, `north_star_internal.stock_source_beside_books`.

## For the accountant or the owner
- Accountant: may the tax of an invoice that is never paid be claimed back, when, and on which day? Until then all of B1 and B2 stays refused.
- Accountant: is Other expense the right kind of account for a bad debt here?
- Owner: none.

## Not read
- `ci.yml` shards, the schema snapshot, and two of the eight expected-red entries (I read the first six).
- Statement and ageing only through the lane's own test. No speed measurement. The results of the wide run.
