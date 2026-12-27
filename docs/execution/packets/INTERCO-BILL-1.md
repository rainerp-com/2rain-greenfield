# INTERCO-BILL-1 — An invoice to one of your own companies becomes its draft bill

Status: BUILDING
CI tier: pending full
Branch `packet/INTERCO-BILL-1` from `origin/packet/BATCH-279` d6b4d353a. Critical by content: money and two companies. No new role, permission, ledger role, account or tax rule.

## STOP on one point, for the owner: the accounts of the pair
An invoice always books what is owed on an account of the kind receivable, a bill on one of the kind payable (`open_item_post_account_plan`, 0238: `control_role`; the account must be of that kind). The accounts of a pair (`ledger_intercompany_accounts`, 0189) must be of the kinds other current asset and other current liability, and 0226 refuses them on a paper. So the pair's accounts cannot be used **without a new posting rule**: "a paper whose customer or supplier is our own company books what is owed on the pair's account". It would also touch payments, credits, voids, ageing and the check of receivables against the books. **Question: may that rule be made, as a packet of its own?** Until then 314.00 stands on receivable in one company and on payable in the other. "All companies together" does not take it out by itself: INTERCO-REPORT-1 can find both papers in `platform.intercompany_bills`. Everything else is built.

## What exists and is reused
- The pair of companies, who may set it (`books_configure` here, journal read in the other: 0189 `ledger_intercompany_designate`), and that both are live.
- The bill's own `create` and its lines' `create`, with the person's own rights in the buying company, all in one transaction (`commitConfirmedSteps`, as "Pay several bills").
- Remove, Issue, Void and Pay of the bill, credit notes and supplier credits: unchanged. Nothing is posted by this packet.

## What is new
1. **A part the owner adds** in Customize, `declareOwnCompanyBills`: this invoice type becomes that bill type in our other companies, and which cells of a line are copied (a text, a quantity, the link to the item; same kind of cell, same target). A bill type with something else that must be filled in is refused by the field's name. Without the part a release keeps every byte, and every address answers 404.
2. **Which record is which company.** "Our own companies", beside the list of those invoices: in the company chosen, for each other company, its customer record and its supplier record. A person picks both by name, reads them, and says yes. Nothing is proposed from a name. One record stands for one company. A wrong one is replaced; the old row stays, ended.
3. **"Make the bill in South"** on an issued invoice: preview (supplier, reference, dates, every line, total), one yes, a DRAFT in South. The invoice's number is the bill's Name, as for opening bills: the bill's own number is given at Issue.
4. **Both papers are linked** and each page shows the other: billed, credited, paid, still owed, and what does not match.

## Rules
- **Who:** may read the invoice, its lines and copied cells whole in the selling company, and may create the bill and its lines and read bills in the buying one. Anybody else sees no button, no panel and no name, and an address made by hand answers as if there were nothing. The same for the comparison on both pages.
- **Once:** a lock on the invoice, then its row, then the live link (a unique index is the floor). The second person is shown the bill that stands. When the draft was removed or the bill voided, and the invoice stands, it can be made again.
- **Changed since it was read** (invoice, naming, cells): refused, read again.
- **Refused in words:** a draft or void invoice; one with tax on it (the treatment waits for the accountant); a currency other than the one either company's books hold; no supplier record named in South; an invoice that was brought in as an opening bill (it has no lines).
- **Goods:** the item is named on the draft. No stock moves in either company, and the preview says so.
- **Later:** invoice void, bill a draft: "remove this draft"; bill issued: "void it there, or ...". Credited 114.00 here and not there: named on both pages with the amount and the way out. A bill whose amount was changed, or that was voided alone: named. Nothing is done by itself.

## Doors and numbers (provisional; the join gives the last ones)
Migration 0362: tables `platform.intercompany_parties`, `platform.intercompany_bills` (no login has a grant on them); functions `intercompany_parties_read`, `intercompany_party_name`, `intercompany_bill_facts`, `intercompany_bill_open`, `intercompany_bill_link`, `intercompany_bill_links`; The kind is closed in the real sign-in by the list of kinds that wait for a review of their own, so the two staff functions are not stated again. No kernel or posting function changes. Operation reader: the next free one. New code: `own-company-bills.ts` in canonical-model, postgres-provider and web; small calls in `surface-runtime.ts`.

## Meets
- **BILL-ACCOUNT-1:** the draft leaves each line's account empty; a bill with several expense accounts asks for it there. Nothing is copied from the seller's accounts.
- **ASSET-LINES-1:** lines stay apart (200.00 and 114.00), so an asset line keeps its own. **INTERCO-REPORT-1:** above.

## Figures
Repair shop to rental company: 200.00 + 114.00 = 314.00; draft 314.00; issued: owed 314.00 on both; paid: 0.00 on both; credit 114.00 in the shop: 200.00 against 314.00, named on both pages, gone when the rental company enters its own credit.
