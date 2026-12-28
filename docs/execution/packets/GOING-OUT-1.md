# GOING-OUT-1 — Paid before it goes, out after its booked end, a date far away, a part that comes back for money

Status: CODE FINAL
CI tier: pull request
Branch `packet/GOING-OUT-1` from `packet/BATCH-283` 462244ce2. Critical: money, stock, bookings. No new right, role, account, tax rule or dependency. Numbers are provisional: migration 0394, operation readers 277, 278 and 279, shards 840 to 843.

## Where this stands
Finished. First code review (d2ac7ae66): REVISE, B1 and the rulings R1 to R4, all cured. Second read: ACCEPT at ee83dea5b; its points 1, 2 and 4 are done since (this record, a sentence for the approver, the ticks sent by their kind), 3 stands under Filed. `packet/BATCH-283` is merged at 60c93ea75; main is not merged, 283 was not on it when this ended. Parts 1 to 3 are built and tested, part 4 is a page of design with five questions for an accountant. The two choices that stay closed in the real sign-in need their own review.

## Which blocks make this, and can a company build the same thing without us?
Yes, all of it in Customize, on any record type it makes. (1) the rule of an action ("before this action", `guardMove`) has one more kind; (2) the booking role ("Add to a booking") has one more choice; (3) one more setting of forms, for a record type. No page was made and no engine knows a page. The tests use made-up types (jobs with tents, hires with pumps, permits, visits); no shipped code names them.

## What a company gets
1. **Paid before it goes.** An action asks that the bills made from the record are paid, whole or a share the company names, and, where chosen, asks again when what the record books is handed over or its stock is taken.
   - Counted: every live bill of the record's own company made from it or its lines, in its own currency. Of the money held for the record only the kinds the rule ticks count, while their payment stands. Ticked at the start are the kinds the company marked as a part of the price; none marked, none ticked. The page and the approver name what counts and what is held and does not. A credit used on a bill lowers what has to be paid; it is no payment. A draft bill, or none, is not enough.
   - The page says "Porch is not paid yet: CAD 180.00 is missing", with paid, held and open bills, and links to the bill to issue or to pay. Who may not read the bills reads no figure.
   - Asked in the transaction of the hand-over, of the slip and of a step of another button, with the bills and the held money locked: a payment taken back between the page and the yes stops it.
   - **Who may let one go:** the pattern of the credit limit fits. A second action with its own right, into a stage of its own, with a reason; the yes is to the figures that were read. No right is new. At the hand-over a stage is free of the question only while every way into it lets go by this rule and it is not the first one; anything else that leads there (an action, an engine, a customer's answer) closes it, and Customize refuses both in words, whichever comes last.
   - An exchange of what is out is asked as a hand-over is; one that is only booked is not.
2. **Out after its booked end.** Where chosen ("goes out after its booked end", on a role whose dates can be changed), the hand-over asks "Until when it is out now". The review names the old and new dates, who is in the way, what follows, and the price. One yes: end, hand-over, stock and the dates of the record, or nothing. It takes BOTH rights that exist, to hand over and to change the dates; at most 31 days late.
3. **A date far away.** Record forms, document editors, action pages and booking pages (hold, change dates, hand over, planned stop, until when) say "is 2036-12-25, 3650 days from today. That is further away than a year. Check that it is the date you mean." and go on after the yes. A company names another distance for a record type. An edit says nothing of a date that stood there.
4. **A part that comes back for money:** `docs/design-notes/EXCHANGE-PART-MONEY.md`. Nothing built. Five questions for an accountant.

## Decisions, one line each
- A company that chose nothing keeps every refusal; part 3 alone reaches it, as a warning after a year, as the brief rules.
- Extras with bills of their own do not count for the job above them; a bill that covers several records counts whole for each.
- A record form that saves at once shows the sentence first and saves with the same button; a form with a review says it there.
- The late price counts from the hand-over: 90.00 for each day that has begun until the new end, as an end moved by hand is billed.
- The rule about money and the late hand-over stay closed in the real sign-in until their own review, like the credit limit (0394 restates `staff_member_closed_part`).
- Three older click tests type dates of 2031: they now read the sentence and press again. No check of theirs was taken away.
- Found and repaired: the price of planned dates was refused once the agreed start had passed with nothing handed over; the look at who is in the way failed beyond 400 days and stopped the page.
- Review: a yes to a smaller share, or with a kind of held money the rule leaves out, does not let a record past a stricter rule.
- Review: a press again with its own key asks nothing where the booking engine has its receipt; the first answer stands.

## Test it yourself
1. Customize, Jobs, "Before an action": choose "Make ready", "Its bills are paid", tick "ask again when it goes out", and name "Let go unpaid" with the text "Why unpaid". Approve. Then add an action "Go on site" into the stage of "Let go unpaid": it is refused, and says why.
2. Bill a job at 180.00 and issue it. Press "Make ready": it says CAD 180.00 is missing and links to the bill. Pay 100.00: 80.00 is missing. Pay the rest: it goes.
3. Book a tent for it, open "Hand over" and stop at the review. In another window take the payment back. Confirm: nothing was handed over, and it says why.
4. Customize, the booking of a hire: "goes out after its booked end". Open a hire whose end was yesterday, press "Hand over": it asks until when. Enter a day somebody else has it: it names them. Enter a free day: read the price, confirm; the hire, the booking and the stock have moved.
5. Create any record with a date ten years ahead: it says so, and saves after the second press. In Customize, "Dates far away", set 90 days for that type and try 120.

## Controls (`test/evidence/GOING-OUT-1.expected-red.json`)
Seven, each run red and restored in the sandbox: `going-out-only-let-go-is-free` (new, B1), `going-out-asked-at-the-hand-over` (its text moved), both run on the last code; and from the first build, not run again since: `going-out-credit-is-no-payment`, `going-out-own-company-bills`, `going-out-figures-only-to-readers`, `going-out-late-takes-its-new-days`, `going-out-rule-closed-in-sign-in`.
Older ones: 34 name 0394 instead of 0356 and 0392, whose text it restates; five follow a line that moved (`credit-limit-through-unseen`, `hc1-dates-price-of-old-dates`, `hire-right-who-had-it`, `su-billed-unit-never-left-out`, `supplier-return-draft-unstated-untold`). None is deleted; these 39 were checked for their text, not run again. `validate`: 8,547 name live text.

## Gates
- **New, on PostgreSQL, on the last code:** `going-out-paid` 13 (B1's case, a deposit of 500.00 that is not ticked, an exchange of what is out, the same press again, two at once), `going-out-stock` 3 (a slip in a stage that "Open unpaid" leads to as well, credit, another company's bill), `going-out-late` 4, `going-out-far-dates` 2. Unit: `bills-paid-customize` 7, `declare-far-dates-customize` 3.
- **Older PostgreSQL files beside it, 46 files, all run again after the cures and green:** also the exchange (booking-edges-exchange, -exchange-return, batch-276-exchange-scrap, batch-277-kind-exchange, link-later-exchange, billing-exchange, booked-number, exchange-asks-page, -shared, unit-exchange, -books, returned-unit-exchange, owner-clicks-unit-exchange in a browser), early-out, kind-count-doors, unit-stock-custody, money-asks-deposit, linked steps, corrections of a hire, and those of the first build: booking-slot-tracked 2, booking-slot-ui-tasks 4, charge-so-far-possession 6, credit-limit 6, -again 10, -clicks 5, -together 12, date-time-field-appointment-form 1, document-stock-issue 13, exchange-asks 8, hire-corrections-dates 1, hire-dates 6, hire-right 8, -delivery 4, line-stock 14, linked-step 14, -move 14, -return 7, money-asks-hire 1, owner-clicks-hire-late 1, owner-clicks-part-for-record 1, proof-hire-stock 21, record-follows-clicks 5, rent-stops-moments 13, staff-open-kinds 1, staff-open-sets 1, ticked-rows-clicks 3.
- Typecheck of both parts, eslint and prettier on touched files, boundaries, app and demo release check, `regen-shared --check`, control `validate` (8,547): clean. Unit: every file ran after the cures. Compiler, integration, agent and architecture: 111 files, green but for the tests named below. Red on the way and cured: three lists that name every part of a rule (the ticks), the pins of what is offered, and `going-out-late`, which failed every day after 15:00 UTC because it expected the price to differ. Files the machine stopped for memory, or that ran over a time limit while it was too busy, ran again alone and are green.
- `company-rule`: both pinned releases stand byte for byte; three pins of what Customize and the assistant OFFER moved, compared line by line with the base: only the three new choices are added, and since the review the ticks of held money with their guidance.
- Database snapshot: exactly the three functions of 0394 changed. `check:schema` itself fails here, as before this packet: this sandbox sorts two overloads the other way; the committed order is kept. After the merge every entry was compared without its order: no difference.
- **Not possible in this sandbox, one by one:** `repository-hygiene` "matrix lock and legacy-process waits"; `dependency-boundaries` three "matrix ... container" tests (no Docker); `test-lock-observability` "refuses to run when it cannot record its lease" and "the wrapper refuses when it cannot record its own lease" (this sandbox is root); `check:language-coverage` stops at the missing receipt of a CI run, after it accepted the new parts.

## Not verified
- An exchange that also moves stock runs the same question in its one transaction, but no test puts this rule on one; the test exchanges a tent without stock.
- Not asked: a file of bookings that is imported, and a hand-over that a step of ANOTHER record's button does past the booked end (stays refused, as before).
- An action with a hand-over among its steps says "not paid" when it is confirmed, not yet in its review.
- A booking made before the choice of part 2 keeps the days its role had.
- Records that follow the dates (RECORD-FOLLOWS) beside a late hand-over that moves stock. A unit that is one of a kit or a set cannot go out late.
- Part 3 is not said of days asked on the confirmation page itself (expiry of lots that come in) nor in the questions of a button of an engine (step buttons), nor on the ready-made pages of the books. A save that also changes records that follow asks twice: the date, then those.
- The new rule and the late hand-over were read and posted over HTTP or through the page's renderer; only the far date was seen in a real browser (three older click tests). No CI has run.

## Filed
- A company cannot switch the year off; 36,500 days does it.
- The first prompt of the assistant has 2 bytes left of its 16,384: the next new change kind needs shorter words there first. Two sentences were shortened here; the limit was not touched.
- A record that was let go and moves on is asked again at the hand-over (the form says so). The rule cannot be changed or taken off in Customize, as every older rule of an action.
- "Let go unpaid" pressed while the bills are paid still lets the record go if the payment is taken back later, or another bill is made: letting go covers what was unpaid then. A record that stood in that stage before the rule was made goes out too; the approver reads it.
