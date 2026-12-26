# MONEY-ASKS-1 — a deposit is held only up to what the work is worth, and Void asks why and what becomes due again

Status: BUILT (finished by the joining lane of BATCH-273; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51888075373
Branch `packet/MONEY-ASKS-1` from `50bda0f31` (batch 270 before its merge). PROOF-2 rows MAKE 32 and REPAIR S38. Review: ACCEPT, round 4, at `b811eac8e`. Critical by content: one migration, money.

## Claims

**(a) Deposit** (rule J; ruling in review round 2).
1. Before the yes the review shows what the record bills and what is held for it with this: "comes to CAD 150.00. With this CAD 300.00 is held for it, CAD 150.00 more than it bills." Nothing is refused, the person decides. What went above is written down with the hold, also where nobody is asked (a step, a workflow), and stands on its page.
2. What a record bills is what its release bills at an agreed amount: the lines a "Bill lines" button bills, whole or in shares, of the record and of live records linked to it. Work let go by a void counts nothing. Money held and used on its bill still counts as held.
3. A company that wants the limit says so: Customize, "Deposits held: a part of the price, never more than it" (new choice, off until taken, readable by the approver; without it the release keeps its bytes). Then 10,000.01 on 10,000.00 is refused with "at most CAD 10,000.00 can be held for it"; with 1,800.00 held or used, 8,200.01 is refused and 8,200.00 goes through; two people at once never pass it together.
4. Nothing is compared, and the review says why: no agreed amount; one not filled in; another currency; work billed by time, by what was taken or by a price rule; an invoice type with sales tax.
5. Whoever may not read those lines reads the sentence without a figure.

**(b) Void.**
1. The page asks why, and where a button or an engine made lines, whether they are billed again. It shows each such line, its amount and their sum before the answer, and the yes is to exactly that answer. Any document that can be voided is asked for a reason.
2. "Bill it again" is as before: 182.00, the next press makes 182.00. "Do not bill it again" leaves the billed lines issued and unreleased, so every button, the time and rent engines and "Ready to bill" go on reading them as billed. The books are the same for both.
3. The document's page says who voided it, when and why. The record's page has "Not to be billed": amount, invoice, person, reason.
4. "Bill it again" on the voided invoice takes it back, with a reason of its own, once, under Void's own right.
5. An edit or an archive of such a line is refused as for a billed one, and the refusal names the true way out.
6. Such a line counts as billed, so nothing bills it twice, and as 0.00 for whatever gives back (rounds 1 and 2). Rent and goods: as billed for at most what its own days cost, or what is still out, now. One question (`let-go.ts`, `open_item_lines_let_go`) is asked by the time button and its credit, the goods button, the pages of a line's stock, the rent engine, the credit for rent billed ahead, the shares page, the merge's "too much", the worth of (a), and rule 3 of `open_item_supply_lines`. The page says "let go on <day> by <name>: nothing to credit".

| By hand | After "do not bill it again" | After "Bill it again" |
|---|---|---|
| 2 h at 91.00, corrected to 1 h / to 3 h | nothing to credit / 91.00 more | 91.00 / 182.00 |
| 10 at 20.00, 3 back, 5 more | 100.00 | 140.00 (240.00 in all) |
| 7 days at 30.00, 2 more, then 1 or 5 less | 60.00; then 30.00 or 60.00 too much, never the 210.00 | 210.00 |
| the same week, 2 days down inside it; then 1 in week 2, which is issued | weeks 2, 3, 4: 210.00, 180.00, 210.00; no credit asked | 150.00 |
| the same week, start 3 days later, week 2 issued | nothing owed, nothing to credit | 120.00 |
| 1,000.00 and 120.00 ahead, back after 10 days | nothing to credit | 700.00 and 84.00 |
| 40 % of 1,000.00, deposit 300.00 | 600.00; 120.00 of the deposit is free | 400.00 |
| a charge of 150.00 | not billed, locked | corrected to 200.00: 200.00 |

## Doors
| Door | What happens |
|---|---|
| Void on a page, in the local application and the real sign-in | asks, as above |
| Assistant | plans no Void of an owner's own documents, today as before; it now says where a person is asked. Not opened |
| A step of another press (held money used at once), a workflow, `{}` through the API | stays valid: bills again, keeps no reason |
| Hold: page, assistant, API, a step | one place in the engine shows, writes down, and refuses where marked |

## For the join
- **"Bill it again" beside shares** (BILLED-STANDS-1 refuses to void a share while a later one stands): it releases shares in any order and has to ask `laterSharesStand` too. 40 % of 1,000.00 let go, 600.00 issued after it, then "Bill it again".
- **Migration 0323** (0304 in the lane). `open_item_mark_supplied` is 0262's text and one branch more; `open_item_supply_lines` is 0280's text and one condition more in rule 3. Eleven controls (BILL-TAKEN-1, EVERY-LINKED-1, MANY-MAKERS-1) point at 0323 now, because it holds the live text. Two append-only tables, six functions of its own. EXECUTE for the application's login (one of them also for the module's); no role, permission, account or table grant.
- `db/schema.snapshot.json` was made here with `en_US.UTF-8`. It also takes up 12 functions and 6 checks that the base's own migrations changed and its picture did not hold yet. Make it again at the join.
- **BILLED-STANDS-1** asks what is issued and not credited. The kept lines stand on a VOID invoice; ask the invoice's stage, not the line's `issued_at`, so such a job can be cancelled, and a later share does not keep an earlier one from being voided. Its shares check has to run for "do not bill it again" too.
- `HELD_PRICE_OPERATION_READER` is 234 after the join.
- **SECTIONS-ONE-BILL-1** has a migration 0304 as well: renumber one, and re-point the controls with it.
- PROOF-2 is not on this base, so its two tests were not turned here: `proof2-make-contract` TODAY WRONG 32 becomes a refusal for 10,000.01 and "done" for the second of 100.00 (1,900.00 in all; the brief limits the sum, the scenario refuses any second one). In `proof2-repair-hours` S38 `voided` sends `{}`, which still bills again: send `{ reason, again: 'notBilled' }` for the new half.

## A refusal that could stop work that is live today
None for a deposit: the limit works only where a company switches it on. The page's Void needs one more screen.

## Decisions, one line each
- The worth is never guessed from a plain number or a money field: hours or a cost would refuse a rightful deposit.
- A linked record counts in every stage it has, also "Declined": the limit is then too wide, never too narrow. Archive it to take it out.
- With sales tax nothing is compared, and the review says so: a deposit with the tax would be refused wrongly. **For the owner:** a company whose invoices add sales tax therefore has no limit on deposits yet. Compare with the amount including tax?
- A rent line that was let go counts as billed for at most what its own days cost now (the engine's own running total by day). Another bill is for the days it is PRINTED for, also when it corrects earlier ones. Where the printed days overlap in part nobody can tell: nothing is drafted and the page says why; what the other bills are surely too high is still said and can be credited.
- Whether held money is a part of the price is never worked out from the design (a Return, a stage): the company says it, on that kind of held money.
- A change of the lines after a hold is not asked again.
- `staff-receipt-payable`, an older test, posted the page's Void without an answer and failed. It answers why now and also asserts that no yes is offered before; nothing was taken out of it.

## Not in it
The built-in sales invoice's own Void. The reason in the change list of HISTORY-1 (it stands in the change document's metadata and on the page). A line-by-line choice: the brief asks for the whole invoice. Known limits. A meter reading or a one-time fee that was let go counts as it was billed; if the reading is corrected down, or the return the fee was for is taken back, the difference reads as too much until it is due again. Where nobody can tell what is left, billing of that record stays stopped, its other charges too, until "Bill it again", also when somebody billed the rest by hand. A record with drafts only and none issued, whose sum is too high, now leaves "nothing" open for a merge where it said "credit" (`charge-so-far.ts`): no invoice stands that could be credited. Two old refusals of the rent engine after a rule was changed still say "void" for an invoice that is void already. Lists of holds that cross may deadlock; one is rolled back.

## On the joined tree of BATCH-273
The migration is 0323 there. All 18 controls of `test/evidence/MONEY-ASKS-1.expected-red.json` name live text and are for GitHub, on the joined batch. The PostgreSQL files were run on the joined tree; the counts stand in that record. "Bill it again" now asks for later shares first, as Void does (BATCH-273).

## Gates in the lane, on its own base (`16b58a188`, migration then 0304)
- PostgreSQL: 72 files green. Six of this order (void 9 tests with a clicked browser journey, deposit 8, hire 1, parts 2, time 1, rent 3) and 66 older ones about bills, holds, voids, rent, stock, emails and the bank.
- Unit and architecture: 270 files, 3,824 tests; 19 failed in the full run. Six were this lane's and four the machine's load (compile limits); all ten passed when run again. Nine fail the same way on the untouched base: three that need a real Docker, two lease tests of `test-lock-observability`, the `SECTION-BLOCKS-s1` goldens (this lane's pages are the same bytes as the base's), `LEARN-1` S2, `merge-points-at` (`changeHistories`), `steps-that-stay` (`MODULE_STARTING_VALUE_REFUSED`).
- Controls, red and restored: 18 of its own, 11 re-pointed to 0304, `builder-void-form-input`, and the 6 older ones of `BILL-CLAIM-VOID-1` and `BILL-VOID-ACCOUNT-EVIDENCE-1` that use the same page. Typecheck, eslint, prettier, `regen-shared --check`, the shard packer and `expected-red validate` (7,215 entries) are clean.
- Company B: three digests in `company-rule-pins.json` moved, for the empty offer `heldMoneyOffers`, the kind `declareHeldMoney` and its sentences. Its release, its prompt and what its approver reads are the same bytes.
- **Not verified:** the full CI and those nine tests; anything on the live site; the crossings under "For the join", because those packets are not on this base.

## Test it yourself
1. Bill 2 hours at 91.00 with the job's button and issue it. On the invoice press Void: it asks why, and shows the lines with 182.00. Choose "Do not bill it again" and confirm. The job says "Not to be billed", and its button bills nothing. On the voided invoice press "Bill it again" and say why. The job's button bills 182.00.
2. Hold 300.00 on a job that comes to 150.00: the review says it is 150.00 more than the job bills, and still lets you.
3. In Customize take "Deposits held: a part of the price, never more than it" and publish. Hold 10,000.01 on a job of 10,000.00: refused. 10,000.00 goes through.
