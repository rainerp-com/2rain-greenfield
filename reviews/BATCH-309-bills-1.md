Verdict: REVISE
30e624832fedbc0bb4d15b3e9137ea4709c42fa6

Independent read from 664870329a1a4f12155314fb618c615d1742d4ab. Git only. This covers the setup type repair and the BILL-TWICE-1 join.

## Must

1. The exception for an older bill can also discard a bill in the books. In billed-arrivals.ts lines 254–269, 505–506 and 540–562 the code groups by type to ask the database, then identifies a bill by its record ID alone. Two types can use the same ID. Each has its own table and key in storage.ts lines 834–853. For 10 units received, suppose an older bill A outside the books has 4 and an issued bill B in the books has 6. Both have ID X. A new bill for 10 with ID Y should fail. When A cannot be made void, the exception for X drops both A and B, letting the new 10 through. Carry the type and ID together through review, confirmation, locked check and history, or refuse an ambiguous exception. Test those two types using the same ID.

2. The trial void can update and lock another company's row before rollback. In 0517_void_asked.sql lines 47–50 the update uses tenant, environment and ID alone. Company-owned rows have the company in their key, so another company can use this ID too. Include the named company in the update and ensure the trial cannot follow a different company's row through the posting call. Test a second company with the same ID. Nothing of the trial can commit.

3. At the join with the standing yes, preserve the tax, price and older-bill warnings. In open-item-capability-executor.ts near line 4000 the price difference outside stock accounting only goes into summary. A program checks warnings alone. Use withWarnings for otherPrices as well as priceDifferenceSummary. Check an automatic Issue with a different price outside stock accounting waits for a person.

## Should

The history in record-changes-read.ts lines 378–386 still takes a resolved label as permission to show a stored number and quantity. A type with no label can give an untitled placeholder without a read. Check the permitted fields through the viewer's own read. Keep a short refusal even for a very long list of affected lines.

## For the owner

Each delivery line is checked before Issue and again under lock. Bills already issued count across types. Quantities credited for returned goods come off. Older bills outside the books that the person cannot make void need a warning and a history entry. Migration 0517 adds two functions for the existing page login north_star_runtime. open_item_outside_books identifies those older bills and the person's right to void them. open_item_void_tried tries a void and always rolls it back. No new login, table or user permission.

The delivery notice uses a shared source. The migration matches its source piece byte for byte. The eleven control targets each occur once and the named tests exist. I ran none. 45abf4389d exports and imports the missing setup type.
