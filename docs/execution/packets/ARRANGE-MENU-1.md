# ARRANGE-MENU-1: a company arranges its menu

Status: CODE FINAL
CI tier: pull request
Branch `packet/ARRANGE-MENU-1` from `packet/BATCH-305` d2b7d34e66. No migration, table, login, right or package.

**FOR THE OWNER**
In Customize there is one form, "Arrange the menu". You see the menu as it is and move lists and your own pages up, down and into groups; you name the groups, give them a picture and an order, and take links off the menu. "Suggest a menu" fills the form in; you change it and send it. One change holds the whole menu, and one button takes the menu as it comes.
- **Taking a link away hides nothing.** Whoever may open a list still finds it in the search, by its address and from its records.
- **Nobody can lock themselves out.** The page the application opens on, a page that a role begins with, and the last list that leads to Customize keep their links. Decisions never stood in this menu.
- **Try it:** Customize, Arrange the menu, Suggest a menu. With our trading company you get Sales, Buying, Payments, Stock and Setup; payment uses have no link. Rename a group, send it, approve it.
- **What opens in the real sign-in** (own commit; decided by the desk, `agreement-desk-decides-openings`): whoever may change the application can arrange the menu once the installer names `declareMenu`; a second person approves. **The worst it could do:** a menu in which people do not find a list; one press takes it back.

**RULE ZERO.** One block for every list, ready-made or made tomorrow, and for pages of a company's own. No code names a list, group or trade. The form control ("things in named groups") is general. Proven on jobs, rounds and machines, types a company made.

## How it works
- One optional key `ownMenu` (groups with name, icon and entries; what stands above them; what has no link), one change kind `declareMenu`, surface reader 425 (provisional). `arrangedMenu` (`canonical-model/src/own-menu.ts`) is the ONE place that says where an entry stands, for lists and own pages, the compiler, the forms, the approver's words, the counts, the role guide.
- The compiled `navigation` tree, pages, queries and rights are not touched. The release carries the resolved menu beside them; the shell draws it with what this person may open. No new question to the database for a menu with more than five lists; an arranged menu of five or fewer asks the same eligibility for those few.
- A queue at the top of the sidebar is a link to a list, so it goes with it, and the approver reads which; the start page itself stays.
- The page's own form (`declareFirstPage`) and this one agree: it offers the arranged groups and moves the page in them.
- **A new version of ours:** the choice stays; a new list stands at the end of the group its design names and is marked "new here"; one that went is passed over. New hook `askedOnce`: what is asked of a change only while it is drafted, never of a recorded one.
- If an update of ours takes the only linked way to Customize, the one left without a link is drawn again.
- The suggestion reads what engines do: money owed to the company with lines sells, money it owes buys, money without lines pays, goods from outside buy; what such a type needs or makes goes with it; lines and records nobody makes alone get no link.

## Tests
- Read: ACCEPT at b612319b3a, no musts; its shoulds 1 to 7 are cured after it (should 8, two people with the very same draft, is general and stays).
- The pin of `declareMenu` in `change-kinds.json` was taken anew at the join (batch 307): it held the first draft of its example. No version with this kind was ever shipped, so no stored change is read another way.
- Unit: `declare-menu-customize` 14, `menu-suggestion` 2 (two trades under different names), one case in `customization-upgrade`, all pairs with the other parts answered (`part-pairs`).
- PostgreSQL here: `arrange-menu-clicks` 5 (Chromium: by keys, on a phone, own page, renamed, five links or fewer, way back, taken back), `arrange-menu-upgrade` 1 (a list more and a list less), `staff-menu` 1 (real sign-in).
- Controls, red and restored: `arrange-menu-way-back-refused`, `arrange-menu-hides-a-page`, `arrange-menu-written-unasked`.
- Both type checks, eslint, `regen-shared --check`.
- NOT run here: the whole suites. `merge-points-at` "every table" is red on this base too (six tables of 0498; cured in BATCH-305's cure), and so is `act-savepoints`. Tests that need a real Docker are red here.

## Limits and decisions
- **Menus for each role are not in it.** They would need: a menu per role in the key, a rule for who holds several, and the way back checked for each.
- Until somebody arranges the menu, own pages above the groups stay in the order of the alphabet: the design does not keep the order they were made in, and a company that pressed nothing keeps its menu byte for byte. Arranged, they stand as put; new ones come last.
- A slip that is made with its own form, like a packing slip, is suggested WITH a link: the design cannot tell it from a receipt. A person takes it off.
- What a change does not name goes back to where the design puts it; the approver reads each move. An author who may not read some type does not see it in the form; the approver's words on the order of a group can name its list.
- In the real sign-in "Describe a change" writes only the kinds listed there before; the assistant drafts this one in the other sign-in.

## Test it yourself
1. Customize, "Arrange the menu", Continue. Press "Suggest a menu". 2. Move a list to "No link in the menu"; read the preview. 3. Draft, approve, activate. 4. Open the list by its old address: it is there. 5. Same form, "Take the menu as it comes".
