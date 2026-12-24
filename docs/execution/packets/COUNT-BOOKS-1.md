# COUNT-BOOKS-1 — a count, scrap or damage posts its difference in a company that keeps stock in its books

Status: DESIGN (ready to read; building goes on)
CI tier: pending full
From `origin/main` 28e63b0b0. Critical: money and stock. Migration 0304 (0305 kept free). No permission, no Customize change kind, no reader rung, no change to the built-in release.

## What exists, what is missing
- Exists: Stock counts (Start, Review, Post, Correct, Reverse, by lot or serial number), stock adjustments with a reason (Damaged, Lost, Scrap, Found), and the stock books: receipts, takes, returns, merges, added costs and finishes, each one entry with frozen cents, checked by `stock_books_reconcile`.
- Missing: in a company with stock in its books every count and adjustment is refused at commit ("incomplete stock accounting evidence").
- `packet/OWNER-COUNT-1` (stopped on the account) is reused where still right: Review refuses when stock moved after it was counted, refusals in words, the clicked journey. Its value COLUMN is not taken: it changes the built-in page for every company. The amounts stand in the Post dialog instead, only where stock is in the books.

## The account
New core role `northstar.ledger:role.stock_differences`, expense, debit, permanent (ADR-0093 amendment, owner 24 December). No starter chart gets it: each company adds its own with "Put account". One active account of the kind is needed; none, or two, is said in words and nothing posts. Like "Price difference" it is an origin account: no journal, bill or credit can touch it, only a posting of this packet.

## The entry (own numbers: 7 at 2.67 = 18.69, counted 6)
| Line | Debit | Credit |
|---|---|---|
| one short | Stock differences 2.67 | Inventory 2.67, so 16.02 is left |
| one found, item has a known average | Inventory 2.67 | Stock differences 2.67 |
| found, nothing of the item in stock at a cost | held, see below | |
| scrap or damage of one | as one short | |

- Cost out: the item's moving average over all places, the same function that values a shipment (`stock_ship_relief`); the last unit takes the remaining cents.
- Found: that same average before the count, rounded half up per line. When the item has no unit with a known cost, the Post dialog asks for a cost for that line. Left empty, the count stays Reviewed and says so; stock does not change. Never 0.00 in silence: 0 must be typed.
- One entry per count or adjustment, two lines per difference. A line without a difference has no fact and no entry. Two currencies in one count: refused in words.

## How it posts
1. The Post dialog asks the count's own executor (`previewTaskStep`) what it would book, in words and amounts, and shows it before the yes. A person who may not read item values reads that amounts are not shown. If the figures changed since, the dialog shows them again.
2. The yes goes through the existing confirmed path: grant (`stock_attest_legacy`), then a new `platform.stock_finish_difference` in the same transaction, which reads the stored movements itself, checks them against the grant, and writes facts, components, outcome and the entry through the one ledger writer.
3. The effects `count`, `correction` and `adjustment` become valued effects: every function that lists `mergeOut` (0258, 0261, 0288) is stated again with them, and the reconcile gains a check of each difference against its two ledger lines.
4. Correct is a new count, so its own difference. Reverse is the exact mirror of the first entry; refused when found units have left since.

## Refused, in words, before anything is written
No account; two accounts; a closed month or a day before the books; stock of the item moved at a cost after the review; units held for a record; a unit that is booked or out on hire; a lot or serial product without its number (each number is its own line); an opening-stock adjustment (its own later part).

## Rights
Who posts a count is unchanged: the count's Post permission. No role gets more. The new database function runs for the application login only and asks the same permission again.

## Company B
A company without stock in its books takes none of this path: same dialog, same rows, same release. In the real sign-in the path stays closed behind a composition option until its own review; there Post says it is not open yet.

## Questions for the reader
1. Is a stated cost for found stock right without a separate right? It is bound by the yes and stored with the grant.
2. Restating the readers in 0304: is one missing?
