# JOB-GAPS-276 — small gaps of a job: a kit brings its prices, an action asks for a line, for a photo and for a price

Status: BUILDING
CI tier: pending full
Lane 2026-12-26, `packet/JOB-GAPS-276` from `packet/BATCH-274` 610cd3762. PROOF-3 rows (1), (2), (9). No migration, permission, role, account, tax rule or dependency. Two reader rungs, 240 and 241 (provisional). No question for the owner.

## What exists already and is reused
- (1) “Fill lines from a linked record” (`declareLineFill`, `lineFills`): its form, preview, confirmation, digest and one writer stay. Every amount already names its currency (`reportSource.amounts`: fixed, on the line, or on the line's record). What a role does not see is asked by `fieldsHiddenFromRoles`.
- (2) The conditions of a move (`conditions`, `RECORD_FACTS`), checked by the single state writer under the record's lock, so on every route: page, list, board, linked step, assistant.
- (9) The guard rule with “required” (X3) already takes a files field and a number on an action; the service writes and checks it today. Only the form and the assistant's list lack them.

## What is new
- (1) A fill may name amounts (`lineFills[].amounts`, from and to; the patch keeps its `map`). At the press each amount's currency is read on both sides. The same: copied to the cent, never multiplied. Another, or none on one side: left empty, and the review and the result say which currency met which. Whoever may not see the amount on either side brings the parts without it, and reads only that. Rung 241.
  Refused in words when drafted: an amount into a plain number or the other way round, one with fewer decimals, one that must always be filled in, one that is worked out or has a starting value of its own.
  An amount named only by a fill may be hidden from a role (it was refused: “lines filled from a list”).
- (2) `hasLine`: the action waits until a named list of the record has at least one line that is not archived; refuse or warn. Rung 240.
- (9) `fieldGiven`: the action needs a files field, or an optional number or amount (“without a price”). It writes the guard rule that exists; no rung. Refuses only, never warns.

## Doors and functions that change
- `line-fill-schema.ts`, `line-fill.ts` (binder, rung), `customization/line-fill.ts` and `apply/line-fill.ts` (offers, sentences), `readLineFillPreview` (`module-runtime-interpreter.ts`), `#lineFillRequest` (`semantic-operation-gateway.ts`), the review and result page (`surface-runtime.ts`), the assistant's review (`session.ts`), `role-reads.ts` (where a hidden field may stand).
- `move-condition.ts`, `record-fact.ts`, `record-facts.ts`, `record-fact-draft.ts`, `guard-move.ts`, `record-fact-forms.ts`, `customize-screen.ts`, `ai-draft*.ts`.

## Trades
Repair (a kit of parts with prices into a job; an extra without a task or a price is not sent for a yes), hire (accessories into a contract; a check needs a photo), building (a ready-made section into a job).
