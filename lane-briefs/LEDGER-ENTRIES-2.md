# LEDGER-ENTRIES-2: one press that takes back a press with two entries
YOUR ID: LEDGER-ENTRIES-2. Critical (the posting kernel): full code review. Small: only this.
BASE: origin/packet/LEDGER-ENTRIES-1 (accepted at 658869c28; it still gets small fixes: merge it before each push). Read its record, its design, ADR-0093 (R4) and docs/architecture/posting-kernel-guarantees.md first.
TODAY: one press can write a stock exit at cost and an issued invoice, two entries, both or neither. It can not be taken back in one press: the kernel refuses every mirror in a planned transaction, and without a plan the old guard refuses the second.
WANTED: a plan may name mirrors: the void of an issued invoice, and the put-back of a stock exit, in ONE transaction, one company, both or neither. Own numbers: a unit left at 9,400.00 and an invoice of 11,300.00 was issued; one press later the invoice is void with its number used, the unit is back at 9,400.00, two opposite entries are dated the day of the undo, and each entry is mirrored exactly once.
RULES: a mirror is planned with its original's id and its locks (the original, the invoice, its source records, item, unit, period, number series, in the order of ADR-0093 and ADR-0094 point 9) before the counter; a plan with a mirror mirrors only what it names; a second press, two people at once, a payment or credit in between, a closed period: refused in the words the two single undos have today, nothing half done. Everybody without a plan keeps today's guard unchanged. The two existing single undos behave byte for byte as before.
Two entries that are BOTH mirrors is what is asked; mirror and new entry mixed stays refused unless it falls out for free, and then it is said and tested.
No screen, no Customize choice, no new right, account or tax. What calls it comes later (a trial with two solutions), so give one clear door, the same style as the plan's, and describe it in the header in ten lines, including what a caller must lock first.
Tests on PostgreSQL: the example above with every figure; the refusals; two undos racing; undo racing a payment, a credit, an issue and a transfer; an old release beside it. A control for each lock class and each refusal.

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/LEDGER-ENTRIES-2 from the newest origin/packet/LEDGER-ENTRIES-1. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(LEDGER-ENTRIES-2): design, ready to read`; go on building, a reader answers on claude/review-LEDGER-ENTRIES-2. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(LEDGER-ENTRIES-2): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0273 (renumbered at the join if taken) only if needed; reader 208 only if you need one only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(LEDGER-ENTRIES-2): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## Rulings on the design read (21:30Z)
Design read: GO WITH CHANGES (line 1 of claude/review-LEDGER-ENTRIES-2 says REVISE only because the script knows no other word). Build all five changes and the header's additions. Precisely:
- Change 1: two POSTED mirrors or nothing. If the put-back would be held (inactive account, closed period), the whole press is refused before anything is written, in words that name the reason and what to do. A held put-back stays possible only for the single undo, as today.
- Change 2: one day for both, the day of the undo, compared at commit.
- 0273 replaces only the check function; `ledger_write_entry` is not restated.
- The journey test shows that the void runs inside a caller's transaction: write it FIRST; if it can not, push `docs(LEDGER-ENTRIES-2): STOP, a question` with the reason.
- The header says that a list of steps does not reach this door by itself (whoever needs that widens the steps, never the kernel).
