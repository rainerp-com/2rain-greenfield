# MENU-VISIBILITY-1 — hide a list from the menu with a Customize change

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-22, `packet/MENU-VISIBILITY-1` from `origin/packet/BATCH-251L` `cacd284d7`. Tier: Critical (`db/migrations/**`): one read is owed.
Migration `0223_staff_review_menu_change` and reader rung 120 are provisional (BATCH-252 also has a 0223). No permission, role, grant or table added or widened. Slice 5 (starter) is not built.

## Start (what exists, what is missing, the slice)
- Exists: the menu is compiled from `workspace.membership` (`projections.ts`); the same rule was written four times. `contextual` is refused for a list that owns pages, `setup` only moves it to Settings, `retired` breaks links. Nothing hides a list (no `menuHidden`, no such kind on the base).
- Exists: staff review showed a change without storage only for `saveStaffRole` (0195, 0217).
- Missing: a stored choice, one menu rule, a change kind, its review path, a form.
- Slice: one kind any list or launcher can use, owner-built ones included.
- Follow-ups: slice 5 (the starter's filled-in choice); queues for the starter's lists; two menu changes of the same size have the same title ("Menu: 1 list hidden": the payload holds IDs; the review names the lists); Today with every queue hidden still says "Pick a queue to start".

## Claims
1. `saveMenuVisibility {hide, show}` writes `workspace.menuHidden: true` and nothing else; showing removes the key and the bytes are as before. Never `false`, never defaulted (ADR-0047 §7, no language version). Showing goes live also when the company had published an earlier change of its own (journey): APPROVAL-ADMIT-1's finding B, an earlier version refused under another parent, does not occur here, because each release root on the chain differs (measured over hide, show, hide, show, hide).
2. Refused in plain words: nothing chosen, a list named twice, an unknown list, no change, the page the application opens on, the last list.
3. One rule, `isMenuSurface` (`canonical-model/src/menu-visibility.ts`), replaces the four copies: compiler, manifest check, shell, conformance. An empty group goes.
4. With five or fewer entries the compiled tree is null; the menu still omits hidden lists and the application opens on Today.
5. A queue is neither drawn nor read while its list is hidden (`launcherQueues`, at every read of `launcher.tiles`), and returns with it. Its declaration is not edited. Metric cards stay.
6. Placement only: a hidden list opens by its address with the same answer as before, for the owner and for a person with no role. The form, the preview, the review and the assistant's guidance all say hiding does not restrict access.
7. An older runtime refuses a release that hides a list (rung 120, also checked at release admission).
8. A platform update replays the choice; a hidden list it removed needs nothing; a list it adds is shown.
9. Staff review admits the kind by name and exact shape (`staff_reviewable_without_storage`, the named list of APPROVAL-ADMIT-1; ADR-0081 amended). A set, any other kind or key stays refused. It works with `STAFF_ERP_DRAFTING=no-storage`.
10. The preview names each list, its queues and its records in the company being viewed (archived left out, other companies not counted); a count that cannot be read says "unavailable", never zero.
11. The Menu panel, the declarative form and the assistant propose the same change; a scored assistant case (MV01), no exception. No model was called.

## Decisions, one line each
- A choice names only real changes: a list already hidden, or already shown, is refused rather than ignored.
- "Today" is found by the landing rule, not by name; hiding so many lists that another launcher would open first is refused by the same check.
- The landing page of a release with a null tree is now its first launcher or first menu entry, not its first surface of any kind.
- Turning a list contextual (`apply/line-stock.ts`) also drops the key.
- `staff_release_terms` is restated from 0217 with the one clause changed; whoever restates it next starts from 0223. APPROVAL-FORM-2 adds its kind to the same helper.

## Controls (`test/evidence/MENU-VISIBILITY-1.expected-red.json`), all 10 run red and restored in the sandbox
menu-change-widens-a-role · menu-hidden-list-unreachable · menu-last-list-hidden · menu-today-hidden · menu-older-reader-serves-hidden-list · menu-few-lists-open-elsewhere · menu-queue-of-hidden-list-drawn · menu-update-blocked-by-removed-list · menu-review-any-shape · menu-panel-without-customize-grant.
Older controls re-pointed to 0223, same mutation, NOT run here (orchestrator): BUILDER-REVIEW-1 `builder-review-direct-alias`, `builder-review-upgrade`; LABOUR-COST-1 `lcr3-unmark-terms-author-holds`; OWNER-SEAT-2 `second-approver-replayed-patch-authored`; ROLE-PUBLISH-SIGNED-1 `staff-review-without-storage-any-kind` (new text), `role-reviewable-after-author-lost-permission`, `role-without-storage-not-reviewable` (new text), `storage-change-prepared-without-storage` (new text, in the service); STAFF-APPROVAL-MERGE-1 `lapsed-review-leaves-decisions`; STAFF-DRAFTS-1 `withdrawn-review-offered`.

## Gates
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (4889 entries, 438 manifests), language-coverage preflight: green.
- PostgreSQL, sandbox 16.16 through `fake-docker.sh`, Node 22.22.2, all green: `owner-clicks-menu` 1/1 (263 s: three changes hidden, hidden, shown, each approved by passkey and live, deployed processes), `staff-menu-review` 1/1 (129 s), and because 0223 restates `staff_release_terms`: `staff-published-assignment-part-3` 1/1, `staff-review-requests` 1/1, `staff-storage-refusal` 2/2, `by-name-narrows-holders` 1/1, `staff-second-approver` 1/1. The first two ran again at the final merged code. The other five ran before the last edits (the Menu panel's provider, tests, this record) and before the merge below.
- `migrations.test.ts` 7/10 here with the committed snapshot. The same three fail on the untouched base: this sandbox orders two `attest_booking_approval` overloads differently. With a snapshot generated here it is 10/10. Those reorderings are not committed; the committed snapshot adds the new function and the new body only. CI should regenerate it.
- `origin/packet/BATCH-251L` gained three billing commits and was merged once before the final gates (conflict in the derived ci.yml only, regenerated); after it, typecheck, `menu-visibility`, reachability, live-target, `--check` and `validate` and the two menu PostgreSQL files were run again.
- Unit and contract: `menu-visibility` 10/10, `customization` 78, `customization-upgrade` 112, `surface-runtime-contract` 87, `ai-builder-parity` 22, `change-kind-descriptors` 52, `customization-ai-draft-gates` 11, `change-title` 5, `learn-tour` 8, architecture (grammar 28, seam 8, reachability 25, live-target 13), all `test/compiler`. `repository-hygiene` 12/13: its lock test needs a real `docker ps`. `performance-budget` missed its time budget beside three other runs and passes alone (976 ms of 5000).
- NOT verified: full CI; the Playwright suites; the re-pointed older controls; case MV01 against a real model; a real platform update that removes a hidden list (replayed in unit tests only); the peak test-database size (the fixture uses `LINEAGE_INSTALL_VOLUME`).

## Test it yourself
1. Sign in as the owner. Open Sales orders and copy its address. Open a location, More, Customize, then Menu.
2. Tick "Sales orders (Sales)", Preview menu: it names the list, "To ship (Today)" and the number of orders, and says hiding does not restrict access.
3. Save draft, Send for review, approve on Decisions. Sales orders leaves the menu and To ship leaves Today. The copied address still opens the list.
4. Customize, Menu, tick it under "Hidden now", send and approve: both return.
5. Tick every list: "At least one list stays in the menu."

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"MENU-VISIBILITY-1","base":"b242149d0047c6d04523366251aa32a676163f60","head":"8c66e7c402ee3a0c182c0b82be39f2a9a3bd205d","changedPaths":[".github/workflows/ci.yml","apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/staff-menu-screen.ts","apps/web/src/surface-contract.ts","apps/web/src/surface-launcher.ts","apps/web/src/surface-runtime.ts","db/migrations/0223_staff_review_menu_change.sql","db/schema.snapshot.json","docs/decisions/ADR-0081-staff-sign-in-and-decision-authority.md","docs/execution/audits/AI-COVERAGE.md","docs/execution/packets/MENU-VISIBILITY-1.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/menu-visibility.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/canonical-model/src/surface-workspace.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/apply/menu-visibility.ts","packages/customization/src/apply/shared.ts","packages/customization/src/change-kinds/index.ts","packages/customization/src/change-kinds/save-menu-visibility.ts","packages/customization/src/change-member.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/upgrade-replay.ts","packages/dev-tooling/src/surface-grammar-conformance/index.ts","packages/postgres-provider/src/change-title.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/staff-menu-draft.ts","scripts/run-matrix.sh","test/agent/build-eval-cases.ts","test/agent/build-eval.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-REVIEW-1.expected-red.json","test/evidence/LABOUR-COST-1.expected-red.json","test/evidence/MENU-VISIBILITY-1.expected-red.json","test/evidence/OWNER-SEAT-2.expected-red.json","test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json","test/evidence/STAFF-APPROVAL-MERGE-1.expected-red.json","test/evidence/STAFF-DRAFTS-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/MENU-VISIBILITY-1.json","test/helpers/owner-clicks-designs.ts","test/helpers/owner-clicks.ts","test/helpers/reachability-producers.ts","test/postgres/owner-clicks-menu.test.ts","test/postgres/staff-menu-review.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/change-title.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/learn-tour.test.ts","test/unit/menu-visibility.test.ts"],"symbols":[]}
```
