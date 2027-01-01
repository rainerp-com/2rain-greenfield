Verdict: REVISE
6da2a60ae98702d084dd73b08ae718fe9907917d

ADOPT-JOIN-1 in BATCH-310, including its interaction with account selection. Independent Git read at the regenerated snapshot. No tests run here.

## Must

1. Keep the company on every paper and the type at each end of a payment. The physical header key includes company (`packages/compiler/src/storage.ts` near 852). Give A an older invoice. Leave B a draft of the same type with the same identifier and a different balance. In 0521 lines 77–90 the list starts with A's issues, then 0506's `open_item_adopt_read` reads both headers and the join takes both. Lines 180–205 assemble the number, day, party, total and remaining amount before looking for refusals. The refusal does not remove B's figures. The same ID can also pick the wrong first day in 0520 line 209.

   The existing `open_item_uses_of` searches by bare UUID. The void check in 0520 and the plan, links and final check in 0521 can pick up unrelated uses. Disposition joins at 0521 lines 79, 131–133, 218, 269 and 296–300 can drop an eligible item or count a different item as covered. Carry the selected company and exact endpoints from reading through consent and writing, including old numbers, released numbers, coverage and the matching application checks. Where the call cannot identify the company safely, stop without details. Patch existing 0506 bodies in a later migration. Retain the checks for a different company, changed paper, second adoption, incomplete group and amount left. If a new earlier filter takes over a refusal, put the deliberate break on that filter and prove that the local paper still works with its foreign double present.

2. Keep the type on permission checks in memory too. `older-papers.ts` lines 283–301 and 319–400 use a bare record ID for seen papers, reasons, group membership and results. `older-papers-step.ts` lines 440–457 do so again after consent. A person allowed to read a bill can then see the details of a hidden payment of another type with that ID in the same company. Use company, type and record throughout, including party labels and the recheck, or fail closed on ambiguous groups. Prove the hidden number and amount stay absent before and after consent. Check again after a right is taken away.

## Join read

The resulting `open_item_post_account_plan` retains 0520's books-begun test before determining the disposition. The 0523 replacement changes the posted arm's account lookup only. Both replacements occur once and the resulting body matches the snapshot. `pay_stand` keeps both the first-day check and recognition of an issue or a carry-in. The older-paper account selector also prefers an exact currency then a single eligible account. No new business-specific branch was needed.

## For the owner

A company can start its books with older papers. A mistake here could show another company's figures, skip money due or group the wrong payments. Keep the real sign-in closed.

* New table `platform.open_item_old_numbers` keeps released numbers. Updates, deletion and truncation are blocked. No new login, role or business right.
* `north_star_runtime` can call `platform.books_first_day`, `books_first_day_of`, `open_item_adopt_ties`, `open_item_adopt_plan`, `open_item_adopt_yes`, `open_item_adopt_group`, `open_item_adopt_groups` and `open_item_adopt_count`. They read dates, ties, proposed papers and consent, bring in agreed groups and refresh the counts used to plan work. `north_star_module_runtime` can call the revised `north_star_internal.ledger_start_stands` to check what holds up the start.
* Internal functions `books_begun`, `open_item_old_number_free`, `ledger_wrote_here`, `open_item_adopt_whys`, `open_item_older`, `open_item_ties` and `open_item_typed` check dates, number reuse, work done in this transaction and papers already entered.
* Revised internal work covers `open_item_post_account_plan`, `open_item_post_v1`, `currency_paper_plan`, `pay_stand`, `open_items_not_waiting`, `open_item_sends_read`, `ledger_plan_adopts`, `open_item_carried_with_its_money` and `ledger_adopts_complete`. Existing platform calls affected include `open_item_carry_in`, `opening_bills_read`, `opening_bills_taken_back`, `ledger_posting_coverage`, `ledger_plan_entries` and `ledger_plan_mirrors`. These check and report what is in the books, what can still be paid and what belongs together.
