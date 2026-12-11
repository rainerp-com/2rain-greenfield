# OO-2a — any open-item type can declare a carry-in for items still open at cut-over (declaration half)

Status: AMENDED (fix round done; full CI rides a train)
CI tier: pending full

Tier Critical (money: the open-item binding the kernel will post by). No Critical pathspec touched: no migration, no SQL,
no `release-verification-service.ts`. Built on `packet/ACCT-DOC-CORE` at **`4236596f`** (record base now `73d63f62`, the CORE tip merged in); CORE moved to `73d63f62` (one evidence
manifest) and was merged in (`615de2761`, no rebase; never pushed to CORE). Charter: OPENING-OPEN-ITEMS design read amendment 11 (OO-2a), with 19 and 20 (All); orchestrator
ruling D1 (opening entries dated books start - 1) and D7 (unseal with a reason until the first close) bind OO-1/OO-3, not
this half. Stops: none.

**For a shop owner:** nothing to click yet. A record type you built that is already an invoice or bill with a posting
rule can now be given a "Carry in" action in Customize (and an "Original gross" field). The action is declared and
compiled into the release, but it does nothing until OO-2b: invoking it is refused, nothing is posted, and the in-app
assistant is not offered it (no button, no assistant action) until it can run.

## Claims
1. `openItems[].carryIn {operationId, legacyGrossFieldId?}` (optional v6 key) binds `openItem.carryIn/v1` on capability
   `northstar.openitem:capability.open_item_carry_in`: the type's own item binding (with its posting rule), its ledger,
   document and due date, original gross. No tax block, ever (note §2).
2. Compile refuses by name a carry-in without the type's posting rule: `openItem.carryInWithoutPosting` (control).
3. The carry-in is its own active, person-confirmed (o1, `humanRequired`) operation that reads the item back, on the
   carry-in capability, for one type; a carry-in operation no declaration names is refused.
4. The original gross is its own optional exact-decimal field of the item at its scale, not a role field, and is
   core-written: it leaves every generic create and update and every editor (control).
5. Opt-in: a release without `carryIn` binds and floors exactly as before. A release with it floors the operation
   catalog at reader **110**; a runtime below refuses it by name ("requires version 110 and this runtime supports 109") (control).
6. Customize `declareOpenItemCarryIn {entity, legacyGrossField?}`: after `declareOpenItem` and `declareOpenItemPosting`;
   refused by name before the posting rule and on a second declaration; replays on upgrade (collision on the action).
7. Nothing executes the binding yet: no executor in the product registry (`CAPABILITY_EXECUTOR_FACTORIES`) registers the
   capability, so the gateway refuses a confirmed invocation (`NoSuchRegisteredCapabilityError`) before any executor
   prepares a grant, number or posting (test, control). A carry-in moves no state across a transition.
8. Agent discovery withholds the declared carry-in (operations and reversibility rows) while the operation catalog keeps
   it, so the assistant's pinned catalog has no "Carry in" until OO-2b (`notYetExecutable`, projections.ts) (control).

## Decisions (one line each)
- Schema version: stays v6 (an optional key, as ACCT-DOC-CORE did); no language bump (a language version is a one-way door). Next free rung taken: operation reader 110 (main tops at 106, CORE 109).
  **Departure flagged to the orchestrator:** design read amendment 11 says "take the next free schema version at build"; this half does not.
- The carry-in shares the issue's permission and read-back (Customize clones the issue action); a narrower "who may carry in" is OO-2b's if wanted.
- The binding carries the ledger now so OO-2b's adopt (outstanding = current balance) and unapply guard need no new binding version.
- Customize emits the operation (`<type>_action_carry_in`, label "Carry in"); the compiler binds an authored operation, as for issue-with-application, not a synthesized one.
- Amendment 19 (FX): until GL-CLOSE-FX FX-1 lands a carry-in posts in its own currency only; nothing here converts. Amendment 20 (list-bound decision) is ONBOARDING S4 / AIM-7b's.
- The AI drafter does not offer the member yet: dated exception in `DRAFTER_EXCEPTIONS` (since 2026-12-11, owner OO-2b) and its AI-COVERAGE row (review finding 1).
- Attribution: commit `aefbf679`'s Claude-Session trailer names the wrong session (copied); not rewritten (no force-push).

## Controls (`test/evidence/OO-2a.expected-red.json`, 5/5 killed and restored locally)
- `oo-2a-carry-in-without-posting` -> claim 2; `oo-2a-original-gross-core-written` -> claim 4 (two kills);
  `oo-2a-older-reader` -> claim 5 (two kills); `oo-2a-carry-in-has-no-executor` -> claim 7 (the unapply executor
  registered on the carry-in capability: "an executor answered the carry-in"); `oo-2a-carry-in-withheld-from-agent` -> claim 8.

## Gates (fix round, on `c1c0c00f` + record)
- Local (Node 22.23.5): typecheck, eslint (full), prettier (full), `regen-shared` (nothing to regenerate), `check:app-release`.
- `test:unit` (full suite, unshallowed clone): **1561 tests, 1560 pass, 1 fail**. The red is pre-existing on CORE
  `73d63f62` (re-run there this round): `workflow-triggers` "an open-item machine admits all nine bound moves" sees
  CORE's zero-total `settled -> void`. CORE's to fix, not OO-2a's. (A shallow clone reds 21 more on `git show <sha>`.)
- Expected-red: `run` on the OO-2a manifest, 5/5 killed for the stated reason and restored.
- PostgreSQL (sandbox recipe): `open-items` 17/17 (49 s), `open-item-issue-apply` 10/10 (78 s). No new PostgreSQL file.
- No SQL changed: no schema snapshot regenerated. Full CI: pending (rides a train; no PR from this lane).
- `check-records`: one report-only warning, the "CI tier" line wording (build mode, not failing).

## Test it yourself
1. `node --import tsx --test test/unit/open-item-carry-in.test.ts` (under a minute): a fee note with a posting rule
   declares "Carry in"; without the rule it is refused `openItem.carryInWithoutPosting`; a runtime at 109 refuses the release.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/OO-2a.expected-red.json`: five reds, each restored.

## Filed
- OO-2b: dropping `carryIn` (or its original-gross field) in a later release is not refused by `openItemRoleChange`; decide with the executor.
- OO-2b (review finding 4): reader 110 is spent on the declaration, so a 110 binary admits a carry-in release it cannot
  execute (refused at invocation, safe). The executor takes its own operation rung (next free) so an older binary refuses by name.
- OO-2b: un-withhold the carry-in from agent discovery (`notYetExecutable`) when its executor registers.
- OO-2b: the carry-in's review preview and executor must refuse a type whose posting rule is gone at run time (binding read, not re-checked).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OO-2a","base":"73d63f623ec0f7446149c20f854c078036ccd6ad","head":"33ef5030e90ac29db9b50f03ccf9994676599249","changedPaths":["docs/execution/audits/AI-COVERAGE.md","docs/execution/packets/OO-2a.md","docs/execution/reviews/OO-2a-review.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/engine-transition-moves.ts","packages/canonical-model/src/open-item-schema.ts","packages/canonical-model/src/open-item.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/open-item.ts","packages/customization/src/open-item-role.ts","packages/customization/src/patch.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/open-item-capability-executor.ts","test/architecture/engines.manifest.json","test/architecture/repository-hygiene.test.ts","test/evidence/OO-2a.expected-red.json","test/helpers/open-item-fixture.ts","test/helpers/reachability-producers.ts","test/unit/customization-upgrade.test.ts","test/unit/open-item-carry-in.test.ts"],"symbols":[{"path":"packages/canonical-model/src/open-item.ts","name":"declaresCarryIn"},{"path":"packages/canonical-model/src/open-item.ts","name":"isOpenItemCarryIn"},{"path":"packages/canonical-model/src/open-item.ts","name":"bindOpenItems"},{"path":"packages/customization/src/open-item-role.ts","name":"applyDeclareOpenItemCarryIn"},{"path":"packages/customization/src/open-item-role.ts","name":"DeclareOpenItemCarryInSchema"},{"path":"packages/compiler/src/projections.ts","name":"notYetExecutable"}]}
```
