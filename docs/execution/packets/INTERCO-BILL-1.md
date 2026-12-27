# INTERCO-BILL-1 — An invoice to one of your own companies becomes its draft bill

**Which blocks make this, and can a company build the same in Customize without us?** Yes: the button block (`addPopupActionRevision`), the general form and the general "read it and say yes" of BUTTON-ACTS-1, on any invoice and bill type with lines, made-up ones too. The hand-made page, panel and list the brief asked for were taken out again (RULE ZERO, 27 December). Two things wait for blocks: the facts on a record's page and the list of pairs that do not match (below).

Status: BUILDING
CI tier: pending full
Branch `packet/INTERCO-BILL-1` from `packet/BATCH-279` (d1d391b08), with BUTTON-ACTS-1 (c94cccba5, contract 2; BATCH-281 below it) merged in. Critical: money and two companies. No new role, permission, ledger role, account, posting or tax rule.

## Questions
- **Owner (A):** may a person who holds only the buying company read that the invoice was voided or credited? Until the answer: no, only who holds both.
- **Accountant:** how is sales tax treated between two own companies? Until the answer a taxed invoice, or a registration in either company, makes no bill.

## What it offers, and to which catalogue
| Catalogue | Entry | Engine (`own-company-bills.ts`; halves in `own-company-bill-step.ts`) |
|---|---|---|
| can be DONE | `makeBillThere`, on an issued invoice; asks for the company, filled in | `offer`, `review`, `make`, `did` |
| can be DONE | `nameOwnCompany`, on a customer or supplier; right to set up the books | `companies`, `name`, `named` |
| is KNOWN | of either paper: the other one, its state, total, credited, still owed, what does not match | `papers` + `paperDifferences`: **waits** for the record part an engine fills (RECORD-PARTS-1) |
| can be LISTED | the pairs of a company, "does not match" as a filter | `pairs`: **waits** for a source of two records in two companies, with a yes/no figure (SMART-LIST-1) |
| a figure | what linked papers still owe, for a pair and a day | `owedOnDay`: the join puts it into "All companies together" (ruling B). Null reads "not taken out", never 0.00 |

## Blocks that exist near this one
| Block | What happened to it |
|---|---|
| Button and `STEP_CATALOG` | used; two entries. A record an act names may carry its own company, so its link opens there (same text as INTERCO-STOCK-1) |
| Button that makes a record (`documentGenerations`) | left: it makes a record in the SAME company, from a link, and has no second company, no read rights of the other side, no tax stop |
| `declareOwnCompanyBills` | new, because nothing says which invoice type becomes which bill type and which cells go where. It turns the engine on and writes the two buttons as saved design, once |

## How
1. **Who is who** is said by a person, never guessed; one record for one company in one set of books; a naming made meanwhile is not overwritten.
2. **The press**: the bill and each line by their own `create`, with the person's rights there, then the link, in one transaction. The database compares supplier, currency, draft state, every line and the total first. What is read before the yes is that very press, undone. A DRAFT: nothing is posted, paid or moved.
3. **Once**: one bill stands for an invoice. Removed or voided, it can be made again; a replaced one never comes back. The same yes sent twice says what it did.
4. **Later:** void, credit, payment or another amount on one side only is named with the amount and the way out; nothing is undone by itself.

## Reviews
- Design read e747ae865 (REVISE): its four points are cured. Different from its words: the BUYER's row is locked for writing at once, because the bill's own create takes it so; two shares of it deadlocked. A replaced bill never comes back, also not alone.
- Code read 920eb8326 of 19490c3cc (REVISE, P1) and **ACCEPT f1a5dfb8c at 3b1593fff**. One point differs from the cure's words: who holds none of the other companies reads "none, and no more", not `more: true`, which would tell that there is something.
- **After the ACCEPT, product code changed once, in 0380:** the planner could ask the rights below the DISTINCT again, once for every link (measured: `owedOnDay` 1.2 to 25 s for 200 links). The pairs are now formed first (`MATERIALIZED`): 0.2 s, with old and with fresh statistics. Also new: the test and control for a list that is written as a whole.

## Numbers (provisional)
Migrations 0379 (`companies_taxed`, the same bytes as in INTERCO-STOCK-1: keep one) and 0380; reader 273; shards 787 to 790.

## Proof
On this branch with 279 at d1d391b08, 281 and BUTTON-ACTS-1 at c94cccba5. **The figures**, by hand: 314.00 = 200.00 + 114.00, owed on both sides and 0.00 together; paid on both; a credit of 114.00 is told with both papers until the other company enters its own, then 200.00 on both. On types a company made up in another trade, which no code names (Berth charge into Harbour cost): 96.00 + 7.50 by the engine, 64.00 by its button, on its pages.
- PostgreSQL: `own-company-bills` 21, `-match` 8, `-again` 14, `companies-taxed` 1. Neighbours: merge-records 15, docgen-raise 27, open-accounts 22, opening-bills 18, step-buttons-clicks 7. Only before the merge of 281: ledger-intercompany 12, its gateway 10, customization-upgrade 143, the ten large pair files 1544.
- Controls: 15 entries, each red and restored with the runner: once, replaced, tax, currency, compared, digest, links whole, pairs more, list ends, other papers, right to create, right to name, naming changed, other company not told, merge.
- Quick: typecheck, lint, format, regen-shared, schema picture (380 migrations), expected-red validate, boundaries; step-buttons 17, kind 7, words 6, company rule 18, descriptors 244, parity 50, language ledger 24, part pairs 115 (this part with every other: none refused). The pins of customer B grew by this kind's own words only (compared as text).
- 200 links on this machine: `pairs` 0.2 s, `owedOnDay` 0.2 s.

## Not held, not run
- Not run here: the whole suites (GitHub). `repository-hygiene` one test: needs a real Docker. `link-start` 1 was red on the base too (`declareClockStart`).
- No control of its own, because two walls hold it: reading the invoice and the bill (provider and database); two presses at one moment (lock, buyer's row, unique index).
- The test rows "assessed at 0.00", "registered" and "total above its lines" are written past the forms.

## Filed
- Where no books hold any currency yet, any one passes. A bill typed by hand for the same invoice is not found. A draft whose supplier was changed stays linked.
- For TICK-ACT-1: the entry's lock key has not the text of the database's, and a single press takes the companies before the key. Every page of an invoice asks the whole offer to draw its button: to measure on a large design. 100 lines in one press: no time measured.

## Test it yourself
1. Customize, "Bills between your own companies": choose your invoice and your bill, tick what is copied, publish. Two buttons come with it; name them as you like.
2. In North, open the customer "South": "This is our own company", choose South. In South, open the supplier "North" and say the same.
3. In North, issue an invoice to South: labour 200.00 and parts 114.00. Press "Make the bill at the other company", read it, say yes. One draft of 314.00 stands in South, with the invoice's number. The button is gone.
