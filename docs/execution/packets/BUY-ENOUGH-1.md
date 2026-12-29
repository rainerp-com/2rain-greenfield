# BUY-ENOUGH-1 — Buy or make enough and not too little: smallest order, pack size, need during delivery, spare

Status: DESIGN (being built; no wait)
CI tier: pull request
Branch `packet/BUY-ENOUGH-1` from `packet/BATCH-286` d138775116. Critical by content: quantities on orders.
**GRANTS: none. No migration (0465 stays free), no new right or role, no new kind of change.**

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? Fields a company adds to its items or to a record type of its own ("Add a field", "Add a link"), the change "Orders from the buying list" (widened, not a second one), the lists over "What must be ordered" and "What open orders need", their buttons. Yes, on any record type.

## Design
- **Set up**: in "Orders from the buying list" a company names, all optional: the field with the smallest order, with the pack size, with the spare amount; the same two on a record type that links to a supplier and an item; over how many past days use is counted; the day an order needs its goods. It is one key, `ordersInto.enough`, read by one engine for bought and for made things.
- **Asked in order**: supplier and item, else the item for the company, else the item. Two rows that say different numbers are named, and nothing is rounded.
- **The sum**: needed until it can be here (used in the period / days of the period x delivery days) + spare + promised by then + needed for made parts, less in stock, less on the way by then, less on drafts. After that day it is looked at again at each day something is promised, with what has come by then, so a late delivery still counts for a later promise. The highest shortage is proposed, never below what the minimum or level asks.
- **Rounded**: up to the smallest order, then up to whole packs. Parts are worked out from the rounded number of what is made.
- **Used**: what was taken or shipped, less what was put back, in the last N whole days of the company. Counts, corrections, moves between places and returns to a supplier are not use. No movement from before the period: "too little history", and nothing is counted.
- **Too low by hand**: never refused. "Order lines below what is sold" is one more source to list, also on the page of the order; the button says it too. A company that wants a refusal makes a rule over the same field.
- **Once only, two at once, undo**: as before: the press holds every open line under its keys; it makes drafts, which a person archives.
- **The design changes**: a field in use cannot be taken off before this change is; without the key everything is as it was, byte for byte.
- **Rights**: use rests on the list of stock movements, sizes on the lists they stand on; one of them kept from a person withholds the list, never a smaller number without a word.
- **10,000 records**: one grouped read of the movements, one of each field; only items with use or a spare are looked at beside the two stock lists, 2,000 at most, more is said.
- **Left out**: need from any dated list (DEMAND): it is one more entry of `needs` with a day.
