# FIRST-STOCK-1: a new company gives its opening stock a cost on the first day

BLOCKS-ROUND.md holds for you whole. Branch packet/FIRST-STOCK-1 from packet/FINISH-COST-1 at 725747fea4 (read its record, "NOT cured"). Critical (stock, books, one migration): one independent read, controls. No new grant, role or login. Number provisional. RULE ZERO.
**The gap:** stock can be put in a company's books (`stock_enrol_company`, 0170) only while a type that brings goods in at a cost is live. A new company starts with what lies on its shelves, before any such type; its opening stock then has no cost, and stock that has moved can never be put in the books afterwards. Every new customer meets this in the first hour.
**Wanted:**
1. "Keep stock in the books" (the two accounts) can be chosen by whoever may choose it today, also while no type brings goods in at a cost. Look first at why the condition stands there (what would post, or be left without an account) and say it in the record. The accounts and their checks stay as they are.
2. By hand to the cent, in a company made from nothing: accounts, opening stock 10 at 4.00 and 3 at 12.50 = 77.50, books and stock agree; a move, a count with a difference, a scrap; then the first type goes live, 10 at 8.00 come in, average costs and books right; that type rolled back and activated again.
3. A company that never keeps stock in the books: nothing changes. One that has moved stock already: is there an honest way in (take the stock as it stands today with a cost for each item, as opening stock on that day)? If it is small, build it; if not, write what it needs, in five lines.
4. The set-up page and the list of first steps say the right order in words, so that nobody counts first and is locked out: "Choose the stock accounts before you enter what you have."
5. What cannot be undone is said before the yes.
End with CODE FINAL FIRST-STOCK-1.

## From the read of FINISH-COST-1 (ACCEPTED at 725747fea4, claude/review-FINISH-COST-1-code), do these here first
- After a rollback with another type still live, an AVERAGE shows to a role that did not see it the day before, where nothing came in by the type taken out: close it with the lookup that is there (`stock_cost_gone_needs` or its like), a test first red.
- The standard cost typed on an item in the same case: no new grant. Correct the record's limit so that it is true, with one example.
- Test that finishing works when the only arrival type is the one rolled back (it was only read).
- The sentence for the owner: take the replacement in that review file, and after this packet say what is true then, whole: the first day, corrections, moves between own companies, after a rollback.
- The two small wording points of that file.
- The migration number is 0408 or later (batch 288 holds 0405 to 0407, the webstore's first part 0408 and 0409): provisional, no gap, renumbered when it lands. `stock-finish.ts` and `refusal-words.ts` are changed by batch 288 too: keep your changes small there.
