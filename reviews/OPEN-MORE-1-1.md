Verdict: REVISE
37b3ce349e50b0579d99fc0b7ac9a07faaff3528

Read by READ-OPEN-MORE-1, by git only: b8caa12979..37b3ce349e. No suite was run here. What follows is from the code; nothing was pressed.

## Must

1. **With the yes to trees, a request made by hand also takes other parts off a page or puts the tree in their place.** Taking a part off is closed (`removePart`, `untilOwnReview`), and no agreement opens it. `staff-signin.md` and the record say the other parts stay closed.
   - *Why.* `isTreeOnPage` (`staff-review-kinds.ts:1220`) and the third branch of `staff_member_opened` (0512) look only at what IS placed. Neither asks whether all that stood there was written down, nor whether a part is placed over another one.
   - *Way 1, left out.* The draft action of Customize takes a whole change as text (`submission.suggested`, `customize-screen.ts:1514`), also on the signed-in page. `arrangeParts` and one `placePart` with the tree pass program and database. From then on the page shows that one part and no default. So "Billed too much so far", "Kept and on hold" and "Due before this booking ends" are gone. The last one is a warning whose source says it stays because nothing else tells it (`stays`). That rule is asked only in `layoutCommand`, which this way goes round.
   - *Way 2, put over.* The ordinary form fields `edit=changePart`, `member=<a part that stands there>` and the tree as `entry:0:source` become a `placePart` on the ID of that part. On a page arranged already that is one edit, and it passes. On a first change it passes too. Here `stays` is asked; every other part goes.
   - *Who notices.* It needs the right to change the application and a yes on Decisions. But whoever approves is not told in way 1, nor on a first change in way 2: "Previously ..." is made from `pageLayout`, which holds no default parts (`render.ts`, `describeBody`). They read only what stands there now.
   - *Cure.* Where the design is at hand (the draft, and the staff worker beside `everyKindOpened`), ask two things of such a change. (a) On a first change the parts that are no tree are exactly those `withDefaultParts` writes down for this page, each once and unchanged, with the page's own members. (b) A tree is placed only under an ID that is not on the page and not used twice in the change. What the database can ask without the design it asks as well: no ID placed twice.
   - *Test.* Both ways by hand, in the signed-in tree test or at the worker: refused. A control turns red when the question is taken out. The unit test `staff-review-kinds` now takes `arrangeParts`, one default and a tree as open without asking what else stood there.

## Shoulds

1. **The record names a way that is not there.** "Taking a tree off a page needs the word for pages as before": `removePart` stays closed with `addLayoutRevision` open as well. In the real sign-in nobody can take a tree off a page by a change, under any word; there is only one step back while it was the last change, or taking the whole tree off. Say so, and tell the owner that a page with a tree no longer gets new standard parts by itself.
2. **`staff-signin.md` contradicts itself.** Line 174 still says that every other kind is closed until the installer opens it, and that no migration can open one. Four kinds are open now by a migration. Put the exception there.
3. **Say what closing does not do.** `close-kinds` stops new changes. A link that was let change stays changeable by whoever may edit the record, and a list or a tree stays on its page. To take one of them off, the kind has to be open again. An installer who closes `declareLinkLater` to stop such changes would think they ended.
4. **The sentence about money is wider than the code.** Every use of a link to somebody the company deals with is asked, and a draft, issued or paid bill refuses it. A link that only starts a value (a price group, a place with a rate: `resolvedValues[].relationId`, `.through`, `.tiers`) asks nothing by itself. What holds there is the guard of an issued invoice on the lines it was made from (`requireCollectedUnchanged`), which the values that follow also pass. So I found no issued amount that moves, and that is why it is no must. But such a link CAN change after the bill where no billed value follows it. Say it so in the record and in `staff-signin.md`, and show one case in a test: a price that follows such a link, billed, refused.
5. **Opened and never pressed in the real sign-in:** making a type bookable with its first booking, and the times and links of a set that is there. The record's proof names neither; the tests ask only the admission function. One signed-in press of each, or a line in the record.
6. **Some refusals in the new tests prove little.** The colleague in the tests of names, links, trees and trips has no right at all, and "no sign-in" ends before any kind is asked. For a link, send the press once from somebody who reads the record and may not edit it (`colleagueWith` without the update right, as the trip test does).

## Looked at and found right

- **Rule zero.** No new page, block or type by name. "Put a tree on a page" uses the boxes of the form that was there.
- **What opens.** The four kinds of the agreements from the first day; the four kinds under the trip buttons only while one of the three words is given. "What was asked for and not to be had", load limits and "waits until the trip holds" stay shut in both walls. The forms for a type, a link, a date with a time and an address still need their own words.
- **The two functions.** `staff_open_change_kinds` is 0416's text with lines more, and the release tick kept its rule. `staff_member_opened` is 0277's with the line of 0479. Nobody else changed either one up to 0511. Grants stay.
- **Program and database.** For a tree the program is the stricter one and is asked first, at the draft and at the worker. Totals from below and the set of bookings say the same in both. A set of bookings with times inside a set of changes stays shut by `staff_part_waits`.
- **Sets on the signed-in page.** Each member has to be open by itself. The database already took such sets from the ready forms, so nothing gets wider there.
- **Closing.** The last row for a kind counts; a closed kind leaves the list, and waiting changes stop. The four trip kinds cannot be closed by name and close with the last word; the command says so.
- **Who may not read.** The list of changes says that something is left out and names no field. Offers leave out hidden types.
- **The order of the operations.** Stored buttons are copied and never written anew. The check compares them in one order, so an older button stays the same button. The contract of a button does not hold the list. No release of ours has such a button.
- **Controls.** The four new ones and the three that moved quote text that is there once and turn red for the reason they name.
- **The fault of OPEN-FOUR-1** that had to be cured before the trips open (`suggestStarts` in a press) is cured in this base.

## For the owner

The five pieces are as the record tells them. Two things to add: a tree that stands on a page is not taken off again by a form, and closing "May be changed later" leaves the links that were ticked before as they are.

## For whoever joins

0512 states two functions whole: take the last text of each at the join. Two controls of SIGNIN-KINDS-1 name the file by its number.
