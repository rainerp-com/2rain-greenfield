VERDICT: FIX
(The brief's tokens are MERGE/FIX, the launcher's GO/FIX; both agree on FIX.)

Read of origin/packet/REVERSE-1 @ 80f53c059 against origin/packet/TRAIN-3 @ 5ea65f0fd (merge-base = TRAIN-3 tip).
Read-only: git diff / git archive into a scratch dir; no checkout, no pnpm, nothing pushed or committed.
NOT RUN: the PostgreSQL suite and the expected-red controls (other reviews were using the machine). Controls were
checked by reading each mutation against the assertion meant to kill it; "really reds" is therefore a reading, not
a measurement. Read: AGENTS.md, the record, the design note (docs/design-notes/GL-CLOSE-FX.md @ 43255970e, which is
only on packet/GL-CLOSE-FX-DESIGN), the design read and the orchestrator ruling (026cd460b: GO with amendments 1-30,
nothing REVERSE-specific beyond amendments 1-3, 15, 24, 25), the full diff, and the unchanged code the diff leans on.

FINDINGS (1-3 must be fixed before merge; 4 is a false record claim with a small fix)

1. Nothing fails if the worker posts a reversal before its date (claim 3, "on that date").
   db/migrations/0141_ledger_scheduled_reversals.sql:491 (`r.reverse_on <= ledger_business_day(...)`).
   test/postgres/ledger-document-post.test.ts: the only future obligation (2099-07-01, fourth REVERSE-1 subtest) is
   created after the last postDueReversals call; every obligation a worker run sees is already past due.
   Example: delete line 491 -> the 17 tests still pass; in the product a journal dated 31 March with Reverse on
   30 April has its reversal written on 31 March, and April's month totals show the accrual already reversed.
   Fix: in the fourth subtest run the worker after posting the 2099 journal, assert zero outcomes and the obligation
   still `due`; add control `reverse-not-before-date` (replace the line-491 condition with `true`).

2. The cost-object half of claim 3 ("mirroring every line: account, role, amount, cost-object set") is unproven for
   kind `reversal`.
   0141:109-116 (mirror build), :165-167 and :180-183 (a reversal takes the manual branch, then the cost-object role
   check), :245 (stored set copied by line number).
   The reversing test lines use accounts 1000 and 3000 only (asset, equity); the first-party Books draft declares no
   cost-object binding, and no test in test/postgres/ledger-cost-objects.test.ts posts a reversal. The inherited
   void-mirror controls exercise these lines for kind `posting` only.
   Example: change line 245 to copy the set only when `kind = 'posting'` -> every test passes, and a reversed accrual
   leaves its cost on the job forever (job P&L overstated by the accrual; the ledger still balances, so nothing else
   notices).
   Fix: in the cost-object fixture post one reversing journal whose expense line carries a cost object; assert the
   reversal line's dimension_set_id equals the original's; name that subtest as a kill on the original_sets control.

3. The one posting review card that exists does not show the reverse-on date; no confirm text anywhere says a second
   entry will post automatically (D9's premise: "the person confirmed it with the original").
   packages/postgres-provider/src/ledger-capability-executor.ts:181-211 (unchanged by the packet): for a journal bound
   with a cost object the person is shown `'Post manual journal dated ' + plan.date` and the line rows. The plan type
   has no `reverseOn`. 0141:382-383 returns `reverseOn` from ledger_manual_review and nothing in packages/ or apps/
   reads it (reverseOn appears only in draft.ts, the engine role and the form field).
   Scope of what I verified: the grant does pin the revision and Ready freezes the field, so record Decisions line 1
   is true; the first-party Books draft has no cost-object binding, so its Post shows no review card and the date is
   visible only as the draft's own header field (the record's Filed line says this). I did not read the gateway's
   generic confirmation wording.
   Example: on a customized journal with a job column, the assistant or an import prepares a Ready draft dated
   2026-03-31 with Reverse on 2026-04-01. The person is shown "Post manual journal dated 2026-03-31" and the lines,
   confirms, and on 1 April an entry posts that the confirmation never mentioned.
   Fix: add `reverseOn` to the plan type and the summary ("... dated 2026-03-31, reversing automatically on
   2026-04-01"); one test of the summary with and without the date.

4. Record line 29 says a held reversal "stays held and visible"; it is visible nowhere.
   packages/postgres-provider/src/ledger-scheduled-reversals.ts:54 (poll discards every outcome); 0141:489-490 (only
   `ledger.closedBooks` holds are ever retried); 0141:504-508. No reader of platform.ledger_scheduled_reversals exists
   outside the migration, the worker and the tests; packet/CLOSE-1's migration does not read the table.
   Example: the scheduler is not running (finding 8) or is behind, the month containing the reverse-on date is closed,
   and the worker then holds the row `ledger.closedBooks`. Unless someone reopens, the accrual is never reversed, the
   expense is counted twice, and no log line, list or close check says so. (I looked for a reachable hold with another
   reason and found none today: an account with posted lines cannot be made a stock origin account, 0104:113-123, and
   account kinds are fixed, 0071:295. Such a hold would be permanent.)
   Fix: poll() reports each held outcome (one stderr line per held obligation, as the scheduler does for a failed
   poll); correct the record's wording; name "reversals due/held" as a close blocker in the CLOSE-2 filing.

5. INTEGRATION, for the orchestrator's writer order (ME-3a -> ACCT-DOC-CORE -> REVERSE-1): packet/ME-3a
   0141_ledger_dimensions.sql does CREATE OR REPLACE on ledger_write_entry (:76) and on ledger_manual_plan (:292, old
   OUT list). REVERSE-1's 0141 rewrites both from the 0103/0102 text. Whichever lands second must hand-merge the
   function bodies. A renumber alone silently reverts the other packet (REVERSE-1 second: ME-3a's dimension logic is
   gone; ME-3a second: kind `reversal` is gone and its CREATE OR REPLACE of ledger_manual_plan fails on the changed
   return type). Re-run both packets' controls on the merged text. packet/ACCT-DOC-CORE's
   0141_open_item_issue_apply.sql redefines none of the functions listed below.

6. INTEGRATION: packet/CLOSE-1 never reads ledger_scheduled_reversals, so design §6's close check "no due reversal
   obligation <= date" is owed by whichever of CLOSE-1/CLOSE-2 lands after this. Design read amendment 14 also
   applies if FX-1 lands first: this mirror must then copy home amounts and rate, with its red.

7. SCRATCH HYGIENE (my error, disclosed): my first `git archive` went into the session scratchpad's shared `tree/`
   directory, which already held another review's extracted tree (it contained ACCT-DOC-CORE / ME-2a / OO-2a files and
   node_modules). Files present on both branches were overwritten with REVERSE-1's versions. Any reviewer still
   reading from <scratchpad>/tree should re-extract. My findings were re-checked on a clean private extraction.

Filed, one line each (announce themselves or are unreachable today; no fix owed before merge):
8. apps/api/src/composition-root.ts:272-283 — the scheduler, and so every reversal, runs only when `workflowScheduler`
   is on and identity mode is LOCAL_DEMO; same reach as booking-due, but here not running means books are wrong.
   Settle before the first tenant.
9. 0141:486-503 — an error that is not P0001 `ledger.%` (or `calendar.undeclared` raised inside the selection's
   ledger_business_day) rolls the call back, the same row sorts first on the next poll, and every later reversal in
   that tenant/environment waits behind it; the only signal is WORKFLOW_SCHEDULER_POLL_FAILED on stderr.
10. 0141:444-446 — the closed-through check at the original's post is unreachable (line 339 forces reverse-on > date
   and the writer already refused date <= closed_through); harmless, untested.
11. 0141:69-77 — the obligation guard trigger (no delete, posted is final, identity/date fixed) has no test; "once"
   does not depend on it. Claim 6 (omittable role) has a compiler test but no manifest control; it is not a
   silent-harm claim, so none is owed.
12. 0141:1 cites docs/design-notes/GL-CLOSE-FX.md, which is not on this branch or its base; design §8's refusal names
   `ledger.reversalExists` / `ledger.reversalOfOpening` were built as the unique-index violation and
   `ledger.reversalOriginalRefused`.
13. Record gates: "CI tier: full (pending)" and no PR run URL, so not queue-eligible yet (AGENTS §5); "21 remaining
   unit failures fail identically on the base" and "all KILLED locally" are sandbox statements not reproduced here.

CHECKED, NO FINDING
- Writer, plan, review and apply differ from their previous live text (0103 writer; 0102 plan, review, apply; nothing
  in 0104-0140 redefines them) only by the reversal lines.
- Amounts are copied as bigint minor units; no float and no rounding step exists on this path, so there is no
  remainder to place.
- "Once" is the unique index ledger_entries_reversal_key, independent of the side table; the writer also requires a
  not-yet-posted obligation for that original and day, and a `manual` original of the same company and currency.
- The worker definer takes no input, uses the trusted tenant/environment, and is executable by the worker role only;
  the new table is revoked with RLS forced (same pattern as ledger_approval_grants); the tenant-completeness row exists.
- No reader filters entry kinds, so reports include kind `reversal`.
- All 41 control entries that target 0141 match its text exactly once. Each of the seven new controls mutates the
  line its claim names, and the named assertion would fail for that reason (fixture books start is 2026-01-01, so
  `reverse-manual-only` reaches the post rather than a date refusal).
- Scope: nothing outside the packet's charter; record is 59 lines.

KERNEL FUNCTIONS TOUCHED (from the migration text, db/migrations/0141_ledger_scheduled_reversals.sql)
Replaced:
- north_star_internal.ledger_write_entry(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid) — CREATE OR REPLACE (:81; previous live text 0103)
- north_star_internal.ledger_manual_plan(uuid,text,uuid,uuid,bigint,boolean) — DROP + CREATE, new OUT reverse_on (:269/:271; previous 0102)
- platform.ledger_manual_review(uuid,text,uuid,uuid) — DROP + CREATE (:268/:380; previous 0102)
- platform.ledger_apply_document_post(uuid,uuid,bigint,text,uuid,text,text,jsonb) — CREATE OR REPLACE (:390; previous 0102)
Created:
- platform.ledger_post_next_reversal() — worker definer, EXECUTE to north_star_workflow_worker only (:476)
- north_star_internal.ledger_scheduled_reversal_guard() — trigger function on the new table (:69)
Journal table changes beside them (platform.ledger_entries): column reverses_entry_id; ledger_entries_entry_kind_check
re-added with `reversal`; ledger_entries_kind_shape dropped and re-added with a `reversal` arm; new
ledger_entries_reversal_shape, ledger_entries_reverses_fkey, unique index ledger_entries_reversal_key.
New table platform.ledger_scheduled_reversals (index ledger_scheduled_reversals_due, guard and no-truncate triggers).
Not touched: open_item_post, open_item_post_plan, the balance triggers, ledger_consume_grant, the lock order.

FOR THE OWNER
Two things about an automatic reversal are not yet proven by any test: that it waits for its date, and that it also takes the cost back off the job or project; and the Post confirmation on a job-costed journal does not say that a reversal will follow.
If a reversal gets stuck (for example its month was closed first), nothing tells anyone today; that signal, and merging this by hand with the other change to the same posting function, are needed before it goes in.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-4 and 9-13 in this round. (4)+(9) A held reversal is stored with its reason and shown on a read; one failing obligation never blocks the others (isolate per obligation). (5) Writer order is ME-3a -> ACCT-DOC-CORE -> REVERSE-1: at integration REVERSE-1 re-applies its changes on top of the bodies those packets leave, by merge (never a renumber alone), with a test per prior packet that its behaviour survives; record this in the packet record. (6) CLOSE-1 owes the "no due reversal on or before the close date" check (orchestrator adds it to CLOSE-1's follow-up); FX-1's brief carries amendment 14 (the mirror copies home amounts). (8) Filed for the hardening week before the first tenant: the scheduler must run under real identities, not LOCAL_DEMO only. Reviewer: Fable 5.2 (Mythos unavailable until Dec 15). The fix lane runs the PostgreSQL suite and every control and records that each reds.
