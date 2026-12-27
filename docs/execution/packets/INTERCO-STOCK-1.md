# INTERCO-STOCK-1 — Goods go from one of your own companies to another with one press, at cost

**Which blocks make this, and can a company build the same in Customize without us?** Yes: the button block (`addPopupActionRevision`), the general form and the general "read it and say yes" of BUTTON-ACTS-1, on any record type, a made-up one too (`company-moves-step.test.ts`). The hand-made page the brief asked for was taken out again (RULE ZERO, 27 December). Two things wait: the act over a LIST's rows and a list of the moves (below).

Status: CODE FINAL, waits for the read of the difference
CI tier: pull request
Branch `packet/INTERCO-STOCK-1` from `packet/BATCH-279` (84d8e8e21), with BUTTON-ACTS-1 merged in up to 9b66081c6 (BATCH-281 below it). Critical: stock and money of two companies. Migrations 0383 and 0384 since batch 282 (0379, 0380 in the lane).
Trades: a shop and a rental company, a fabricator. No trade word in the code. No new role, permission, ledger role, account or tax rule.

**Question for the owner (the orchestrator asks it):** may a company let a role of its own do this? Prepared in ONE place, `north_star_internal.stock_company_move_right`, which asks only the present rights. Until then nothing changes.

## The act, for every block
- `STEP_CATALOG.moveToCompany` stands on every record type; it asks from, from place, to, to place and up to 100 lines of goods, and starts with the company, the product or the place it was pressed on. `takeMoveBack` stands on the stock document and shows only on half of a move that still stands. Both say `onlyByYes: posts` and `also: movesStock`, are no step, rule or import, and rest on the stock document's own three actions.
- The engine half (`company-move-step.ts`: may, read, run, did) turns answers into the engine's words and back and decides nothing. The engine (`company-moves.ts`) knows no page and no block. No private wire: only the catalogue is read.
- The yes, in this order: did this very form of this person move already (then it says what); the right in both companies; the comparison with what was read; the engine, again under its locks.
- `locks` is null, so a move never shares a transaction: it writes two journal entries, which the ledger lets one move do. The order of its locks is below.

**Widened for all:** `record-choices.ts` (a record of any type by its name; before, only the web's own code had it); `DesignIndex.operation` (an action by its ID, no second walk); the assistant reads each act once and not once for every page (the prompt grew by 62 kB with this act, now by 7); a named record may say its own company, so both documents open; a value of the record is offered only to what is asked once.

**What general block is still missing, by name:**
1. ENGINE SOURCES (SMART-LIST-1): a list of the moves. The engine has `recent` and `read` ready.
2. FACTS (`record-fact.ts`) are asked by a move of a record only: a record's page cannot show one. "These goods left in a move to RENTAL" is ready in `ofDocument`.
3. `moveToCompany` is there for every record page, so "Actions without a button" in Customize names it for each: point 51, BUTTON-ACTS-1's list, ticks nothing by itself.
4. An entry of the catalogue stands on ONE of record, line or list: "move the ticked products" waits for TICK-ACT-1's place on this same entry.

## How
1. **Two ordinary stock documents, one transaction**, tied by one immutable row (`platform.stock_company_moves`, 0384). An undo is a row of its own: two exact mirrors, once.
2. **At cost.** What leaves is valued by the sender's own rule (`stock_ship_relief`); the row keeps the cents of each line; the receiver takes exactly those, never its average. Sending: due-from / stock. Receiving: stock / due-to, on the pair's accounts. The stock gate (0103) stays shut: a claim, as every stock entry.
3. **Both or neither, in the database.** A check at commit wants both documents, the same goods with opposite sign, the same cents and an entry in each. A half without its row is refused.
4. **The review is a rehearsal**: both documents are made and checked by the posting kernel and taken back, so short, held, booked, numbered and closed are said before the yes. The yes is bound to a digest and worked out again under the locks.

## The design read (REVISE at 14c630375, f41929e3a): the five points
1. **Locks.** Before the first movement, in this order: the stock keys of both companies; release and policy; the two companies' own records; both drafts; the item rows; both stock period rows; both books rows (`ledger_companies`, FOR NO KEY UPDATE); of two companies the lower ID first. One function lets the second entry through, `stock_company_move_second`, after reading the row, the order and both books rows held.
2. **One moment**, the yes, on both documents. Where it is another day in the other company, refused with both days.
3. **A later cost** (freight, a bill at another price) stays with the sender: said by the engine before the yes (`told`). The undo is refused while one stands in either company.
4. **Amounts** only for who reads costs in BOTH companies, also on the two documents; else the "withheld" digest.
5. **One right function at all doors**; it knows no assistant, robot or automation.

## The code review (ACCEPT at d212284b4): what it asked for
- The yes asks "did this form already do it?" right after the right: an answer that was lost is given again, also when the yes ran out.
- A movement dated ahead in EITHER company is refused at the review, in words.
- The seven owed tests: six in `company-moves-owed.test.ts` (stock closed in the receiver only; the lost answer; dated ahead; costs readable in the sender only; held goods in the receiver; a lot past its date, and a place for damaged goods), the bill at 5.90 for 12 pieces in `company-moves-bill.test.ts`.
- Meant, and now written down: an expired lot moves and is expired there too; goods in a place for damaged ones move at their cost like any other.
- What a yes is bound to no longer holds an ID made from the form's key, and cents are shared out in the order of the lines: a look and the yes always agree.
- Every refusal code of this lane has its sentence in the one list of the web (`refusal-words.ts`), also where no name is at hand.

## The last read (REVISE at c7dfec21a, two points)
1. **One form pressed twice at once.** With BUTTON-ACTS-1's 12f3c69445 `did` is asked again after every refusal that is not the right. Tested through the button: 8 of 12, both answers say that the goods went, 19.60 and 39.20.
2. **A wait that ran out is no refusal.** The engine has no words of its own for it any more and hands every fault of the machinery to the shared confirm (BUTTON-ACTS-1's e905e90596): "It is not known yet whether this was done", and the SAME yes under the same key. Tested through the button: the other company's books held past the wait, two posts of one form, both "not known yet"; then the same yes again, twice: moved once.
3. **What this person's own form did** is told also when the act was closed or a right went away since (`platform.stock_company_move_did`): that the goods went, and nothing more.
Also: a missing right no longer says that nothing was moved; a move that went and cannot be read says so; a yes that ran out is "read it again"; the review says to make no invoice for the same goods as well; a list kept per company gets its company in `record-choices.ts`; the page of an ordinary adjustment is read in `count-books-scrap.test.ts`.

Tax: `north_star_internal.companies_taxed` (0383), one function with INTERCO-BILL-1.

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
INTERCO-REPORT-1: balance sheet accounts of the pair only, nothing to add to its income and cost. INTERCO-BILL-1: takes `companies_taxed`; an invoice's goods are not moved here as well. NUMBERS-MANY-1: one number in one line. LINES-FOLLOW-1: a held line keeps its goods.

## The figures, by hand (through the gateway, `company-moves.test.ts`)
12 filters for 58.80 in the shop: move 5. Shop 34.30, rental 24.50, owed 24.50 on both sides. Take it back: 58.80 and 0.00.

## Not in it, and filed
- Not in it: goods on the way for days, a rental unit that is equipment, a price above cost, the later cost following the goods.
- Filed: goods that arrive do not serve lines that wait for stock until the next arrival; places are shared by all companies, so none is "not used here".

## Controls (22, each run red and restored in the sandbox)
receiver-takes-an-average · half-a-move-stands · one-company-is-enough · assistant-may · tax-not-asked · tax-one-side · one-side-in-books · other-day · changed-figures · undo-with-later-cost · undo-after-they-left · lock-late · books-late · amounts-shown · amounts-on-the-document · closed-here · lot-two-dates · currency · booked-unseen · other-account · lost-answer · unseen-change (all `ics-`).
Not run: the seventeen older controls that now name 0384; their test files are green and their texts are found.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16; no CI run)
- Green: typecheck; eslint and prettier on touched files; `regen-shared --check`; compiler; unit parts 5 and compile-perf; the lane's nine PostgreSQL files (61 tests); 20 older ones of the functions and files touched (transfer-in-books, stock-books-receive, count-books and its four, merge-stock, merge-records, ledger-intercompany and its gateway, unit-stock-books, document-stock-issue, builder-line-billing, inventory-posting, inventory-reconciliation-shipments, parts-by-section-button, own-numbering and its clicks, clock-corrections).
- Run again after the last read, on the tree with 31ec381146: the lane's nine PostgreSQL files, all 22 controls, typecheck, `check:expected-red` as a whole (8,386 entries), architecture (461 green). After the last commits (two words in the catalogue): the button's file, the catalogue's unit tests, typecheck.
- Red and not this lane's. Seen red on the untouched 6c459ef95d as well: unit "stage 1 grows by at most 2 kB", "an older runtime refuses…", "every button in the shell renderers…", "no reader of a change document…", "every kind of field Customize knows…", "every obligation kind…"; integration "SECTION-BLOCKS-s1"; architecture: four of the test lock (shared or exclusive lease). New with e905e90596: architecture "every refusal code of the services has a sentence" for `step.notKnown`, thrown in `step-engines.ts`.
- The full unit and integration suites ran before the last read; they run once more now, and what they say is added here.
- Red in this sandbox only: four architecture tests that plant containers or wait for a busy lock (no docker here); three of them checked on BATCH-279, red there as well. `check:schema` differs in nothing but the order of the two overloads of `attest_booking_approval`, which this sandbox sorts the other way round. Unit part 2 lost `language-conformance-ledger` to a lack of memory; run alone it is green (24).
- Customer B's pins moved in the offers, the assistant's text and one kind's words: the two new acts, told once.
