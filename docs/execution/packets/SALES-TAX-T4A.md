# SALES-TAX-T4A — the rule table: which tax code a line gets, and why

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/SALES-TAX-T4A` from `packet/BATCH-270` `50bda0f31` (T1, T2, T3A are in it). Critical: money. Every rate, place, kind and rule in the tests is invented (tax A 10 %, tax B 4 %). No new role, permission, ledger role, account or tax rule of ours; the table starts empty.

## What there is now
1. **Rules** (`platform.tax_rules`, migration 0321): company, kind of line in the company's own word, place, first day, and one tax code or "no answer from this day". Only ever added to. The rule entered last counts among those that start on or before the tax date, as for rates.
2. **Entered on the page "Sales tax"**, a fifth part: list, form, a review that names every planned rule that goes out of use, the yes, the history, and "somebody else changed this". Whoever may enter the company's tax numbers may enter its rules; that right comes with "Put account".
3. **An invoice opts in** by the ready form "Tax rules on ..." in Customize, or by the assistant: a "Kind of line" and a "Reason for another tax code" on the line, a "Place" on the invoice, and for each billed record type the text field that says its place. A charge or a button names a kind instead of a code.
4. **One check, in the database** (`tax_rule_lines`), asked by the review, the issue and the entry, for every line however it arrived. The place is that of the record the line came from, else of the record that one is a line of, else of the invoice, else stop. Sources in two places stop too.
   - No code on the line: the rule's is used. No rule, kind or place, or a place not on the list: nothing is issued, and the line is named with the way on.
   - The rule changed since the line was drafted: refused with both codes.
   - Another code typed: only with a reason. Without one: refused with both.
5. **Why:** the invoice's page shows for each line its code, its taxes and "Rent, Place 1, rule from 2020-01-01" or "Chosen by a person: ...". At Issue it is stored with the invoice (`document_tax_line_rules`); later rules change nothing issued.
6. **A rule entered while an invoice is being issued waits for it.**

## Amounts, on the application
- 28 days 1,000.00 (Rent: A and B) and 10 % = 100.00 (Fee: only A): A 110.00, B 40.00, in all 1,250.00. Entry: receivable 1,250.00; revenue 1,100.00; A 110.00; B 40.00. The void mirrors all four, also after the rule changed.
- Rent changed to only A after drafting: refused with BOTH and ONLY-A; the new code typed: A 110.00, in all 1,210.00. No tax with a reason: 10.00, in all 1,110.00.

## After the reviews (REVISE at `248fa8f2c`; REVISE, small, at `dff985212`)
1. **A reason is a person's own.** "Fill lines", a button's copy, an automatic step and an imported file are refused as writers of it; defaults were already. A fill never sets the invoice's place, a step never the place of a billed record. A kind may be filled or copied, as a button may write it.
2. **A chosen code and its reason stay when the button drafts the line again**, also over a charge's fixed code: 1,000.00 with ONLY-A "Agreed in writing", drafted again as 1,100.00: 110.00, not 154.00. They follow the charge when its days change too (a return put right), which the test found and no review had. A fixed code that a person cleared with a reason is not put back: 84.00, not 0.00.
3. **Where they cannot stay, the page of the press names them**, before anybody issues: the line is of another kind now or was taken off. All four buttons that draft lines again go through one function; Generate charges now says it also when nothing else was dropped.
4. **The new field references are classed as frozen** in `posted-amounts.ts`. Ruling: the place field of an order freezes by the order type's own posted state, never by its invoice's; a test shows both.
5. A code without a rate on the day, one no longer used and one not on the list are said on the draft, never shown as "No tax". The picker for words no longer offers the kind and the reason. The sentence on what a step may not set names the place that decides a tax.

## Company B
Its application, screens, offers, prompt and the approver's text have the same bytes. What moved in `company-rule-pins.json` is the assistant's description of the one shared change `declareDocumentTax`: a new optional `rules`, `kind` beside `code` in `lineCodes`, and one sentence on when to use them. Both texts were compared word for word.
Closed in the real sign-in: the change kind is never opened there, and neither the page nor the reasons are composed.

## Decided here, one line each
- A charge without an answer is still drafted, with its kind and no code: the invoice's own place can only be typed on the draft. Issue is what stops. (The design's test list said "nothing drafted".)
- The line's own "Tax code" stays blank where the rule answers; the part "Tax code of each line" shows it.
- Who may read an invoice reads the place in its reasons, also when it comes from an order that person cannot open. The approver is told. Codes and places are shared by the companies of one customer; rules are not.
- A code typed with a reason stands where no rule answers.
- A chosen code follows its charge over days that overlap; where two earlier lines of the charge do, it is named instead.
- The check is a new function beside those of 0297; only `open_item_post_facts` is wrapped, by renaming, as earlier packets did. `tax_review`, `tax_confirm` and `tax_subject_state` are stated again from 0296, for one more kind of change.

## Known and left
- **T4b:** clocked time, collected bills and the daily run cannot name a kind. On such an invoice their lines wait for a person to type it.
- The assistant may type a code and a reason on a draft for the person it works for, as it may edit any draft field; the line's history shows who, and a person confirms Issue with both on the page. Not tested here.
- A code typed over a charge's fixed one without a reason is kept on the first new draft and lost on the second. Issue stops at it in words, so no money is wrong.
- An invoice type that already has a field named "Place" is refused by its name; rename that field first. The record types that say a place are chosen once, when the rules are turned on.
- "Still missing" says nothing about rules. Credits with typed codes, supplier bills (T7A) and customers without tax (T5) have no rules.

## For the join
Migration 0304 and reader number 227 here became 0321 and 233 at the join (BATCH-272), shards 487 to 489 and the rung list in `line-host.test.ts` are provisional. T7A's `open_item_post_preview` and `open_item_post` must go on calling `open_item_post_facts` (never `open_item_post_typed_facts`), and `open_item_keep_tax_rules` must still run at Issue: run `sales-tax-rules.test.ts` on the joined tree. 13 older controls (6 of T1, 7 of TAX-EVIDENCE-1) name 0304 now, because it holds the last text.

## Controls (`test/evidence/SALES-TAX-T4A.expected-red.json`)
30, each run by the official runner: red for its declared reason, restored, green again.
- **The check (10, `tax-rule-answers`):** kind-ignored, place-ignored, other-company, rule-before-its-day, oldest-rule, bill-place-first, one-of-two-places, change-unsaid, code-without-reason, rule-changed-in-place.
- **Entering a rule (3, `tax-rules-entry`):** rules-of-all-companies, rule-over-an-unseen-one, rule-with-a-dead-code.
- **On the application (5, `sales-tax-rules`):** rule-does-not-wait, no-rate-is-no-tax, fixed-code-wins, dropped-code-unsaid-by-charges, choice-lost-with-the-days.
- **Design and program (12, `tax-rules-form`):** default-answers, planned-rule-unseen, fill-writes-a-reason, fill-moves-the-place, copy-writes-a-reason, step-moves-the-place, import-writes-a-reason, chosen-code-lost, chosen-code-unsaid, cleared-code-put-back, one-of-two-charges, kind-changes-after-issue.
- The 13 older ones that name 0304 now: also red and restored (the 7 of TAX-EVIDENCE-1 with the database sorted by `C.UTF-8`, see Gates).

## Gates (sandbox PostgreSQL 16, `en_US.utf8`, Node 22.22.2)
- **PostgreSQL suites, each run alone on the final program (tests passed):** tax-rule-answers 11, tax-rules-entry 6, sales-tax-rules 19, sales-tax-rules-clicks 7 (Chrome: the clicked journey), document-tax 14, document-tax-issue 14, tax-settings 22, billing-supply-tax 6, open-item-taxed-posting 10, open-item-issue-confirmation 4, docgen-bill 21, sales-tax-clicks 14, -credit-parts 6, -races 4, -ahead 1, -form 5, -live 7, -returned 6, -corrected 1, -amounts 14, invoice-words 19, invoice-words-link 1, -charges 1, -rates 1. No failure.
- `tax-catalog`: 42 of 44 with `en_US.utf8` (the starter table's sort order, known from T2); 44 of 44 with `C.UTF-8`.
- **Units** (every tax, billing, open-item and docgen file, and those touched): 541 of 545. The 4 reds are also on the base: `merge-points-at` (`changeHistories`) and `part-pairs` (role.own then step.agree, and the two tests that count it).
- **Architecture:** 430 of 436. The 6 reds need Docker (4) or a user other than root (2: a lease that cannot be written). Not from this packet; two of them were run on the base and are red there too.
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `check:schema` (304 migrations), `check:boundaries` (1635 files), `check:app-release`, `expected-red validate` (7227 entries): clean.
- **Not verified:** the full reachability and language-coverage runs, the other PostgreSQL suites and units, the browser specs, and CI on GitHub.

## Test it yourself
In a checkout with PostgreSQL: `node --import tsx --test test/postgres/tax-rule-answers.test.ts` (5 seconds) prints each rule of the check in plain words. By clicking, in the local demo as Manager: circle at the top right, "Sales tax", "Add a tax rule"; then Customize, "Tax rules on" your invoice; then open a draft invoice and read "Tax code of each line".
