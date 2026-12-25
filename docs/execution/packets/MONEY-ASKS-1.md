# MONEY-ASKS-1 — a deposit is held only up to what the work is worth, and Void asks why and what becomes due again

Status: BUILDING (code final comes next)
CI tier: pending full
Branch `packet/MONEY-ASKS-1` from `50bda0f31` (batch 270 before its merge). PROOF-2 rows MAKE 32 and REPAIR S38. Critical by content: one migration, money.

## Claims

**(a) Deposit.**
1. Money is held for a record only up to what its release bills at an agreed amount: the lines a "Bill lines" button bills, whole or in shares, of the record and of live records linked to it. 10,000.00: 10,000.01 is refused, "at most CAD 10,000.00 can be held for it". 1,800.00 held: 8,200.01 is refused, 8,200.00 goes through.
2. Money that was held and is used on a bill of the same record still counts (correction 2 of the design read): 1,800.00 used leaves 8,200.00. Released and voided, it is free again.
3. It is asked at the review and again under one lock for that record when it is written, so two people, for two customers, never pass it together.
4. Nothing is compared, and the review says so and why: no agreed amount; an amount not filled in; another currency; work billed by time, by what was taken or by a price rule; an invoice type with sales tax; something that is handed over and comes back (correction 1: 500.00 of security on a tent hired at 300.00 goes through).
5. Whoever may not read those lines reads the refusal without a figure.

**(b) Void.**
1. The page asks why, and where a button or an engine made lines, whether they are billed again. It shows each such line, its amount and their sum before the answer, and the yes is to exactly that answer. Any document that can be voided is asked for a reason.
2. "Bill it again" is as before: 182.00, the next press makes 182.00. "Do not bill it again" leaves the billed lines issued and unreleased, so every button, the time and rent engines and "Ready to bill" go on reading them as billed. The books are the same for both.
3. The document's page says who voided it, when and why. The record's page has "Not to be billed": amount, invoice, person, reason.
4. "Bill it again" on the voided invoice takes it back, with a reason of its own, once, under Void's own right.
5. An edit or an archive of such a line is refused as for a billed one, and the refusal names the true way out.
6. Such a line counts as billed, so nothing bills it twice, and as 0.00 for whatever gives back (review round 1, B1 to B4). One question (`let-go.ts`, `open_item_lines_let_go`) is asked by the time button and its credit, the goods button, the pages of a line's stock, the rent engine, the credit for rent billed ahead, the shares page, the merge's "too much", the worth of (a), and rule 3 of `open_item_supply_lines`. The page says "let go on <day> by <name>: nothing to credit".

| By hand | After "do not bill it again" | After "Bill it again" |
|---|---|---|
| 2 h at 91.00, corrected to 1 h / to 3 h | nothing to credit / 91.00 more | 91.00 / 182.00 |
| 10 at 20.00, 3 back, 5 more | 100.00 | 140.00 (240.00 in all) |
| 7 days at 30.00, 2 more, then 1 or 5 less | 60.00; then 30.00 or 60.00 too much, never the 210.00 | 210.00 |
| 1,000.00 and 120.00 ahead, back after 10 days | nothing to credit | 700.00 and 84.00 |
| 40 % of 1,000.00, deposit 300.00 | 600.00; 120.00 of the deposit is free | 400.00 |
| a charge of 150.00 | not billed, locked | corrected to 200.00: 200.00 |

## Doors
| Door | What happens |
|---|---|
| Void on a page, in the local application and the real sign-in | asks, as above |
| Assistant | plans no Void of an owner's own documents, today as before; it now says where a person is asked. Not opened |
| A step of another press (held money used at once), a workflow, `{}` through the API | stays valid: bills again, keeps no reason |
| Hold: page, assistant, API | one check in the engine |

## For the join
- **Migration 0304**, provisional. `open_item_mark_supplied` is 0262's text and one branch more; `open_item_supply_lines` is 0280's text and one condition more in rule 3. Eleven controls (BILL-TAKEN-1, EVERY-LINKED-1, MANY-MAKERS-1) point at 0304 now, because it holds the live text. Two append-only tables, six functions of its own. EXECUTE for the application's login (one of them also for the module's); no role, permission, account or table grant.
- `db/schema.snapshot.json` was made here with `en_US.UTF-8`. It also takes up 12 functions and 6 checks that the base's own migrations changed and its picture did not hold yet. Make it again at the join.
- **BILLED-STANDS-1** asks what is issued and not credited. The kept lines stand on a VOID invoice; ask the invoice's stage, not the line's `issued_at`, so such a job can be cancelled, and a later share does not keep an earlier one from being voided. Its shares check has to run for "do not bill it again" too.
- **SECTIONS-ONE-BILL-1** has a migration 0304 as well: renumber one, and re-point the controls with it.
- PROOF-2 is not on this base, so its two tests were not turned here: `proof2-make-contract` TODAY WRONG 32 becomes a refusal for 10,000.01 and "done" for the second of 100.00 (1,900.00 in all; the brief limits the sum, the scenario refuses any second one). In `proof2-repair-hours` S38 `voided` sends `{}`, which still bills again: send `{ reason, again: 'notBilled' }` for the new half.
- Shards 451, 452, 456 and 486, provisional.

## A refusal that could stop work that is live today
A hold above the agreed lines of its record. Way out: put the missing line on the record, or void a hold. The page's Void needs one more screen.

## Decisions, one line each
- The worth is never guessed from a plain number or a money field: hours or a cost would refuse a rightful deposit.
- A linked record counts in every stage it has, also "Declined": the limit is then too wide, never too narrow. Archive it to take it out.
- With sales tax nothing is compared, and the review says so: a deposit with the tax would be refused wrongly. **For the owner:** a company whose invoices add sales tax therefore has no limit on deposits yet. Compare with the amount including tax?
- What is too much comes off the newest line first, as a credit for it always did: 600.00 let go and 600.00 invoiced, 300.00 less owed: the invoiced one is credited.
- A hold does not say by itself whether it is a security or a payment, so the type of record decides (it has a Return).
- A change of the lines after a hold is not asked again.

## Not in it
The built-in sales invoice's own Void. The reason in the change list of HISTORY-1 (it stands in the change document's metadata and on the page). A line-by-line choice: the brief asks for the whole invoice.

Known limits. A hire that is still out, corrected so that its let-go month costs less: the next month's bill is lower by it, as the rent engine always nets (dates with an issued bill are locked against pauses; only a correction of use reaches it). Two old refusals of the rent engine after a rule was changed still say "void" for an invoice that is void already. Lists of holds that cross may deadlock; one is rolled back.

