# READ-RIGHT-1 — whoever approves must be able to read what they approve

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Lane 2026-12-23, `packet/READ-RIGHT-1` from `origin/packet/ONE-DOOR-1` `d391197d1`. Tier: Critical by subject (rights to read, approvals). No migration, permission, grant, change kind, dependency or reader rung (182 not used: an older runtime reads these releases as before). PostgreSQL shard 237 shared (provisional).

## Start (what exists, what is missing, the slice)
- `record-read-state.ts` asked an approver's read of the action's own read-back, else of the FIRST single-record query of the type. A calendar of booked units gives a type a second one, `<type>_booking_detail`, which asks the bookings right and stands first in the compiled catalog.
- An approval of changes of LINES always took that fallback. Reproduced red on PostgreSQL: a person with the bookings right and no right to read the visit had their direct approval accepted and applied; a person with the read and without the bookings right was refused.
- `move-approvals.ts` had the same `gets[0]`: such a role was accepted as the named approver.
- **Slice:** one function names the query that reads a type; every place that asks "may this person read this record" uses it.

## Claims
1. `recordReadQuery` (`canonical-model/src/record-read-query.ts`) names the query the type's create reads back. It works on the authored design and on the compiled catalog. `pinnedRecordReadQuery` is the same for a request.
2. Record approvals, the linked step of an approved action and workflow steps ask only that query. The bookings right alone shows no proposed value and approves nothing, on the page or by a direct request.
3. A named approver whose role may not read the record is refused when the design is saved. The bookings right is no longer demanded of them.
4. No answer is said as such: "nothing reads a record of this type, so nobody can approve", and never "try again".
5. An approver who lost sight reads on the page that they may not read the record, that the owner can add the right to their role, and that the request waits. They can still decline.
6. "Approval of a move" in Customize names each live role that may approve but not read, and the permission to add.

## Every place found that picked a query
Changed to the one function:
- Approvals: `record-read-state.ts`, `approval-linked-step.ts` (its own copy removed), `workflow-approvals.ts`, compiler `move-approvals.ts` (both copies).
- Assistant: `operations-agent/session.ts` `#hasExactIdentity` (took the first).
- Pages: the bill press on a list, `surface-runtime.ts` (first plain one); `shared-names-page.ts` (first plain one).
- Charge so far: `charge-so-far.ts` took ANY get or list of an invoice type as leave to show amounts.
- Interpreter: the record's own title in a guard's refusal (first one).
- Customize: `move-approval-draft.ts` asked for ALL single-record queries, so the bookings right too; now the read alone.
- Compiler picks of the read an engine asks: `ledger-cost-object.ts`, `ledger-dimension.ts`, `line-fill.ts`, `formula-validation-path.ts`, `document-stock-dependencies.ts` (two). They took the first that fitted; now the type's own read among those that fit, else the refusal they already had.

Left, and why:
- Spelled `<type>_get`: `press-notes.ts`, `document-send-operations.ts`, `line-stock-step-words.ts`, `record-invoiced-read.ts`, `line-stock-draft.ts`, `line-stock-position-read.ts`, `staff-charge-sources.ts`, `booked-stock-read.ts`, `surface-composition.ts:933`, `document-generation.ts`, `render.ts`, and `apply/*`. A unit test holds that this ID is the function's answer for every type of the application and of the Visit design.
- Refuse when a type has more than one plain query (or more than one right), so never a guess, but too strict on a type with a calendar: `record-labels.ts`, `reservation-line-read.ts`, `reservation-line-figures.ts`, `ledger-report-read-model.ts`, `published-stock-access.ts`. Follow-up.
- Interpreter `#authorizeLinkTargetRead` demands every plain query of the target: also too strict (the bookings right to link to a visit). Loosening it would let more people link, so it is the orchestrator's choice.
- `release-verification-service.ts:3832` reads its own sentinel, not a person's right. Exports and prints use the page's own query.
- By permission or by read model, so not by position: booking, clocked time, work log, quote and stock position queries.

## Decisions
- A type without a create (the platform's own movements, balances, period lock) is read by its plain query when it has exactly one. With two or more there is no answer.
- Two creates that read back different queries: no answer.
- Compiled bytes change only for a type with a calendar that is also a cost object, dimension, fill source, rule target or stock record, at its next publication. Every other design keeps its bytes.
- The Customize sentence stands on the form, not in the release text an approver is bound to, so that waiting reviews keep their text.
