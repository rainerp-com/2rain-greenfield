# OUTSIDE-1-A1 — "Asked only when ...", on any step of any record

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-A1` from main f8fca1f721. Design: `OUTSIDE-1-SITE.md`, sections 9, 16 (row A1) and 17.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? The rule on an action (`guardMove`), widened by one member, `askedWhen`; yes, on every record type with actions, by the form or by the assistant. No new kind of change, page or button; nothing names a type.

## Before code
- **Reused:** the one language of conditions (`condition.ts`), its form rows (`condition-draft.ts`, `customize-condition.ts`), and of APPROVAL-STEPS-1 the list of what a record can be asked by and the reader from the database. Both move into files of their own that approvals and this read alike (`record-known.ts`, `record-known-read.ts`); there is no second reader. Approvals keep their bytes and answers.
- **New:** `askedWhen` beside every requirement of `guardMove`, stored on the move's condition or on the guard rule; one more node of the language, "a line of ... where ...", for steps only; `asked-when.ts`; the limit of things on a step 4 → 12.
- **Meaning:** what plainly does not hold leaves the thing out; what cannot be told is asked. Judged after the action wrote its values, under the record's lock, and once more at the end of the action when it was left out.
- **Files:** `cm/condition.ts`, `record-known.ts`, `asked-when.ts`, `move-condition.ts`, `formula-validation-schema.ts`; `cu/guard-move.ts`, `ai-draft*.ts`, `render.ts`; `pp/record-known-read.ts`, `asked-when-read.ts`, `module-runtime-interpreter.ts`, `going-out.ts`; `web/customize-screen.ts`.
- **Closed** in the real sign-in by the word `askedWhen` of `guardMove` in `STAFF_PARTS_CLOSED` (as `whenThen` is). No migration, login, right or table.
- **Not built:** what a step still needs, on the page (A2); valid papers (A3); the same line condition on approvals and lists.
