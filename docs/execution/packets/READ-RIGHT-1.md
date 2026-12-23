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
- One existing test changed its premise, not its outcome: `published-stock-access` pinned that the posting engine takes the record query that sorts first. It now pins the record's own. The refusal it protects is untouched and its control is red again.
- Edits in files other topics own, all small: `charge-so-far.ts`, `document-stock-dependencies.ts`, ledger and fill picks, `shared-names-page.ts`.

## Controls (`test/evidence/READ-RIGHT-1.expected-red.json`), each run red and restored here, 5/5
- `read-right-approver-sees`, `read-right-direct-approval`: the first query taken again → R1, R2 on PostgreSQL.
- `read-right-named-approver`: the same → the role is accepted at compile.
- `read-right-never-guessed`: the first query where there is no answer → unit.
- `read-right-ledger-read`: the first fitting query → the ledger asks the bookings right.
- Older ones, same mutants, following their moved text, run too: `form-only-readable-types` (APPROVAL-FORM-2), `rc2-invoice-permission` (RUNNING-CHARGE-2). `staff-access-host-get` run again, unchanged.

## Gates
Node 22.22.2, sandbox PostgreSQL 16 through `fake-docker.sh`.
- typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (5566 entries): clean.
- PostgreSQL: `approver-reads` 3/3 (new), `approved-linked-step` 8/8, `named-approver` 6/6, `by-name-narrows-holders` 1/1, `purchase-approvals` 1/1, `linked-move-approval` 7/7, `x30-approval-block` 30/30, `approval-composes` 11/11, `shared-names` 9/9, `staff-approval-draft` 1/1, `guard-move` 7/7, `ledger-cost-objects` 8/8, `ledger-dimensions` 13/13, `line-fill` 1/1, `charge-so-far` 8/8, `ready-to-bill` 10/10, `workflow-record-created-approval` 1/1, `stock-books-receive` 23/23, `stock-issue-cost-object` 10/10, `dispatch-window` 16/16, `staff-assistant-record` 1/1, `linked-step` 14/14.
- Unit, compiler and agent files: all pass (new file 10/10); web contracts 92/92. The compile-time and budget tests failed beside the other runs and passed alone, 5/5 and 7/7.
- Architecture: 6 tests fail, the same six as on the untouched base (a real `docker ps`, and a lease that cannot be recorded).

## Not verified
- No click in a browser. The page is rendered and the decision sent through the same gateway.
- The assistant's changed identity check has no test of its own for a booked type; its suites pass.
- Claim 5 was not played through two releases on PostgreSQL; the request was seen to stay PENDING after a refused approval.
- Not joined with later work. A trial merge conflicts with BATCH-259 in `ci.yml`, `app-server.ts`, `surface-runtime.ts`, `package.json`, `render.ts` and `reachability-producers.ts`. In `surface-runtime.ts` keep `pinnedRecordReadQuery` in the bill press.

## Test it yourself
1. In Customize: a record type Visit with stages, a unit booked on it, lines, and a calendar with a row for each unit. Let edits of its lines wait for an approval while it is Out. Publish.
2. Give a colleague a role with “Approve line changes” and the right to see bookings, not the right to view a Visit.
3. Take a Visit out and change a quantity on a line. As the colleague open Record approvals: the new quantity is not shown, there is no Approve, and the page says who can change that.
4. Open “Approval of a move” in Customize: it names the role and the permission to add.
5. Add the permission, publish, give the role again. The colleague now sees the quantity and can approve.
6. With PostgreSQL: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/approver-reads.test.ts` (about 2 minutes).
