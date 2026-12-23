# MANY-MAKERS-1: more than one button from one kind of record to another, and one press for all linked records
YOUR ID: MANY-MAKERS-1
Critical: money when the target is a bill. TWO GAPS. (a) Only one button can lead from one record type to the same other type (packages/customization/src/apply/document-generation.ts, "already has a button that creates a"). So a job that already bills its hours cannot also put a second table of costs on the bill. (b) One press makes one record per LINE, never one per LINKED record: "make a job for every phase of this project" needs a press per phase.
WANTED (a): a second button with its own name, its own lines table and its own "already used" record, so that nothing is put on two bills: 3 hours at 90.00 by the first, two costs of 40.00 and 15.50 by the second, onto the same draft bill or another, each source line once, whatever the order of presses. Read BILLED-CHARGE-1, LINE-HOST-1 and packet QUANTITY-1: use the one existing record of what was used, never a second one. (b): one press on the parent makes one record for each linked record in a named stage that has none yet; the review lists them by name; all or none; at most 50, refused in words above it; pressing again makes only the missing ones; a linked record the person may not read is said ("1 more you may not see"), never skipped in silence.
Do (a) first and push it as its own finished slice.

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/MANY-MAKERS-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(MANY-MAKERS-1): design, ready to read`; go on building, a reader answers on claude/review-MANY-MAKERS-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(MANY-MAKERS-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0292 only if needed; reader 199 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(MANY-MAKERS-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## Rulings on the design read (21:15Z)
Migration numbers: take the next free number after the ones on your base, without a gap; the join renumbers. The design read is on claude/review-MANY-MAKERS-1 (line 1 says REVISE only because the script knows no other word: it is GO). Every numbered change there is to be built, plus:
- You join BEFORE EVERY-LINKED-1: keep `docgen-bill.ts` changes small and push your code final early.
- Change 3 is wrong money that is possible TODAY: refuse it in the database for every new bill, whatever change made the buttons, in words that name the other bill; old bills stay as they are, and one read lists the ones that already stand twice.

## Ruling after code review round 1 (ACCEPT at b6f8fcf4b, 22:00Z)
Accepted. Full text: claude/review-MANY-MAKERS-1. In this same round, before the record; only the changed lines are read again:
1. The two controls that can not go red (`mm-stage-left-meanwhile`, `mm-other-company-made`): mutate what really protects, expect a real sentence, not "x"; add the test for a job made by hand in between; add controls for restore, the same press sent again, and all or none.
2. A button that copied no lines, rolled back and declared again WITH lines, must not raise a second record from a source: refuse as today. Test.
3. A line that already stands on two drafts from before the upgrade: Issue refuses the second one, in words that name the first. If that takes more than a few lines, say so in the record and have the read `open_item_billed_twice` name such drafts too.
4. Over 500 linked records: refuse in words, never leave some out in silence.
5. The read of every line ever billed: look only at the lines of this press (by their ids, with an index), and put the figure with 50,000 billed lines in the record.
Then gates, controls red, record; push `docs(MANY-MAKERS-1): record BUILT`. EVERY-LINKED-1 builds on you.
