# OWNER-RULINGS-1: six questions only the owner can answer

Design only. Nothing here is decided and nothing was run. Read on 2026-12-22: `origin/main` `817c849c7`, `packet/BATCH-251L` `cacd284d7` (**L**; line numbers are on L unless a branch is named), `packet/LOT-SERIAL-1` `e8e7635ba`, `packet/FX-LANDING-1` `15292748c`, `packet/ACCT-TAX-RETURN-1` `442a6e10d`, `packet/LEDGER-STARTER-3` `2f4ef90b9`. `M/` = `db/migrations/`.\
**ACCOUNTANT** marks a choice a local accountant should confirm. "Similar software" lines are general knowledge, not checked for this note.

## Answer sheet (most useful first)
| # | Question | Recommended |
| --- | --- | --- |
| 1 | May we add two permanent account kinds, "Purchase price difference" and "Stock count difference"? | Yes, two separate ones |
| 2 | Which provinces do you charge sales tax in, and will your accountant check the one-page tax sheet before we switch tax on? | Name them; yes |
| 3 | Do you need a second currency in the first year? | Build the storage now either way |
| 4 | When an amount lands on exactly half a cent, may every customer and supplier document round it up? | Yes |
| 5 | May stock carry one permanent tracking number (lot or serial)? | Yes, off until a company turns it on |
| 6 | Income earned over months: by days, or equal monthly amounts? | By days, as built |

**You already answered part of this.** On 11 December you replied "Yes, all as recommended" to converting foreign amounts into Canadian dollars, and to posting a supplier bill's price difference to its own account and valuing count gains automatically (addenda in the design reads on `packet/GL-CLOSE-FX-DESIGN` and `packet/INV-VALUATION-DESIGN`). You have not yet approved the permanent account names, so questions 1 and 3 ask only for what is left.

## 1. Price and count differences (OWNER, ACCOUNTANT: name, kind and place in the statements)
**What it means.** You receive 10 parts at $8.00, so stock goes up by $80.00. The supplier bills $82.50. The extra $2.50 must land somewhere. Later you count 9 parts, not 10: the missing $8.00 must land somewhere too.

**Today.** For a company that keeps stock in its books:
- A bill whose price differs from the receipt, even by a cent, cannot be issued (`M/0181_bill_issue_exact.sql:311-312`). The bill table already has a column for the difference (`:483`); no account may receive it.
- A stock count or adjustment is refused, because only receipts, shipments and transfers are allowed (`M/0164_stock_books_ship.sql:436`, `:497-501`).
- ADR-0093:431-451 describes the price difference but says it "posts nothing until the owner ratifies it". It does not cover count differences.

**Blocked until answered:** real supplier bills, every stock count and every write-off in such a company.

| Choice | Now | Later |
| --- | --- | --- |
| **A. Two account kinds** | Small | You see "suppliers charge more than agreed" apart from "stock goes missing" |
| B. One shared kind | Smallest | The two causes are mixed for good; splitting them later cannot re-sort old entries |
| C. Use ordinary "Purchases" | None | Differences are hidden among normal costs |
| D. Keep refusing | None | Staff change receipts to match bills, and counts stay impossible |

**Similar software** usually keeps a price-difference account and a stock-adjustment account apart.\
**Recommendation: A.** Both are expense accounts that can go up or down, shown within cost of sales. The names, kind and side can never change once used; the place in the statements can.\
**The question:** *May we add these two permanent account kinds?*\
**First packet each answer opens.** **A:** DIFF-ROLES-1, then BILL-DIFFERENCE-1 and COUNT-BOOKS-1. **B:** DIFF-ROLES-1 with one kind, then the same two. **C:** BILL-DIFFERENCE-1 against the existing `expense` kind; ADR-0093:440 must be amended first. **D:** None. Only a plain sentence on both refusals.

## 2. Sales tax (OWNER, ACCOUNTANT)
**What it means.** You sell $100.00 in British Columbia. The customer pays $112.00: $5.00 GST and $7.00 PST. You owe both. When you buy something for $100.00 plus the same taxes, a GST-registered business normally gets the $5.00 back. The $7.00 is normally a cost.

**Today.** The calculation is built: dated rates, company registrations, exemptions with a reason, one amount per tax per document, and posting to tax accounts (`M/0072`, `M/0081`, `M/0085`, `M/0093`). What is missing is the way in:
- Nobody can enter a tax rate or registration. No product code creates the catalog service (`packages/postgres-provider/src/tax-catalog.ts:113`), and only a test loads the starter rates (`M/0072_tax_catalog.sql:318`).
- The starter has GST with BC, Saskatchewan and Manitoba only: no HST and no Quebec (`M/0072:52-76`). Every rate is marked "pending owner" (`:49`).
- Customize has no form for taxing a document; only the AI drafter's change exists (`packages/customization/src/ai-draft-kinds.ts:391`).
- A taxed supplier bill for stock has no route in a company that keeps stock in its books (`M/0181:146`).
- A GST/PST return summary is built but unmerged, and no page shows it (`packet/ACCT-TAX-RETURN-1`).

**Blocked until answered:** any lawful taxed invoice from an owner-built document.

| Choice | Now | Later |
| --- | --- | --- |
| **A. Standard method, your provinces only, accountant checks first** | Medium | Each new province is a small data change |
| B. All of Canada at once | Large | Rates kept up for places you may never sell in |
| C. Staff type the tax by hand | Small | Wrong amounts, no proof of the rate, and no return summary |

**Similar software** adds tax on top of the price from a dated table, by place of sale, and gives a return summary to file from.\
**Recommendation: A.**\
**The question:** *Which provinces do you charge tax in, and will your accountant check the sheet below before we switch it on?*

**Sheet for the accountant** (each has a safe default until answered):
1. Are the starter rates and "money back" shares right? Default: tax stays off.
2. PST paid on goods for stock: part of the goods' cost, or a separate expense? BILL-CLAIM D4 proposed the expense. We ask because adding tax you cannot recover to the goods' cost is also common. Default: refuse such bills.
3. A credit note: the tax date of the original invoice, or its own? BILL-SHIPPED-1 (O1) recommends the original's. Default: untaxed credits only.
4. Does the return count a credit note on the day it is issued (section 232(3))? It is built that way.
5. A deposit kept for damage: is it income, and is it taxed? Default: it can only be applied to an invoice or given back.
6. PST you must declare yourself on purchases: do you need it? Default: shown as "not recorded".

**First packet each answer opens.** **A:** TAX-SETUP-1 with your provinces, then TAX-FORM-1, then TAX-RETURN-MOUNT-1. **B:** TAX-RATES-CANADA-1 (HST and Quebec data) first, then the same. **C:** None recommended; it would need a new, weaker tax field.

## 3. More than one currency (OWNER, ACCOUNTANT)
**What it means.** You bill an American customer US$1,000 when a US dollar costs $1.35, so you are owed $1,350. They pay when it costs $1.40, and you receive $1,400. The $50 is an exchange gain and belongs on its own line.

**Today.** Documents may be in CAD, USD or EUR, but the books keep separate piles that are never added together (ADR-0093:19). You approved conversion on 11 December. The unmerged `packet/FX-LANDING-1` builds a home currency per company, a home amount on every ledger line and refusal of a missing rate. It stopped because:
- No account kind exists for exchange gains and losses.
- With it, signed-in owners lose the "Set books start" button, because the page needs the right to read the journal (its ruling 7).

**Blocked until answered:** one total across currencies, and paying a foreign bill at a new rate.

| Choice | Now | Later |
| --- | --- | --- |
| **A. Store home amounts now, foreign payments next** | Medium | Nothing to rewrite |
| B. One currency only; refuse others | Small | Adding it after the first customer means rewriting every ledger entry |
| C. Leave the separate piles | None | As B, and foreign totals stay unexplained |

**Similar software** stores both amounts on each line, posts the gain or loss at payment, and re-values open balances at month end.\
**Recommendation: A**, with rates typed by a person, two account kinds ("Realized" and "Unrealized" exchange difference), and foreign documents with tax refused until the accountant says which day's rate the tax uses.\
**Also yours, because it is about access:** may a person who can set the books' start date see the company's home currency without seeing the journal? Recommended: yes. It shows one word, such as CAD.\
**The question:** *Do you need a second currency in the first year, and may we store home amounts from the first customer on either way?*\
**First packet each answer opens.** **Needed in year one:** FX-LANDING-2, then FX-SETTLE-1 (rates and gain or loss together). **Not needed, but store it:** FX-LANDING-2 only. **One currency (B):** ONE-CURRENCY-1: refuse documents outside the company's currency.

## 4. Rounding half a cent (OWNER, ACCOUNTANT)
**What it means.** 2.5 hours at $0.05 is $0.125. Is that $0.13 or $0.12? And do three lines of $0.30 with 5% tax carry 5 cents of tax ($0.045 on the total) or 6 (2 cents on each line)?

**Today it is open, because the product does both:**
- Half a cent goes up in ordinary line amounts (ADR-0094:64), in tax (`M/0081:204-218`) and in stock cost.
- Half a cent goes to the even cent in priced lines and generated charges (`packages/canonical-model/src/line-pricing.ts:155`, `document-generation.ts:1653`), and in depreciation.
- Built-in orders round tax on each line (`packages/postgres-provider/src/commercial-amounts.ts:59`); owner-built invoices round once per tax per document.

The ledger posts the stored amount, so the books still balance. The harm is that the same sale can differ by a cent between two documents.\
**Blocked:** nothing stops today, but issued documents are permanent, so settle it before the first customer.

| Choice | Now | Later |
| --- | --- | --- |
| **A. Documents round half up, tax once per document; internal conversions keep the even-cent rule** | Small | One rule to explain to a customer |
| B. Even cent everywhere | Medium | Customers with calculators will ask |
| C. Leave it | None | Cent differences between order and invoice for good |

**Similar software** mostly rounds half up on documents. Canadian GST law also treats half a cent as a full cent, as we recall it (section 165.2; the accountant should confirm).\
**Recommendation: A.** This does not change the 11 December approval of even-cent rounding for currency conversion.\
**The question:** *May every customer and supplier document round half a cent up?*\
**First packet each answer opens.** **A:** ROUND-DOCS-1. **B:** ROUND-EVEN-1, after an ADR-0094 amendment; it also touches tax, so the accountant must agree. **C:** None.

## 5. Lot and serial numbers (OWNER)
**What it means.** You hold 500 filters: 300 from lot L-17 and 200 from L-18. The maker recalls L-17. With tracking you know which customers got them, and the system refuses to ship from a lot you do not have or to ship one serial number twice.

**Today.** Stock is known by company, item and place only (ADR-0016). `packet/LOT-SERIAL-1` is built and tested in its lane, and is held for your answer. It covers adjustments and transfers only. Receipts, shipments, counts, holds and owner-built slips still refuse tracked items.\
**Not blocked:** a rented unit or a customer's machine already has its own record, where a serial number is an ordinary field.\
**Blocked until answered:** recalls, expiry dates and "which unit did we sell to whom" for stocked goods.

| Choice | Now | Later |
| --- | --- | --- |
| **A. One tracking number inside stock itself** | Large, partly built | Permanent in a database after its first tracked movement; wrong lots are refused |
| B. A note beside each movement | Small | Quick reports, but nothing stops a wrong lot, and two lists can disagree |
| C. Not now | None | Old stock stays "Not tracked"; adding it later is still possible |

**Similar software** builds it into stock and makes you choose per item, usually before the item has stock.\
**Recommendation: A**, switched off until a company's owner turns it on. If none of your first customers needs recalls, say yes but place it after questions 1 to 3.\
**The question:** *May we add one permanent tracking number to stock, for lots and serials, with older stock shown as "Not tracked"?*\
**First packet each answer opens.** **A:** LOT-SERIAL-LAND-1, then LOT-CAPTURE-1. **B:** LOT-NOTES-1: a tracking record and a trace list, no stock change. **C:** None.

## 6. Income earned over time (OWNER, ACCOUNTANT)
**What it means.** On 1 January a customer pays $1,200 for a year of service. You have earned one month, not twelve. The rest waits in "Deferred revenue" and moves to income month by month.

**Today it is built and on main**, off unless chosen per invoice type: Customize offers "Recognize lines over time" (`apps/web/src/customize-screen.ts:2147`), and a person confirms each month's run. It spreads by days (`M/0198_ledger_recognition.sql:52`, following ADR-0093 §4), so January is $101.91 and February $92.06. Its record says "merge only after owner approves the rulings"; I found no recorded approval.\
**Blocked until answered:** nothing. Changing the rule after the first real invoice leaves two methods in one set of books.

| Choice | Now | Later |
| --- | --- | --- |
| **A. By days** | None | Exact for part months; months differ slightly |
| B. Equal months ($100.00 each) | Small | Easy to read; part months need their own rule |
| C. Offer both per invoice type | Medium | Flexible, but a second method to test and explain |

**Similar software** often offers both, with equal months common for subscriptions.\
**Recommendation: A** for now, with B as a later option if your accountant asks for it.\
**The question:** *By days, or equal monthly amounts?*\
**First packet each answer opens.** **A:** None. Record the approval in DEFERRED-REVENUE-1. **B or C:** REVREC-MONTHS-1, after an ADR-0093 §4 amendment.

## 7. Build brief
**Base for all:** `main` once BATCH-251L is on it. Old branches are quarries: port by meaning, never merge whole (LOT-SERIAL-1 and FX-LANDING-1 lack over 1,600 commits that L has). Migration numbers are the next free ones at merge. Smallest useful slice first: **DIFF-ROLES-1 with BILL-DIFFERENCE-1**.

| Packet | What and where | Migration, permission | Expected red: remove this, this goes red |
| --- | --- | --- | --- |
| DIFF-ROLES-1 | Port only `purchase_price_variance` and `inventory_adjustment` from LEDGER-STARTER-3's `0141` (ten kinds; `accumulated_depreciation` is already on L in `M/0191:56`). A new starter chart version; ADR-0093 §3 text | Data only; no permission | Old starter version unchanged; kind and side pinned |
| BILL-DIFFERENCE-1 | `bill_issue_exact_review` and `open_item_post_plan` (`M/0181`): add the difference leg using `clearing-relief.ts`; the review page shows the amount; void mirrors it (`M/0182`). Untaxed bills only | Yes; no new permission | Difference leg (clearing account not zero); company check; stored figures on void; preview digest |
| COUNT-BOOKS-1 | `stock_finish_legacy` (`M/0164:411`) accepts `count` and `adjustment` with cost; `inventory-posting-service.ts`; gains at current average cost, or a person enters the cost | Yes; cost entry may need a permission (OWNER) | Count posted twice; loss at the wrong cost; movement during the count |
| TAX-SETUP-1 | Pages over `PostgresTaxCatalog` for codes and registrations, wired in `pilot-composition-root.ts`; a confirmed "load starter rates for these provinces" | One function wrapping `tax_provision_starter`. The five fixed tax permissions exist; giving them to the owner seat is OWNER | Load without confirmation; other company's registration; unverified rate used |
| TAX-FORM-1 | A Customize form for the existing `declareDocumentTax`; no new change kind | None | Form and drafter produce the same change |
| TAX-RETURN-MOUNT-1 | Port ACCT-TAX-RETURN-1's read; show it as a report | Yes, a read; its existing two-permission rule stays | Its 11 controls, re-pointed |
| FX-LANDING-2 | Re-cut FX-LANDING-1 on the current `ledger_write_entry`; home currency readable with the books-start permission (question 3) | Yes; that read only | Its controls; `staff-books-start` stays green |
| FX-SETTLE-1 | Port the two exchange kinds; typed rates; post the difference when a payment is applied, using `fx-settlement.ts` | Yes; one new "enter rates" permission, given to nobody by default | Gain and loss swapped; missing rate treated as 1; cents left on a closed item |
| ROUND-DOCS-1 | `line-pricing.ts:155`, `billableCents`, `commercial-amounts.ts` tax once per document | None; may need a reader rung | Each caller put back to its old rule |
| LOT-SERIAL-LAND-1 | Port the kernel part, the switch and a page to turn it on | Yes; `stock_tracking_enable`, given to no role | Its 16 controls |
| LOT-CAPTURE-1 | Tracking number on receipts, shipments, counts, holds and owner-built slips | Likely none | A slip that drops the number; hold on the wrong lot |

**Rules to keep.** One ledger writer, one stock kernel. Posted entries never change. A void copies stored figures. No existing role gains access. No check, limit or test is weakened. The AI drafter can draft whatever a person can click.

**Journeys that prove it, clicked by an owner from a blank company:**
- Differences: receive 10 at $8.00, get billed $82.50, issue, read $2.50 on its own account and zero left to bill. Void it and read zero. Count 9 and read an $8.00 loss.
- Tax: load BC rates, enter a registration, tax an invoice of $100.00, read $112.00, $5.00 and $7.00, then the same figures on the return.
- Currency: bill US$1,000 at 1.35, take payment at 1.40, read a $50.00 gain and nothing owed.
- Lots: receive two lots, ship from one, be refused a lot you do not hold.

**What can run at the same time.**
- Together now: DIFF-ROLES-1, TAX-SETUP-1 and ROUND-DOCS-1 share no product file. All meet in the schema snapshot and test lists, which are regenerated at merge.
- One after another in the ledger: DIFF-ROLES-1, BILL-DIFFERENCE-1, FX-LANDING-2, FX-SETTLE-1.
- One after another in the stock kernel: COUNT-BOOKS-1, LOT-SERIAL-LAND-1, LOT-CAPTURE-1. COUNT-BOOKS-1 also needs DIFF-ROLES-1.
- STOCK-BOOKS-CARRY-1 and BILL-SHIPPED-1 touch the same stock and billing areas: agree the order with them first.

## 8. What I could not settle by reading
- Which provinces, currencies and kinds of goods the first customers have. This decides the order of questions 2, 3 and 5.
- Whether the owner approved the nine rulings in DEFERRED-REVENUE-1 somewhere outside the repository.
- Whether a generated supplier bill that lands on exactly half a cent is refused at issue: `M/0181:309` rounds half up, while generated amounts round to the even cent. A test in ROUND-DOCS-1 should show it.
- The effort of porting LOT-SERIAL-1 and FX-LANDING-1. "Small", "medium" and "large" are judgements from the files involved.
- Every point of tax law. The accountant's sheet exists for that.
