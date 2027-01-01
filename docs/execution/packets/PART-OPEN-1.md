# PART-OPEN-1: a part of an engine can be opened in the real sign-in, and is not

Status: BUILT
CI tier: pull request
**Since then:** `declareEnginePart` has the owner's yes of 31 December 2026 for these six parts. See [OPEN-FOUR-1](OPEN-FOUR-1.md).
Branch `packet/PART-OPEN-1` from main 19cfb859f3 (batches 293 to 295). Critical: rights. The review that BOOKS-PARTS-1 asked for before `declareEnginePart` opens.

## For the owner
**Nothing opens with this.** No new table, function, login, right or setting, no migration. What it gives is that the installer's command takes the kind at all:
`staff open-kinds --ruling "<your yes, and when>" declareEnginePart`. Until somebody types that for a customer:
- a NEW company in the real sign-in has none of the acts of the books: no books start, accounts, month close, bank or stock accounts;
- a company set up BEFORE stays on its version, with every button it has.

**The yes is to six parts, by name, each with the acts it has today:** Books, Bank, Stock in the books, Fixed assets, Income and costs over time, Between own companies (`REVIEWED_PARTS`). A seventh, or an act or a list more in one of these, stays closed and is not offered, whatever is opened, until somebody read it for the real sign-in and named it there; a test fails until that is answered. The page and the staff worker hold this list; the database holds the kind alone, for its closed parts are stated in one function that every waiting batch states again.

What the yes means: whoever may change the application there (today the owner alone) adds a ready part of ours, such as Books or Bank, to a page, and takes it off. It gives nobody a right and posts nothing: each button asks its own right, as before. "Books" brings the pages of its journals and its statements too. A second person approves it, or the owner alone where nobody else can, as every change. One single button of an engine (`engineAction`) stays closed; that is another question.

## RULE ZERO
No page and no kind is new. The form is the declarative one that Customize draws for every such kind, the press "Keep these buttons" is the one that stood there. No code names a part, a page or an engine.

## What stood in the way, found by a signed-in owner in a test
1. **The command refused the kind.** It is on the list of reviewed kinds now (`REVIEWED_KINDS`).
2. **No way to it.** The signed-in Customize page had no form for it; and **the ordinary one never listed it either**, on main as well: it was reached only by the assistant, a ready-made set or a typed address. Both list it now.
3. **It could be saved and never sent.** The change carries the platform's list of what comes with the part. Nobody can read those pages before the part is there, so the guard against naming hidden records took them for a secret. For a part that is ADDED that list is passed over; the part and page the person named, the buttons and the company's own lists are asked as before, and what is TAKEN OFF is asked whole.
4. **"Keep these buttons" was not there, and could not be sent.** An older company has several parts, so it is a set, and that page takes none. It takes one of this kind alone, once it is open: one other member closes it.

## Not here
- That a new version waits, and who does the next step, is told by UPGRADE-REPAIR-1, slice 1. The two meet in `staff-customize.ts` (`status`) and `signedInOverview`: keep both.
- A part that brings a ready list (`lists`) makes a set with `saveListView`, which stays closed in the real sign-in. None of the six has one. "Other currencies" of batch 301 has two: it is closed here by itself, and needs that answer first.
- The assistant in the real sign-in does not describe it (`DESCRIBABLE`).

## The read
`claude/review-PART-OPEN-1-1` at 60563345d0: REVISE, one must, cured: the yes was to every part that is ever registered. Its five shoulds are in: a set is asked for what it says of itself; a part taken off whose words name what this person may not read answers as a type that is not there; `writes` that came from outside is dropped; the assistant gets no set; two tests more.

`claude/review-PART-OPEN-1-2` at e5696c1ee4: ACCEPT, three shoulds. The unit test now asks also for what a part brings of another part, and for pages and statements; the question to the owner says that "Books" brings its pages, and that an owner approves alone where nobody else can. Left: the answer after drafting has no test of its own road (it reaches nobody today).

**At the join:** a waiting batch still has `declareEnginePart` on the list "after its own review": take it out there. BATCH-301's seventh part goes into `PARTS_AFTER_OWN_REVIEW`.

## Checked in the lane
- Both type checks, eslint, prettier, shards packed, `regen-shared`.
- **PostgreSQL, with a signed-in owner, green:** `staff-engine-part` (a new company: closed, nothing by form, address or hand; opened, "Books" by clicking, a second person's yes, live, the first day of the books set by the button; closed again, what stands goes on; taken off, the button and its press are gone and the day stays); `staff-engine-part-kept` (a company of before: all its parts in one press, live); `staff-open-kinds`, `staff-customize-page`, `books-parts`.
- **Unit and architecture, green:** `staff-customize`, `staff-review-kinds`, `closed-parts-kept`, `declare-engine-part-customize`, `change-kind-descriptors`, `customize-forms`, `customize-screen`, `stored-set-replay`, general blocks, reachability.
- **After the cure, green:** both type checks, `staff-engine-part`, `staff-engine-part-kept`, `staff-customize-page`, `books-parts`, `books-parts-older`, and every unit file that names the kind, the guard or `withoutWritten`. Not run again: `staff-open-kinds`.
- **Controls:** three, red for their own reason and restored; the third, `part-open-only-what-was-read`, came with the cure.
- **Not run:** the whole suites; the upgrade of the older company to the next version after its press in the real sign-in (`books-parts-older` proves it in the demo; here it needs UPGRADE-REPAIR-1's words beside it).

## Test it yourself
In the local demo: Customize, "Add a part, or take one off" stands among the changes. Choose "Bank: Legal entity detail (add it)", publish: its buttons are under More on the page of the company.
