# PAIRS-FIX-1: parts that refuse to work together
YOUR ID: PAIRS-FIX-1
Important; Critical where a step moves money or stock. Read PAIRS-1.md and PAIRS-1-list.md on origin/packet/PAIRS-1 and merge that branch: its tests are your red. The order in which an owner adds two parts must not matter.
Build, in this order, each its own commit, and regenerate the list each time: 1 (lines take stock first, stages afterwards), 4 (approval of edits first, a button or price afterwards), 5 (an approval on an order that already takes stock: lead the person to the one question that is missing), 6 (Bill lines that choose their account), 3 (deliveries counted per line beside bookings, prices, billing, clock and work log), 9 and 10 to 12 where small. Then the unclear sentences: every refusal names the two parts and what to do; the four causes make 231 of 290.
Not 2 (tax is the owner's; only the clear sentence) and not 7 (customer links are the owner's; only the clear sentence). No refusal that protects money, stock or a right is weakened: where the reason is real, the sentence is the cure.
Aim: orders refused without a clear sentence from 290 to 0; orders refused although the other way round works from 101 to 0 or a named reason. Put both figures in the record.


FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/PAIRS-FIX-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(PAIRS-FIX-1): design, ready to read`; go on building, a reader answers on claude/review-PAIRS-FIX-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(PAIRS-FIX-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration the next free number without a gap only if needed; a reader from 215 on only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(PAIRS-FIX-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## RULING on your design (0763cad14), 24 December: GO
1. The named list in 3, on the ORDER side only, is the right line. A capability nobody named stays refused, with a test that adds an invented one.
2. Failing closed is enough for an older runtime; say it in the record and in the approver's text of that change only if it matters to them. No rung.
3. For 1: a stage that means the end (closed, called off) does not silently allow Take: do what the other order does today, byte for byte, and if that allows Take in such a stage, name it in the record as an open point instead of changing it here.
4. For 5: the two members go in one change set, both or neither, and the approver reads both.
5. Sentences: none names a record type, field or figure the reader may not see.
Go on building; push fix(PAIRS-FIX-1): code final when done.

## Code review: ACCEPTED at 54990fdf5 (01:32Z). Left, then you are done
1. MUST: `test/evidence/APPROVAL-FORM-2.expected-red.json:8` and `:26` change `staff_reviewable_without_storage` in 0235, which your migration replaces: point both `file` entries at your migration, run both red, and see test/architecture/expected-red-live-target.test.ts green.
2. Small, with it: `refused-words.ts:118-126` and `:161` name the right cause for a customer decision and a customer link; `move-approval-draft.ts:358` refuses stock answers when the question was not open; `staff-approval-draft.ts:97` fills in a saved approval-with-stock set again.
3. The record: the 290 and 101 before and after, release digests, the older runtime, Take in an end stage as an open point, and why there is a migration although the design said none.
Push `fix(PAIRS-FIX-1): review points, code final`, then `docs(PAIRS-FIX-1): record BUILT`. Only point 2 is looked at again.
