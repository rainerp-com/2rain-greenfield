# FORM-GAPS-1: two things that compile but cannot be clicked
YOUR ID: FORM-GAPS-1
Important. (1) Rent and other time prices by calendar month compile and price correctly, but the Customize form never offers calendar month: offer it, with the same words in the form, the approver's text, the draft of the assistant and the preview; prove amounts for 31 January + 1 month, February, a leap year and a stop in the middle. (2) An action that asks for a reason is refused when another action leads to the same stage: for example "Cancel" needs a reason, "Expire" does not, both end in "Closed". Find why it is refused; if the reason is stored on the stage and not on the move, keep it on the move. A required reason must stay required on its own action, by every way to press it (page, board, list, linked step, assistant), and must never be asked on the other.

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/FORM-GAPS-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(FORM-GAPS-1): design, ready to read`; go on building, a reader answers on claude/review-FORM-GAPS-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(FORM-GAPS-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration none (stop if you need one) only if needed; reader 202 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(FORM-GAPS-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## RULING after code review round 1 (REVISE at eda05f2fc), 24 December
Read the whole review: origin/claude/review-FORM-GAPS-1.
B1. The approver reads only what is true for THIS plan. Split the sentence: when bills are cut (always), and what a month costs (only where a started month is charged whole). Part months charged by the day, a month price in a four-week window and "bill as soon as the price is reached" each get their own true sentence, or the combination is refused in words where two of them contradict each other in fact. The same in the assistant's instructions. Tests for the three cases of the review with their amounts (2,483.87; 1,200.00; the early rule) and one control.
Same round: a reason of invisible characters only is no reason; the form says that a reason can be emptied later when the stage reached is not locked. The record names the real head and says the required reason is new engine code.
Push fix(FORM-GAPS-1): round 1, code final.

## Round 2: ACCEPTED at c967b408d (01:20Z). Left, then you are done
1. `combinationWords` (pricing-window-words.ts): under a ladder with a pro rata shortest price the approver reads "month charged whole". Day 100.00, month 1,000.00, 1 January to 3 February 12:00 bills 1,250.00 and reads as 2,000.00. Under a ladder list only the shortest price; one unit test with these amounts.
2. The record: new head, the text per plan, all 10 controls with real results (`fg-reason-required` and `fg-reason-blank` again, their text changed), and that the required reason is new engine code. Run given-text, owner-clicks-calendar-month and rate-card.
Push `docs(FORM-GAPS-1): record BUILT`.
