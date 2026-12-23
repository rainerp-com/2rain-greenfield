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
