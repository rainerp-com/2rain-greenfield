Verdict: ACCEPT
4fbc67939a151db868a5b4de43886e51f5e8c349

# Round 2 (difference since 7ca699ec8, reading only, nothing was run)

All four blocking points are repaired where the money is, and no silent fault was found in the new code. Two small repairs belong before the join; three notes can follow. `M` is `db/migrations/0304_supplier_tax.sql` at this commit.

**Repaired**
- **B1, right.** Each tax of the credit takes its account from the bill's own issue entry, by tax and side. No account, or two, is refused; a switched-off one is refused by its number and name. Tax A 5.00 on 1300, account changed to 1310: 1300 ends at 0.00, 1310 is untouched, and the void mirrors it. The amounts, the price difference and the goods legs are as they were. Without an account change the entry is the same as before.
- **B2, right.** An account counts for a tax when it is chosen, was ever chosen, or already holds that tax. Only accounts of the two tax kinds can be chosen, so no cash or cost account is caught. Moving 5.00 from 1300 to 1310 names tax A on both lines and leaves its total alone.
- **B3, the books are right.** The last text of `ledger_intercompany_plan` (0189) is restated with only the new check; review and post both use it, reversal does not, so an older step can still be undone. The words do not arrive: see 1.
- **B4.** No "TODO" is left. One new control declares a text it cannot produce: see 2.
- **Older bills.** A bill for received goods could not carry tax before this migration, so none lacks the entry B1 reads. Bills without tax take the old path unchanged.
- **Smaller points of round 1:** our own figure typed again moves no cent (2.50 stays 2.50, cost split unchanged); the limit can be added and changed under the same review; a tax name with a comma or semicolon can be typed; a credit typed by hand takes the printed cent back; the sentence for two bills is true; the module role is named in the revoke; a check ties the tax of a hand line to its ledger line. All right by reading.

**Repair before the join**
1. **The page of the step between two companies does not say what to do** (`packages/postgres-provider/src/intercompany-review.ts:48-58`). The new sentence is in `apps/web/src/ledger-refusals.ts:41`, but the review step turns refusals into words itself and does not know this one. The person reads "The step cannot be previewed (ledger.intercompanyTaxAccount). Check the partner, accounts, amount and date." The ruling asks for words that say to book it by hand and name the tax. The post needs the review's digest, so this page is where everybody meets it. Repair: one line in `intercompanyRefusal` with the same sentence, and a test of that function. The database test only looks for the code.
2. **Control `t7a-former-tax-account` cannot go red for its declared reason** (`test/evidence/SALES-TAX-T7A.expected-red.json:286`). When the journal is wrongly accepted, the helper `refused` in `supplier-tax-journal.test.ts` fails first with the operation's result (`"outcome":"succeeded"`), and the message "an account that was a tax account took a line without its tax" is never reached. `t7a-hand-line-unnamed` rightly declares "succeeded" for the same test. Repair: declare "succeeded", or give the helper the message; then run it.

**Notes**
3. Two kinds of supplier bill can share one hand-typed credit. Bill P gets a limit of 2, and so does the credit. Setting bill Q to 2 is then refused, because the credit "may differ by 2 cents already" (`apply/document-tax.ts:264`, `document-tax-draft.ts:251`). Setting Q to 5 moves the credit to 5 while P stays at 2; the approver's text names the credit, the form's own sentence does not. Repair: leave out a credit that already has that number, and name the credits in the sentence.
4. The test helper `move` changes the binding directly and says "as Put account records it", but writes no receipt. So "was ever chosen, holds nothing yet" is proven nowhere. One case with a real Put account would do.
5. The record is still that of round 1: "BUILDING", ten new functions (now twelve), 0189 missing from the restated functions, no results. Moving a balance between two accounts of one tax must be called "payment" or "claimed back"; that open question for T8 and the accountant is not listed.

**Checked mechanically:** all 52 controls that point at 0304 match exactly once, and every killed test of this packet exists by name. No control of 0185 or 0189 mutates the function that was restated.
**Newer commit:** 8445802a1 on the branch changes three test files only (a count, two lint repairs).
**Join:** as in round 1, and `ledger_intercompany_plan` is now one more restated function.
**Not verified:** no test, control or gate was run; the snapshot was not compared; CI is pending.

---

# Round 1 (7ca699ec8f116375926227aab242e47e8cc67e7a, verdict then: REVISE)

SALES-TAX-T7A, full review against base 50bda0f31. Reading only: no test, control or page was run. The cent sums on the ordinary path are right, and no tax treatment was chosen that belongs to the accountant or the owner. Two silent faults appear once a company changes the account of a tax, a third door for hand lines was missed, and four money controls are unfinished. `M` is `db/migrations/0304_supplier_tax.sql`.

## Blocking

**B1. A supplier's credit gives the tax back to today's account, not to the one the bill used** (M:872-944, comment at 871).
The comment says "the tax of the bill goes back to the account it was claimed on". The code takes the tax legs from `open_item_post_base_plan`, which reads `ledger_account_bindings` as they are now. The goods legs do use the booked account. The customer's credit (0297, the leg loop with `booked[1]`) also takes the account from the invoice's own entry, and refuses when that account is switched off. The Sales tax page lets a company change the account at any time and says bills in the books stay where they are.
- Example: goods 50.00, tax A 5.00, booked on 1300. The account for tax A paid becomes 1310. All goods go back and are credited: 5.00 is taken off 1310. For good, 1300 shows 5.00 and 1310 shows -5.00, for a purchase that no longer exists. Nothing says so. The per-account figures of T8 are 5.00 wrong twice.
- Repair: for each tax leg, read the account from the bill's own `openItem.issue` entry (role tax_recoverable, same qualifier, side D). Refuse in words when there is not exactly one, or when it is inactive, as 0297 does.
- Test: change the account between bill and credit; 1300 must be back at 0.00 and 1310 untouched. Do the same with the credit voided. Add one control that puts the current binding back.

**B2. A hand line on a former tax account needs no tax, and cannot have one** (M:240 and M:249).
`ledger_hand_tax` asks only whether the account is bound to a tax now. After the change above, 1300 still holds 5.00 of tax A but counts as an ordinary account.
- Example: the bookkeeper moves the balance: 1310 debit 5.00, 1300 credit 5.00. The line on 1310 must name tax A. On 1300, naming it is refused ("its account is no tax account of this company"), so it posts without a tax. By tax, only +5.00 is recorded, so tax A is 5.00 too high by hand while the accounts agree.
- Repair: an account also counts when it was ever chosen for a tax (`ledger_account_map_receipts`, prior and new account) or already holds a line with that qualifier. Use the same set in both places.
- Test: exactly this journal; both lines must carry tax A. One control on the wider set.

**B3. The step between two companies posts on a tax account without a tax** (`0185_ledger_intercompany.sql`, `ledger_intercompany_post`; reached from the company page through 0189).
The design (section 6, line 162) says a hand line on a tax account names its tax and says claimed back or payment. The lane built this for the journal only. The intercompany step takes a typed account code on each side, refuses only the designated intercompany accounts, and writes the leg without a qualifier.
- Example: company 1 pays 200.00 of tax A for company 2. The person types 1300 as company 2's account: 1300 is debited 200.00 with no tax and no "payment". T8 cannot place it under any tax.
- Repair, smallest: refuse a tax account there in words and send the person to the journal, using the same account test as B2. The reversal of an older step must stay possible.
- Test: an intercompany step on 1300 is refused, one on an ordinary account still posts, an older step can be reversed.
- The door is older than this lane, but the rule is this lane's. If the orchestrator gives the door to another packet, name it in the record as open; it must not stay unsaid.

**B4. Four money controls are unfinished: `"expected": "TODO"`** (`test/evidence/SALES-TAX-T7A.expected-red.json:67, 84, 101, 152`).
They are `t7a-claimed-without-number`, `t7a-printed-cents-split`, `t7a-goods-unclaimed` and `t7a-credit-two-bills`. "TODO" matches no real failure, so nothing is shown for: no tax number means nothing claimed, printed cents split exactly, unclaimed tax on goods refused, goods of two bills refused. The record still reads "BUILDING (controls and gates running)", and there is no newer commit on the branch.
- Repair: run them red and restored, enter the real message of each, then finish the record.

## Smaller points

1. M:71-74. Typing exactly our own figure can move a cent when a tax is claimed in part. Base 50.05, tax H 10 %, half claimed: ours is tax 5.01 with 2.50 claimed; typing "Tax H 5.01" gives 2.51 claimed (2.505 rounded). Keep our claimed figure when printed equals ours. How a printed figure that differs is shared is worth a line under A4.
2. `document-tax-draft.ts:196-197` and `apply/document-tax.ts` ("already declares tax"). The limit can be given only while tax is being turned on; later it can be neither added nor changed. The form says "Ask your accountant which limit to use", so the answer usually comes later. Allow it later as its own change, or say on the form that it cannot be added. The message "Only a supplier bill takes the tax as printed" is untrue for a supplier bill that already has tax.
3. M:49. A tax whose name holds a comma or a semicolon can never be typed as printed: it always "cannot be read". Say so in the refusal.
4. A credit typed by hand for a cost bill has no printed figure: the bill printed 5.01, the credit gives 5.00 back, one cent stays claimed. The record names this limit only for goods sent back; add it.
5. Goods of two bills are also refused when both bills carry only the no-tax code, because each has evidence. The sentence "at least one of them has sales tax" is then untrue.
6. "Tax is" offers claimed back or payment. Moving a balance between two accounts of one tax (the journal in B2) is neither. A question for T8 and the accountant; list it, do not choose.
7. M:1235 revokes `ledger_hand_tax_lines` from PUBLIC and `north_star_runtime`, not by name from `north_star_module_runtime`, as 0248 does for its tables. No grant was found; add the name for certainty.
8. M:220-230. Nothing ties `component_id` to the qualifier of the ledger line it belongs to. The one writer sets both alike; a check would keep it so.

## Read and found right

- Cent sums: 50.00 with A and B gives owed 57.00, cost 52.00, A 5.00; printed A 5.01 gives 57.01, 52.00, 5.01. The unclaimed cents are split by whole-number division and add up exactly.
- No tax number: claimed 0.00, all of it cost.
- Printed text, all refused in words: "1,234.50", "5,01", three decimals, a currency sign or suffix, a negative figure, an unknown or renamed tax, one named twice, two taxes with one name. Names match whole, never by their beginning, so two similar names cannot be mixed up.
- A bill for part of the goods is refused as before. Goods of several receipts each keep their own cost; the tax has its own leg. Freight on a goods bill is still refused, and a taxed bill's cost cannot be added to stock (0261).
- Credits in parts: never below zero, never more than is left, the last one takes exactly the rest, also after a void in between. Two credits at once wait for each other on the bill's evidence row.
- Voids mirror every leg with its tax. A bill whose goods went back cannot be voided.
- The limit has no preset. Unclaimed tax on goods is refused by the tax's name, not decided. A4 and A5 stand in the record as questions.
- Every restated function was compared with its last text on the base: no guard was lost.
- The new change kind is on the never-opened list in both TypeScript and SQL. New functions are revoked from the runtime roles.

## Controls

- Four not genuine: see B4. The other nine name text that stands once in its file, and their messages fit the claim.
- Missing: the account of the tax on a credit (B1), a former tax account (B2).
- The clicked journey really clicks: turning tax on, the journal fields, typing 5.03 and 5.01, issuing, and the hand payment. The rates, accounts, order and arrival are entered by the test. No click covers a credit for goods sent back.

## Crossings for the join

- T4A and T5 restate `open_item_post_preview`, `open_item_assess_tax` and `open_item_post`: join by hand, never one side whole.
- T8 reads `document_tax_component_totals`, `ledger_lines.qualifier` and `ledger_hand_tax_lines.tax_use`: B1, B2 and B3 decide whether its accounts tie. It should get one test with a changed account.
- Any lane that restates `staff_kind_never_opened`, or the 0154, 0181, 0182 and 0251 functions.
- Migration 0304, operation reader 227 and the PostgreSQL shard numbers are provisional. 34 older controls now point at 0304 and follow it when it is renumbered.
- `test/evidence/TAX-2.expected-red.json`, `tax2-code-share-lock`, still changes 0085 while 0304 carries a second copy of that lock (`tax_assess_printed`): the copy has no control.

## Not verified

- No test, control or gate was run; full CI is pending. The database snapshot was not compared.
- That each of the 34 moved controls still goes red for its own reason (only that its text stands once in its file).
- `test/postgres/declare-journal-tax-customize.test.ts` was not read.
