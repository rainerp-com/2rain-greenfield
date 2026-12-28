# BATCH-285 — seven finished pieces that add no grant, right or role

Status: STOP (all pieces are joined; the gates on the whole tree are running)
CI tier: pull request
Branch `packet/BATCH-285` from `packet/BATCH-283` 3f1957ef6. Integrator lane: no new feature. Critical: money (what stands on a bill), what a person may not see.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Every piece widens a block that exists (its own record names it); yes, on any record type. The join adds no page.

## Where this stands
All seven pieces are joined; 283's head `309b48101` is merged. `origin/main` 9e079f1bc, with batch 283, is merged. The screens (`packet/SCREENS-JOIN-1`) are joined next, then batch 284, which lands before this one.
The join review began at `1fcb3b7e7`. After it: 283's `309b48101` (CI-ONCE-1, no product code) and the closing records of FORTY-AGAIN-1 and BILL-CONTROL-1. No product code. Then the cures of that review, below.

## Pieces, and what each means for the owner
| Piece | Taken at | Migration, reader | In plain words |
|---|---|---|---|
| LAST-RULES-1 | `9660c84ed` | none, page 277 | What the supplier really charged reaches the customer's bill by itself, and only once. A figure a person typed still counts first. |
| FIND-AND-NOTICE-1 | `d2ddc79c5` | none, page 278 | One box finds a customer, a number or a thing in every list, also with one letter wrong. A company can tell a person what waits for them, with the number beside the menu. |
| SMALL-CURES-1 | `144ff6c09` | 0394 | A choice says which line it is, a button that would be refused is not shown, and a refusal says the true reason. A bill line with an account needs no kind typed. |
| CANCELLED-CHARGES-1 | `43cbb4b14` | none | A cancelled record is charged for no time after it was cancelled. Taken up again, it counts from then, and the page says so before the yes. |
| FORTY-AGAIN-1 | `d2a56de1e` | none | Thirty-nine of the forty everyday tasks pass; one waits for the accountant. A report asked in January for a day of the old year is shown, and says from when it counts. |
| BILL-CONTROL-1 | `682ce682e` | 0395, page 279, operation 277 | A supplier's bill whose line is above what was agreed waits for a yes with a reason before it can be issued or paid. Money paid ahead stands beside what is owed, and the payments leave as the file a bank reads. |
| GOING-OUT-1 | `84b3df9a5` | 0396, operations 278 to 280 | Nothing goes out before it is paid, where the company chose that. What goes out after its booked end gets a new end in the same yes, and a date far away is asked about once. |

## The join
- **Product files whose text is neither side's:** `reader-rungs.ts`, `projections.ts`, `customize-screen.ts` (both sides' lines, no line changed by both), `notice-source.ts` (its reader is 278; both pieces had 277); `billed-stands.ts`, `render.ts`, `source-report-run.ts` (both sides' lines); `engine-list.ts` (`mayOpenList` asks both: whether the source opens, FIND-AND-NOTICE-1, and whether the figures may be read, SMALL-CURES-1), `surface-runtime.ts`, `component-registry.ts`, `module-runtime-interpreter.ts`, `open-item-capability-executor.ts`, `serving-gateways.ts`, `semantic-query-gateway.ts` (both sides' lines, no line changed by both).
- `company-rule-pins.json`: `targets` and `prompt` are FIND-AND-NOTICE-1's own values; `schema` and `words` were changed by both pieces and are taken from the joined tree.
- **One saved view, two pieces** (FIND-AND-NOTICE-1's `tells`, BILL-CONTROL-1's `file`): each has both keys beside each other in `schemas.ts`, `patch.ts`, `apply/list-view.ts`, `targets.ts`, `source-list-targets.ts`, `render.ts`, `ai-draft-kinds.ts`, `list-declaration.ts` and the form in `customize-screen.ts`. A file for another program ends with what is missing in words too, as it did for rows a person may not see.
- **A fault of the join, found by its review (F1), cured, red first:** BILL-CONTROL-1 widened “holds money” to what a supplier was paid ahead, and GOING-OUT-1 asked that same question for the customer's payment. A company that linked money paid ahead to a job by the words “Held for” was offered it to tick: a job billed 1,042.00 with 500.00 paid to the outfitter read as 542.00 missing. Now only a customer's money is offered, counted and named (`bills-paid.ts`, `bills-paid-fact.ts`), and only that is measured against the price (`held-worth.ts`, `#heldWorthPlan` in `open-item-capability-executor.ts`; the last one is this lane's own find). This record said before that such a link is refused; only the ready-made form refuses it.
- `golden-renders.json`: SMALL-CURES-1's pages with FIND-AND-NOTICE-1's address of the stylesheet; `surface-data-binding` holds them byte for byte.
- `forty-again-making.ts`, `forty-again-repair.ts`: the journeys read the names SMALL-CURES-1 gives a line; the two “TODAY WRONG” turned round: “Stock by item” is not in Omar's menu, and five frames are offered as “Line 1 · Frame” to “Line 5 · Frame”.

## Migrations
0394 `line_kind_from_account` (SMALL-CURES-1: `open_item_line_accounts`, `open_item_credited_roles`), 0395 `approval_by_lines` (BILL-CONTROL-1: `staff_reviewable_without_storage`, `staff_part_waits`, `staff_approvals_kept`, and one line more in `ledger_write_entry` and `open_item_post_account_plan`). 0396 `going_out` (GOING-OUT-1: `booking_may_go_out_late`, `booking_apply`, `staff_member_closed_part`). No function is stated by two pieces, so each last text holds its one piece's change. `staff_member_closed_part` in 0396 is 0392's text and two rows more (`billsPaid`; `late`), nothing less.
- **`one-order-every-bill`, the joint proof:** one order struck off for some days and taken up again (700.00), work of 324.00, a line its supplier billed dearer (nothing while that bill waits for a yes, 18.00 after it), an extra of 350.00, 500.00 paid to the supplier ahead, and a tent that goes only when 1,042.00 is paid; an order struck off for good. Every amount on one bill, once, and each ledger entry even.

## The notes
- **5, what is billed of a stopped record:** compared by meaning, nothing to change. `reviewArrearsCharges` cuts time at the moment of the cancelling; the supplier's difference is a line of the bill button (`docgen-bill.ts`, `unbilled-lines-read.ts`), and that button bills nothing on a cancelled record. Both ask the one rule `isCalledOff`, and they write different lines (`billing_charge_lines`, the lines of a relation), so nothing is billed by both.
- **6, 7:** 283's later heads are merged, with the job `unit-upgrade` and CI-ONCE-1 (12); main follows when 283 is on it.
- **4:** FORTY-AGAIN-1's journeys run on the joined tree.

## What ran (sandbox, Node 22.22.2, PostgreSQL 16; four cores)
- **On the seven pieces joined (`1fcb3b7e7` to `e3c7adc5f`), 75 PostgreSQL files, 0 failed:** every file a piece added or changed, every file on bills (supplier's cost, moved lines, stage bills, cancelled charges, ordered cost, ready to bill, bills that stand), the money held, and FORTY-AGAIN-1's journeys with SMALL-CURES-1 (`forty-again-*`, `tasks-books`, `tasks-rental`). `standing-authority` 15 of 15. The other bill and click files ran on the four pieces before, 0 failed. Stopped at the owner's word, so not run on this tree: `staff-open-sets`, `source-rights-everywhere`, `role-choices-source-report` (the last two green on the first two pieces).
- Red on the way, each looked into: `totals-kept`, `forty-again-making`, `forty-again-month`, `declared-list` ran out of time while the machine was overloaded; alone each is green.
- **Unit:** parts 1 to 7, `unit-walkthroughs` (371) and `unit-upgrade` (145): 6,188 passed, one file killed for memory (`language-conformance-ledger`).
- Architecture and long architecture: green but for the six cases that need a real Docker or a user who is not root (three “matrix pre-lock/refuses to start”, “matrix lock and legacy-process waits”, two “cannot record its lease”). Compiler 246 of 249, integration 484 of 486, agent 110 of 110 on the first two pieces: skipped 3, and two budgets that want a quiet machine.
- Types in both parts, production build, ESLint, Prettier, `regen-shared --check`, `expected-red validate` (8,591), page budget: green. The database snapshot holds exactly what the migrations make; only two overloads of `attest_booking_approval` stand in another order here.
- Browser: `inventory` 5 of 5.

## Filed
- The choice of a finished frame says its line, not its serial number: the number does not stand on that line (SMALL-CURES-1, C).