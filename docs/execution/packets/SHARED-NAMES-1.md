# SHARED-NAMES-1 — A one-company role may see the names of records every company shares, and nothing else of them

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SHARED-NAMES-1` from `packet/BATCH-253`, with older-controls-254, REPAIR-EDGES-1 and APPROVAL-FORM-2 `80cc687ae` merged. Design: `claude/design-SHARED-LISTS-1`, slices 3 and 4, narrowed to NAMES ONLY as the owner agreed on 2026-12-22. Critical: migration 0233 (provisional; follows APPROVAL-FORM-2's 0231 and 0232), operation reader 144 (provisional).

## Today, missing, slice
- **Today:** a role is held in one company, and a read that names no company needs a role held in every company (`current-policy.ts`, `evaluate`). SHARED-LISTS-2 opens such lists with "not shown to you".
- **Missing:** a way for the owner to let a role see those names, without the rest of the record.
- **Slice:** one box on the role, off by default. **Left out:** see Follow-ups.

## Review round 1 (REVISE `ff66a5127`), answered
- **B1, true, seen red first** (unit and PostgreSQL, with the review's Job site and People): the box opened an address and a phone. Now it opens no record type the owner built and no line table, by list, record, search, resolve, page or link. Form, preview, approver's text and drafter say "Record types you built stay hidden"; preview and approver's text name them.
- **A box per type is not built** (ruling, point 4). The stored mark is one yes/no and one grant pair, and the policy answers one yes/no. A box per type and field needs one more grant pair for each, and an answer that names the field. Listed under Follow-ups.
- **"Every other field stays hidden" was also untrue for a role that reads items.** See F2. The sentence now names the pages that are the exception, worked out from the release for the role's own permissions.
- Small notes taken: the text beside the box lists the other shared types; "Party" reads "(contacts)"; the names page says when it stops at 1,000 records; the sentence about the assistant below is corrected.

## Built
1. **What a name is:** one closed list, `packages/canonical-model/src/shared-names.ts`. Item: SKU, name, unit. Contact: number, name. Location, tax code, price list: code, name. Item alias: the alias. Never a record type the owner built, a line table, the companies, addresses, contact roles, prices or price list assignments. A field that is not listed is hidden, so a new field starts hidden.
2. **The decision stays a refusal.** The policy still says DENY and adds "the name may be seen" when one live role holds both the read and the mark. Every reader that does not know this refuses as before: files, history, totals, reports, generated documents, the assistant's reads of a whole record, direct requests, workflows, AI employees.
3. **Readers that know it** (`semantic-query-gateway.ts`): a list's or line's link name; and list, record, search and resolve when the caller says it can show a name alone. Those run on a definition that holds only the names, so a hidden field cannot be read, searched, sorted, filtered or summed; the answer is cut to the names once more.
4. **Pages:** link columns, record headers and lines, task and form pickers, review labels, the printed page and a list's CSV show the names. The shared type's own list and record are a page of their own: names, and "not shown to you" for every other field; no actions, files, history or figures.
5. **The role:** `sharedNames: true`, refused with "all permissions". The mark is one more pair in the role's version (`staff_role_catalog`). The form's preview, the reviewed change and Decisions say what it opens, "also the names of your other companies' customers and suppliers", and what stays hidden. The drafter can propose it.
6. **Who may write and give it:** the author must hold what the role names in every company, or hold it in a role that is marked itself (draft, request, review and go-live). Giving it is 0118's rule unchanged: a person needs every pair, the mark included.
7. Migration 0233: two small functions, and `staff_role_catalog` (0192), `staff_role_holder_losses` (0207), `staff_review_refusal` (0223) and `staff_release_terms` (0231, APPROVAL-FORM-2's body) restated with the marked lines only. No table, no grant to a database role.

## The technician's day, clicked (`owner-clicks-shared-names`)
Blank company, deployed processes, the two known hosting debts. Without the box the technician sees no customer, part or place. The owner makes a new version with the box, approves it; nothing changes until it is assigned; then the technician reads customer and part by name and **prepares the parts slip without the owner**. Items, Contacts, Locations and the customer's and product's own pages show names only: the credit limit and standard cost the owner had typed are not in the page. The owner takes the box off: at the technician's next click the names are gone.
- **Still stops them:** confirming the take shows its cost and reads receipts and bills. That is the owner's open choice (REPAIR-EDGES-1, A to D); not touched, not clicked here.
- Another company's order is refused in `shared-names` (PostgreSQL), not by clicking: a second company with its own order is not set up in the journey.

## Found
- **F2, older than this packet, for the owner.** A role held in one company that may read items opens "Stock by item" and "Buying worklist" in that company, and those lists answer with the WHOLE item, standard cost and prices included, with the box or without it (`shared-names-owner-built`, third part). So the box opens no cost, but the technician's standard cost is not closed there. Not changed: closing it narrows roles that exist today. "Inventory value" is refused to such a role.
- **F1, not reachable by a person today.** A one-company role that names a shared read is given the WHOLE record when a request carries a company the query never declared (`{ recordId, legalEntityId }`): the policy counts any such key (`extractLegalEntityScope`). Two internal readers use it on purpose (`document-stock-executor.ts`, `ledger-report-read-model.ts`). Pages and the assistant build their own arguments, and `AuthenticatedSemanticQueryApiAdapter` is wired to no app. It is older than this packet and does not depend on the box. It must be closed before a query API is opened. Not changed here: the internal readers need a ruling first.
- On the technician's slip, "Returns" says "Section unavailable": the role does not name that read.

## Owner may change
- The box is one for all the shared types a role names. Contacts stay closed to a role that does not name "party read".

## Follow-ups
- A box for each record type the owner built ("Also show Job site by its field Address"), bound to that field: needs a grant pair per type.
- MERGE-RECORDS-1 adds a document number to record labels: a holder of names only must not get it (join note).
- The document editor's line picker still refuses (it also fills prices from the item). A customer picker limited to customers is refused, because the contact's role is not part of the name. The assistant's lists show linked names to such a person, but it does not list the shared records themselves.
- The assignment terms on Decisions list the mark by its ID; the words are on the role's approval.
- The rule in the draft step (`undelegablePermission`) has no red of its own; the two database rules have.

## Controls (`test/evidence/SHARED-NAMES-1.expected-red.json`, 17)
shared-names-needs-the-mark, -same-role, -same-role-on-a-page, -not-the-companies, -only-reads, -under-a-ceiling, -asked-for, -field-limit, -hidden-field-searched, -author-rule, -author-rule-at-request, -holder-count, -preview-loss, -says-customers; round 1 adds -no-owner-built-type, -says-owner-built-hidden, -says-what-is-not-hidden. The 14 older ones ran red and restored before round 1. Run again after it, red and restored, 7: the three new ones, -hidden-field-searched (new text), -field-limit, -not-the-companies, -asked-for.
**Re-pointed, not run again here.** To 0233, 16: admit-off-needs-owner, admit-approver-needs-owner, builder-pending-competing, builder-review-direct-alias, builder-review-upgrade, lcr3-unmark-terms-author-holds, second-approver-replayed-patch-authored, staff-review-without-storage-any-kind, role-submitted-after-author-lost-permission, role-reviewable-after-author-lost-permission, role-without-storage-not-reviewable, inserter-checks-author, lapsed-review-leaves-decisions, review-request-grant-lost, review-request-session-revoked, withdrawn-review-offered. New text in the same place, 2: role-usable-in-another-company, role-draft-delegation-check-removed.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16 through fake-docker, vendored zone data)
**Round 1, on the fixed code:**
- PostgreSQL, green: `shared-names-owner-built` 4 (new, 45 s), `shared-names` 9, `shared-names-role` 1, `shared-list-names` 6, clicked `owner-clicks-shared-names` 1 (641 s with other tests beside it).
- Unit, agent and integration files that name what changed: 76 files, 1461 tests; one red (`record-import-task`, it needs a committed tree), green after the commit. `shared-names` 7.
- Architecture, all files: one red was mine (shard 154 over its budget; the new file moved to 207), green since. The rest are sandbox-only: container guard 3, lock deadline 1, lease 2.
- Typecheck, production build (`tsconfig.build.json`), eslint, prettier, `regen-shared --check`, `check:app-release`, `check:release-lineage`, `check:boundaries`, `check-expected-red` (5126 entries): clean.
- The other PostgreSQL files listed next were not run again on this code.

**Before round 1:**
- **New files, green.** PostgreSQL: `shared-names` 9 (last code), `shared-names-role` 1, clicked `owner-clicks-shared-names` 1 (451 s alone, last run before the names page's renderer was moved within its file). It is over 300 s and not split: it carries one company through three versions of one role. Unit `shared-names` 4.
- **PostgreSQL files on the changed paths, green:** shared-list-names 6, staff-review-requests 1, by-name-narrows-holders 1, staff-company-memberships 18, staff-review-approval-change 1, staff-approval-draft 1, permission-by-name 1, staff-published-assignment parts 1 and 3 (the three refusals of part 1 unchanged), named-approver-standing 1, workflow-engine-transition 7, owner-clicks-repair 1. They ran before the names question was routed by release.
- Unit, whole suite: 3490 of 3493. The three reds were this packet's (routing by release, the button list, shard packing); fixed, each file green since. Integration: semantic-gateways 52, surface-data-binding 172, legal-entity-scope 12; surface-runtime-contract 92.
- Architecture: all files, 391 tests. The five reds of this packet's making are fixed or were a tree I was editing, and their files are green since. Six are left, all sandbox-only and named by earlier lanes (container guard 3, lock deadline 1, lease 2).
- Typecheck, eslint, prettier, `regen-shared --check`, `check:app-release`, `check:release-lineage`, `check-expected-red` (5123 entries): clean. `db/schema.snapshot.json` regenerated (233 migrations).
- **Not verified:** full CI, browser spec suites, compiler, agent and contract suites, other PostgreSQL files, phone width, the fresh-tenant replay snapshot, a drafter run with a real model (none is allowed), and that a workflow's own role gets no names (the approver's side is tested).

## Tests and files of others touched
`learn-tour` lists one more button. `owner-clicks-designs.ts`: the box, a changed role, and a second version with the first one's title. `record-invoiced` moved shard by the packing command. `staff-published-assignment-part-1` is unchanged: its role is Admin, which cannot carry the box; the marked role is in the new files. Shards 154, 206, 207 (now also `shared-names-owner-built`) are provisional.

## Test it yourself
1. As the owner, on Customize, "Staff role": type the technician's role name, tick its permissions and "Sees the names of items, contacts and locations shared by every company". Read the preview, save, send, approve on Decisions, and assign the role again.
2. As the technician, open a job: the customer and the part have names. Open Contacts: names only.
3. Or run (about 6 min) `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-shared-names.test.ts`.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SHARED-NAMES-1", "base": "fd885fea0d8acd9e034bdcc3960038ccdf5900a9", "head": "04876071f56f5cc0628c0b93ac98200dbe1237e8", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/shared-names-page.ts", "apps/web/src/staff-role-screen.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/src/withheld-names.ts", "db/migrations/0233_shared_names.sql", "db/schema.snapshot.json", "docs/execution/packets/SHARED-NAMES-1.md", "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/shared-names.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply/staff-role.ts", "packages/customization/src/index.ts", "packages/customization/src/learn-guide.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/shared-name-words.ts", "packages/customization/src/staff-role-selection.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/src/current-policy.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/record-labels.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/staff-role-draft.ts", "packages/postgres-provider/src/workflow-gateway.ts", "packages/runtime/src/request-runtime-view.ts", "packages/runtime/src/semantic-query-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/APPROVAL-FORM-2.expected-red.json", "test/evidence/BUILDER-PENDING-1.expected-red.json", "test/evidence/BUILDER-REVIEW-1.expected-red.json", "test/evidence/LABOUR-COST-1.expected-red.json", "test/evidence/OWNER-SEAT-2.expected-red.json", "test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json", "test/evidence/SHARED-NAMES-1.expected-red.json", "test/evidence/STAFF-APPROVAL-MERGE-1.expected-red.json", "test/evidence/STAFF-DRAFTS-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/SHARED-NAMES-1.json", "test/helpers/owner-clicks-designs.ts", "test/helpers/reachability-producers.ts", "test/postgres/owner-clicks-shared-names.test.ts", "test/postgres/record-invoiced.test.ts", "test/postgres/shared-names-owner-built.test.ts", "test/postgres/shared-names-role.test.ts", "test/postgres/shared-names.test.ts", "test/unit/learn-tour.test.ts", "test/unit/shared-names.test.ts"], "symbols": [{"path": "packages/canonical-model/src/shared-names.ts", "name": "sharedNameFieldIds"}, {"path": "apps/web/src/shared-names-page.ts", "name": "sharedNamesPage"}]}
```
