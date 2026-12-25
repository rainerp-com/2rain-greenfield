# MOVE-IN-1 — A running business moves over: open bills and opening stock at the start day

Status: BUILDING (design pushed; code follows)
CI tier: pending full
From `origin/packet/BATCH-270` 50bda0f31. Critical: money and stock. No new role, permission, ledger role, account or tax rule is needed. No STOP.

## Design
**What exists**
- Posting of a carried bill: `platform.open_item_carry_in` (`db/migrations/0155_open_item_carry_in.sql:514`): one entry against `opening_balance`, dated the day before the books start; number unique for each company and type (for bills we owe: for each supplier); a void before the seal posts the mirror and frees the number.
- Its declaration: `carryIn` on an open-item type (`packages/customization/src/open-item-role.ts:599`). No form offers it, and no executor runs it (`open-item-capability-executor.ts:657` refuses).
- Opening stock: a count has the type "Opening inventory" (`packages/domain/src/app/order-entry.ts:855`), only a label. With stock in the books a count posts to Stock differences (`0299:969`), and the adjustment reason OPENING is refused (`stock-difference.ts:71`).

**Smallest version**
1. Customize: "Bring in open bills" on a record type that is an invoice or bill with a posting rule. Off until chosen, read in words by the approver.
2. Its list then has "Open bills at the start day": rows typed or pasted (who, number, date, due date, amount left), one currency, and the total of the old system. Read: every row checked, the sum compared with that total. Confirm: each bill becomes an ordinary open record and one entry, in one transaction for each bill (the ledger allows one opening entry in a transaction). A refused row is named, the others stand, and the same form sent again adds nothing.
3. The page shows what was brought in and what receivables or payables hold at that day: equal, or by how much not.
4. Opening stock with stock in the books: a count of the type "Opening inventory" (place, item, quantity, lot or serial). Post asks what one of each line costs and shows the entry: debit Inventory, credit 3900, dated the day before the books start, movements at the end of that day. One new migration.

**Who may see and do it.** The bills: who may issue that record type; names and amounts come through the person's own reads. The stock: who may post a count, and may read costs. The kind of change stays closed in the real sign-in (`staff-review-kinds.ts`); the stock part is closed under a word of its own, `openingStock`.

**Worked amounts.** Customers 1,200.00 and 300.00: debit receivable, credit 3900 1,500.00. Supplier 450.00: debit 3900, credit payable. Stock 10 at 12.50: debit Inventory 125.00, credit 3900. 3900 = -1,500.00 + 450.00 - 125.00 = **-1,175.00**. Assets 1,625.00 = debts 450.00 + equity 1,175.00.

**Refused in words.** A number already there (also twice in one paste), a date on or after the start, nothing left to pay, an unknown or double name, a sum that is not the old total. Stock: any other movement of that item in the company, a line without a cost, no right to costs, a second currency, a closed month.

**Undo.** A bill: Void, while nothing is applied to it; its number is free again. Stock: Reverse on the count, while no other movement of its items followed: the exact mirror, on the same day.

**Stays out.** Tax inside an opening bill (the page says so); foreign rates; the seal of the start day; other opening balances (bank, loans); credits and prepayments brought in through the page; opening stock through an adjustment (it points to the count).
