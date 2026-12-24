Verdict: REVISE
a5b790f53c376c399a9fc8684382605164962a50

Code review, round 1, by reading only. Own diff: a5b790f53 against the merge of 1d8fd9d77 (MANY-MAKERS-1) and 3ab6bf574 (BILLED-CHARGE-1) on packet/BATCH-263 (088454c48).
The arithmetic, the database caps and the locks hold. Two things on the money side do not: a credit note reads as deposit money, and shares of one line can be billed in two currencies or to two customers. Both were named in the design read (points 6 and 1).

## Blocking
**B1. A credit note is shown as "money really applied".** `billed-shares-read.ts:93` takes `appliedMinor` from the invoice's `appliedFieldId`. That figure is the sum over every application type that names the invoice (`#ledgerSum` / `#gate`, open-item-capability-executor.ts:1460-1550), so an issued credit is in it too.
- Scenario: a bill of 4,000.00 with a deposit part of 800.00. Nobody applies the receipt; a credit of 1,000.00 is issued. The page says "deposit to take off this bill CAD 800.00; money really applied to it so far CAD 1,000.00". Staff take the deposit for done, and the customer is asked for 3,000.00 instead of 2,200.00.
- The packet's own case has it: in `billed-shares-money.test.ts`, after 800.00 applied and 1,000.00 credited, the balance is 2,200.00, so the page must read "really applied ... CAD 1,800.00". The test reads the page there but does not check this sentence.
- Fix: count only applications whose source is money received (not a credit with lines, nor any other non-money source), or show the two apart. If the sum cannot be told, say so and name no figure.
- Test: credit first with no receipt: "really applied CAD 0.00". Receipt 800.00 and credit 1,000.00: "CAD 800.00". `el-deposit-called-used` changes something else and would not catch this.

**B2. After the first bill the record's currency or customer can change, and the rest is billed in the new one.** The guard holds only fields of the LINE (`billedFromIds`). Currency and customer stand on the header, and nothing compares them with the earlier shares: not the press (`standing`, docgen-bill.ts), not rule 8 of 0274, and `open_item_shares_of` does not return them. The design read, point 1, says "tax code, customer and currency may not"; the ruling says every numbered change is to be built. The record does not list this as left out.
- Scenario: 40 % of CAD 10,000.00 is issued (CAD 4,000.00). Somebody sets the project's currency to USD and presses 100: a bill of USD 6,000.00 is made, and the claims add up to "100 %, 10,000.00". The page then says "Billed so far 100 %, USD 10,000.00 of USD 10,000.00", though 4,000.00 of it was CAD. With another customer: A has 40 %, B gets 60 %, and A's receipt cannot be applied to B's bill. The record's sentence that a deposit in another currency is impossible is then untrue too.
- For a line billed whole this could not happen: there was no second bill.
- Fix: return currency and customer from `open_item_shares_of`. Refuse the press in words when a live share has another one ("is billed in CAD already; void its bills, or set the currency back"). In rule 8 refuse another currency. For the customer follow a merge (`mergedInto`): an old claim keeps the merged customer's ID, and a merge must not block the rest. The page shows each bill in its own currency.
- Test: both changes after an issued 40 %, and the rest billed after a merge of the customer. One control on the database rule.

## Correct in the same round (not blocking)
- **S1. Whole and shares on one table after a design changed.** Reachable by rolling back and declaring the other kind of button. (a) Whole before, shares now: a line billed whole for 10,000.00 reads "Billed so far 0 % ... 100 % more is still to bill", Close says CAD 10,000.00 open, and customers cannot be merged (`sharesOf`, `lines()` and the share branch in record-merge-owed.ts see only shares). The press refuses, so nothing is billed twice by it, but a person may bill it by hand. (b) Shares before, whole now, same kind of bill: 4,000.00 of 10,000.00 is billed, the whole-line branch of `lines()` counts any issued claim as the whole line and says nothing is left; 6,000.00 goes out of sight. Subtract whole claims in the first, and in the second treat a share as its amount.
- **S2. Rights.** `sharesOf` fills `toldFrom` from the bills it finds. If a bill's kind is no longer in the application (after a rollback), nothing is added, and the figures are told without that right being asked. Answer "not shown" when a claim's bill was not found.
- **S3.** The press on another button's DRAFT share says "Void a bill of it" when the agreed amount was lowered. A draft is not voided; say "remove it from that draft".
- **S4.** After a void, a draft made earlier still says "(40 % to 100 %)" and keeps `share_from` 40, though nothing stands before it. The amounts are right; the words on the customer's bill are not. Re-draft when `from` moved, or leave the range out of the text.
- **S5.** `minor` 0 answers "Nothing new to bill" also when the typed percent is higher than what is billed (0.01 at 33 %). Say that the step comes to 0.00.

## What I followed to its end, and it holds
- **0274 against the older text.** Compared by script. `open_item_supplied_forward` and `open_item_supplied_by_key_prefix` equal 0262, and `open_item_billed_whole`, `open_item_billed_twice` and `open_item_supply_lines` equal 0273, plus only the marked additions. MANY-MAKERS-1's block and rules 2 to 5 are untouched. `DROP` and `CREATE` of the prefix reader states its REVOKE and its one GRANT again. The new reader is fenced to tenant, environment and company. search_path is set on all.
- **By hand.** 10,000.00: 4,000.00, then 6,000.00; deposit 800.00, then 1,200.00. 100.00 at 33.3333, 66.6667 and 100: 33.33, 33.34, 33.33. 40/70/100 with the middle and then the first voided: the next bill is 7,000.00. Agreed raised to 20,000.00 on old data at 40 %: a step of 0 % and 4,000.00, which the CHECK allows. Lowered to 5,000.00 with "up to 60": refused, never negative.
- **A second and third bill** of one line work: the key ends in `share:<bill line>`, the first parts stay, and readers still find the record in the fourth.
- **Never above 100 %.** The source line's lock is taken before any row. The start and the sum are read after it, over all buttons and kinds of bill. Whole beside share is refused in both orders, also for rows of a runtime that knows no shares.
- **Between press and Issue:** the line revision and the source revision stop an amount typed over and a changed agreed amount. The figures are frozen by the trigger.
- **What is not billed** is right for shares on Close, Issue and the page, apart from S1. A credit of the line is said, and gives no share back.
- **A line on an issued invoice** is held with or without a lock: archive, amount, deposit, tax code, account, copied texts, and its link to its record. All invoices are named, a void frees it, and a type without a company column is compared. The throw instead of "nothing changed" is right.
- **"Keep it so".** The write comes first, then the job FOR SHARE, then its stage: the task is either seen by Close or refused, in both orders. A task open before the rule can be noted on, stepped and finished (`before` is asked for the same rule and the same job); moved to ANOTHER finished job it is refused. Restore, create by a button, set link and linked steps all pass there. "Reopen both" is let through only when that step must succeed.
- **An app without it:** both keys are absent, readers 198 only when declared. The digests are the lane's claim. One change reaches every app with "Bill lines", as ruled: the hold on issued lines, and its sentence in render.ts.
- No right, role, account, tax rule, shared setting, or posting without a person's yes.

## Controls
All mutated texts stand exactly once at a5b790f53, also in the four older files that were re-pointed; those keep their mutation. Each kill names its test and a real sentence. Missing: a control for the caps of rule 8 (`openItem.supplyOverAgreed`: above 100 %, above the amount, above the deposit). No test reaches it either; supply such a row directly.
The packet record still has the bare word "CONTROLS" where their results belong. This verdict does not replace them.

## Join notes
- Order: MANY-MAKERS-1 and BILLED-CHARGE-1 first. 0274 must stay after 0273; a later packet that replaces one of the five functions must carry the shares.
- `priced-supply` is red since MANY-MAKERS-1 according to the record: settle it at the join, not here.
- 305 shards, CLASSIFIED 1827, ci.yml, package.json and both schema snapshots: regenerate them.

## Not verified
Nothing was run: no test, control, digest, click or CI. Whether two JOBS (not customers) can be merged, which would carry an open task onto a closed one, was not followed; the lane should say it in the record. The assistant's code was read only in its diff.
