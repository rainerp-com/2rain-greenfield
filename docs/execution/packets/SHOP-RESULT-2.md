# SHOP-RESULT-2 — The marks on goods: sold, used, back, counted, scrapped, later costs, price difference, finished

Status: BUILDING
CI tier: pending full
Branch `packet/SHOP-RESULT-2` from `packet/SHOP-RESULT-1A` 4305e5548. Critical: money, one migration (0326, provisional). Design: SHOP-RESULT-1, slice 2. "Shop" is only an example. No question is open; no role, permission, account kind or tax rule is new.

## How
- **One place fixes the mark.** Each stock posting writes one row into `stock_accounting_obligations` before it books, also when it has to wait. A trigger there reads the marks once and keeps them on that row, by movement: the line's own link, else its paper's, else that of the record the goods are for, else the place's. A movement that takes an earlier one back copies its marks. Release, part back and later cost read that row and never the shelf again (H9).
- The company names those links in "Result by..." (`ledgerDimensions[].goodsLinks`); without them the trigger returns at once and every plan and entry keeps its bytes.
- **Copied, not asked again** (the repair of 1a): `stock_cost_claims` says what a cost is taken from; `ledger_mark_copied` proves each mark on those lines or goods.

| Door that books income or cost | Stated again from its last text | Mark |
|---|---|---|
| Goods sold, used, delivered; a held one released | `stock_books_write` 0202 | fixed on the movement; the job stays asked as before |
| Goods back, whole, part, held | none | the original entry's |
| Count, correction, scrap, damage | `stock_book_difference` 0309 | fixed; its undo copies (trap b) |
| Later cost, its undo | `stock_cost_plan`, `_add`, `_journal` 0261 | goods gone: by job and mark; the bill's line: its own |
| Finished goods, their undo | `stock_finish_lines`, `_plan`, `_book` 0288 | the lines the cost stood on, counted per set (H1); the guard asks for the job (H2) |
| Price difference on a supplier's credit | `open_item_post_credit_plan` 0317, `supplier_credit_void`, `supplier_credit_complete` 0251 | that of the goods when they came in; one line a mark; its undo copies (trap d) |
| Proof of a copy, of a derived mark | `ledger_mark_copied`, `ledger_mark_derived` 0325 | the writer itself is not touched |
| Goods in, sent back, moved, merged, opening stock | none | none: balance accounts only |
