# ACCT-DOC-CORE — one confirmation issues a credit item and applies it, a zero total voids, a stock line refuses expense

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48895631242
Critical: migration 0149 · operation reader 112 (TRAIN-10; were 0141 and 109) · stops: none. Review: `docs/execution/reviews/ACCT-DOC-CORE-review.md`.
TRAIN-10 (integrator): renumbered after ME-3a (0145, rung 111) and TRAIN-4 (rung 110), every reference moved; writer order ME-3a ->
ACCT-DOC-CORE -> REVERSE-1 kept (CORE replaces no ledger function); the unit non-passing count on the train: see `TRAIN-10.md` Gates.
Design: `docs/design-notes/ACCT-DOC-POSTING.md` and its design read + ruling (`origin/packet/ACCT-DOC-POSTING-DESIGN` `ec3ea790`),
amendments 1, 6-9, 15-17. X35 pinned at `docs/design-notes/X35-FIRST-PARTY-OPEN-ITEMS.md` (amendment 1).

## Claims
1. Issue-with-application (`openItem.issueApply/v1`, declared by `openItemApplications[].issueWithApplication`): one person
   confirmation; one grant per leg (the issue leg is the confirmation grant; the apply leg is derived from it and consumed by
   `platform.open_item_consume_leg` under the issue's invocation); one journal entry, the issue's, through
   `north_star_internal.ledger_write_entry`; one application; no batch writer, no second writer call per transaction.
2. Neither end commits alone: `north_star_internal.open_item_verify_legs` (deferred, both legs) refuses `openItemPost.legMissing`
   unless both legs were consumed together with the issue's disposition, and `openItemPost.applicationMissing` unless the live
   application for the issued total exists AND is the target and application ID the person confirmed on the issue leg.
   `platform.open_item_consume_leg` refuses `openItem.approvalRequired` without a lead consumed in this transaction for a
   declared combined operation, or for another person.
3. A replayed confirmation returns the first receipt: one entry, one application, two consumed grants sharing one invocation.
4. Zero-total void: a settled item whose total is zero, with nothing applied, voids; its supplied claims are released and its
   void disposition is `zeroTotal`. This now applies to EVERY declared type (amendment 7): a settled zero item that refused
   `openItem.notOpen` now voids. An item with anything applied still refuses.
5. Stock-bill guard (BILL-CLAIM amendment 1, folded in by the ruling): `counterRole.stockLineFieldId` (yes/no flag) plus one member
   `counterRole.stockLines { itemFieldId, quantityFieldId, receiptLink }` (the lines' item link, stored quantity, receipt link).
   One shared function, `north_star_internal.open_item_stock_line(company, line)`, decides a stock line: enrolled company AND
   (flag true OR receipt link set OR item named and (item has a movement there OR item not declared non-stock)). No item policy
   is declared yet, so every named item is stock (fails closed); a line naming no item is stock only by flag or receipt (amdt 20).
   `open_item_post_plan` refuses every expense-class counter on such a line with `openItemPost.stockLineExpense: <role>`, preview
   and post alike, both directions. BC-1a/BC-1b consume this member and function; they do not re-add them.
6. Opt-in by declaration: a release declaring none of the three keeps its operation bindings and reader floor; its plan and facts
   read nothing new (`item`/`receipt` keys absent, digest unchanged). The deferred check now loads the operation catalog for every
   consumed issue or apply grant (review 8): behaviour for undeclared releases is unchanged, the read is new. A runtime below
   operation reader 109 refuses a release declaring any of the three (`stockLines` alone included).
7. Generic: the migration and the kernel code name no record type; the proof runs on the tenant fixture (fee notes and receipts).

## Decisions
- Each leg is its capability's own binding (`open_item_post_binding` unwraps it): poster, card guard, apply check unchanged.
- Lock order (review 6): counterparty, source and target rows in apply's sorted order, then the writer's counter (as every path).
- `netMoves`: the combined operation declares and records draft -> settled on its source (review 7); the run-time direction
  recheck covers its apply leg (review 9).
- `itemFieldId` and `receiptLink` name the lines' reference relations (the item and the receipt are links in this model).
- The combined operation needs a reviewed grant; `prepareIssueReview` refuses it until S1 builds its screen (target in the request).
  Amendment 15: the assistant may draft but never confirm it.
- Zero-total combined refuses `openItem.amountInvalid` before any write (no number, entry, disposition, application; draft rev 1).
- No Customize member yet for the flag or stockLines (BC-3b); given as data they bind, and the plan refuses generically.
- Review 10 noted (`replay`, `zero-total-void` red on a refusal name; both assert stored facts). Review (b): BC-1b, P2P-3a,
  ME-3b, FX-3 copy this body of open_item_post_plan / open_item_post_facts. Nine retargeted 0141 controls keep their text.

## Controls (`test/evidence/ACCT-DOC-CORE.expected-red.json`, 15; all red as declared and restored)
- Claim 2: `one-end-alone` (4), `leg-consumed` (12: every combined confirmation refuses `legMissing` without the leg's consumption),
  `leg-missing` (2), `lead-transaction` (1), `confirmed-application` (2: a target or ID the person did not confirm).
- Claim 3 `replay` (2) · claim 4 `zero-total-void` (2) · zero-total combined `zero-total-issue-apply` (2: `amountInvalid`).
- Claim 5: `stock-line-expense` (2), `r5-stocked-item` (2: an item on an unflagged line posts to expense), `undeclared-facts` (2).
- Claim 6 / review 6, 7, 9: `stock-lines-floor`, `lock-order` (2), `declared-move`, `direction-recheck` (1 each).

## Gates (fix round, local, code head `725feeee`; controls on `1a96c7fa`/`7cba5540`, same code)
typecheck, `eslint .`, `prettier --check .` clean; `regen-shared --check` current; `validate` 1927 entries live; language
coverage green (decisions file added; two of its kinds were owed since BUILT). `test:unit` 1447/1468: 17 reds are `git show` of
history this clone lacks, 4 are those files' load failures; none touches open items. Preflight `records`, `surface`,
`lock-observability` red here on the same history/root causes (lock-observability red on main too).
PostgreSQL (sandbox recipe): `open-item-issue-apply` 20/20 in 95 s (estimate 170 -> 190 s; postgres-64 460 of 480); inherited
green: open-item-posting 9/9, taxed 10/10, payable 8/8, stock-ledger-gates 7/7, workflow-engine-transition 7/7, open-items 17/17.
Controls (local runner): 15/15. Schema: `db/schema.snapshot.json` regenerated; fresh-tenant replay snapshot identical.
Discovery 48/49/50 alone (90 s limit unchanged): 20.0/21.5/44.7 s (last round 21.0/20.8/43.8). Not run: full matrix, browser.

## Test it yourself
1. `node --import tsx --test test/unit/open-item-issue-apply.test.ts` — 9 pass: bindings, floors (109, stockLines alone too),
   stockLines binder refusals, the combined direction recheck.
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/open-item-issue-apply.test.ts` — 20 pass in about 95 s: a
   4.00 receipt applied to a 10.00 fee note in one confirmation (one entry, one application); a 0.00 combined refuses
   `amountInvalid`; legMissing and consume_leg refusals; an item on an unticked line refuses expense; target locked first.

## Filed: the combined review screen (target in the review request) is S1's; the Customize stock-lines member is BC-3b's.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ACCT-DOC-CORE","base":"c42d0f1066606b04ce34ea9d272ac9e7e3dae086","head":"725feeee44aa816350b027f7942cbb824425bf2b","changedPaths":["db/migrations/0149_open_item_issue_apply.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/engine-transition-moves.ts","packages/canonical-model/src/open-item-schema.ts","packages/canonical-model/src/open-item.ts","packages/canonical-model/src/reader-rungs.ts","packages/postgres-provider/src/open-item-capability-executor.ts","packages/runtime/src/semantic-operation-gateway.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCT-DOC-CORE.expected-red.json","test/evidence/G12-DOCUMENT-POST-s1.expected-red.json","test/evidence/G12-S2-TAXED-POST.expected-red.json","test/evidence/G12-S3-PAYABLES.expected-red.json","test/evidence/WORKFLOW-3-s1.expected-red.json","test/evidence/X2-POSTING-WORKFLOWS.expected-red.json","test/evidence/X22-S1A-GATES.expected-red.json","test/fixtures/g2/language-conformance/decisions/ACCT-DOC-CORE.json","test/helpers/open-item-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/open-item-issue-apply.test.ts","test/unit/open-item-issue-apply.test.ts","test/unit/workflow-triggers.test.ts"],"symbols":[{"path":"packages/canonical-model/src/open-item.ts","name":"isOpenItemIssueApply"},{"path":"packages/canonical-model/src/open-item.ts","name":"declaresIssueApplyContract"},{"path":"packages/canonical-model/src/open-item.ts","name":"ISSUE_APPLY_OPERATION_READER"},{"path":"packages/postgres-provider/src/open-item-capability-executor.ts","name":"applyLegGrant"},{"path":"packages/postgres-provider/src/open-item-capability-executor.ts","name":"netMoves"}]}
```
