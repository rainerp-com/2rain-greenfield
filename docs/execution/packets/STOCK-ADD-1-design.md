# STOCK-ADD-1, design: "Add" and "Take off" with a number and nothing else

Branch `packet/STOCK-ADD-1`, from b058cad449. Written before the code. Invented names.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** Two new acts in the one catalogue (`step-catalog.ts`), which a company puts behind a button of its own in Customize, on any record type, words of its own. No page, table, right or migration. No existing act could be widened: `countLine` only opens a page, a count is a paper with stages, `moveToCompany` needs two companies.

## 1. What is true today (RUN on b058cad449, the shipped application on PostgreSQL 16, unless marked READ)

| Way | What it is |
|---|---|
| Page "New inventory transaction" | 9 boxes: Type*, Reason, Narrative, Effective date*, Product, From, To, Lot or serial number, Quantity*. The unit is filled in. Then "Save draft", then Post on the saved paper |
| Button of a company | none corrects stock; a button could only open that page |
| File | refused for both papers: "its records are issued, signed, posted or counted, and a file never does that" |
| Count | 8 boxes, none marked: Location, Reason, Narrative, Count type, Counting mode, Product, number, quantity; then start, review, post |
| Assistant | the same operations and the same refusals; where stock is in the books it sends the person to the page (READ, `session.ts:5262`) |
| Outside program | may ask a person for the draft and its lines (`askableActs`), never for the Post |

Left out one at a time, everything else given:

| Missing | Answer today | Marked by a box? |
|---|---|---|
| words | `INVENTORY_ADJUSTMENT_REASON_REQUIRED`, at Post, after the save | **no** |
| reason | the same | **no** |
| place, or the wrong one of From and To | `INVENTORY_POSTING_INPUT_INVALID`, at Post | **no** |
| product | `MODULE_REQUIRED_FIELD_MISSING`, at the save | **no** |
| day, quantity | `MODULE_REQUIRED_FIELD_MISSING`, at the save | yes |
| number of a followed item | `INVENTORY_TRACKING_NUMBER_REQUIRED` (READ, and RAN by BEHAVE-1) | **no** |
| cost of something found, stock in the books, none known | asked at Post (READ, `stock-difference.ts`) | at Post |

`adjustment_reason_requirement` knows `codeOnly` and `codeAndNarrative`. Every company is set up with the second (`composition-root.ts:177`); nobody can change it in the application (READ).

## 2. What is asked, and by whom

One function of the act says what is open now (`notAsked`). The form draws it and the press is held to it, so nothing is refused that no box shows. Every ask of the entry is a must and is marked; what is not needed is not drawn, and what was filled in stands there in words.

| Value | Filled in when | Else |
|---|---|---|
| company | this person may do it in exactly one | asked, starting with that of the page |
| product | the button stands on a product | asked |
| place | exactly one place lives | asked; never a guess where there are two |
| unit | always: the product's own, the only one Post takes | - |
| day | always now, taken behind the lock | another day: the page of today |
| number | the product is not followed: none | asked |
| quantity | followed piece by piece: one | asked |
| reason and what happened | the company wants no words (`codeOnly`): the button is the reason (`ADDED`, `TAKEN_OFF`) | both asked, both marked |
| what one costs | not in the books, taken off, or known | asked, if this person may say it |

**Under the lock.** The press takes the stock key of product and place first, as every posting does. Behind it, at READ COMMITTED, it reads again what it had filled in: the places, the company, the unit, how the product is followed, what the company wants to hear. A second place made a moment before: nothing is written, and it says its name ("There is a second place now: Back room."). A place that somebody is just making and has not saved is not there yet: then the press was first.
**What an answer said** is never replaced: a place that was chosen goes to Post as chosen.

## 3. What does not change

It ends at today's door. In one transaction it saves the same paper by the same two operations and posts it by the release's own Post: the same rights (all three asked, in that company), the same kernel, history, cost, approval above an amount, closed days, nothing below zero, holds, once only. So:
- **Rights:** none new. A person without the right to post sees no button.
- **Real sign-in:** buttons on acts of engines are a closed part there (`staff-review-kinds.ts`); this opens nothing.
- **In the books** the review is the one that Post shows today, figures and all. The press asks for it again on the saved paper, behind the lock, and goes on only with the same figures.
- **One change under the door:** the executor of Post read its paper on a connection of its own. Inside a press that has written the paper in the same transaction it now reads there. Outside such a press nothing differs.
- **Not touched:** the page of today, counts, the assistant, programs, files.
- The words of a company are its setting, not a guess of ours. `codeOnly` is the least it knows; a company with it types a number alone.

## 4. Question 5, for the owner

When somebody corrects the stock, should a new company ask them to say why? Example: Mira counts her seed packets, finds two gone and presses "Take off", 2. Today the system refuses until she also picks a reason and writes a sentence.
- **No:** she types 2 and is done. The history still says who, when and how many, but not why.
- **Yes, as today:** she always writes why. A larger company wants that; a small one types "x".

**Our advice: no for a new company, and a company can switch it on.** Until you answer, every company is asked as today, and no company changes by this packet. If you say no: a new company begins with `codeOnly`, and a place in the application to choose has to be built, for there is none.

## 5. Beside this

- `packet/COMPANY-2`: a second company gets its stock row there. Without the row Post refuses today; the act says so in words before anything is typed. Nothing of that is written here.
- `packet/PARTS-1`: that a box belongs to a part is its work. "The words" and "the number" are one line each in `notAsked`, so a part can own them later.
- `packet/SAY-2`: states what acts need. The entry marks every ask as a must; its reader can take them from there.

## 6. Proof

A made-up company, from nothing: 10 in, 2 off, 8 stand, with a number alone. The same with two places; two units (the product's own is taken); a lot and a serial number; stock in the books, cost known and not known. The old page and the new button leave the same rows. Two take off at once: one gets it, the other is told. The same form twice: once. A second place saved while the press waits for the lock: refused by name; the control takes that second look out and the test falls.
