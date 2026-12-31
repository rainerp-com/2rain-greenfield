Verdict: ACCEPT
b612319b3a4dbe5f9ec44a99417c0e83bf4723b0

Read by git only, against d2b7d34e66. Nothing was run: no test, control or browser. There was no design read for this piece; it was read against its order and the review of MENU-VISIBILITY-1.

## Musts
None.

## What was looked at
- **RULE ZERO holds.** `own-menu.ts`, `declare-menu.ts`, `menu-suggestion.ts` and the form name no list, type or trade. The suggestion reads open items, postings, links and generations. "Sales", "Purchasing", "Payments", "Setup" are only words it offers. The tests use jobs, rounds and machines, and two trades with names of their own.
- **The way back (B1 of the older review) is cured in code.** It is found by the pairing of a record page with a builder over the same query, never by a name. `waysKept` refuses it for the form and the assistant alike, and `arrangedMenu` draws the link again if a later version of ours takes the other way. The page the application opens on is held in both places too; a page a role begins with is held when the change is drafted.
- **Hiding is no right.** The change writes `ownMenu` alone. The compiled pages, queries, navigation and permissions are untouched, and nothing that grants or refuses reads the key. The top search does not use the menu. A list this person may not open is left out of an arranged menu also with five links or fewer, for `closedLists` is asked there now.
- **Nothing pressed, nothing changed.** Without the key the normalized design, the release and its reader number are as before.
- **The opening.** `declareMenu` moved from "after its own review" to "reviewed", so it stays shut until the installer names it. It is not in the SQL list of what is never opened, and needs no migration. An altered `kind` inside the form's hidden value is refused by the strict schema, so no closed kind gets in through it. A second person approves. The form's script is allowed by its hash in the one handler that both sign-ins use.
- **Upgrade.** `askedOnce` is skipped for recorded changes and for another base, so a list that went does not stop an upgrade; a new one stands in its design's group and is marked.
- **Migration, function, login, right, table:** none in the diff, as the record says.
- **Controls.** Each of the three removes what it names. None covers "the page the application opens on" or `back()` in `arrangedMenu`; both have a unit assertion or a reading only.

## Shoulds
1. **Editing a page of the company's own can lose its place in our design.** In `apply/own-page.ts`, if the arranged menu has the page in a group of the company's own, any edit of that page (a new title) writes `menu: {}` over `menu: {module}`; if it has no link there, the edit drops `menu` altogether. After "Take the menu as it comes" the page then stands above the groups, or has no link at all, though nobody asked for that. Cure: keep `before.menu` when the place was not changed (`place === stood`). Nothing is lost for good: the page's own form puts it back.
2. **Lists with the same name cannot be told apart** in the form, the preview and the approver's sentences (N1 of the older review). Worst under "No link", where the group is not there to help. Add the group of the design where two names are equal.
3. **The queue at the side goes with its list, and nobody is told.** `renderWorkQueues` leaves it out; the form and the approver's text speak only of the link. One sentence more.
4. **An unknown group is taken in silence.** `applyOwnPage` accepts any place that contains `:menu.`, so a wrong ID from the assistant puts the page above the groups instead of "Choose a listed place". Refuse it when drafted, by `askedOnce`; let it pass when recorded.
5. **"New here: nobody has placed it yet" is untrue** for a page that somebody set to "Not in the menu" in its own form: `standsNow` takes it out of all lists. Put it in `noLink` there.
6. **The assistant is told to "start from suggested"**, but a suggested group has an ID like `...:menu.sells` that `menuAsks` refuses as not listed. It can repair that, at the price of a round. Leave the ID out of the suggestion where the menu does not have that group.
7. **`staff-menu.test.ts` posts the form by hand**, so no test runs the form's script behind the real sign-in; the browser test is in the other one. One assertion that the answer's content-security-policy holds `PLACES_CSP_HASH` closes it.
8. **Two people who draft the very same menu:** the second is told that somebody else drafted it (N2 of the older review). General, not of this piece.

## For the join
- Surface reader 425 is provisional: the joiner deals the number. 424 is taken on this base.
- `closed-words-301.test.ts` and `staff-review-kinds.test.ts` go by the three lists of kinds; keep `declareMenu` on one alone.
- The shards in `ci.yml` and `package.json` are derived: make them again, do not merge them.
- The record says `merge-points-at` "every table" is red on this base too. Not checked here.

## The owner's list
- What opens: whoever may change the application can arrange the menu, once the installer names `declareMenu`; a second person approves.
- The worst it could do: people do not find a list in the menu. They still find it by its address and from its records, and one press takes the menu as it comes, with should 1 for pages of the company's own.
- Not in it: a menu for each role.
