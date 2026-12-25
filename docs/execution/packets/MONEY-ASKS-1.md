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

## Doors
| Door | What happens |
|---|---|
| Void on a page, in the local application and the real sign-in | asks, as above |
| Assistant | plans no Void of an owner's own documents, today as before; it now says where a person is asked. Not opened |
| A step of another press (held money used at once), a workflow, `{}` through the API | stays valid: bills again, keeps no reason |
| Hold: page, assistant, API | one check in the engine |

## For the join
- **Migration 0304**, provisional. `open_item_mark_supplied` is 0262's text and one branch more; three controls of BILL-TAKEN-1 point at 0304 now, because it holds the live text. Two append-only tables, six functions. EXECUTE for the application's login (one of them also for the module's); no role, permission, account or table grant.
- `db/schema.snapshot.json` was made here with `en_US.UTF-8`. It also takes up 12 functions and 6 checks that the base's own migrations changed and its picture did not hold yet. Make it again at the join.
- **BILLED-STANDS-1** asks what is issued and not credited. The kept lines stand on a VOID invoice; ask the invoice's stage, not the line's `issued_at`, so such a job can be cancelled.
- PROOF-2 is not on this base, so its two tests were not turned here: `proof2-make-contract` TODAY WRONG 32 becomes a refusal for 10,000.01 and "done" for the second of 100.00 (1,900.00 in all; the brief limits the sum, the scenario refuses any second one). In `proof2-repair-hours` S38 `voided` sends `{}`, which still bills again: send `{ reason, again: 'notBilled' }` for the new half.
- Shards 451 and 452, provisional.

## A refusal that could stop work that is live today
A hold above the agreed lines of its record. Way out: put the missing line on the record, or void a hold. The page's Void needs one more screen.

## Decisions, one line each
- The worth is never guessed from a plain number or a money field: hours or a cost would refuse a rightful deposit.
- A linked record counts in every stage it has, also "Declined": the limit is then too wide, never too narrow. Archive it to take it out.
- With sales tax nothing is compared: a deposit with the tax would be refused wrongly. **For the owner:** compare with the amount including tax?
- A hold does not say by itself whether it is a security or a payment, so the type of record decides (it has a Return).
- A change of the lines after a hold is not asked again.

## Not in it
The built-in sales invoice's own Void. The reason in the change list of HISTORY-1 (it stands in the change document's metadata and on the page). A line-by-line choice: the brief asks for the whole invoice.
