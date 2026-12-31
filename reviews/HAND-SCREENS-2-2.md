Verdict: ACCEPT
5db557cdd14d027dfb38d8ad3ffc818cb70ce044

HAND-SCREENS-2, the dates of lots; the difference since 34d4cb1e0d, the cure of the first read. Read by git only, nothing was run. No must.

## The two musts of the first read
1. **Hidden or unread told as nothing: cured.** Each of the three parts that stands on the page says for itself that it is withheld, or that it could not be read, also where it stands alone. A part the company placed draws that sentence; a default one stays quiet when withheld, as every part does, and "Lots on hand" above it names the company. Where one company is hidden and another has entries, the entries stand with a line naming the hidden one. "No lot of this item is on hand in North" names its company.
2. **History gone when turned off: cured.** An owner reads both parts for every company on their list; a colleague for each company that still dates some item, as on the old page. "Lots on hand" does not stand there. The right to see stock movements is asked first, for each company, and the database asks again for a role in it. Somebody without a role in the company gets no row.

## Shoulds
1. **The new test of "all or none at the write" does not prove it** (`lot-expiry-arrival.test.ts`). `setDates` sorts by item and lot, so L-18, the one that is refused, is written before NEW-1. The good lot is never reached, and the test stays green if each day were saved by itself. Its comment says the opposite. Cure: call the good lot `A-1`, so that it is written first. The code is right by reading: one transaction for all calls.
2. **One way is left where unread is told as nothing** (`lotsOf`, `numbers.ts`). `page.companies()` answers an empty list when it fails. For an owner whose item is off everywhere the two history parts are then silently not there. `notesOf` in the same file knows this case ("No company at all: they could not be read"). Cure: an owner, one of the two wanted and no company at all is "unread". A passing failure, and loading the page again cures it, so no must.
3. **Every page of an item now reads every company of an owner**, also for an item never followed by lot: several questions to the database for each company. On a page where a company placed a history part, an owner who may not see one company's stock reads "withheld" on every such item. Cure: ask the companies where it is off only for an item followed by lot; `notesOf` reads that from the record already. To be done before the dates of lots are opened.
4. **Small, the button "Expiry dates for its lots":** choose one company, then another, and press "Update the choices below": the yes or no of the first company stays. The review shows now and after, so nothing happens unseen. And with several companies, an item not followed by lot is refused only after the company was asked; the record says "before any question".

## The questions of the handoff
- **Does anybody learn more than before?** No. The companies named are those the old page listed for the same person, or where they have a role and the item is on. A colleague where no item is dated learns nothing.
- **The five shoulds:** 1 done, but for the change of company above. 2 done, but for the order above. 3 done: no button, and a form sent by hand dates nothing. 4 a test is there, but see should 1. 5 done.
- **Does each new test fail without what it guards?** Yes by reading, but for should 1. The two new controls and the two changed ones take away the right line and turn red for the reason they name.
- **RULE ZERO:** holds. Nothing names a page or a trade.
- **The record** is right, but for the words "before any question".

## For the owner
Nothing new: no migration, right, login, table or package, and nothing is opened.
