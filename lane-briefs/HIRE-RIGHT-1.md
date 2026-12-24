# HIRE-RIGHT-1: what the database run showed to be wrong today in hiring
YOUR ID: HIRE-RIGHT-1
Critical: money and bookings. These are FAULTS, found by running: read docs/execution/packets/PROOF-1-list.md on origin/packet/PROOF-1 and its tests named TODAY WRONG (merge packet/PROOF-1: tests only; turn each of these tests round when it is cured).
1. S20: a hand-over typed after the agreed end can never be recorded ("This booking changed since you opened it", each time). It must be possible, for the real time, by the same right as today's hand-over; rent by the rule's own words.
2. S10: 8 days and 12 hours cost 425.00, expected 450.00. Find the cause; if the engine is right by its declared rule and the scenario wrong, prove it and say so in one paragraph instead of changing money.
3. S16: a unit in repair today can not be booked for next week. Allowed, with a plain warning that it is in repair now; hand-over still refused while it is.
4. S18: the hire has an end of its own that can be typed past the next customer's booking and changes no booked hours. One truth: changing the end changes the booking (refused in words when somebody else has it), or the field is not offered beside a booking.
5. S43: a customer whose "On hold" box was never answered counts as on hold. An empty yes/no is not yes, in every owner's rule; look for the same fault in all conditions, and never change an answer already recorded.
6. S44, and S2 f and S2 a of REPAIR: a refused delete or Void says why and what to do ("a payment of 82.00 is applied; release it first"), never "Save unavailable" or a bare failure.
NOT yours: the lost unit (S29, S30: a trial decides), S9 and S7 (PRICE-KIND-1), S13 (FEE-28-1), S21 (DELIVER-UNIT-1), S22 to S26 (HIRE-CORRECT-1, PAUSE-RENT-1), what staff may see (the owner's).


FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/HIRE-RIGHT-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(HIRE-RIGHT-1): design, ready to read`; go on building, a reader answers on claude/review-HIRE-RIGHT-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(HIRE-RIGHT-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration the next free number without a gap only if needed; a reader from 215 on only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(HIRE-RIGHT-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## RULING on your design (8620e4909), 24 December: GO
1. `later` stands on the status, as an owner's choice, off unless chosen: agreed. The approver reads in plain words what it allows. Lost and written off are never offered it. The unit page and the booking page both show the warning before the yes, and a hold made for later does not hide that the unit is still in repair when its day comes: the hand-over refuses and says why.
2. An empty yes/no is "not yes" everywhere an OWNER'S rule reads it, also on saving: agreed. Conditions: list in the record every rule the shipped application itself has that reads a yes/no and show that none begins to refuse what passed; the form of such a rule says "not answered counts as no"; both sides of and/or and of "must not be" have a test. A record saved before stays readable and is refused only when somebody presses or saves.
3. S10 stays 425.00: agreed, with the test beside it; the scenario's expected figure is corrected in PROOF-1-list.md with the reason.
4. S20: also when the unit was held for, or handed to, another customer between: refused, naming what this person may read. The rent starts at the time typed, once.
5. S18: until "Change dates" is joined the refusal names the way out in one sentence.
Go on building; push fix(HIRE-RIGHT-1): code final when done.

## Ruling after code review round 1 (REVISE at ff70f5d7a; e0670c72b is types only)
Full text: claude/review-HIRE-RIGHT-1. The rule behind both: the dates on the record and the dates of its live booking never part, whoever presses and in whatever order.
**B1, two people at once.** The date check says it runs under the record's row lock, but the read in `prepareMutationBody` locks only for some records. When a changed field gives a booking its start or end, ALWAYS lock the record's row first and read the bookings after the lock; Hold, Hand over and Change take the same row lock before they read the dates (existing lock order, nothing taken twice in another order). Test on PostgreSQL with two connections, both ways round: Anna saves the end 9 June while Ben's Hold books 1 to 4 June; one of them is refused or reads the new date, never both through. Correct the comment. One control that drops the lock.
**B2, one person.** A booking the clock made "no show" still protects the record's dates as long as Hand over is offered on it. One question for both, in one place: "can this booking still be handed over". A no show that a person marked, and one that can no longer be handed over, protect nothing. Test: end typed as 9 June, late hand-over for 1 June, the next customer from 7 June: the date is refused in words that say to change the booking first. One control.
**Small, with it:** (1) "In repair" can be chosen for later also when it has an action into a final stage such as "written off"; say in the form which stages can not be chosen and why; a stage whose only way out is "found" stays as you have it if the owner of the app chooses it. (2) A refused delete names a record type only to a person who may read it. (3) A late hand-over of grouped units: build it if small, else a limit in the record. (4) The list of shipped yes/no rules in the record, as the ruling asked.
S29 (closing the hire of a lost unit) stays out: it belongs to the lost-unit work. Its test keeps saying TODAY WRONG.
Push `fix(HIRE-RIGHT-1): round 1, code final`; only this is read again.
