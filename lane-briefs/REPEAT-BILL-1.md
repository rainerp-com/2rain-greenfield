# REPEAT-BILL-1: invoices that repeat, prepared for a person
YOUR ID: REPEAT-BILL-1
Critical: money. Look first: packages/canonical-model/src/calendar-recurrence.ts (its comment names "recurring drafts (RECUR-1)"), billing plans with `ahead` and `arrears`, the 28-day engine, READY-TO-SEND / BILL-RUN-A in docs and designs, and the shared worker.
WANTED: (1) a service or a rent with a fixed amount every month, every 28 days or every quarter (for example 250.00 on the 1st from January to June) prepares its next draft invoice on its day; a rent whose 28-day price is reached prepares its draft that day. (2) One list "Ready to check": every draft prepared, for whom, for which period, how much, and why now; a person opens, issues, or ticks several and issues them in one review with the total per currency. Nothing is issued or sent without that yes.
MUST HOLD: a period is prepared once, also with two workers, after a restart, after days when nothing ran (each missed period its own draft, oldest first), and when somebody billed it by hand; price or end changed between two drafts; a stopped agreement; the company's own time zone; the draft shows it was prepared by the system and for which rule; the preparing step runs with the standing of the person who set the rule up, no wider, and stops with words when that person has left or lost the right. In the real sign-in scheduled work stays OFF (the owner has not said yes): build and prove it in the demo composition, and refuse in the signed-in one as today.

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/REPEAT-BILL-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(REPEAT-BILL-1): design, ready to read`; go on building, a reader answers on claude/review-REPEAT-BILL-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(REPEAT-BILL-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0290 only if needed; reader 204 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(REPEAT-BILL-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## Rulings on the design read (21:10Z)
Migration numbers: take the next free number after the ones on your base, without a gap; the join renumbers. The design read is on claude/review-REPEAT-BILL-1: GO, with every numbered change there to be built, plus:
- An invoice at the START of its period stays refused by the books as today: say it on the page in plain words and offer the next possible day. No change to the books.
- A changed price or quantity counts from the first period not yet invoiced; months already invoiced never change. A changed price LIST reaches a running agreement only when a person says so on that record.
- Nothing prepares by itself in the real sign-in: a person presses "Prepare what is due". The scheduled run is built, tested, and stays off.

## RULING after code review round 1 (REVISE at 72e3e6600), 24 December
Read the whole review: origin/claude/review-REPEAT-BILL-1.
B1. A changed quantity counts from the first period not yet invoiced; invoiced months never change and are never billed again, by the scheduled run, by "Prepare what is due" AND by Generate charges on the record. Example that must pass: 2 units at 250.00 a month, January and February invoiced, then 3 units: 500, 500, 750, 750, 750, 750. Also: a lower quantity, a change and back again, a change while a draft of the next period lies there (the draft is remade or refused in words, never silently old), a voided February (billed again once, at the quantity that was true for it if it is recorded, else say so on the line), and a record that had a changed quantity goes on being prepared by itself. Keep what each invoiced period was billed at as recorded; do not work it out again from today's quantity. The same must hold for a one-off hire that is billed along the way: if the shared engine does this for every repeated time price, cure it there and prove that recorded designs without a changed quantity bill to the cent as before.
If the engine cannot do this inside this packet: push STOP(REPEAT-BILL-1) with the reason, and meanwhile make BOTH ways refuse in words; never leave a page that tells a person to press what bills old months twice.
T1. A test that issues two invoices with one yes, one of them refused: the other result is as ruled and said to the person.
T2. "Never twice" gets its own controls: one for the lock, one for the request key.
Then the eight small notes (sentences that are not quite true), gates, controls red and restored, digests, and the record with real results. Take the next free migration number at your head; the join renumbers. FEE-28-1 is accepted: read its billing changes, do not merge it.
Push fix(REPEAT-BILL-1): round 1, code final.

## RULING after code review round 2 (REVISE at 09a8d28f2), 24 December
Read the review again: origin/claude/review-REPEAT-BILL-1. B1, T1 and T2 are closed.
M1. DECIDED: (b). Units ADDED to a hire count from THEIR OWN first day, in the cheapest combination too: 100 a day, 400 a week, 1,000 for 28 days, one unit invoiced for three weeks, then 3 units: week 4 bills 800.00 for the two new units and 0.00 for the first one, and the line says which units and since when. Units taken away: the ones that stay keep their count; nothing already billed is given back by itself, the page says so. The day of the change is the one a person states or, without one, the first day not yet invoiced; it is recorded.
If this is more than a day's work or touches the kernel: do NOT build it here. Then every way (the run, "Prepare what is due" AND Generate charges) stops in words for exactly this case, a changed quantity under a price that combines days, weeks and 28 days, and names the way that works today: a hire of its own for the added units. Never 0.00 without a word, never too much. Say in the record which of the two you did. A plain price per month, 28 days or quarter stays as it is now.
R1. The record is brought to this commit: 19 or more controls, gates, digests, no "the run stops in words" where it no longer does.
N7: a record moved to an unbilled stage is named. The three small new notes as far as they are words.
One control for M1. Push fix(REPEAT-BILL-1): round 2, code final.

## Round 3: ACCEPTED at 98b2b60a8 (01:22Z). Left, then you are done
1. The record: which way was built for added units (it stops in words), 21 controls with real results, gates, digests, limits.
2. Try 2, 2, then 3 units on a single "per 4 weeks" price at a 28-day border. The ruling wants it billed. If it is refused there although the first two weeks are settled, cure it when the cure is a few lines, with a test; if not, write it as a limit with the sentence a person reads. Say which in your last commit.
Push `docs(REPEAT-BILL-1): record BUILT`.
