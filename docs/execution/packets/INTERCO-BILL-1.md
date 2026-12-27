# INTERCO-BILL-1 — An invoice to one of your own companies becomes its draft bill

Status: ENGINE BUILT, the screen waits for ENGINE_ACTIONS (BUTTON-ACTS-1) and ENGINE-SOURCES (SMART-LIST-1)
CI tier: pending full

**Which blocks make this, and can a company build the same in Customize without us?** The button block with the general form and review, a fact on the record page, and an ordinary list with a filter: yes, as soon as those blocks carry what is named below. Until then no: so only the ENGINE is built, and the hand-made page, panel and list the brief asked for are taken out again (RULE ZERO, 27 December).

Branch `packet/INTERCO-BILL-1` from `packet/BATCH-279`, all pieces joined (d1d391b08). Critical: money and two companies. No new role, permission, ledger role, account, posting or tax rule. **Nothing of it is to be seen in the app yet.**

## Questions
- **Owner (A):** may a person who holds only the buying company read that the invoice was voided or credited? Until the answer: no, only who holds both.
- **Accountant:** how is sales tax treated between two own companies? Until the answer a taxed invoice, or a registration in either company, makes no bill.

## What the engine offers, and to which catalogue
`ownCompanyBills` (provider) answers with figures, reasons and records; the sentences are in the canonical `own-company-bills.ts` (`ownBillStopWords`, `paperDifferences`). It knows no page, block or address, and nothing in the web app calls it.
| Catalogue | Entry | From the engine |
|---|---|---|
| can be DONE | "Make the bill at the other company", on an issued invoice | `offer`; `review` (the draft as it will stand, a digest); `make` (the same digest or nothing) |
| can be DONE | "This record is our company …", on a customer or supplier; right: `books_configure` | `companies` (the choices and what stands named), `name` |
| is KNOWN | of either paper: the other one, its state, total, credited, still owed, and what does not match | `papers` + `paperDifferences` |
| can be LISTED | the pairs of a company; filter "does not match" | `pairs` (200) |
| a figure | what linked papers still owe, for each pair and day | `owedOnDay`; the join puts it into "All companies together" (ruling B) |

**Blocks to widen, for every engine:**
1. `ENGINE_ACTIONS` (BUTTON-ACTS-1, design fffff7b6b): (a) a right asked in ANOTHER company than the record's, by the engine's own `offered`; (b) an entry that is offered or not by the record itself, silently, since a refusal would tell that another company exists; (c) a review with a record that does not exist yet: head cells and lines, in the other company; (d) an ask that chooses a company the person holds, and a result that links to a record there.
2. Facts (`record-fact.ts`): only a move asks them today. A record page, and the yes to Issue, must be able to show an entry as a sentence, here of TWO records in two companies, with both rights.
3. `ENGINE-SOURCES` (SMART-LIST-1): a source whose row stands for two records in two companies, and a filter on a yes/no figure of the engine.

## How
1. **A part in Customize**, `declareOwnCompanyBills`: which invoice type becomes which bill type, and which cells of a line are copied. Any two types with lines, never by name. Never offered: tax, account, shop and job of a line. Without the part a release keeps every byte.
2. **Who is who** is said by a person, never guessed; one record for one company; changed names stay, ended.
3. **The press**: the bill and each line by their own `create`, with the person's rights there, then the link, in one transaction. The database compares supplier, currency, draft state, every line and the total first (`intercompany_bill_link`). What is read before the yes is that very press, undone. A DRAFT: nothing is posted, paid or moved.
4. **Later:** void, credit, payment or another amount on one side only is named with the amount and the way out; nothing is undone by itself.

## The design read (e747ae865 on c48eef588: REVISE, right shape, four cures) and the rulings
- **P1, one standing bill:** a voided bill is over (`intercompany_bill_over`; an open item has no ordinary moves). A replaced bill never comes back, also not alone (`intercompany_bill_back`, asked at restore): stricter than asked. **P2, tax:** the one shared question `companies_taxed` (0363, verbatim from INTERCO-STOCK-1). **P3:** the review is read back from the draft's own rows, with what the design worked out itself.
- **P4, locks:** both companies before the invoice, the lower ID first. Different from its words: the BUYER's row is taken FOR NO KEY UPDATE at once, because the bill's own create takes it so; two shares of it deadlocked in the test.
- **Ruling B** (fbece3a1a): invoice on receivable, bill on payable; the pair's accounts are not used (0189 and 0226 refuse them on a paper), and no posting rule is made.

## Meets
- INTERCO-STOCK-1 has the same 0363; its next one is also 0364: one gets another number. Goods moved there and also invoiced here are owed twice: the act's review has to say it.
- INTERCO-REPORT-1: reads `owedOnDay`; it answers nothing above 1000 links. STAGE-BILLS-1: whatever restates `docgen_restore_raised` keeps the question beside it. BILL-ACCOUNT-1, ASSET-LINES-1: the draft names no account; Issue asks for it as for every bill.

## Numbers (provisional)
Migrations 0363, 0364; operation reader 268; shards 787 to 790.

## Proof
On the tree with 279 at d1d391b08. **The figures**, by hand: 314.00 = 200.00 + 114.00, owed on both sides and 0.00 together; paid on both; a credit of 114.00 named with both papers until the other company enters its own, then 200.00 on both.
- PostgreSQL: `own-company-bills` 17, `-match` 8, `-again` 11, `companies-taxed` 1, all green. The tests of the pages were moved to the engine: same amounts, rights and refusals. One of them runs on types a company made up in another trade (Berth charge into Harbour cost), which no code names (RULE ZERO, 11).
- Neighbours, before the last merge of 279: opening-bills 18, docgen-raise 27 (after it), merge-records 15, open-accounts 22, ledger-intercompany 12, ledger-intercompany-gateway 10.
- Controls: 11 entries, each red and restored with the runner: once, replaced, tax, currency, compared, digest, other papers, the right to create, the right to name, the other company not told, merge.
- Quick: typecheck, lint, format, boundaries, regen-shared, schema picture (364 migrations), expected-red validate; kind 7, words 6, descriptors 238, pairs 1659 (every part with this one), parity 50, company rule 18, language ledger 24, upgrade 143. The pins of customer B grew by this kind's own words only (compared as text).

## Not held, not run
- Not run here: the whole suites (GitHub). `repository-hygiene` 12 of 13: one test needs a real Docker. Red on the base too, not mine: `link-start` 1 (`declareClockStart`).
- No control of its own, because two walls hold it (provider and database): reading the invoice, reading the bill. Two presses at one moment: the lock, the buyer's row and a unique index. "May not read every invoice" cannot be tested: Customize refuses such a role for a type with open amounts.
- The test rows "assessed at 0.00", "registered" and "total above its lines" are written past the forms.

## Filed
- Where no books hold any currency yet, any one passes. A bill typed by hand for the same invoice is not found. A draft whose supplier was changed stays linked.

## Test it yourself
Nothing can be clicked yet: that comes with the two blocks. What will be there then: name Quayside as your own company, issue it an invoice of 314.00, press your button, read the bill, say yes; one draft of 314.00 stands in Quayside, and pressed again it says so.

Reviewer and SHA: design read e747ae865; code read pending.
