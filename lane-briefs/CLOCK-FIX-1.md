# CLOCK-FIX-1: correct clocked time, and where a clock may start
YOUR ID: CLOCK-FIX-1
Critical: money (hours are billed and costed). Read docs/design-notes/TIME-CLOCK.md: the correction is designed there; nothing is built.
SLICE 1: a person with the right that exists for it corrects, adds or removes a time entry, with a reason; the old entry stays readable; job cost, hours and the bill follow. Own numbers: 2:00 at 64.00 becomes 1:30: 96.00 instead of 128.00; on a DRAFT bill the draft says it is out of date and is made again; on an ISSUED invoice nothing changes and the difference is offered as a draft credit or on the next bill, once. If the only right that fits does not exist: STOP and ask, do not invent one.
SLICE 2: the owner says at which stages a clock may start; not on a closed or cancelled job; clocking OUT is always possible.
SLICE 3: a day clock beside the job clock: one person, one day, both; the day never counts as a job's hours, and the page shows the time of the day that is on no job.

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/CLOCK-FIX-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(CLOCK-FIX-1): design, ready to read`; go on building, a reader answers on claude/review-CLOCK-FIX-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(CLOCK-FIX-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0298 only if needed; reader 209 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(CLOCK-FIX-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.
