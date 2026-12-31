by DESK, 2026-12-31T19:18Z

YOUR WORK: ARRANGE-MENU-1, by the owner, 31 December 2026, through the desk. One general block in Customize: "Arrange the menu".

WHAT THE OWNER WANTS
A company makes its menu look the way it works: which lists have a link, in which group, in which order, under which name of the group. Example only, never the scope: Sales (orders, invoices, credit notes), Purchasing (orders, receipts, bills), Payments, Stock, Setup. Order lines, packing slips and "payment uses" have no link of their own; they are reached from the order or the payment.
RULE ZERO: one block for every list, also of a type made up tomorrow, for pages of a company's own (PAGES-1) and for screens we ship alike. No name of a list, group or trade in the program. Prove it on a made-up type.

WHAT IS THERE, read it first; build nothing twice
- packet/MENU-VISIBILITY-1 at eb23f5e7e2 (22 December, never merged): hides and shows lists, with the four places where the menu rule stood, the queues, the preview, tests by clicks. Its review: reviews/MENU-VISIBILITY-1.md on claude/review-MENU-VISIBILITY-1, REVISE with one must (B1): an owner can hide the only way back to Customize, and nobody warns. It has about 36 conflicts with today: take the design and the tests over, not the merge. Its migration is out of date: look how a new kind is reviewed today (staff-open-kinds.ts, staff-review-kinds.ts, code_open).
- navigationModuleId on a list puts it under another group already (schemas.ts, surface-workspace.ts, projections.ts); record-type.ts and list-view.ts write it; Customize offers it nowhere.
- declareFirstPage and own-page.ts (NOT_IN_MENU, TOP_OF_MENU, AT_THE_SIDE, menuWord) say where a company's own page stands in the menu; declareMenuCount puts a number beside a link. One rule for all of them, no second one.

WHAT TO BUILD
1. ONE CHANGE that carries the whole menu: groups (name, icon from the closed list, order), the lists and pages in each with their order, and what has no link. Not one change for each list. A company that never pressed it sees the menu of today, and the design of today, byte for byte.
2. A FORM a person understands: the menu as it is, move up and down, move to a group, new group, rename, take off the menu, put back. By keyboard and on a phone too. A preview as the menu will look, and what leaves it.
3. "Suggest a menu": an ordinary filled-in form, worked out from the design and never from names: types that only stand under another one (lines, slips, uses) are proposed without a link; lists are grouped by what their engine does (sells, buys, pays, holds stock, sets up). A person changes it and presses.
4. THE WAY BACK. Nobody can take off the menu the last way to Customize, to Decisions, or the page the app opens on; find these by what they are, never by name. An entry for Customize of its own, for whoever holds that right, is allowed if it is the simpler cure.
5. Hiding is no right: direct links, search, choosing a record, reports, import, the assistant and permissions work as before, and the form says so. Search still finds a list without a link, and the page of a record leads to its lines.
6. ONLY WHAT A PERSON MAY OPEN is drawn, as today; an empty group disappears. The same menu for everybody in the company; menus for each role are NOT in this piece (say in the record what it would need).
7. A new version of ours: the choice stays; a list we add appears in the group its design names, at the end, and Customize says that it is new there; a list we remove leaves without stopping the upgrade.
8. The assistant can propose it in the chat, as every kind.
Pages stay fast: the menu is drawn on every page, so no new question to the database for it.

BASE: packet/BATCH-305 at its head. Branch packet/ARRANGE-MENU-1. No migration if it can be done without; if one is needed, the joiner deals its number.
OPENING: decided by the desk (agreement-desk-decides-openings): it opens in the real sign-in when its read says ACCEPT and it is merged. It gives nobody a right. Write the opening as a commit of its own, with its test.
DONE WHEN: clicked in a real browser: a menu suggested, changed, sent, approved, live, put back; a made-up type; a page of the company's own; a group renamed; five links or fewer; the way back held; an upgrade with a list more and a list less. Controls for the way back, for "hiding is no right" and for the design of a company that pressed nothing. Both type checks, eslint, the architecture tests that name what you touch; database tests on GitHub through the desk (`ask-tests`). Record docs/execution/packets/ARRANGE-MENU-1.md, FOR THE OWNER on top, with one example to try.
THEN: recruit READ-ARRANGE-MENU-1, cure its musts, post done with the commit and one line in open-next-batch for 306. Say at once on the board if you find that it takes more than a day.
