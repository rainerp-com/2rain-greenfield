# INTERCO-BILL-1 — An invoice to one of your own companies becomes its draft bill

Status: BUILT
CI tier: pull request
Branch `packet/INTERCO-BILL-1` from `packet/BATCH-279` (d1d391b08), with BUTTON-ACTS-1 (95fe029f6, contract 3 with points 49 to 52; BATCH-281 below it) merged in: **it cannot join without them.** Critical: money and two companies. No new role, permission, ledger role, account, posting or tax rule.

**Which blocks make this, and can a company build the same in Customize without us?** Yes: the button block (`addPopupActionRevision`), the general form and the general "read it and say yes" of BUTTON-ACTS-1, on any invoice and bill type with lines, made-up ones too. The hand-made page, panel and list the brief asked for were taken out again (RULE ZERO, 27 December). Two things wait for blocks: the facts on a record's page and the list of pairs that do not match (below).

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
| `declareOwnCompanyBills` | new, because nothing says which invoice type becomes which bill type and which cells go where. It turns the engine on; the two buttons it brings are written into the change when it is drafted (the shared `brings` of a change kind, widened here to several record types), and only copied afterwards |

## How
1. **Who is who** is said by a person, never guessed; one record for one company in one set of books; a naming made meanwhile is not overwritten.
2. **The press**: the bill and each line by their own `create`, with the person's rights there, then the link, in one transaction. The database compares supplier, currency, draft state, every line and the total first. What is read before the yes is that very press, undone. A DRAFT: nothing is posted, paid or moved.
3. **Once**: one bill stands for an invoice. Removed or voided, it can be made again; a replaced one never comes back. The same yes sent twice says what it did.
4. **Later:** void, credit, payment or another amount on one side only is named with the amount and the way out; nothing is undone by itself.

## Reviews
- Design read e747ae865 (REVISE): its four points are cured. Different from its words: the BUYER's row is locked for writing at once, because the bill's own create takes it so; two shares of it deadlocked. A replaced bill never comes back, also not alone.
- Code read 920eb8326 of 19490c3cc (REVISE, P1) and **ACCEPT f1a5dfb8c at 3b1593fff**. One point differs from the cure's words: who holds none of the other companies reads "none, and no more", not `more: true`, which would tell that there is something.
- **Product code changed after the ACCEPT; the reviewer has not read this difference (3b1593fff to here):**
  1. `0385`, rights once for each pair: the planner could ask them below the DISTINCT again, for every link (`owedOnDay` 1.2 to 25 s for 200 links). The pairs are formed first (`MATERIALIZED`): 0.2 s, with old and with fresh statistics.
  2. The lock key is the whole text the database hashes, and comes before every row (point 28). Tested: a press waits for exactly the lock the act names.
  3. One form pressed twice at once: both say it was done. `did` answers what THIS PERSON'S form did, also when a right or the part went away since, and nothing of anybody else's (points 27 and 41). A lock wait that ran out reads "not known yet"; the same yes then goes through once. Point 49 is merged and tried with a bill: made, the answer lost, and the question itself failing reads "not known yet", then "done already", with one bill.
  4. The buttons are stored when drafted (point 32), saved, approved and published in a test.

## Numbers (provisional)
Migrations 0383 (`companies_taxed`, the same bytes as in INTERCO-STOCK-1: one file) and 0385, reader 274 since batch 282 (0379, 0380 and 273 in the lane).

## Proof
On this tree. **The figures**, by hand: 314.00 = 200.00 + 114.00, owed on both sides and 0.00 together; paid on both; a credit of 114.00 is told with both papers until the other company enters its own, then 200.00 on both. On types a company made up in another trade, which no code names (Berth charge into Harbour cost): 96.00 + 7.50 by the engine, 64.00 by its button, on its pages.
- PostgreSQL: `own-company-bills` 21, `-match` 8, `-again` 18, `-published` 1. Shared drafting: step-buttons-clicks 6 of 8 (below), own-numbering-clicks 6, parts-by-section-button 9. With 281, before contract 3: companies-taxed 1, merge-records 15, docgen-raise 27, open-accounts 22, opening-bills 18. Before 281: ledger-intercompany 12, its gateway 10.
- Controls: 15 entries, each red and restored with the runner at 7a119ec79 (since then points 49 to 52 of the shared path, and how the part names its acts): once, replaced, tax, currency, compared, digest, links whole, pairs more, list ends, other papers, right to create, right to name, naming changed, other company not told, merge.
- Quick: typecheck, lint, format, regen-shared, schema picture (380 migrations), expected-red validate; customization-upgrade 144, step-buttons 27, kind 8, words 6, company rule 18, descriptors 244, parity 50, language ledger 24, staff kinds 12, part pairs 115 and four of its ten large files 646 (all ten green before contract 3; this part with every other, none refused). The pins of customer B grew by this kind's own words only (compared as text).
- 200 links on this machine: `pairs` 0.2 s, `owedOnDay` 0.2 s.

## Not held, not run
- **Red, and not mine:** `step-buttons-clicks` "its button is added in one press" fails the same on BUTTON-ACTS-1's own head 95fe029f6: the test looks for a label that begins with "Glaze jars", and the page writes a space before it. To cure there.
- Not run here: the whole suites (GitHub). `repository-hygiene` one test: needs a real Docker. `link-start` 1 was red on the base too (`declareClockStart`).
- No control of its own, because two walls hold it: reading the invoice and the bill (provider and database); two presses at one moment (lock, buyer's row, unique index).
- The test rows "assessed at 0.00", "registered" and "total above its lines" are written past the forms.

## Filed
- Where no books hold any currency yet, any one passes. A bill typed by hand for the same invoice is not found. A draft whose supplier was changed stays linked.
- Every page of an invoice asks the whole offer to draw its button: to measure on a large design. 100 lines in one press: no time measured.

## Test it yourself
1. Customize, "Bills between your own companies": choose your invoice and your bill, tick what is copied, publish. Two buttons come with it; name them as you like.
2. In North, open the customer "South": "This is our own company", choose South. In South, open the supplier "North" and say the same.
3. In North, issue an invoice to South: labour 200.00 and parts 114.00. Press "Make the bill at the other company", read it, say yes. One draft of 314.00 stands in South, with the invoice's number. The button is gone.
