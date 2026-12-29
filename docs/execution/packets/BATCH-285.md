# BATCH-285 — seven finished pieces that add no grant, right or role

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-285` from `packet/BATCH-283` 3f1957ef6. Integrator lane: no new feature. Critical: money (what stands on a bill), what a person may not see.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Every piece widens a block that exists (its own record names it); yes, on any record type. The join adds no page.

## Where this stands
All seven pieces are joined, on main `c846b14d4` (batch 283 and the screens) and on batch 284's head `5115246c4`, which lands before this one. Migration 0394 and every grant that batch 284 brings are its own; this batch adds no grant, right or role.
Product changes after the join review's `1fcb3b7e7`, each by this lane: the cures of F1 (`e3c7adc5f`), an hour the clocks skip (`b677ad275`), the merges with the screens and batch 284, and `20cf9e436`. The list at the end names every line.
**The second join review accepted `81b034ae7`; its five small findings are cured, T1, T2 and T4 red first.** T1: a bank's file over a company's own query has only the columns of its view (the page says whose program it was). T2: a column hidden on the page still warns of empty places and of texts like a formula, because the file has it. T3: a drawing over “Find anything” says that it shows a part (`missingWords`, the same words as the file). T4: an hour the clocks skip is not asked about where the company's calendar gives the zone; one it has twice is not asked about until its offset is chosen. T5: a comment stands at its function again.

## Pieces, and what each means for the owner
| Piece | Taken at | Migration, reader | In plain words |
|---|---|---|---|
| LAST-RULES-1 | `9660c84ed` | none, page 284 | What the supplier really charged reaches the customer's bill by itself, and only once. A figure a person typed still counts first. |
| FIND-AND-NOTICE-1 | `d2ddc79c5` | none, page 285 | One box finds a customer, a number or a thing in every list, also with one letter wrong. A company can tell a person what waits for them, with the number beside the menu. |
| SMALL-CURES-1 | `144ff6c09` | 0395 | A choice says which line it is, a button that would be refused is not shown, and a refusal says the true reason. A bill line with an account needs no kind typed. |
| CANCELLED-CHARGES-1 | `43cbb4b14` | none | A cancelled record is charged for no time after it was cancelled. Taken up again, it counts from then, and the page says so before the yes. |
| FORTY-AGAIN-1 | `d2a56de1e` | none | Thirty-nine of the forty everyday tasks pass; one waits for the accountant. A report asked in January for a day of the old year is shown, and says from when it counts. |
| BILL-CONTROL-1 | `682ce682e` | 0396, page 286, operation 277 | A supplier's bill whose line is above what was agreed waits for a yes with a reason before it can be issued or paid. Money paid ahead stands beside what is owed, and the payments leave as the file a bank reads. |
| GOING-OUT-1 | `84b3df9a5` | 0397, operations 278 to 280 | Nothing goes out before it is paid, where the company chose that. What goes out after its booked end gets a new end in the same yes, and a date far away is asked about once. |

## The join
- **Product lines whose text is neither side's:** the list at the end of this record. Everywhere else both sides' lines stand beside each other as they were written.
- `company-rule-pins.json`: `targets` and `prompt` are FIND-AND-NOTICE-1's own values; `schema` and `words` were changed by both pieces and are taken from the joined tree.
- **One saved view, two pieces** (FIND-AND-NOTICE-1's `tells`, BILL-CONTROL-1's `file`): each has both keys beside each other in `schemas.ts`, `patch.ts`, `apply/list-view.ts`, `targets.ts`, `source-list-targets.ts`, `render.ts`, `ai-draft-kinds.ts`, `list-declaration.ts` and the form in `customize-screen.ts`. A file for another program ends with what is missing in words too, as it did for rows a person may not see.
- **A fault of the join, found by its review (F1), cured, red first:** BILL-CONTROL-1 widened “holds money” to what a supplier was paid ahead, and GOING-OUT-1 asked that same question for the customer's payment. A company that linked money paid ahead to a job by the words “Held for” was offered it to tick: a job billed 1,042.00 with 500.00 paid to the outfitter read as 542.00 missing. Now only a customer's money is offered, counted and named (`bills-paid.ts`, `bills-paid-fact.ts`), and only that is measured against the price (`held-worth.ts`, `#heldWorthPlan` in `open-item-capability-executor.ts`; the last one is this lane's own find). This record said before that such a link is refused; only the ready-made form refuses it.
- `golden-renders.json`: SMALL-CURES-1's pages with FIND-AND-NOTICE-1's address of the stylesheet; `surface-data-binding` holds them byte for byte.
- `forty-again-making.ts`, `forty-again-repair.ts`: the journeys read the names SMALL-CURES-1 gives a line; the two “TODAY WRONG” turned round: “Stock by item” is not in Omar's menu, and five frames are offered as “Line 1 · Frame” to “Line 5 · Frame”.

## Migrations
0395 `line_kind_from_account` (SMALL-CURES-1: `open_item_line_accounts`, `open_item_credited_roles`), 0396 `approval_by_lines` (BILL-CONTROL-1: `staff_reviewable_without_storage`, `staff_part_waits`, `staff_approvals_kept`, and one line more in `ledger_write_entry` and `open_item_post_account_plan`). 0397 `going_out` (GOING-OUT-1: `booking_may_go_out_late`, `booking_apply`, `staff_member_closed_part`). No function is stated by two pieces, so each last text holds its one piece's change. `staff_member_closed_part` in 0397 is 0392's text and two rows more (`billsPaid`; `late`), nothing less.
- **`one-order-every-bill`, the joint proof:** one order struck off for some days and taken up again (700.00), work of 324.00, a line its supplier billed dearer (nothing while that bill waits for a yes, 18.00 after it), an extra of 350.00, 500.00 paid to the supplier ahead, and a tent that goes only when 1,042.00 is paid; an order struck off for good. Every amount on one bill, once, and each ledger entry even.

- **Batch 284 and FIND-AND-NOTICE-1 met in one place:** “Find anything” works its rows out in a step of its own and did not say so, which 284's rule asks. It says it now (`ownStep`), so a company's query is not offered it. Its control `company-code-judged-not-whole` ran red and came back.

## The notes
- **5, what is billed of a stopped record:** compared by meaning, nothing to change. `reviewArrearsCharges` cuts time at the moment of the cancelling; the supplier's difference is a line of the bill button (`docgen-bill.ts`, `unbilled-lines-read.ts`), and that button bills nothing on a cancelled record. Both ask the one rule `isCalledOff`, and they write different lines (`billing_charge_lines`, the lines of a relation), so nothing is billed by both.
- **6, 7, 12, 14:** in, by main, with the job `unit-upgrade` and CI-ONCE-1.
- **4:** FORTY-AGAIN-1's journeys run on the joined tree.

## What ran (sandbox, Node 22.22.2, PostgreSQL 16; four cores)
- **On the seven pieces joined (`1fcb3b7e7` to `e3c7adc5f`), 75 PostgreSQL files, 0 failed:** every file a piece added or changed, every file on bills (supplier's cost, moved lines, stage bills, cancelled charges, ordered cost, ready to bill, bills that stand), the money held, and FORTY-AGAIN-1's journeys with SMALL-CURES-1 (`forty-again-*`, `tasks-books`, `tasks-rental`). `standing-authority` 15 of 15. The other bill and click files ran on the four pieces before, 0 failed. Stopped at the owner's word, so not run on this tree: `staff-open-sets`, `source-rights-everywhere`, `role-choices-source-report` (the last two green on the first two pieces).
- **On the screens joined (`90e648732`), 0 failed:** 16 files, the click files of every piece among them (`find-and-notice-clicks`, `small-cures-clicks`, `bill-control-clicks`, `step-buttons-clicks`, `ticked-rows-clicks`, `record-follows-clicks`, `first-page-clicks`), `forty-again-month`, `tasks-rental`, `record-parts-made-up`. `refused-edit-keeps-record` was red there, cured, green.
- **On batch 284 joined (`e4a34a825`), where two pieces meet:** 22 files, 0 failed: `one-order-every-bill` 7 of 7, `drawing-beside-screens` (again on its last text), `company-code-together-clicks`, `source-rights-everywhere`, `find-anything`, `source-lists`, `workflow-words-kept`, `workflow-proposals-told`, `workflow-query-told`, `company-query`, `standing-authority`, `staff-owner-seat-boundaries`, the bill, stock and journey files the merge touched. After it: `find-source.ts`, one line; `workflow-sources.ts` is batch 284's own; two tests of batch 284, run; `migrations.ts`, how the snapshot is sorted, batch 284's own.
- Red on the way for time while the machine was overloaded, each green when run again: `totals-kept`, `forty-again-making`, `forty-again-month`, `declared-list`, the browser file `customer-defaults`. `company-code-together-clicks` ran out of its 1,200 s beside two type checks and was green the second time (1,143 s).
- **Unit and integration:** parts 1 to 7 and 9, `unit-walkthroughs`, `unit-upgrade` on the pieces joined: 6,188 passed. On batch 284 joined: 714 of 715 chosen by what the merge touched; the one, the pins, derived again and green.
- Architecture, long architecture, compiler, integration, agent on the first pieces: green but for six cases that need a real Docker or a user who is not root, and two compiler budgets that want a quiet machine.
- On the last tree: types in both parts, build, ESLint, Prettier, `new-document-names` against main, `regen-shared --check`, `expected-red validate` (8,640), `git diff --check`: green. `check-schema` is green on a snapshot made anew after the last merge; batch 284's `5115246c4` sorts it alike on every machine, and it is the same bytes under `en_US.UTF-8` and `C.UTF-8`.
- Browser: `inventory` 5, `surfaces` 12, `operations` 7, `composed` 28; one of them, a refused rewrite, was red for a sentence SMALL-CURES-1 made true, cured in the test.
- **Not verified here:** unit part 8 to its end; `language-conformance-ledger` on the joined tree (killed for memory; green in the lanes); the whole PostgreSQL set; the browser on batch 284; the controls below but `b285-supplier-money-is-no-payment` and `company-code-judged-not-whole`. GitHub runs them all.
- **Shards:** 1,459 files in 849 shards, 213, 212, 212 and 212 in the four jobs (all under 250); nine unit parts of about 2,100 s.
- **Above 70 % of their limit** (this loaded machine; no limit raised): `declared-list` 300 of 300 s (154 to 168 alone), `find-and-notice-clicks` 694 to 889 of 900, `record-parts-made-up` 766 of 900, `board-held-money` 710 of 900, `step-buttons-clicks` 635 of 900, `forty-again-making` 889 of 1,200, `list-search-key` 283 of 400, and of batch 284 `company-code-together-clicks` 1,143 and `workflow-query-told` 1,025 of 1,200.
- **Hand-made pages:** the join adds none and takes none away. `general-blocks.baseline.json` holds `declare-far-dates` of GOING-OUT-1 (a form of Customize) and what the screens and batch 284 bring.

## Controls, ready for GitHub (nothing dispatched)
- **New, 51:** all of `BILL-CONTROL-1` (13), `CANCELLED-CHARGES-1` (11), `FIND-AND-NOTICE-1` (3), `GOING-OUT-1` (7), `LAST-RULES-1` (15), `SMALL-CURES-1` (`sc1-a-choice-leaves-by-its-label`), `BATCH-285` (`b285-supplier-money-is-no-payment`).
- **Pointed at new text, 87, no claim changed:** in the manifests that `git diff --name-only a7b3c173e HEAD -- test/evidence` lists; nearly all of them name a migration's new number.
- **Longer than ten minutes, 35, each alone:** `admit-only-listed-kinds admit-approval-shape-sql batch-262-approval-covers-any-unit batch-268-price-kind-open-in-sql b272-income-months-open-in-sql ba1-closed-in-sql bom5-c8-settled-not-authorized bom5-c9-link-not-authorized booking-state-limit-enforced booking-state-limit-after-receipt clock-fix-credit-waits-in-sql credit-limit-through-unseen fat-set-waits-in-sql notice-tells-only-the-person slip-reads-only-readable-segments a-kept-title-orders-no-search hc1-dates-price-of-old-dates hire-right-only-behind-the-clock hire-right-late-hand-over hire-right-who-had-it hire-right-left-behind-stays-closed kc1-open-in-sign-in link-days-closed-in-sql pr1-costless-period-hides-the-next prepaid-open-in-sql read-link-closed-in-sql rc-closed-in-sql role-papers-wait-in-sql role-sends-wait-in-sql su-closed-in-sql kinds-way-round-approval sg275-ready-list-open-in-sql sb-closed-in-sql ue1-other-item-unlocked x30-state-writer-undeclared`.

## Filed
- The choice of a finished frame says its line, not its serial number: the number does not stand on that line (SMALL-CURES-1, C).

## Product lines whose text is neither side's (149 with the cures of T1 to T5, compared line by line with every piece, main and batch 284)
- **What a customer's money is (F1):** `canonical-model/bills-paid.ts` 46, 71, 78, 79, 127, 377; `postgres-provider/bills-paid-fact.ts` 25, 29, 160, 199 to 201; `held-worth.ts` 30, 206, 207, 237; `open-item-capability-executor.ts` 33, 2000 to 2006.
- **A date far away:** `canonical-model/far-dates.ts` 3, 67 to 95, 120, 122, and `web/far-dates.ts` 35 (`noHour`, T4).
- **The search says it works by itself:** `canonical-model/find-source.ts` 236.
- **The time a company's program took is not the engine's:** `postgres-provider/engine-source-list.ts` 226, 262, 461, 487.
- **What a file or a drawing says (T1 to T3):** `web/list-declaration.ts` 1216 to 1218; `web/component-registry.ts` 10388 to 10391, 10407 (`offered`); `web/withheld-names.ts` 25 to 35; `web/surface-runtime.ts` 586, 9240, 9279, 9330.
- **One home for a record type's table, no behaviour changed:** `postgres-provider/record-table.ts` (new); its callers `fulfillment.ts` 1, 400, 402, `bills-paid-fact.ts` 34, 110, 148, 177, `bought-cost-read.ts` 34, 246 to 698, `called-off-times.ts` 19, 231, `going-out.ts` 22, 145, `taken-up-words.ts` 21, 80, `unbilled-lines-read.ts` 74, 585.
- **Names only:** `canonical-model/open-item-void.ts` 82, 86 (`billsACustomer`, the old name kept), `customization/customer-credit-refund.ts` 301, `customization/targets.ts` 126 to 128, 516, `web/component-registry.ts` 8453, 8454 with the money forms at 4336 to 4763.
- **Both sides' parts on one line:** `web/component-registry.ts` 10429, 10460; `web/customize-screen.ts` 5064, 5653; `web/surface-runtime.ts` 19017; `customization/ai-draft-kinds.ts` 537, 659 and `change-kinds/resource-rows-view.ts` 34 (first sentences for the assistant, the last two made shorter to fit its limit).
- **Numbers:** `booking.ts` 114, 115, `far-dates.ts` 12, `move-condition.ts` 79, `document-generation.ts` 199, `list-file.ts` 19, `notice-source.ts` 27; comments in `booking-binding-schema.ts` 149, `recognition.ts` 43, `staff-review-kinds.ts` 392, 394.
