# SALES-TAX-1: rates page, tax on bills, tax report

Design only. Read on origin/main dabf15fcb (batch 264) and the heads of BATCH-265 to 268 on 24 December 2026. No test was run.
Every rate below is INVENTED: tax A is 10 %, tax B is 4 %. No rate, place or "taxed or not" is chosen here; each is data a person enters
from the accountant's sheet (Q1 to Q16 = SALES-TAX-QUESTIONS.md). Until the sheet is answered no real company uses any of this.

## 1. What exists, from the code

There are TWO tax systems. They do not know each other.

| Piece | State | Where |
|---|---|---|
| Built-in "Tax codes" list: code, name, one % | Works in the shipped app, only for built-in orders, invoices, bills. One combined rate, no date, no split by tax, never in the ledger | `domain/src/catalog/definition.ts`, `commercial-amounts.ts`; `test/helpers/acct-doc-baseline.ts` pins "never writes" ledger or document tax |
| Real catalog: codes, several taxes per code, rate, recoverable %, from-date, registrations | Core only. `PostgresTaxCatalog` is constructed nowhere; no page, operation or script calls it | 0072, `tax-catalog.ts` |
| Rights for it (5 `northstar.tax` permissions) | Named, held by nobody: missing in `capability-engine-grants.ts` and in its SQL twin (0192) | |
| Starter rates (4 codes) | In the migration, marked pendingOwner, applied by nothing but tests. Stays so | `tax_provision_starter` |
| Tax at Issue on any built type with lines: frozen per line and per tax, one rounding per tax and bill | Core only, PostgreSQL-tested. An issued bill cannot change: evidence is append-only and a rate dated on or before an assessed bill is refused | 0081, `open-item-capability-executor.ts` |
| Turning tax on for a type (`declareDocumentTax`) | Assistant draft only, no form. BATCH-265 closes it for signed-in people, even to the installer (`STAFF_KINDS_NEVER_OPENED`) | `apply/document-tax.ts` |
| Tax posts to its own account per tax | Core only. The step that picks the account (`ledger_map_put`) is offered by NO shipped page; only tests add it. Without it Issue stops: "No account is set up for the tax" | 0093, 0094, 0238 |
| Tax code on drafted lines (rent, percentages, parts, time, collected bills) | Works in core as one fixed code or a text field; the rent form offers it. No choice by place or customer | `billing-generate.ts`, `docgen-bill.ts` |
| Not taxed, line by line, with a reason | Core only. By customer: the calculation accepts it, nothing supplies it | `tax_compute_document`, scope `party` |
| Whole credit typed by hand, with tax | Core only, if the credit type declares tax and a tax point | 0081 |
| Credit of part of a taxed invoice; unused-time credit (266) | Refused in words | `lineCreditOf`, CREDIT-PART-1 claim 4, CREDIT-AHEAD-1 claim 7 |
| Supplier bill with tax, cost lines | Core only: payable, cost with the lost part, recoverable part apart | 0094 |
| Supplier bill that clears received goods; freight added to goods; supplier credit for returned goods | Refused when taxed | 0177, 0181, 0251, 0261 |
| Discount on a taxed bill; a negative line | Refused | `DISCOUNT_ON_TAXED_BILL`, 0081 |
| Printed bill | One "Tax" total. No split by tax, no registration number | `surface-composition.ts` |
| Tax report | Missing. `ledger-posting-coverage.ts` (bills without an entry) was made for it and is called by nothing | |
| Opening entry for tax owed | Missing: `ledger.openingNotYet`; old open bills come in as one gross amount, "no tax leg" | 0155 |

So today no signed-in person can issue a taxed bill of the real kind: no page and no right to enter a rate, no way to pick the tax account once the books have started, and turning tax on for a bill type is closed to them.

Faults found that the page would hit at once:
- **A mistyped rate cannot be corrected.** A new version must start after the newest one, also when no bill ever used it (`tax.versionNotAfterLatest`).
- **Only four places exist** (the country and three provinces), in a table only a migration can change. Any other answer to Q2 cannot be entered.
- **A tax's printed name is fixed at first entry**; a second spelling is silently ignored (`ON CONFLICT DO NOTHING`).
- Rates are shared by all legal entities of one customer. Registrations and accounts are per legal entity.

## 2. Design

### 2.1 Page "Sales tax" (one page, four parts, per legal entity)
1. **Rates.** Name, place, the taxes in it (printed name, rate, share claimed back), from-date. Uses `tax_review` / `tax_confirm`: a person sees old and new side by side, then confirms.
   "Change the rate" adds a version from a date; earlier bills keep theirs. Refusal in words: "Bill dated 31 January already used this rate. Choose a later date."
   A version no bill has used can be withdrawn and entered again; it stays in the history. A second name for an existing tax is refused, not ignored.
2. **Our tax numbers.** Place, number, from, to. The number printed is the one stored with the bill, not today's.
3. **Accounts.** For each tax: account for tax collected, account for tax paid. Offers only existing accounts of the right kind. The program creates none.
4. **Still missing.** A list in words of what stops a taxed bill: a rate without a number, a tax without an account, an unanswered rule.
The page starts EMPTY. The starter rates are not shown or applied. The rate is shared inside one customer, so the page names every legal entity that uses it. Another customer is never touched (row-level separation).
Places: a migration adds the rest of the country's provinces and territories as names only, no rate. Other countries later.

### 2.2 Which rate, and why
- **Rule table, per legal entity:** kind of line + place + from-date gives one tax code. "Kind of line" is the company's own word (a text it types), so no trade word is in the code. "Not taxed" is a code with no taxes in it, so the line still leaves evidence.
- **No answer means stop, never "no tax":** "No tax answer for Labour in Place 2. Ask whoever keeps the Sales tax page."
- **Where the kind comes from:** next to today's `{code}` and `{fieldId}`, a drafted line may say `{rule: kind}`: a fixed word per charge, or a field of the item or line.
- **Where the place comes from:** the document type names one field (hand-over place, customer's place), or "our own place". That is Q5, held per application as data. An unknown spelling is refused.
- **Why, on every line, draft and issued:** "Tax A 10 %, tax B 4 %. Labour, Place 2, rule from 1 January." Rule id and words are stored with the bill.
- Rule changed after drafting: Issue refuses and says to draft again (joins `billFenceKeys`). A person may pick another code only with a typed reason.
- **Customers without tax:** customer, which tax, kind of reason, number, from, to, for one legal entity. Read on the bill's tax date and passed as the existing `party` exemption, by the preview and by Issue alike. The file itself hangs on the customer record as any attachment. Proof ended: the bill is taxed and says "proof ended on ...".

### 2.3 Bills
| Case | What happens | Meets |
|---|---|---|
| Early 28-day bill, waiver, percentage fee | Each percentage already needs a code of its own and never copies the rent's. It gets its own kind of line. The base is before tax | 264 FEE-28-1, on main |
| Rent billed in advance; credit for unused time | Bill: nothing new. Credit: refused until T6, then the same credit path | 266 CREDIT-AHEAD-1, PAUSE-RENT-1 |
| Part bills in percent | Each bill rounds its own tax. Three bills of 33.33 give tax A 9.99, one bill of 99.99 gives 10.00. Shown, not corrected | 266 EVERY-LINKED-1 (0280) |
| Deposit taken, held, used | Untaxed, as today. Its share on a part bill does not lower the tax. Tax on deposits waits for Q10 | 266; DEPOSIT-HOLD-1 |
| Prices by kind; changed dates | Price first, then tax; the drafted line carries the kind | 268 PRICE-KIND-1, HIRE-CORRECT-1 |
| Bills drafted by the daily run | Same path and same rules; the run only drafts, a person issues, the rate is that of the tax date at Issue. No answer: the bill stands under "could not be prepared" with the reason | 268 REPEAT-BILL-1 |
| Company rules | May not write a tax code; stays closed | 267 COMPANY-RULES-1 |
| Bills opened for signed-in people | `declareDocumentTax` and every `taxCode` cell are on the closed lists (0277). Opening them is owner question O2 | 265 |

- **Part credit.** Uses the invoice's own stored rates, not today's. For each tax: tax on everything credited so far, rounded, less tax already given back. So credits can never exceed the invoice and the last one closes it to the cent. The ledger entry mirrors the invoice's tax accounts. The invoice lock of 0241 already puts two credits in order.
- **Supplier bills.** Calculated tax is shown beside the tax PRINTED on the bill; the person may enter the printed figure per tax within a limit in cents that is data. The bill must equal what is owed.
- **Print.** One row per tax (name, rate, taxed amount, tax), our number, and the reason for "not taxed".

### 2.4 Report
- One page per legal entity, currency and period: per tax: sales taxed, sales not taxed, collected, paid and claimed back, difference, and tax paid that is not claimed (information; it sits in cost).
- **The figures come from the ledger lines** (role tax_payable / tax_recoverable, tax id in `qualifier`), by accounting date, joined through the entry's record to the frozen tax evidence. Each figure opens its bills and credits.
- **Tie, in the same snapshot:** bills + entered by hand + brought over = movement of each tax account. A payment to the government is "entered by hand" and never counts as collected. Not equal: the page says by how much and cannot be marked filed. Several taxes on one account tie as a sum.
- Bills without tax evidence or without an entry are counted and listed (`readPostingCoverage`).
- **Mark as filed** stores a frozen copy, who, when, and the last ledger entry number seen.
- **Void after filing:** a void already posts its mirror on today, never in the old period (0155: later of today and the bill's date). The filed copy stays; the void stands as a minus in the running period, named "belongs to a filed period". The same for an entry dated in a filed period but made later: found by its entry number. If the accountant wants an amended return (A1), the frozen copy is what it starts from.
- Boxes (Q15) are rows a person enters: box name = sum of chosen figures. Q4 "when the money comes in" is a second way to choose the date, not built until asked; the page refuses to guess.

### 2.5 Moving over
Old open invoices come in as today, gross, without tax. Tax owed comes in once, per tax, on the day before the books start, in two amounts: filed but not paid, and not yet filed; against opening balance equity.
The report shows them as "brought over", outside "collected". One table, one confirmed step, refused after the first filing.

## 3. Slices (one lane each)
Sizes: S = small, M = medium, L = large. Migration numbers: the next free after batches 267 and 268 are joined (both use 0284 to 0287 now). All are Critical (money): one design read, one full review.

| # | Slice | Size | Before the accountant answers? |
|---|---|---|---|
| T1 | Catalog made fit for a page, rights | M | Yes (rights need O1) |
| T2 | Page "Sales tax" | M | Yes |
| T3 | A taxed invoice, clicked from start to print | M | Yes (sign-in part needs O2) |
| T4 | Rule table and "why" | L | Yes: the table is empty data |
| T5 | Customers without tax | M | Yes, except which kinds (Q8) |
| T6 | Credits of taxed invoices | L | No: needs Q9 |
| T7 | Supplier bills | M + M | First half yes; goods and freight need A5 |
| T8 | Report and tie | L | Yes, by bill date; Q4 "money comes in" and boxes: no |
| T9 | Mark as filed | S | No: needs A1 and O4 |
| T10 | Moving over | M | No: needs Q16 and A8 |

**T1.** Files: new migration, `tax-catalog.ts`, `capability-engine-grants.ts`, `bookkeeping/definition.ts` and `workspace.ts` (add the account step), `ledger-capability-executor.ts`, role guide.
Migration: places; withdraw an unused version (the one-per-day rule then counts live versions only); refuse a second name for a tax; grant rows; one read of versions and history.
Tests: code X at 10 % from 1 January; 100.00 on 31 January is 10.00. Unused version "40 %" from 1 March withdrawn, 4 % entered for the same day: works. The same after a bill of 2 March: refused.
Two legal entities: the number and accounts of one never show for the other. A reader cannot write.
**T2.** Files: new `apps/web/src/tax-settings.ts` (shape of `address-settings.ts`), `app-server.ts`, `tax-catalog.ts`, words. No migration.
Tests: clicked journey from an empty company: number, code (A 10 %, B 4 %), both accounts, "Still missing" becomes empty. Second person without the right sees no page. Confirm after somebody else changed it: refused.
**T3.** Files: a ready form for `declareDocumentTax`, `surface-composition.ts` (print), `component-registry.ts`, `ledger-refusals.ts`. No migration expected.
Tests: lines 33.33 three times: 99.99, A 10.00, B 4.00, total 113.99; entry: receivable 113.99, revenue 99.99, A 10.00, B 4.00; void mirrors all four. A 4 % from 1 February: the January bill still prints 10.00 and 10 %.
Must prove first: turning tax on for a type that already has bills and drafts (the tax code is a REQUIRED line field; I did not verify what old lines do).
**T4.** Files: new migration (rules, rule id and words on tax lines), `document-tax-schema.ts`, `document-tax.ts`, `billing-generate.ts`, `docgen-bill.ts`, `docgen-time.ts`, `docgen-collect.ts`, `open-item-capability-executor.ts`, form parts, a new surface reader.
Tests: 28 days 1,000.00 and a fee of 10 % = 100.00; rent A and B, fee only A: A 110.00, B 40.00, total 1,250.00. No rule for the fee: nothing drafted, the reason names it. Rule changed between draft and Issue: refused.
Daily run: 250.00 a month, A only: 275.00; a month without an answer stands in "could not be prepared". An application without rules keeps its bytes. Split into T4a (table, pick, why) and T4b (daily run, time, collected bills) if it passes one lane.
**T5.** Files: new migration (customer proofs), `open-item-capability-executor.ts`, newest text of `open_item_post_preview` (0183), page part, print.
Tests: 100.00, proof for B only: A 10.00, B 0.00, total 110.00, reason printed. Ended the day before: 114.00. Proof of legal entity 1 does nothing in entity 2. Preview and Issue agree to the cent.
**T6.** Files: new migration (tax of a credit from the invoice's stored evidence, in preview, post and assessment), `linked-document-draft.ts`, `open-item-capability-executor.ts`, 266's credit press.
Tests: the 113.99 invoice credited line by line: 33.33 + 3.33 + 1.33 = 37.99; 33.33 + 3.34 + 1.34 = 38.01; 37.99; together 113.99, every account back to zero. A fourth credit: refused. After the rate changed: still 10 %. Two people at once. Whole credit in one: 113.99.
**T7a.** Printed tax and cost bills. Files: new migration (stated tax per tax), executor, form. Test: 50.00, A 5.00 claimed, B 2.00 not: owed 57.00, cost 52.00, A paid 5.00. Supplier prints 5.01: owed 57.01, A paid 5.01. Above the limit: refused. No registration: claimed 0.00, cost 57.00.
**T7b.** Bills that clear received goods, freight, supplier credits. Files: newest texts of 0177, 0181, 0251, 0261 functions. Fully claimed tax can go first; tax that is not claimed waits for A5.
**T8.** Files: new migration (one read-only function), new read model beside `ledger-report-read-model.ts`, page, `ledger-posting-coverage.ts` at last mounted.
Tests: January to March: the 113.99 invoice and the 57.00 bill: A collected 10.00, paid 5.00, difference 5.00; B collected 4.00, claimed 0.00. By hand 2.00 to account A: shown apart, still ties. One account for both taxes: 14.00 ties. A bill posted before the account changed: ties on the account it used. Two currencies: never added.
**T9.** Files: new migration (append-only filings), report page. Tests: filed to 31 March; invoice voided 5 April: filed copy still 10.00 and 4.00; April shows A -10.00, B -4.00 with the bill named. An entry dated 30 March made on 5 April appears in April as "late". Mark twice: refused.
**T10.** Files: new migration (one opening entry for tax; `ledger_write_entry` admits it), page part. Tests: A 30.00 filed, unpaid, and 12.00 not filed: account A opens at 42.00, collected stays 0.00, the report ties. Entered twice: refused.

Order: T1, T2, T3 one after the other; T4 after 268 is merged; T8 can run beside T4 and T5; T6 after 266 is merged; T7a beside T6; T9 after T8; T10 last. T1 and T2 need nothing from 265 to 268 except the migration number, and 265 for the sign-in rights.
Not in this list, only if the accountant asks: rounding per line (Q7; today once per tax and bill), tax by money received (Q4), tax on deposits (Q10), a hire split at a rate change (Q6), tax back on unpaid invoices (Q11), self-assessed tax (Q13), discounts (A2).

## 4. Questions the sheet does not ask

**Owner**
- O1. Rights. Advice: no new role. Who may set up the accounts may keep the Sales tax page; who may read the ledger reports may read the tax report. Picking the tax account needs one new named permission, or it rides on "Put account". Any of these widens a right somebody holds today, so it needs a yes.
- O2. On 23 December tax stayed closed for signed-in people in Customize. Does the yes of 24 December open it, with a second person approving? Advice: yes, as ready forms only, after T3 is reviewed.
- O3. The built-in "Tax codes" list looks like the new page and is not. Advice: no real company uses the built-in invoices with tax; hide the list where they are not used.
- O4. Who may mark a period as filed? Advice: who may close the books. Accounts: the program creates none; may each company's bookkeeper add missing ones?

**Accountant**
- A1. A bill is voided, credited or entered late after its period was filed: correct it in the next period, or send an amended return?
- A2. A discount: tax on the price before or after it? Also for a discount for early payment?
- A3. Is any tax worked out on an amount that already holds another tax?
- A4. The tax printed on a supplier's bill differs from ours by a cent or more: which one is claimed, and up to what difference?
- A5. Tax that is not claimed back on goods for stock and on their freight: part of the cost of the goods, or an expense?
- A6. Does a percentage fee follow the tax of what it is a percentage of, or have its own answer? (The program holds either.)
- A7. Invoices in another currency: which exchange rate counts for the tax report?
- A8. Old invoices still unpaid on the day of moving: was their tax already filed? What if one is credited or never paid later?
- A9. Do any prices already include tax? Does the company use a simplified method, or keep a commission on tax it collects?
- A10. Work billed in parts: may the tax of the parts differ by a cent from the tax of the whole?

## 5. Not verified
No test was run. Not looked into: the time a report takes with many bills. BATCH-268 is still being corrected; its file names may move.

## 6. Rulings after the independent design read (orchestrator, 2026-12-24)
The read (reviews/SALES-TAX-1-design.md) said REVISE. All its repairs F1 to F9 are accepted and stand above the text before this section where they differ. In short:
- **T3:** the tax code is stored as optional, a blank one is stopped at Issue, a charge or button without a code takes its kind of line. Invoice and credit types are turned on in ONE change. First test: a live type with an issued bill, a hand draft, a generated draft and a voided bill.
- **T4:** one check at Issue for every line however it arrived; the place is per LINE (its source record, else the bill, else stop). No fence.
- **T6:** per tax, never below zero: max(0, rounded tax on everything live and credited including this one, less tax given back by live credits); base is the invoice line's stored rate. Built before any company uses tax; Q9 only adds exceptions.
- **T1:** the newest version wins, no withdrawal table; a mistyped tax number or printed name can be corrected while no live bill carries it.
- **Rights (owner's yes, 2026-12-24):** rates and numbers with `ledger_account_put`; the tax account under "Put account"; the report with `ledger_report_read`. Clerks get no tax right: printing rides on the right to read the bill.
- **T8:** each bill's stored tax is compared with its own ledger lines. **T5:** only proofs for taxes on this bill are passed. **T10:** opening entries in general, no tax table.
- **Added:** taxed supplier bills for received goods with fully claimed tax before going live; a hand line on a tax account names its tax and says claimed back or payment.
- **Order:** T1, T2, T3a, T4a, T6, T8, T7a with the first half of T7b, T5, T10, T9. T8, T7a and T10 may run beside T4a and T6; migrations in one queue.
- No real company uses tax before T10 is done and the sheet is answered. The real sign-in stays closed.
