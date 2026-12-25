# READ-RIGHT-1 — whoever approves must be able to read what they approve

Status: BUILT (joined by batch 261; that run and what followed it: BATCH-261.md)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51420974503
Lane 2026-12-23, `packet/READ-RIGHT-1` from `origin/packet/ONE-DOOR-1` `d391197d1`; `packet/BATCH-260` `84079231a` merged. Critical by subject (rights to read, approvals). No migration, permission, grant, change kind, dependency or reader rung (182 not used: no compiled byte changes). Shard numbers provisional.

## Start (what exists, what is missing, the slice)
- `record-read-state.ts` asked an approver's read of the action's own read-back, else of the FIRST single-record query of the type. A calendar of booked units gives a type a second one, `<type>_booking_detail`, which asks the bookings right and stands first in the compiled catalog.
- An approval of changes of LINES always took that fallback. Reproduced red on PostgreSQL: a person with the bookings right and no right to read the visit had their direct approval accepted and applied; a person with the read and without the bookings right was refused.
- `move-approvals.ts` had the same `gets[0]`: such a role was accepted as the named approver.
- **Slice:** one function names the query that reads a type; every place that asks "may this person read this record" uses it.

## Claims
1. `recordReadQuery` (`canonical-model/src/record-read-query.ts`) names the query the type's create reads back. It works on the authored design and on the compiled catalog. `pinnedRecordReadQuery` is the same for a request.
2. Record approvals, the linked step of an approved action and workflow steps ask only that query. The bookings right alone shows no proposed value and approves nothing, on the page or by a direct request.
3. A change that names an approver whose role may not read the record is refused when it is saved, by a person, the form or the assistant. So is a change that takes the read from such a role. The bookings right is no longer demanded.
4. No answer is said as such: "nothing reads a record of this type, so nobody can approve", and never "try again".
5. An approver who lost sight reads on the page that they may not read the record, that the owner can add the right to their role, and that the request waits. They can still decline.
6. "Approval of a move" in Customize names each live role that may approve but not read, and the permission to add; only to an author who may read every type the sentence names.
7. A live release keeps opening, and every design compiles to the bytes it had. A named approver without the read who is already live stops nothing: every other change, a platform upgrade and the read for that role can be saved. Their requests wait, and the form says why (claim 6).

## Review round 2 (REVISE at aa7f039e7): what changed
- **Blocking, and right:** every save, review, approval and platform upgrade compiles all recorded changes again, so the stricter check locked out for ever a company that had once named such an approver. The compiler now accepts what the base accepted (`moveApprovalProblem`). The read is asked only of the change being saved, against the live design (`newNamedApproverProblem`, in the service's draft step and the form).
- `recorded-approver.json`: the reviewer's seven changes with the roots `84079231a` gave them. The unit test makes each root again. `recorded-approver` plays them through the service on PostgreSQL, with a platform upgrade while the wrong naming is live.
- `stored-release-reads.test.ts` now asks the real registration and the real loader, over a pool in memory, instead of a copy of three comparisons. That showed that the copy never put the stored rules back (wrong key); now it does. The upkeep text says: run it on the NEW commit and accept only root changes. The general rule has its line in `posting-kernel-guarantees.md`.

## Review round 1 (REVISE at 68e2f6c6f)
Five compiler picks (`ledger-cost-object`, `ledger-dimension`, `line-fill`, `formula-validation-path`, `document-stock-dependencies`) are the base's text again: a live release is compared with them at every load. `stored-release-reads.test.ts` holds it, with what the compiler BEFORE this packet stored (`designs.json`): a booked Visit in every engine, three-in-one, the combined business of 86 types, all shipped releases. "Nobody can approve" names the way out that exists: ask the assistant in Customize to take the approval off.

## Every place found that picked a query
- Approvals: `record-read-state.ts`, `approval-linked-step.ts` (its own copy removed), `workflow-approvals.ts`, compiler `move-approvals.ts` (both copies).
- Took the first: the assistant's `#hasExactIdentity` (`session.ts`); the bill press on a list (`surface-runtime.ts`); `shared-names-page.ts`; the interpreter's record title in a guard's refusal.
- Charge so far: `charge-so-far.ts` took ANY get or list of an invoice type as leave to show amounts.
- Customize: `move-approval-draft.ts` asked for ALL single-record queries, so the bookings right too; now the read alone.
- Titles in reviews: `record-labels.ts`: the type's own read, else the only one that shows the title.

Left, and why (the list above is changed to the one function):
- Changed to it at the join of batch 261: `press-notes.ts`, `docgen-credit.ts`, `docgen-taken.ts`. Spelled `<type>_get`: `supplied-line-words.ts` (INVOICE-WORDS-1), `document-send-operations.ts`, `line-stock-step-words.ts`, `record-invoiced-read.ts`, `line-stock-draft.ts`, `line-stock-position-read.ts`, `staff-charge-sources.ts`, `booked-stock-read.ts`, `surface-composition.ts:933`, `document-generation.ts`, `render.ts`, `apply/*`, `booking-exchanges.ts` (batch 259). A unit test holds that this ID is the function's answer for every type of the application and of the Visit design.
- Refuse when a type has more than one plain query (or more than one right), so never a guess, but too strict on a type with a calendar: `reservation-line-read.ts`, `reservation-line-figures.ts`, `ledger-report-read-model.ts`, `published-stock-access.ts`. Follow-up.
- Interpreter `#authorizeLinkTargetRead` demands every plain query of the target: also too strict (the bookings right to link to a visit). Loosening it would let more people link, so it is untouched here (LINK-READ-1).
- `release-verification-service.ts:3832` reads its own sentinel, not a person's right. Exports and prints use the page's own query.
- By permission, page, ID or read model, not by position: booking, clocked time, work log, quote and stock position queries; `documents.ts`, `address.ts`, `targets.ts`, `guard-move.ts`, `progress.ts`, `booking-slot-stock.ts`, `booking-task.ts` `resourceGet`. The five picks above are kept as stored.
- SQL: 0048 and 0060 (through the record page's query), 0063 `communication_exact_query`, 0106 `ledger_visible_source` (a booked source is withheld from everybody, the owner too), 0116 `contact_record_caption` (any granted read that shows the title), 0178; and `stock_cost_reads` in 0261, joined in batch 261 (it asks the read of the type's create, so the rule stands twice). None of ours gives sight or a decision by the wrong right.

## Decisions
- A type without a create (the platform's own movements, balances, period lock) is read by its plain query when it has exactly one. With two or more, or two creates that read back different queries, there is no answer.
- **Who gains an approval:** people with the read but not the bookings right; and, for customers, items, orders and bills, people with the plain read who lack a part of a composed one. Nobody gets a right.
- A named approver who lost sight: the request waits. The way out is to add the read to the role (that change can be saved), to name another role, or a decline. Another person who asks still reads “Waiting for <name> to approve”, a person who cannot (older; follow-up PRINT-WAITING-NAME-1).
- A draft with such a naming, saved before this packet and not yet live, can still be sent and approved: it is recorded, not being saved.
- The Customize sentence stands on the form, not in the release text an approver is bound to, so that waiting reviews keep their text.
- For batch 261: `booking-task.ts` `name()` in BOOKING-EDGES-1, GREEN-TAG-1 and FACTS-1 uses `pinnedRecordReadQuery`; new callers of `recordReadState` drop `readBackQueryId`; STEPS-1 keeps `undeclared` and `whenRefused`.

## Controls (`test/evidence/READ-RIGHT-1.expected-red.json`), each run red and restored on the joined tree, 8/8
- `read-right-approver-sees`, `read-right-direct-approval`: the first query taken again → R1, R2 on PostgreSQL; `read-right-named-approver`: the same → the change being saved is not refused.
- `read-right-never-guessed`: the first query where there is no answer → unit.
- `read-right-stored-release-opens`: one compiler pick put back → the live release refuses to open.
- `read-right-role-names-readable`: the author's read not asked → the type is named to them.
- `read-right-recorded-approver-replays`: the check put back into the compiler → the company can never save a change again.
- `read-right-saved-naming-refused`: the service's own check left out → a new wrong naming is saved (PostgreSQL).
- Older, red again in round 1: `form-only-readable-types` (APPROVAL-FORM-2), `rc2-invoice-permission` (RUNNING-CHARGE-2).

## Gates (round 2, on `b98c2059f` of the batch; later batch commits are tests and records only)
- typecheck, the production build's typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (5800 entries): clean.
- PostgreSQL 16 through `fake-docker.sh`, Node 22.22.2: `recorded-approver` 1/1 (570 s here beside other runs: its shard tag, postgres-275, says 240 s; correct it at the join), `named-approver` 6/6, `staff-approval-draft` 1/1, `approver-reads` 3/3, `by-name-narrows-holders` 1/1, `owner-clicks-approval-form` 1/1 and `owner-clicks-approval-people` 1/1 (Chromium), `staff-review-approval-change` 1/1, `approved-linked-step` 8/8, `approval-composes` 11/11, `customization-equipment-upgrade` 1/1, `x30-approval-block` 30/30.
- Unit: the 46 files that touch approvals, roles or Customize, 922/922. Compiler suite, `stored-release-reads` and `record-read-query`: green; the compiler's two time budgets failed beside other runs, alone 7/7. One hygiene test fails here for want of a real `docker ps`, as on the batch.
- Not run again since round 1, whose code did not move: charges, lists, merges, supplier credits, ledger and line fill on PostgreSQL (all green then), agent 109/109, web contracts 92/92, the whole architecture suite (six failures, the same as on the untouched batch).

## Not verified
- No click in a browser. The page is rendered and the decision sent through the same gateway.
- Claim 5 was not played through two releases on PostgreSQL; the request was seen to stay PENDING after a refused approval.
- The rules of the stored Visit are compared by the loader's own functions, not installed: activation's sample writer cannot fill a record under "differs from the linked name" (older, not this packet).
- No test of their own: the assistant's changed identity check for a booked type (its suites pass), and the charge so far with a second plain read on an invoice type (no such design exists).

## Test it yourself
1. In Customize: a record type Visit with stages, a unit booked on it, lines, and a calendar with a row for each unit. Let edits of its lines wait for an approval while it is Out. Publish.
2. Give a colleague a role with “Approve line changes” and the right to see bookings, not the right to view a Visit.
3. Take a Visit out and change a quantity on a line. As the colleague open Record approvals: the new quantity is not shown, there is no Approve, and the page says who can change that.
4. Open “Approval of a move” in Customize: it names the role and the permission to add.
5. Add the permission, publish, give the role again. The colleague now sees the quantity and can approve.
6. With PostgreSQL: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/approver-reads.test.ts` (about 2 minutes).
