Verdict: ACCEPT
0697430fc629784ee21464d477637c40ca5c5b6c

## Update: what came after 1e981ca94 (reading only, nothing was run)
Read: 3e08d9964, 4422a191a, fdc9158db, 4ebcbb08a, fa694a741, f1de0e0fb, a6119a58f, and the last merge 0697430fc (records and the schema picture only). BATCH-264's own commits, merged in 5e334567e and 0697430fc, were not reviewed here. No blocker.

- **Rights, table privileges, lists: nothing wider.** No migration changed. The schema picture holds the same entries as at 1e981ca94, only in another order (compared by script). `STAFF_KINDS_*` and the SQL lists are unchanged. `staff_housekeeping_jobs` was already in 0278; the test now counts it as the nineteenth staff table and still asks that no login has a right on it.
- **Still ships closed.** The only product files changed are `assistant-endpoint.ts` and `staff-chat.ts`. The chat keeps its setting, limit and opening, and `autoApproveReversible` stays off for a signed-in person.
- **What the chat says is true.** All built-in types that the live release can read get an empty list of "Undo" fields, so each change reads "cannot verify Undo ... needs your OK". An owner's own type follows the release's declaration, and says Undo only where the old value can be put back. The list is read when a conversation opens, for its person; every change asks first either way. The demo keeps its own list.
- **Changed tests still guard.** Mixed sets are now asked of `staff_change_admitted` itself, with two sets that must pass beside three that must not; the control names that sentence. The walk has a test with two objects that differ only further down. The returned-currency test writes the state that going back leaves, with its swap receipts, and still ends in STALE. The three lists (merge, a person's yes, transactions that end themselves) each got entries with a true reason.
- **`ci.yml` in a6119a58f:** the shard matrices are packed again, and the evidence download for names ending in 1 became two, by the digit before it. Together they match the same names as before, none twice. The bound of 32 and its test are unchanged; no job, step, condition or time limit was removed or loosened. The control `evidence-download-unbounded` now joins the downloads of 3 and 4 and still breaks the bound.
- **Controls:** at 9b1282ce8 all 6463 originals stand exactly once; the merge after it touched no such file but the schema picture and records.
- **M1 and M2 are done. M3 is partly done:** the table and the wrong sentences are right now. Still empty: `@@GATES@@`, `@@MORE@@`, `@@CONTROLS@@`, `@@NOTVERIFIED@@` in `BATCH-265.md`, two places in `SIGNIN-KINDS-1.md`, three in `SIGNIN-YES-1.md`.
- **Dispatch also:** `evidence-download-unbounded`. `kinds-mixed-set`, `batch-265-old-currency-prepared` and `ci9-shard-estimate-table-drift` changed after 1e981ca94: only a run on this tip or later counts.

# The join review at 1e981ca94ca03b826c561361c166f48c1b094e0c

Join review of BATCH-265 (Critical: access). Reading only: no test, control, database or build was run. Read: the hand-made parts of 7a7a77d97, 8ee4e633e, 370d51da9, 2cfa88cad, 4a2d91290 and 71b6b878d, and the commits 7f59142f8 and 154ab3a3a. The pieces themselves were reviewed before and were not read again.

The product code of the join is accepted. The commit cannot go green as it is: M1 to M3 come before the full run counts. None of them touches product code, so none needs a new review.

## Must be done before the merge
- **M1. CI will be red.** `test/evidence/CI-9.expected-red.json:135` looks for `postgres-274 (estimate 13 s)` in `test/postgres/application-grants.test.ts`. Packing the shards again made that line `postgres-280`. `check:expected-red` (`ci.yml:270`) wants every original exactly once, so it refuses. Of all 6462 controls this is the only one whose text is missing or stands twice. Point it at the number the file has after M2.
- **M2. BATCH-264's last commits are not in it.** The merge base is 0c6c7c0b2; 15 commits up to 4203ad9ce are missing, among them batch 263's 0e71c4137 (a widened test and a control that had survived). They hold tests, records, controls and shards, no product file. `ci.yml`, `package.json` and `scripts/run-matrix.sh` conflict: pack the shards again, then do M1.
- **M3. Records.** There is no `docs/execution/packets/BATCH-265.md`, so the answer the notes ask for, how every kind is answered when nothing was opened, is written nowhere (the table under question 1 can be used). `SIGNIN-KINDS-1.md` still says BUILDING, has empty `@@CONTROLS@@` and `@@GATES@@`, and says "Q3 kinds (money, stock, booking) can be opened": false, the command refuses them. `SIGNIN-YES-1.md` has empty `@@GATES@@`, `@@CONTROLS@@` and `@@LEFT@@`. `SIGNIN-PAGE-1.md:68-69` still lists the counting and the limit as to do; both are done here.

## The notes, point by point
| Note | State |
|---|---|
| KINDS record with real results, no word about opening money and stock | **Not done** (M3) |
| YES record | **Not done** (M3) |
| YES: `signin-item-1-runtime-writes-no-evidence` seen red | **Not shown**; in the list below |
| YES: older controls follow the new number | Done |
| YES: limit counts what the person may decide; a starter is told | Done (0276, two controls) |
| CARE: older suites run | **Not shown** in the record |
| CARE: snapshot taken again | Holds the new tables and functions; that it is exact, only CI can say |
| CARE: "by hand" in the demo | Done: the demo's host reports the job |
| PAGE at b9cfb4fca, record with results | Done; two stale lines (M3) |
| KEY 1, 2, 3 | Done, with a test for no limit and for limit 0 |
| KINDS: the walk sees every nested object | Done; it found `perLinked`, closed in both walls |
| KINDS: approvals on edits | Done in both walls, a control for each |
| KINDS with PAGE: one table, sets closed | Done; the record is missing (M3) |
| EXT-FIELDS: quantity and unit, control when a review is prepared | Done |
| Batch 263's 0e71c4137 | **Not done** (M2) |

## The seven questions
**1. KINDS with PAGE: good.** One list: `STAFF_REVIEWABLE` in `staff-review-kinds.ts` plus the table. PAGE's own copy is gone, and `staff-main.ts` passes no `openKinds` of its own (only a test fixture can). With an empty table:

| Change | Page | "Describe a change" | Worker and SQL |
|---|---|---|---|
| `addField` | yes | no | yes when drawn on the screen, no from the assistant |
| `requireApproval`, exact shape of the form | yes | yes | yes |
| `requireApproval` with entered values, or on edits | no | no | no |
| `saveStaffRole` | no, it has its own form | no | yes, with the delegation rule |
| `changeSet` | no | no | only the ready forms' shapes |
| every other kind | no | no | no |

After the command opened one kind: that kind, for that customer and environment, by its form and by the assistant (answer 5). Never a kind closed for good or one that waits for its own review: the command refuses it by name, and `openedKinds` and the SQL reader drop the kinds closed for good. A set made on the page stays closed. `extendLifecycle` on a type with an approval on a move or on an edit asks for the owner seat in both walls (`mayLoosenApproval`, `staff_approvals_kept`). I found no path that asks PAGE's old rule. EXT-FIELDS changes no change schema, so the walk's answers still hold.

**2. YES: good.** The limit of 64 is applied after "who may decide", asked once for each operation and company. A starter gets the step only as "decline" while another can say yes, and the target function asks the same question again under a lock. Function bodies compared by script over all migrations: `staff_review_choices` starts from 0208, `staff_apply_decision` from 0209, `workflow_lock_runnable_effect` from 0054, `staff_release_terms` and `staff_review_refusal` from 0240. Each is the newest earlier text with only its own clauses changed. Nothing from 0272 to 0275 is restated by 0276 to 0279. No control mutates a function text that a newer migration replaced.

**3. KEY with PAGE: good.** Both drafting models and the chat go through `limitedModel`, which reserves before it calls and calls nothing without a reservation. Reserving is bound to a live staff session, so the row carries the signed-in person. With no limit or 0: no call, "no monthly spending limit is set, so nothing was sent". Other provider errors become one plain sentence, and the log gets only `STAFF_ASSISTANT_UNAVAILABLE`. No key or provider text reaches a page, a log or an error in what I read.

**4. CARE: good.** `STAFF_WORKER_HOUSEKEEPING` absent or empty: no job and no connection. A job without its ruling and the right answer number does not start. The three jobs are the owner's three; each works in the environment of its own realm. The reversal takes its lines from the stored entry with the sides exchanged, on the stored day. The join's change is one line in the demo's scheduler, which runs only under `LOCAL_DEMO`.

**5. EXT-FIELDS: good.** `measureOf` compares the unit's ID, which is made from the unit's label, so hours, kilograms, CAD and plain numbers never read as each other. It is asked when drafted, when a review is prepared and when approved.

**6. Ships closed: yes.** `STAFF_ERP_CUSTOMIZE`, `STAFF_ERP_ASSISTANT`, `STAFF_ERP_CHAT` and `STAFF_WORKER_HOUSEKEEPING` are off when absent and set by no script, workflow or deployment file, only by tests. The tables for kinds, workflow decisions, limits and the chat are written by no migration, starter or release. **Open by itself after the merge, as CARE was accepted:** a person who may post journals can confirm a due reversal by hand.

**7. Controls:** M1 is the only broken one. The list to run is below.

## Small, nothing to do before the merge
- S1. The Decisions list shows 16 workflow steps in all. For somebody who decides in two companies, 16 newer steps of one can still push out the other's. Before anybody opens the kind: a page limit per company.
- S2. `staff_workflow_choices` asks who started each waiting run before it cuts to 64. Only a cost, and only once opened.

## Controls to dispatch (143, by record)
- BATCH-265 (4): batch-265-describe-says-the-limit batch-265-described-change-is-marked batch-265-hours-come-back-as-money batch-265-old-currency-prepared
- SIGNIN-KINDS-1 (24): kinds-empty-is-today kinds-empty-sets-are-today kinds-storage-wall kinds-wall-before-staging kinds-worker-wall kinds-set-loosens-approval kinds-closed-after-approval kinds-only-the-installer kinds-one-customer kinds-owner-closed kinds-named-ruling kinds-no-second-writer sets-one-closed-member sets-hand-written-id sets-drafted-again kinds-closed-part kinds-closed-part-worker kinds-every-field-answered kinds-way-round-approval kinds-way-round-approval-worker kinds-mixed-set kinds-who-opened kinds-way-round-approval-of-edits kinds-way-round-approval-of-edits-worker
- SIGNIN-YES-1 (20): workflow-yes-ships-closed workflow-yes-closed-not-listed workflow-yes-pushes-nothing-off workflow-yes-second-person workflow-yes-own-entry-through-a-chain workflow-yes-lapsed-not-applied workflow-yes-never-a-robot workflow-yes-not-from-before-a-retry workflow-yes-decided-once workflow-yes-only-the-installer-opens workflow-yes-own-company workflow-yes-needs-to-read workflow-yes-needs-its-proof workflow-yes-exact-figures workflow-yes-covers-one-step workflow-yes-asked-again signin-item-1-runtime-writes-no-evidence signin-item-1-approval-needs-its-proof workflow-yes-other-company-hides-nothing workflow-yes-starter-is-told
- SIGNIN-CARE-1 (14): care-off-when-absent care-count-only-first care-one-failure-alone care-sweep-own-environment care-count-own-environment care-right-to-post care-exact-opposite care-not-before-its-day care-second-press care-close-says-why care-press-asks-the-right care-press-posts-what-was-read care-needs-its-ruling care-refusal-is-told
- SIGNIN-PAGE-1 (11): customize-draft-names-person customize-off-when-absent customize-closed-kind-refused customize-no-approve-answers describe-names-only describe-unreadable-type customize-author-right customize-token-is-the-persons customize-unreadable-type-refused customize-assistant-unreadable-type-refused customize-saved-unreadable-type-closed
- SIGNIN-KEY-1 (18): sk1-key-reaches-every-service sk1-no-limit-means-open sk1-two-calls-at-once sk1-lost-answer-is-free sk1-runtime-sets-the-limit sk1-reviewer-not-told sk1-chat-acts-without-a-press sk1-chat-token-not-asked sk1-chat-of-another-sign-in sk1-chat-outlives-sign-out sk1-chat-other-calendar sk1-open-when-not-set sk1-marked-change-never-live sk1-chat-opened-by-a-limit sk1-chat-for-everybody sk1-limit-of-another-company sk1-ai-employee-in-the-chat sk1-chat-reads-without-a-right
- EXT-FIELDS-1 (18): ext-posting-record-takes-a-field ext-compiler-eligibility-removed ext-built-in-field-redefined ext-money-reads-a-foreign-currency ext-shared-link-to-one-company ext-compiler-shared-link-unchecked ext-compiler-posting-record-links ext-money-rate-in-another-currency ext-agreed-price-right-not-asked ext-agreed-price-one-read-enough ext-agreed-price-copy-shown ext-agreed-price-in-a-save ext-agreed-price-in-a-total ext-agreed-price-copied-by-a-button ext-old-currency-returns ext-old-currency-draft ext-old-currency-approve ext-link-loses-currency
- Older ones whose text this batch moved (33): admit-off-needs-owner admit-approver-needs-owner batch-259-cost-in-group-titles linked-doc-admission builder-pending-competing builder-review-direct-alias builder-review-upgrade bl-shared-builtin-admitted cost-hidden-after-a-write cost-hidden-price-by-its-writer cost-hidden-in-reports logical-compiler-tenant-check-removed lcr3-unmark-terms-author-holds second-approver-replayed-patch-authored refused-decision-shown-not-applied owner-seat-changed-terms-not-applied reverse-review-names-date staff-review-without-storage-any-kind storage-change-prepared-without-storage role-submitted-after-author-lost-permission role-reviewable-after-author-lost-permission role-without-storage-not-reviewable shared-names-author-rule shared-names-author-rule-at-request shared-names-holder-count sole-owner-verifier-recheck inserter-checks-author lapsed-review-leaves-decisions review-request-grant-lost review-request-session-revoked withdrawn-review-offered staff-registry-consume-kind x42-s2-post-lock-expiry
- After M1 (1): ci9-shard-estimate-table-drift

After M2 also run the two controls that BATCH-264's missing commits bring: `batch-264-charge-beside-rent-changes` and `hn-later-step-hides-the-way`.
