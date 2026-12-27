# INTERCO-STOCK-1 — Goods go from one of your own companies to another with one press, at cost

**Which blocks make this, and can a company build the same in Customize without us?** The button block, the general form and the general "read it and say yes": yes, as soon as `ENGINE_ACTIONS` of BUTTON-ACTS-1 is there. Until then no: so only the ENGINE is built, and the hand-made page the brief asked for is taken out again (RULE ZERO, 27 December).

Status: ENGINE BUILT, the screen waits for ENGINE_ACTIONS (BUTTON-ACTS-1)
CI tier: pending full
Branch `packet/INTERCO-STOCK-1` from `packet/BATCH-279` (84d8e8e21). Critical: stock and money of two companies. Migrations 0363 and 0364, shards 787 to 792: provisional.
Trades: a shop and a rental company, a fabricator. No trade word in the code. No new role, permission, ledger role, account or tax rule.

**Question for the owner (the orchestrator asks it):** may a company let a role of its own do this? Prepared in ONE place, `north_star_internal.stock_company_move_right`, which asks only the present rights. Until then nothing changes.

## What the engine offers, and to which catalogue
`createCompanyMoveGateway` (`company-moves.ts`) knows no page, no block and no address; it answers with figures and whole sentences. Nothing in the web app calls it yet.
| Catalogue | Entry | From the engine |
|---|---|---|
| can be DONE | `moveToCompany`: on a product or a place; right: `inventory_transaction_post`, in both companies | `preview` (lines, cost, both entries, `told`: what follows, a digest), `confirm`, `companies` (the choices) |
| can be DONE | `takeMoveBack`: on either stock document | the same two calls, with `undoes` |
| is KNOWN | of a stock document: "These goods left in a move to …" | `ofDocument` |
| can be LISTED | the moves of this person's companies | `recent`, `read` |

**The screen waits for this general block: `ENGINE_ACTIONS` (step-catalog.ts, the general form and review) of BUTTON-ACTS-1**, as designed at fffff7b6b, not pushed as code. The catalogue of today cannot carry it: an entry of `STEP_CATALOG` is a step of another action, takes a record and asks the person nothing. For this act the design has to be widened, for every engine, by:
1. an ask of type **quantity** (a number with the unit of the chosen product); it has `choice`, `minute` and `text`;
2. a **choice of a record** out of a list too long to show (product, place), searched under the person's own reads, and a choice of a company the person holds;
3. **rows of asks** (product, quantity, number; up to 100), not one answer each;
4. a right asked in **two companies**: the engine's own answer to `offered`, beside the one operation in the record's company;
5. in the review, **figures of more than one company** side by side; in the result, links to more than one document.
And FACTS (`record-fact.ts`) is asked by a move of a record only; a record's page has to be able to show an entry of it as a sentence. A list of the moves waits for `ENGINE-SOURCES` of SMART-LIST-1.

## How
1. **Two ordinary stock documents, one transaction**, tied by one immutable row (`platform.stock_company_moves`). An undo is a row of its own: two exact mirrors, once.
2. **At cost.** What leaves is valued by the sender's own rule (`stock_ship_relief`); the row keeps the cents of each line; the receiver takes exactly those, never its average. Sending: due-from / stock. Receiving: stock / due-to, on the pair's accounts. The stock gate (0103) stays shut: a claim, as every stock entry.
3. **Both or neither, in the database.** A check at commit wants both documents, the same goods with opposite sign, the same cents and an entry in each. A half without its row is refused.
4. **The review is a rehearsal**: both documents are made and checked by the posting kernel and taken back, so short, held, booked, numbered and closed are said before the yes. The yes is bound to a digest and worked out again under the locks.

## The design read (REVISE at 14c630375, f41929e3a): the five points
1. **Locks.** Before the first movement, in this order: the stock keys of both companies; release and policy; the two companies' own records; both drafts; the item rows; both stock period rows; both books rows (`ledger_companies`, FOR NO KEY UPDATE); of two companies the lower ID first. One function lets the second entry through, `stock_company_move_second`, after reading the row, the order and both books rows held.
2. **One moment**, the yes, on both documents. Where it is another day in the other company, refused with both days.
3. **A later cost** (freight, a bill at another price) stays with the sender: said by the engine before the yes (`told`). The undo is refused while one stands in either company.
4. **Amounts** only for who reads costs in BOTH companies, also on the two documents; else the "withheld" digest.
5. **One right function at all doors**; it knows no assistant, robot or automation.
Tax: `north_star_internal.companies_taxed` (0363), one function with INTERCO-BILL-1.

## Refused in words, nothing moved
One of the two keeps no stock in its books · no pair accounts, or one switched off · sales tax in either · another currency · a closed month or stock period · two days · short, held, promised, booked · too much for one yes · number missing, not switched on, there already · a lot with two dates · figures changed. For an undo: left since, cost since, moved on, undone already.

## Functions stated again, from their last text
`stock_books_reconcile_movements` (0348; seventeen older controls follow it) and `stock_difference_read` (0309). Found there: the page of every posted adjustment said "could not be read just now", because a moment nobody counted was asked for its day. Cured.
Kernel: `postCompanyMoveHalf`; the ordinary doors do not know the new fields.

## Decided, one line each
- Rights: to make AND to post a stock document, and `intercompany_post`, in both. Closed by the installer's word `companyMoves`; no change kind, so no row in the closed-part functions.
- Neither keeps stock in its books: pieces move, the review says that they arrive without a known cost.
- The date of a lot goes with it where the receiver follows dates and has none.
- A release whose Post has a review of its own is refused in words, as a merge is.

## Meets
INTERCO-REPORT-1: balance sheet accounts of the pair only, nothing to add to its income and cost. INTERCO-BILL-1: takes 0363; an invoice's goods are not moved here as well. NUMBERS-MANY-1: one number in one line. LINES-FOLLOW-1: a held line keeps its goods.

## The figures, by hand (through the gateway, `company-moves.test.ts`)
12 filters for 58.80 in the shop: move 5. Shop 34.30, rental 24.50, owed 24.50 on both sides. Take it back: 58.80 and 0.00.

## Not in it, and filed
- Not in it: goods on the way for days, a rental unit that is equipment, a price above cost, the later cost following the goods.
- Filed: the moment of a move is shown in UTC; goods that arrive do not serve lines that wait for stock until the next arrival; places are shared by all companies, so none is "not used here".

## Controls, gates
@@GATES@@
