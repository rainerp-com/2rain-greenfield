# TASKS-RENTAL — the ten rental tasks of the forty, one company, one database, from blank

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/TASKS-RENTAL` from `packet/BATCH-277` 3d865036a. Tests and records only: no product file, migration, role, permission, account or tax rule.

## Result
Closed parts: **C** the contract to sign (customer link, signature, a move that waits for it) and the correction of hand-overs; **D** down time; **P** bills prepared by themselves; **R** a report's chart; **N** the role tick "Customers and suppliers".
| Task | Result | In one sentence | Closed parts used |
|---|---|---|---|
| 5 Buy two loaders | PASS WITH ANOTHER SET-UP | A bill for each loader, one payment: equipment 28,800.00, payable 0.00, bank 31,200.00, two machines at 14,400.00; two lines on one bill are WRONG (F1). | none |
| 6 Hires and prices | PASS WITH ANOTHER SET-UP | 120 / 480 / 1,200 and 30.00 once; the fee is made in the rate plan form (F3); a price from day 12 leaves older hires alone. | C |
| 9 Quote to booking | PASS WITH ANOTHER SET-UP | 270.00 is typed on the quote; the quote books nothing; the second booking is refused and names L-1; the owner, not Theo, makes and sends the contract (F4). | C, N |
| 10 Deposit | PASS | 400.00 in and held, income 0.00; the held money stands on 2500 (owner's ruling), not 2300. | C, N |
| 14 Return, bill, settle | PASS | Invoice 270.00, 130.00 back from the bank, all balances 0.00; undone and done again. | C, N |
| 18 Delivery | PASS WITH ANOTHER SET-UP | One yes: job done, L-1 out at 09:00; the job's link to its hire must be optional (F2). | C, N |
| 23 Pause | PASS | 2 x 120.00 + 30.00 = 270.00; the pause taken off: 390.00. | C, D, N |
| 28 The 28-day price | PASS WITH ANOTHER SET-UP | Day 16 nothing, day 17 1,230.00 on one invoice, once again after a void, day 28 nothing more; the fee by F3's way. | C, N |
| 31 Monthly bill | PASS WITH ANOTHER SET-UP | One draft of 160.00 on day 20, issued by Theo; the owner sends the email, once (F4). | P, N |
| 37 What each machine earned | MISSING | L-1 540.00, L-2 1,230.00, together 1,770.00, with bars; a figure opens nothing, and the machine is typed on each invoice (F5, F6). | R |

## Findings, the ones with money first
- **F1, WRONG (5).** Two lines of 14,400.00 on Equipment become one journal line of 28,800.00, and "Put asset in service" takes one line: the loaders can only be one machine. Right: a journal line for each bill line on a fixed asset account. Block: posting of bills with lines (a workshop buying two benches has it too); `open_item_post_counter_plan`, last text 0326, adds the lines of one role up.
- **F2, WRONG (18).** A move that does a step on a linked record cannot go live when that link is required: "a move with a linked step must refuse an ordinary grant …". The go-live check makes a linked record of its own and reads `unavailable` where it accepts only "link empty" or "no booking". Nobody is told what to change. Block: linked steps (repair visits, deliveries); `release-verification-service.ts` `#linkedStepWitness`, `linked-step-runner.ts` (which of its checks answers so was not traced).
- **F3, MISSING (6, 28).** A fee charged once cannot be billed when the 28-day price is reached: the price form asks for a 4-week price, the rate plan form says "a fee of a fixed amount is a rule of its own", and the ordinary fee rule waits for the end. Way used: a fee rule with periods of 15 days. **It fits these prices only:** 28 days are reached after 15 days because 960.00 + 240.00 = 1,200.00; other prices, or down time, move that moment and the fee comes on another invoice. Block: price rules (leasing, storage); `canonical-model/src/billing.ts`, `domain/src/billing/arrears.ts`.
- **F4, MISSING (9, 31).** No role can make a PDF or send a customer link, so Theo can make neither the contract nor the email of an invoice he may issue. Same question as ROLE-CHOICES-1, B2. Block: role ticks; `role-choices.ts`.
- **F5, WRONG (37).** The report form offers to filter by State, and saving is refused with the bare ID of that field. Without it a void invoice counts with its total. Way used: Paid + Still owed, which are 0.00 on a void one. Block: reports; `report-revision.ts` (offers read the catalog, `reportBindingProblem` the design).
- **F6, MISSING (37).** A figure of a report opens nothing; an invoice drafted by Generate charges has no field for its hire or machine a report can use (its page does say "Raised from"); a link of a saved record is never changed. Way used: a text "Machine" typed by the desk, shown in small letters. Block: reports and billing drafts; `declared-report.ts`, `billing-binding.ts`.
- **Words only.** "Ready to check" says of a month billed at its end "is billed at its start". Taking a hand-over back does not name the delivery job, which stays done.

## Question for the owner
May a role make the PDF of a record it reads, and send it (F4)? Nothing was opened.

## How it was run
- Task 1 and 2 the short way (books, chart, 1000 off, 60,000.00); the ready-made company's steps were not needed, the bills and invoices are the company's own. Theo has one role, checked before and after; Nora is the installed owner with the fixed asset rights a real owner's seat has. Each task: its figures, its undo, once more.
- The test's own: the clock, the passkey and the name typed when signing, the virus scanner, the mail sender, the daily run's owner. A press is the operation its page sends; several pages were read and posted as a browser does.
- An application that starts gives the demo's second person all rights back. Another test that opens a second application must give the role after it (it hid F4 here at first).

## Gates (Node 22.22.2, PostgreSQL 16 en_US.UTF-8)
- PostgreSQL, 0 failed: `tasks-rental` 16 (320 s; 386 s beside another run; set-up about 200 s of it), `tasks-rental-refused` 2 (160 s). A database of 292 MB after the set-up, of 1,024.
- Typecheck, eslint, prettier, `regen-shared --check`, `pack-postgres-shards --check`: green. Shards 729 and 730, provisional.
- `repository-hygiene` 12 of 13; red only `matrix lock and legacy-process waits fail busy at their bounded deadline` (needs Docker), for the orchestrator to run. The other architecture, unit and compiler files were not run: no product file changed.

## Not verified
Hosted CI; the real sign-in; clicking; withdrawing a request before approval (6); what a longer month or a second company does. No control: no protection was added.

## Test it yourself
1. Bill with two lines on Equipment, issue, open its journal: one line. "Put asset in service" twice: the second is refused.
2. Customize: a job with a required link to a hire, "Delivered" does Hand over; approve and activate: it stops.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/tasks-rental.test.ts` (7 minutes).
