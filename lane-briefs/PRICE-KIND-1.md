# PRICE-KIND-1: a price for a kind of unit, with some prices left out
YOUR ID: PRICE-KIND-1
Critical: money. TODAY a price list has one set of time prices; a real fleet has another day, week and 28-day price for each kind of unit, and some kinds have no day price at all.
WANTED, own numbers: small pumps 90.00 a day, 330.00 a week, 840.00 for 28 days; large pumps no day price, 600.00 a week, 1,500.00 for 28 days: a large pump out for 3 days costs one week, 600.00, and the page says why. A price for one customer; a price for one unit; a price or a discount agreed on this one record.
WHICH WINS (ruling of the orchestrator, told to the owner, who may change it): the closest one: agreed on this record, then the customer's price for this unit or kind, then the unit's own, then its kind, then the list. The page and the draft invoice name which price was used and where it comes from. One missing price is taken from the same level only (never a day price of the list mixed with a week price of the customer) unless the owner's design says "fill gaps from the list".
Find the existing price records first (price lists, G15-PRICE-SELECTION, PRICE-FORMS-2, customer prices, LINES-AND-BUILT-IN): extend them, never a second price store. Prices are frozen when the hire is handed over, as today. A swapped unit of another kind keeps the agreed price unless a person chooses otherwise, as today. The same part must price an hour of work by kind of work, or an item by group: name the second trade by test.

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/PRICE-KIND-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(PRICE-KIND-1): design, ready to read`; go on building, a reader answers on claude/review-PRICE-KIND-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(PRICE-KIND-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0295 only if needed; reader 206 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(PRICE-KIND-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## Rulings on the design read (21:25Z)
GO WITH CHANGES (line 1 of claude/review-PRICE-KIND-1 says REVISE only because the script knows no other word). Build every numbered change. Migration: the next free number without a gap; the join renumbers. Plus:
- The order, made precise: 1 agreed on this record; 2 the customer's: first a price for this customer, then the price LIST that was given to this customer (GOLD); 3 the unit's own; 4 its kind's; 5 the general list. So a customer on GOLD keeps GOLD on a kind that has its own price; when GOLD has no price for it, the next one down wins, and the page says which one and why.
- Unit, kind and the prices found are frozen at the hand-over. A new table for that is allowed (no question needed); it is storage, so say so in the record.
- A price agreed on the record AFTER the first bill counts from the first period not yet invoiced, and the page says from when.
- You join after PAUSE-RENT-1 and before HIRE-CORRECT-1.
