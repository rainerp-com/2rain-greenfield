# HIRE-CORRECT-1: change the dates, and correct or take back a hand-over or a return
YOUR ID: HIRE-CORRECT-1
Critical: bookings, stock, money. TODAY: (a) the operation that moves the dates of a booking exists for every role, but no page offers it; (b) the booking engine can correct a recorded hand-over or return (`correctActuals`, migration 0062) but refuses it for a unit whose stock moves (packages/canonical-model/src/document-posting.ts) and no screen offers it.
WANTED: (a) "Change dates" on the record that carries the booking: longer or shorter, checked against the next booking of that unit (named), the price shown before the yes. (b) "Correct the time": the driver typed Tuesday 9:00, it was Monday 15:00: with a reason, the rent follows, the stock's own dates follow or it is refused in words when books of that period are closed. (c) "It never happened": a hand-over that did not take place is taken back, the unit is in its old place again, no rent, the hire can be handed over later; the same for a return pressed on the wrong unit. (d) What is already on an ISSUED invoice is never changed: the difference is shown and offered as a draft credit or on the next bill, by the way late corrections are handled today.
Same press twice, two people at once, a swapped unit, a return check that was opened by the return that is now taken back, another hire that already took the unit (refuse, name it). Offer (a) first as a finished slice.

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/HIRE-CORRECT-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(HIRE-CORRECT-1): design, ready to read`; go on building, a reader answers on claude/review-HIRE-CORRECT-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(HIRE-CORRECT-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0294 only if needed; reader 205 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(HIRE-CORRECT-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## Rulings on the design read (21:25Z)
GO WITH CHANGES (line 1 of claude/review-HIRE-CORRECT-1 says REVISE only because the script knows no other word). Build every numbered change. Migration: the next free number without a gap; the join renumbers. Plus:
- JOIN ORDER on the same bookings: FEE-28-1, DELIVER-UNIT-1, PAUSE-RENT-1, PRICE-KIND-1, you, CREDIT-AHEAD-1. Slice 1 may join alone and early.
- The limit of 31 days counts, for a wrong return, from that return; for a wrong hand-over, from that hand-over. Never longer than the books allow today.
- Until CREDIT-AHEAD-1 decides whether a credit counts as billed: show the credit and the exact amount a person has to bill by hand; never bill nothing in silence.
- Bookings that share one pair of dates move together or the correction is refused, naming them.
