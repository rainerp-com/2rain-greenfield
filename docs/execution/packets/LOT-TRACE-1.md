# LOT-TRACE-1 — Follow a number through what was made of it, and stop it wherever it lies

Status: DESIGN
CI tier: pull request
Branch `packet/LOT-TRACE-1` from `packet/BATCH-286` d13877511. Critical: stock, rights, company separation. Migration 0403 on this branch, because the stream has to be without a gap (the brief gives 0455); whoever joins it renumbers.
**RULE ZERO.** Which blocks make this? The List over a source of `engine-sources.ts` (columns, views, filter, print, file) and buttons of `step-catalog.ts`. Can a company build the same in Customize without us? Yes: it makes the list, words it, puts the buttons on it and on its own pages, and takes all of it off. No engine names a page, type or trade; no page is made by hand.

## FOR THE OWNER: two rights and seven database functions, all new, all off
**Two rights a company ticks on a role of its own, off by default, each apart:** "May hold stock" and "May release held stock". Held in one company. No role has them, Admin and the owner's own role neither, until ticked. An AI employee, robot or automation never has them.

| Function | Login | Reads or writes | What it asks inside | In one sentence |
|---|---|---|---|---|
| `platform.stock_hold_may(company)` | runtime | reads | the person's two ticks | says which of the two this person may do here |
| `platform.stock_hold_set(...)` | runtime | writes holds | opened here, the tick to hold, a person | holds lots, numbers or a place of one company, with a reason |
| `platform.stock_hold_release(...)` | runtime | writes releases | the tick to release, a person | lets go of named holds of one company, with a reason |
| `platform.stock_hold_form_did(form)` | runtime | reads | only this person's own form | says what a form did when its answer was lost |
| `north_star_internal.stock_holds_of(company)` | module | reads | tenant and company of the request | gives the holds of one company, standing and ended |
| `north_star_internal.stock_hold_check(...)` | module | reads, takes a shared lock | the same | refuses a posting that takes held stock |
| `north_star_internal.stock_trace_facts(...)` | module | reads | the same | says for which record a movement took goods, and what was finished on that record |

Two tables without any grant: `platform.stock_holds`, `platform.stock_hold_releases`; rows are only added.

## What exists, and what is widened
| Block | Answer |
|---|---|
| "Where did this number go" (a hand-made page, one number, no step further) | left as it is, debt; the list below says all it says and more |
| Sources of the stock engine (`stock-sources.ts`) | WIDENED: two more, "Follow a number" and "Held stock"; a column "Held" on "Stock there now" |
| A source that answers typed words (`answersText`) | WIDENED: `ownWords`, so that the search on every page does not lead to it |
| Buttons (`step-catalog.ts`) | WIDENED: `holdStock`, `holdTraced`, `releaseStock` |
| Ticks of a role (`role-choices.ts`) | WIDENED: `holdStock`, `releaseStock` |
| Expired lots (0306) | the example for the check in the posting; unchanged |

## A. The trace
A person types a number; the list answers both ways at once, a row for each thing that happened:
- **Went into:** taken for a record (any type that takes stock); what was finished on that record; and so on for each finished number.
- **Went to:** each partner who got it, with the paper, the day and the quantity; what left by a count, an adjustment or a return.
- **Came from:** the lots and goods in it, back to the receipt and who delivered it.
Columns: way, step, what happened, item, number, quantity and unit, day, paper, the record it was for, partner, still there, held. Goods without a number say "Not followed by number": the way ends there, and it is said how many ways ended so. What was put back whole is not listed; put back in part counts for the rest.
**All of a record.** Nobody records which lot went into which piece, so every number taken for a record counts as in everything finished on it. The list says that in its explanation.
**Loops and size.** A number is opened once. At most 12 steps and 2,000 rows; cut: "This is not all: ..." stands above the list, in the print and the file.
**Hidden.** A paper, record or partner this person may not open reads "A record you cannot open", and the list says how many. No ID leaves the server. Who may not read the stock movements of the company gets nothing.
**Where it comes from.** The stored facts of each posting, not today's design: a record type taken off the design is still followed.

## B. The hold
What is held: one lot or number of one item in one company, wherever it lies; or one place with all that lies in it and in the places inside it. A lot received later under a held number is held too.
**On the page of the item or the place:** a company's button. It asks company, lot or number, reason, and whether it may go back to the supplier (off; a company can fix the answer on its button). The review shows how much lies where, what is reserved of it, and says what will stop.
**From the trace:** the button beside a row asks "This one" or "Everything found on this side". One press holds every number of it, in one transaction. Numbers held already are named and left.
**Release:** a button beside each row of "Held stock", with a reason. The hold and its release stay in the list, with who and when.

### Every way out asks
One check in the one posting path all stock goes through (`#post`), under the locks, before a movement is written. Any movement that takes away of held stock is refused, whatever its kind: shipment, issue, transfer, use for a record, hand-over of a unit, count or adjustment down, merge, move to another company, taking back a receipt or a finish. A return to the supplier passes only where every hold on it allows it. What comes in to a held place or number is let in: goods that come back must be booked.
**Two people at once.** The check takes a shared lock of the company's holds and then reads; holding and releasing take the same lock alone. So a posting is either before the hold, or it sees it. The hold takes no other lock, so nobody waits in a circle.

### Not available, and shown as held
Held stock is taken out of what is free: for reserving, the lines that wait, numbers offered, the pick list, "Available" on pages, "What is free", what to order. What a reservation of that very number holds is not counted twice. An existing reservation stays; its shipment is refused.

### Refusals in words
- "Lot T-1 is held since 28 December 2026: "Cracked seals". Nothing was taken. Take another one, or ask who may release it." A place: "Everything at Shelf B is held ...".
- You may not hold (release) stock in this company. Say why, in 3 to 300 characters. This number was never in stock here. It is held already. It is not held any more.

### Once, undo, change of design
Each form works once by its own key; sent again it says what it did. The undo of a hold is its release, of a release a new hold. A hold is no part of the design: a design that changes, or a button taken off, leaves it standing. If the part is closed again, holds still stop stock and can be released.

### A place marked quarantine today
Marking a place changes nothing new: its stock is not "available", and it still ships, as each company agreed. Nothing becomes a hold by itself. "Held stock" lists such places as "Marked, not held", so whoever may hold presses once for each. ADR-0069 point 4 is changed: posting is stopped by a hold, never by the status; the date and the reason stand there.

## Closed until opened
Its own word, `stockHold`, on the list "waits for a review of its own"; the two ticks wait for it as well. The trace gives no right and changes nothing, so it is there for who may read movements once a company makes the list.

## Company separation
Every row has its company, every question names it. The same item and lot number in another company is another lot. A place that companies share is held for one company only.

## Cost on 10,000 records
The trace asks the database twice for each step, not for each row. The check asks one question for each posting. To measure: a trace of 2,000 rows; a posting with 10,000 holds; "What is free" with 10,000 rows.

## Left out
- Following into another company: the row says it went there; that company's own list goes on.
- Which lot went into which piece; holding part of a lot; moving held stock to another place (release, move, hold again).
- An automation or an outside message on a hold. A hold that ends by itself on a day.
