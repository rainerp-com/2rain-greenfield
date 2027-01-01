# OPEN-MORE-1: names, links, changes, trees and trips open in the real sign-in

Status: CODE FINAL (two reads; the second, of the cure, is ACCEPT at b8ea15e4a2; full CI rides batch 308)
CI tier: pull request
Branch `packet/OPEN-MORE-1` from `packet/BATCH-307`. Critical: rights; one migration (0512, provisional: 0512 to 0515 are kept for others). The yes: board, `agreement-desk-decides-openings`, `agreement-desk-link-later`, `agreement-desk-list-of-changes`, by the owner's word of 31 December 2026.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** No page, block, right or kind is new. Every one of these a company adds itself in Customize, by forms that were there. What changes is who may use them behind the real sign-in. Proven on a kennel, a shore and "zorbs", types no line of the program names.

## For the owner: what opens
**Open from the first day, for whoever may change the application.** Nobody types a word; a second person approves each change; the installer can close each one for a customer.

1. **Other names.** A record can be found by what people call it, in the search box, in a choice on a form and in a file that is read in. Words that mean the same are one list. *Try it:* Customize, "Other names", choose Locations; add "Cold room" to one and type "cold room" in the search box. *The worst:* two records get the same other name; then people are asked which one is meant.
2. **A link that may be changed later.** Whoever may edit a record changes what it is linked to, after reading old and new. It is refused once the record is billed, paid, booked, signed, in the books or stock was taken for it by that link, for as long as that stands. *Try it:* "May be changed later", tick a link, then "Change a link" on a record. *The worst:* somebody who may edit the record puts it on the wrong one; the history says who, and it is changed back.
3. **"Changes" on a page.** Who changed what, when, from which value to which, also from before it was turned on. Who may not see a field reads only that something is left out. *Try it:* "Changes on the page", choose a type, open a record. *The worst:* whoever may open a record reads which colleague changed it.
4. **Trees of records.** What stands in what, opened and closed on a page, a branch moved with all that is in it, nothing inside itself, totals from below. *Try it:* "Tree of records", tick "Nook stands in Cabin"; then "Put a tree on a page". *The worst:* records that stand inside each other already stop the change, and it says why. A tree on a page is not taken off again by a form, and from then on that page gets no new standard parts by itself: tick the lists you want there first ("Changes", other names), then put the tree on it.

**Open with the word for a trip button** (`fitIn`, `bookNewTimes` or `planDay`, which you said yes to):

5. **What the trip buttons stand on.** An owner says which records are trips and which are places, when each place is open and how long it takes, what can be booked, and that the times of a set change together. *Try it:* "Work plan: the work is at a place", then tick "Fit in". *The worst:* a wrong plan shows wrong times until it is changed; nothing is booked or moved without a person's yes. It reads where your people go.

**Not there yet:** a form that makes a new set of bookings, which "Book the new times" needs (board, `open-booking-set-form`). "Fit in" and "Plan a day" need none.

## How it is made
- **Open from the start** is one list in one function, `staff_open_change_kinds` (twin: `STAFF_KINDS_OPEN_FROM_START`). Closed by the installer, a kind is shut; opened again, it is open. Every wall asks that function already, so no wall changed.
- **A tree on a page** goes through `staff_member_opened`, beside the closed part `placePart`, which keeps its row: only a part that is a tree. The first change of a page writes down what stood there by itself; that goes along. Which parts stand by themselves the program asks (`isTreeOnPage`), the database asks for the shape alone. A total from below in a view goes the same way, where views are open too (`isTotalFromBelow`): only figures of trees, no new list, and not the cost in the books.
- **Trips:** four kinds are open while one of the three words is. `times` and `links` of a set keep their rows among the closed parts; the words let them by, alone and not inside a set of changes.
- **Forms:** a row for each in `SIGNED_IN_FORMS`, the forms that were there. New is the short list "Put a tree on a page", made of the boxes of "Arrange a form or record page". A new type with links, lines and stages is one change now, where each of these is open. Plain forms for a type, a link, a date with a time and an address stand there once their everyday words are given.
- **Not touched:** tables, logins, rights, grants. The assistant of the signed-in page drafts none of the kinds named here.

## Found on the way, and cured
**A button over two or more actions could be sent by nobody who really signs in.** It was stored in the order the links were ticked, and the staff worker works it out again in the order of the stored design: not the same, refused as `NOT_REPRODUCIBLE`, with no reason a person could use. "May be changed later" with two links, and "Book the new times" with two roles, now come out in one order; buttons stored before stay the same buttons (`step-catalog.ts`, `popup-actions.ts`).

## Cured after the first read: a tree takes no other part off its page
A change made by hand could leave out what a page shows by itself, or put the tree under the ID of a part that stands there. Now the draft and the staff worker ask the design (`treesOnlyAdded`, `onlyAddsParts`): on a first change exactly what the page writes down by itself, part for part, then only trees, each under an ID that neither page nor change holds; made on the live design, and alone, not in a set. The database, which has no design there, refuses an ID placed twice.

## The condition about money
"May be changed later" asks what rests on the link, under the lock of the record. Shown by test already, nothing had to be built: a bill in draft, issued and void, money held (`link-later-money`), the books, an email, goods and held things (`link-later-stands`). A void bill frees the link again. This holds for every use of a link to somebody the company deals with. A link that only starts a value (a price group, a place with a rate) asks for no bill by itself: there the guard of an issued invoice refuses a change of the values it was made from, also of those that would follow (`requireCollectedUnchanged`). Where no billed value follows such a link, it can change after the bill.

## Limits
- Nobody can take a tree off a page by a change, under any word (`removePart` is closed with pages open too): one step back while it was the last change, or the tree itself taken off, which leaves its part idle.
- `close-kinds` stops new changes only: a ticked link stays changeable, a list or a tree stays on its page, and the kind has to be open again to take one off.
- Opened and not pressed in the real sign-in: a type made bookable with its first booking, and the times and links of a set that is there. Only the question of what is open is tested for them.
- A billed price that follows a changed link has no test of its own: it needs a new world. Nearest: `lines-follow-item` (the item of a line on an issued bill is refused).
- A name added with "Add another name" still asks which record it is for (`open-other-names-small`).
- "Cost in the books, with everything under it" stays shut as a column: it is a figure of the books, and nobody decided it.
- The form for a new type also offers lines with prices and a customer link; these stay shut, and a change that holds one is refused in words.
- What was asked for and not to be had, "What fits" and "waits until the trip holds" stay shut.

## Proof
| | |
|---|---|
| Names: form to use in search, choice and file; closed again | `staff-other-names` |
| A link: ticked, changed, in the history; refused without the right, and to who reads the record and may not edit it | `staff-link-later` |
| Changes: a hidden field, a closed record, no sign-in | `staff-list-of-changes` |
| A tree: made, placed, no other part, nothing taken off or covered by hand (page and worker), moved, not into itself, total | `staff-record-tree`, unit `staff-review-kinds` |
| Trips: from no type at all to one piece of work fitted in | `staff-trips-from-nothing`, `staff-trip-buttons` |
| The lists in program and database, each exception alone | units `staff-review-kinds`, `staff-customize`, `stored-set-replay` |

Each of the five: a colleague who may not change the application and a caller with no sign-in draft nothing.

## Controls (`test/evidence/OPEN-MORE-1.expected-red.json`)
`om1-the-installer-can-close-what-is-open-from-the-start`, `om1-a-tree-opens-no-other-part`, `om1-a-tree-takes-no-part-off`, `om1-trips-go-by-their-words`, `om1-a-button-in-one-order`.
Four older ones quote text that moved and point at it again: `kinds-one-customer`, `kinds-closed-part`, `kinds-no-second-writer`, `part-open-set-of-parts-alone`.

## Gates
On packet/BATCH-307 at 955b5576ec, in the lane, with the pinned Node 22.22.2 and the locked libraries: build, both type checks, lint and prettier on the changed files, the naming check, `regen-shared --check`, `check-expected-red`. Units and architecture: 57 in the five files that name what changed. Eight controls red and restored: the five of this packet and `kinds-one-customer`, `kinds-closed-part`, `kinds-no-second-writer`. PostgreSQL, each file by itself: 29 files green, among them the eight named under Proof or changed here, `staff-customize-page`, and every file on trees, totals from below and role trees. `credit-accounts-closed` is red by hand without the suite's loader (`use-books-design`) and green with it.
Green besides: `migrations`, `record-parts-rows`, `record-parts-rights`, `record-parts-budget`, `standing-authority`, `upgrade-not-locked-out`. The unit files that name the layout code or a form of Customize, 88 files with 1,446 tests, ran on the next commit that stands on this one (BOOKING-SET-FORM-1). Left to the full run: `customization-upgrade`, which was cut off by a time limit before its end.

## For whoever joins
- Migration 0512 (0516 or later at the join) states `staff_open_change_kinds` (0416) and `staff_member_opened` (0277) whole. Whoever states one later takes these lines along. Three controls of SIGNIN-KINDS-1 name this file.
- `readyFormMember` and the closed parts kept every row.
- Suites 885 and 910 are provisional for the five new files.
- One line in `staff-kind-fields.json` (`one` of a record type) is a red of BATCH-307 alone.

## Test it yourself
The five *Try it* above, as an owner who signed in, with a second person who approves.
