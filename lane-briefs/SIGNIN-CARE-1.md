# SIGNIN-CARE-1: clean-ups without a press, and the journal that must reverse on its date
YOUR ID: SIGNIN-CARE-1. Critical (permissions): full review. Branch packet/SIGNIN-CARE-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6.
Read first, in this folder: FIX-252.md (working rules, PostgreSQL here, owner's decisions) and SIGNIN-BUILD-1.md (the design: your slice is W1; section 2 the switch, section 3 the refusals, section 7 the tests).
THE OWNER'S LIMIT, word for word: "Build meanwhile; switch nothing on until I say yes." So after your merge a signed-in company can do exactly what it can do today: the table is empty, every setting is off when absent, no migration, starter or release opens anything, no right is given or widened. Prove it with a test and a control. If a slice cannot be built that way, push `docs(SIGNIN-CARE-1): STOP, a question`.
JOB. The three pieces of housekeeping in the staff worker, each named in STAFF_WORKER_HOUSEKEEPING, default none, each caught alone so that one failure never stops go-live or another. FIRST prove or disprove on PostgreSQL what the design inferred: a signed-in company posts a journal with "reverse on" a later date; the date passes; nothing reverses it; the month cannot be closed (`ledger.closeReversalDue`). If true, besides the automatic way (off until the owner says yes) build the way by hand that needs no new right: the refusal names the journal, and a person who may post it opens it, reads the exact mirror and confirms it, once. That part works at once in the real sign-in, because a person says yes. The first pass over old reservations prints the count and stops.

WHERE THE DESIGN SAYS [I] it was read, not run: prove it first on PostgreSQL; if it is wrong, say so in the record and build what is right.
FILES: main (staff-main.ts), pilot and app are shared with the other sign-in lanes: one small block each, no reshuffling; COMPANY-RULES-1 edits customization-service.ts too. Numbers: migration 0283; no reader unless needed (next free 205, tell it in the record).
No real model call, no key, no network, no secret in a log. Never name another product of the owner in this repository.
Red first; a control for each claim about who may do what, once, and nothing-changes-while-off; the older staff-* and owner-clicks-* tests of section 7 stay green. Push early and often; the code alone as `fix(SIGNIN-CARE-1): code final`; then gates, controls, record (at most 80 lines). No PR, never main, never force.

## Ruling after code review round 1 (REVISE at 809413fc8, 21:35Z)
Full text: claude/review-SIGNIN-CARE-1. Fix both blockers, then push `fix(SIGNIN-CARE-1): round 1 done`:
1. The control of "one company's worker never touches another": name or reorder the assertion, close the worker in a `finally`, run it, see it red for its declared reason.
2. A reversal that could not be posted is SAID to people: on the journal and in the inbox of those who may post it: tried when, why not, what to do; and it stays there until it is posted or done by hand. The approval card says "reversing automatically on ..." only while the setting is on; otherwise "reverse it by hand on ...".
In the same round, small:
- The setting names the ruling that opened it (date and answers 8, 9); without a ruling the worker refuses to start that job; the operations page shows which jobs are open and under which ruling.
- Before reversals are opened: a read-only command prints how many are overdue and their total, and the page shows the same, so nobody posts a pile unseen.
- The operations page says "no-show" where the booking becomes a no-show. The ledger's page says for a reversal who confirmed it, or "by the system, approved by ...".
- Controls for the right to post and for the digest check of the final press.
Keep migration 0272; the join renumbers. Take the schema snapshot again.
