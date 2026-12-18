FIX LANE DEFERRED-REVENUE-1. Continue branch packet/DEFERRED-REVENUE-1 from its current tip (git fetch origin; git switch packet/DEFERRED-REVENUE-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L22.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (owner delegated; record as taken): do NOT amend ADR-0093 by ruling: if the capability truly needs an ADR-0093 change, write it as an open owner question, and refuse the affected case with a readable message meanwhile; the credited account of a recognition line must hold a revenue role (checked at posting, not trusted from line text); reversing a run and re-running must restore exactly the original periods (no double-booking), with the reversal dated on the original day if that period is open, otherwise in the current open period; build credit notes against a deferred invoice (remaining schedule reduced pro rata, exact totals). An owner must never be able to switch deferral on while no reachable recognition run exists. ALSO FINISH the capability so the product can reach it: executor entry and released operation, a page, a separate permission in the role catalog (granted to no role by default beyond the owner), the AI-employee approval pin (migration 0157's rule) extended to the new capabilities, a Customize path with screen form and AI drafter entry through draft-preview-independent-approval, and a PostgreSQL test whose transactions COMMIT.

===== REVIEW =====
VERDICT: REVISE ea5385ef2e0b8e2571dfc14710f6a1a42c82e5fc

Reviewed: origin/packet/DEFERRED-REVENUE-1 at ea5385ef2e0b8e2571dfc14710f6a1a42c82e5fc, merge-base 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (as expected). Read-only review; nothing was run. Brief: lane-briefs/L22.md.
You (the fix lane) have not seen this review. Everything below is an instruction to you. File = db/migrations/0184_ledger_recognition.sql unless stated.

## What can reach the engine today (say this in the record, plainly)

The packet is half reachable, which is worse than not reachable:
- Deferral at issue IS reachable. Customize form: `apps/web/src/customize-screen.ts` (select "Recognize lines over time" on the existing `declareOpenItemPosting` form). AI drafter: same schema (`packages/customization/src/open-item-posting.ts` `recognizeOverTime`) and guidance (`ai-draft-kinds.ts`); no new AI exception. Caller: the existing issue path, `platform.open_item_post` from `open-item-capability-executor.ts:1716`. Generic: yes, any owner-built lined receivable invoice.
- The recognition run is NOT reachable. `ledger-capability-executor.ts` registers factories for `ledger_recognition_run` / `_reverse`, but no released operation names those capabilities (nothing in `packages/domain/src/bookkeeping/definition.ts`, nothing in apps/web/release), no code calls `platform.ledger_recognition_review`, there is no page, and the permission `recognition_run` is in no role catalog (the test inserts it directly into `platform.current_policy_permission_grants`). The PostgreSQL test disables `ledger_approval_grants_receipt` for the whole file, so the executor-to-SQL path has never run end to end.

## Silent defects

1. MEDIUM-HIGH — an owner can switch deferral on, and then nothing in the product can ever recognize the revenue or undo it after a void.
   See above. Scenario: owner approves the Customize change, issues a 1,200.00 twelve-month invoice. 1,200.00 sits in deferred revenue; income stays 0 in every month; the release text (`packages/customization/src/render.ts`) promises "when a permitted person confirms each month's recognition run", which no one can do. Voiding after any future run would also need a run to move revenue back (ruling 5).
   Fix, one of: (a) ship the released "Recognize revenue" operation, review read and role-catalog permission in this packet (REVREC-SURFACE-1 pulled in), with one committed end-to-end test through the executor; or (b) do not offer the choice until then: drop `recognizable` from `packages/customization/src/targets.ts` and refuse `recognizeOverTime` in `apply/open-item-posting.ts`, keeping the SQL. Do not merge the reachable half alone.

2. MEDIUM-HIGH — a dated line's own role is never checked; whoever can edit an invoice line can send the recognized amount to any account role.
   Lines 137-145: the wrapper replaces a dated line's role with `deferred_revenue` and appends that role to `allowedRoleIds` BEFORE calling the base plan, so the base check `openItemPost.lineRoleInvalid` (0153, "role in allowedRoleIds, not a control role, not a tax role") never sees the line's real role. Line 116 stores that unchecked role as the schedule's `role_id` (only a foreign key to `ledger_core_roles`, line 172). The run resolves it to an account (lines 387-403, 427) and posts kind `recognition`, for which the writer's control-account refusal does not apply (0155: that check is `kind = 'posting'` only). The line role field is a plain text field with a choice presentation only on the screen (`packages/customization/src/apply/open-item-posting.ts:255-261`).
   Scenario: on a type where "each line chooses its role", a draft line has "Recognize from" set and Posting role written as `northstar.ledger:role.cash` (API, import, AI, or any tool that writes the text field). Issue is admitted (credit deferred revenue). The monthly run then posts Dr deferred revenue / Cr the bank account, or Cr receivable with no customer subledger row.
   Fix: in `ledger_recognition_lines` (or the wrapper before the swap) refuse unless the line's own role is in the binding's original `allowedRoleIds`, has `role_class = 'income'`, has no control subledger and is not a tax role; also assert `role_class = 'income'` in `ledger_recognition_due`/the run as a second line. Add a test and an expected-red control (remove the check: a dated line with role cash is recognized into cash).

3. MEDIUM — reversing a run and running again double-books the original month.
   Lines 607-612: the reversal's mirror is dated now (business day of `clock_timestamp()`), but the rows it frees keep their original `accounting_date`, and line 545 (`earlierPeriodOpen`) forces the re-run back into the original month while that month is open.
   Scenario: January run on 31 Jan credits income 33.33. In March the run is reversed: Dr income 33.33 dated in March. January is still open, so the re-run must be dated 31 Jan and credits income 33.33 again. January now shows 66.66, March -33.33. Totals are right, both months are wrong, nothing says so. No ruling covers the reversal date.
   Fix: date the reversal on the original run's `run_date` when that day is open (the writer refuses a closed day; then fall back to today and book the re-run today as catch-up), or have the re-run of reversed rows book on the reversal's date. Add the scenario as a test and add a ruling.

4. LOW-MEDIUM/to confirm — AI-employee approvals. `north_star_internal.ledger_grant_immutable` (db/migrations/0157_ledger_delegation.sql) pins the consuming AI issuance only for `ledger_books_close` / `ledger_books_reopen`. `ledger_recognition_run` and `_reverse` are the same company-target pattern (`target: 'company'` in the executor) but are not in that list, so an AI-employee grant is consumed unpinned and the commit-time receipt check skips the delegation comparison. Add both capabilities to the pin with a test, or show why the close rule does not apply.

5. LOW — between a void and the next run, recognized revenue of a voided invoice stays in income, and Close does not refuse while recognition is due (ruling 5 + REVREC-SURFACE-1). If the month is closed first, the undo lands in a later month. Disclosed; keep it in the rulings and make the close check part of fix 1(a).

6. LOW — `recognition.undeclared`/`totalMismatch` at commit is skipped when the binding lookup raises (lines 300-302 set `binding := NULL`, then 305-309 return when no schedule rows exist). I found no issue path where the lookup fails after a successful post, but make it fail closed: if the entry has a `deferred_revenue` credit and the binding is unreadable, refuse.

7. LOW — a negative dated line reaches `ledger_round_half_even` (documented non-negative only) before anything refuses it; today the base plan then refuses it (`openItemPost.unbalanced`, base < 0) and the table CHECK `line_total_minor > 0` (line 181) is the only backstop behind that. Add a named refusal in `ledger_recognition_lines` so the schedule never depends on the order of those calls.

## Announces-itself issues (one line each)

- A type that already has a posting rule cannot adopt recognition ("This type already declares a posting", apply/open-item-posting.ts:238-249); say how an existing invoice type opts in.
- Dated lines with a cost object or dimensions are refused by the writer (`ledger.dimensionRole`, deferred revenue is a liability) (REVREC-DIMENSIONS-1).
- One unmapped or retired income account blocks the whole company-currency run (`ledger.unmappedRole` / `ledger.accountInactive` raised inside `ledger_recognition_due`).
- Reversing a run whose row was later undone by a void run fails with `recognition.alreadyRecognized` (trigger, line 258), a misleading name.
- Credit notes are not handled (ruling 6); the brief required "voiding or crediting ... reverses ... correctly". Say "not built" in the record, not only as a ruling.
- Prepaid expenses on bill lines: listed as follow-up, as the brief allows.
- Numbers claimed (renumbered at integration): migration 0184 (also claimed by BANK-RECONCILIATION-1), reader rung 127, engines manifest names `ledger_recognition_run`/`_reverse`, three tenant tables, `CLASSIFIED` bump.
- Integration risk: this migration renames `open_item_post_facts` -> `_claim_facts`, `open_item_post_plan` -> `_claim_plan`, and moves `platform.open_item_post` -> `north_star_internal.open_item_post_scheduled` (lines 62, 125, 332-333). Any other packet in the batch that wraps the same three functions will collide; integrate in a fixed order.
- `db/schema.snapshot.json` was hand-adjusted ("collation reorder reverted"); regenerate at integration.
- `docs/architecture/posting-kernel-guarantees.md` gained a guarantee row while the rulings are still pending; fine, but it must change with fixes 2 and 3.

## GRANT / REVOKE / SECURITY DEFINER / search_path (checked line by line)

- Every function sets `search_path = pg_catalog, pg_temp` (`ledger_recognition_utc` also sets TimeZone UTC).
- SECURITY DEFINER: `platform.open_item_post` (wrapper), `ledger_recognition_review`, `ledger_apply_recognition_run`, `ledger_apply_recognition_reverse`, and the three trigger functions. Helpers are invoker.
- `platform.open_item_post`: REVOKE from PUBLIC and `north_star_module_runtime`, GRANT EXECUTE to `north_star_runtime` (lines 382-383), identical to 0181 lines 487-488. The moved body `north_star_internal.open_item_post_scheduled` loses its runtime grant (lines 334-335). Correct.
- Review and both applies: REVOKE PUBLIC + module runtime, GRANT `north_star_runtime` (505-506, 567-568, 630-631). All internal helpers revoked from PUBLIC, runtime and module runtime. Tables: RLS enabled and forced, REVOKE from PUBLIC and `north_star_runtime` (242-244), append-only trigger.
- New permission `northstar.ledger:permission.recognition_run` on resource `northstar.ledger:capability.books`; granted to no role. The brief allows an explicit permission. Run and reverse share it (ruling 8).
- Existing tests: only additive edits (counts, lists, fixture options); none weakened.

## Controls

- revrec-recognized-twice: genuine for the store rule (raw insert admitted without the trigger). Its claim text overstates: with the trigger removed a second RUN still finds nothing due because `ledger_recognition_due` filters `state = 0`; reword to "a second posting written by any path".
- revrec-after-void: genuine.
- revrec-closed-period: genuine but it mutates the shared writer in db/migrations/0155_open_item_carry_in.sql, not this packet; it shows the run has no path around the writer. Keep, and say so.
- revrec-total-differs: NOT a removal of a protection. It breaks the arithmetic and goes red because the guard (`recognition.totalMismatch`) fires; it never shows a wrong total being stored. Add a control that removes the guard itself (the comparison in `ledger_recognition_issue_complete`, lines 313-321, with a raw schedule row whose periods do not sum to the line) and expect "admitted".
- Missing: a control for the permission (`recognition_run` check removed: a person without it runs), for the company boundary, and for fixes 2 and 3 above.

## Rulings for the owner that look wrong or need a second look

- Ruling 1 amends ADR-0093 section 4 (share by days) by ruling. The brief asked for straight-line by period, so the choice is in scope, but an ADR change needs its own decision, not a line in a packet record.
- Ruling 5 (void is undone by "the first run on or after the void") depends on a run nobody can reach (defect 1).
- Ruling 6 (credit notes reduce income at once while the invoice keeps recognizing) leaves a brief requirement unbuilt and makes the credit month negative; consider refusing a credit note against an invoice with open deferral until REVREC-CREDIT-1.
- Missing ruling: the date of a reversal (defect 3).
- Ruling 7 should add that a line may only recognize into an income role (defect 2).

## On the review framing

The "silent harm" framing fits this packet; it surfaced defects 2 and 3. It under-weights defect 1 (a reachable half with an unreachable other half), which is a completeness problem that becomes a wrong income figure only over time; it is reported as a defect here.
