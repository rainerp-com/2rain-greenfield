# ACCT-DOC-CORE — one confirmation issues a credit item and applies it, a zero total voids, a stock line refuses expense

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)
Critical: migration 0141 (next free on base `5ea65f0fd`, renumbered at integration) · operation reader 109 · stops: none.
Design: `docs/design-notes/ACCT-DOC-POSTING.md` and its design read + ruling (`origin/packet/ACCT-DOC-POSTING-DESIGN` `ec3ea790`),
amendments 1, 6-9, 15-17. X35 pinned at `docs/design-notes/X35-FIRST-PARTY-OPEN-ITEMS.md` (amendment 1).

## Claims
1. Issue-with-application (`openItem.issueApply/v1`, declared by `openItemApplications[].issueWithApplication`): one person
   confirmation; one grant per leg (the issue leg is the confirmation grant; the apply leg is derived from it and consumed by
   `platform.open_item_consume_leg` under the issue's invocation); one journal entry, the issue's, through
   `north_star_internal.ledger_write_entry`; one application; no batch writer, no second writer call per transaction.
2. Neither end commits alone: `north_star_internal.open_item_verify_legs` (deferred, both legs) refuses `openItemPost.legMissing`
   or `openItemPost.applicationMissing` unless both legs, the issue's disposition and the live application for the issued total exist.
3. A replayed confirmation returns the first receipt: one entry, one application, two consumed grants sharing one invocation.
4. Zero-total void: a settled item whose total is zero, with nothing applied, voids; its supplied claims are released and its
   void disposition is `zeroTotal`. This now applies to EVERY declared type (amendment 7): a settled zero item that refused
   `openItem.notOpen` now voids. An item with anything applied still refuses.
5. Stock-bill guard, in `open_item_post_plan`: a line declared stock-moving (`counterRole.stockLineFieldId`, a yes/no line field) in
   a company in `platform.stock_accounting_companies` refuses every expense-class counter with
   `openItemPost.stockLineExpense: <role>`; preview and post refuse alike. Not enrolled, or not stock: unchanged.
6. Opt-in by declaration: a release declaring neither keeps its operation bindings and reader floor; the plan, facts, binding lookup
   and deferred check read nothing new for it. A runtime below operation reader 109 refuses the new contract by name.
7. Generic: the migration and the kernel code name no record type; the proof runs on the tenant fixture (fee notes and receipts).

## Decisions
- Each leg of the combined binding is its capability's own binding; `open_item_post_binding` unwraps it, so the poster, the
  card guard and the existing apply check run unchanged code on it.
- The combined path takes the counterparty lock first, then issue's header lock, then apply's sorted item locks (apply's order).
- One transition per record per command (`netMoves`): the combined source records draft -> settled, as a zero issue already does.
- The combined operation needs a reviewed grant (`requiresIssueReview`), but its review screen needs the target, which the review
  request does not carry: `prepareIssueReview` refuses it, so no door confirms it before S1 builds that screen. Tests preview
  through the source's own issue operation (same plan, same digest).
- Zero-total issue-with-application refuses (`openItem.amountInvalid`) and rolls back the issue. Amendment 15: the combined
  operation is person-confirmed with a reviewed grant, so the assistant may draft but never confirm it.
- Customize has no member for the stock flag yet (S2 adds it with the Purchasing declarations). A Customize-built bill given the
  flag as data binds it (unit test); the plan is generic, so it gets the same refusal.
- The guard applies in both directions (an expense counter on a receivable is rare) and names the refused role.
  Pre-tenant (ADR-0066): no storage change.
- Nine controls whose live statement moved into 0141 (`g12-closed`, `g12-disposition`, `g12-mixed`, `x2-rollback`,
  `g12-s2-exact-component`, `g12-s2-missing-map`, `g12-s3-payable-side`, `g12-s3-recoverable-component`, `x22-bill-counters`)
  are retargeted with unchanged text (CONTROL-ROT-2 gate green).
- Test shortcuts: stock enrolment and the zero item's supplied claim are direct rows; both benches (one database) declare Stock.

## Controls (`test/evidence/ACCT-DOC-CORE.expected-red.json`)
- `acct-doc-core-one-end-alone` -> claim 2 (receivable and payable "neither end commits alone").
- `acct-doc-core-replay` -> claim 3 (both directions; a replay under a fresh trust key refuses `openItem.recordChanged`).
- `acct-doc-core-zero-total-void` -> claim 4 (both directions; `openItem.notOpen`).
- `acct-doc-core-stock-line-expense` -> claim 5 ("a stock line posted to expense in an enrolled company").

## Gates
Local, on `bcbfba7dd` unless named. typecheck, `eslint .`, `prettier --check .` clean. `test:unit` 1449/1464: 14 reds
read `git show 9853af4f…` (history this clone lacks; they fail before packet code runs), 1 was this packet's (the
workflow pin of the open-item moves, fixed in `bcbfba7dd`; WORKFLOW-3-s1 controls re-run 2/2).
PostgreSQL (sandbox recipe): `open-item-issue-apply` 9/9 in 85 s, tagged postgres-64 at 170 s (270 -> 440 of 480; reachability green).
Controls (local runner): ACCT-DOC-CORE 4/4 killed as declared and restored (`4236596fe`); the ten retargeted (`g12-closed`,
`g12-disposition`, `g12-mixed`, `g12-s2-exact-component`, `g12-s2-missing-map`, `g12-s3-payable-side`,
`g12-s3-recoverable-component`, `x2-rollback`, `x2-v2`, `x22-bill-counters`) 10/10 (`73d63f623`); `validate`: 1916 entries live.
Inherited suites green as those runs' restored phases (open-item-posting, taxed, payable, workflow-engine-transition,
stock-ledger-gates); the new file re-runs closed period, apply bound, company wall, void mirror and replay on the new path.
Byte-identical: six existing fixture variants compile identically on base and head; `check:app-release` green. Schema:
`db/schema.snapshot.json` regenerated (141 migrations); the fresh-tenant replay snapshot regenerates identical.
Discovery 48/49/50 (local, alone, 90 s limit unchanged): base 18.9/20.9/43.8 s, head 21.0/20.8/43.8 s.
Not run here: the full PostgreSQL matrix and browser tiers (full CI rides a train).

## Test it yourself
1. `node --import tsx --test test/unit/open-item-issue-apply.test.ts` — 6 pass: the combined binding is the issue binding plus
   the apply binding; a release without it keeps its bindings and floor; a 108 reader refuses "requires version 109".
2. With PostgreSQL (sandbox recipe in the charter):
   `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/open-item-issue-apply.test.ts` — 9 pass in about 90 s:
   a 4.00 receipt applied to a 10.00 fee note in one confirmation leaves the note at 6.00, the receipt settled, ONE entry
   (Dr undeposited funds 4.00 / Cr receivable 4.00; payable mirrored) and one application; a faulty apply refuses at commit with
   `openItemPost.applicationMissing`; a 0.00 fee note voids; a Stock line on expense in an enrolled company refuses by name.

## Filed: the combined review screen (target in the review request) is S1's; the Customize stock-flag member is S2's.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ACCT-DOC-CORE","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"bcbfba7dd417f2a466ab3fa680a83b8fc01f05ae","changedPaths":["db/migrations/0141_open_item_issue_apply.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/engine-transition-moves.ts","packages/canonical-model/src/open-item-schema.ts","packages/canonical-model/src/open-item.ts","packages/canonical-model/src/reader-rungs.ts","packages/postgres-provider/src/open-item-capability-executor.ts","packages/runtime/src/semantic-operation-gateway.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCT-DOC-CORE.expected-red.json","test/evidence/G12-DOCUMENT-POST-s1.expected-red.json","test/evidence/G12-S2-TAXED-POST.expected-red.json","test/evidence/G12-S3-PAYABLES.expected-red.json","test/evidence/WORKFLOW-3-s1.expected-red.json","test/evidence/X2-POSTING-WORKFLOWS.expected-red.json","test/evidence/X22-S1A-GATES.expected-red.json","test/helpers/open-item-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/open-item-issue-apply.test.ts","test/unit/open-item-issue-apply.test.ts","test/unit/workflow-triggers.test.ts"],"symbols":[{"path":"packages/canonical-model/src/open-item.ts","name":"isOpenItemIssueApply"},{"path":"packages/canonical-model/src/open-item.ts","name":"declaresIssueApplyContract"},{"path":"packages/canonical-model/src/open-item.ts","name":"ISSUE_APPLY_OPERATION_READER"},{"path":"packages/postgres-provider/src/open-item-capability-executor.ts","name":"applyLegGrant"},{"path":"packages/postgres-provider/src/open-item-capability-executor.ts","name":"netMoves"}]}
```
