# AI-WARNS-1: a warning that a company wrote for a person is read by a person, whoever presses

Status: BUILT
CI tier: pull request
Branch `packet/AI-WARNS-1` from `packet/BATCH-294` at e57bcda86d. Critical: money. Cure of the one must and two shoulds of `reviews/BATCH-294-join.md`. **RULE ZERO. Which blocks make this, and can a company build the same without us?** The rule on an action (`guardMove`) and the reviews that are there; yes, on its own types: the proofs stand on "Reed fee", made up. No page, block, table, right or migration.

## What it does
- A review has a field `warnings` beside its text. `withWarnings` alone writes both; `readByAPerson` alone decides whether a person has to say yes (`packages/runtime/src/review-warnings.ts`). "Refuse" is as it was. Without such a condition nothing more is asked of the database.
- `test/unit/ai-warns.test.ts` walks every kind of condition, every engine that writes a review and every file that reads one: a new one is red until it is named there. `field-changed.test.ts` walks the postings of its design that warn: one that warns only in its text is red.

## Every way to run an action, and what a warning does there
| Way | Now |
|---|---|
| Assistant: a plan, with or without limits, also by the setting of an AI employee | waits, the words on the card and among its reasons (**was the fault**) |
| Job over many records, begun by the AI or by a person | the record is left out with the words and is in no sum; one warned of later stops at its own turn; the others go on (**was the fault**) |
| Match by the AI itself (`matchItself`, called by nothing) | nothing is booked, the line waits with the words (**did not stop**) |
| Match by a person | the form says the words: the press is tried and taken back, only where the payment has a condition (**was silent**) |
| Write-off | the form says them (**was silent**); one that came since ends the press, as in a match |
| Yes to what a workflow prepared | the words come first, and the yes is bound to them (**was silent**) |
| A workflow by itself | it only makes records, no Issue and no move |
| The clock (standing authority) | no yes can be signed for it, so no Issue and no confirmed move |
| Rows of a file followed by a step | read before the one yes; a move says them now too, and a warning that came since stops the row. Jobs of files have no such step |
| Ticked rows, paying ticked bills, Issue on its page, lists of steps | a person reads the text, as before |
| A press of two halves | its review carries the warnings of both |

## Decided
- `warnings` holds what the company wrote. What an engine tells by itself (a credit not used yet, goods counted later, a deposit beside the price) stays in the text: it asks nobody, as before.
- The boxes of an ask for several carry their description and "wrong" for a screen reader (`step-button.ts`).
- In `bank-match-papers.test.ts` the forced fault is now set after the review, because the review tries the press there.

## To know
- A single Issue pressed by a person does not tell a change made between the review and the yes (filed by PAY-FILE-1, not changed). The kept plan of the assistant reads its review again and stops; one without a keeper goes by what was read when it was made.
- `unchangedFor` is still closed in the real sign-in; nothing is opened here.
## Checked here (sandbox PostgreSQL 16, Node 22.22.2; no run on GitHub)
- **Controls**, `test/evidence/AI-WARNS-1.expected-red.json`, eight, each run red and restored: field-beside-the-text, plan-waits, job-leaves-out, job-at-its-turn, match-by-itself, match-form, write-off-form, workflow-yes. The tests were written after the cure, so these controls are where they were seen red.
- **Files:** `field-changed`, `bank-match-papers`, `books-gaps-write-off`, `workflow-proposals` and `ai-warns` with the new tests; 24 more on PostgreSQL (jobs, assistant, bank, workflows, files, write-off, ticked rows) and six agent and unit files: green.
- Both type checks, eslint, prettier, `check-expected-red.sh` (9,158), `regen-shared --check`; `check-records.sh`: green. Preflight: every step green (its type fault in the new unit test is cured, and that check ran again), but `lock-observability`: it spun for 16 minutes in this sandbox and was stopped, so it is not proven here; it reads scripts that were not touched.
- **Not tested by a test of its own:** the new words of the move step for rows of a file, and the binding of its yes (the files of rows ran green). Whether an Issue that also uses a credit says its warnings is not tried on a design; it is the same code. One matrix-lock test is red here: it needs real Docker, as PAY-FILE-1 found.
