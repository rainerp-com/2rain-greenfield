# APPROVAL-FORM-1 — put an approval on a move by clicking in Customize

Status: BUILT (finished inside APPROVAL-FORM-2, which adds sending, review and go-live: see `APPROVAL-FORM-2.md`; where this record says a draft cannot be sent, that is no longer so)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51171528792
Lane 2026-12-22, `packet/APPROVAL-FORM-1` from `e63716c48`. No migration, permission, grant or reader rung. BATCH-251L was not merged: it has no record.

## Start (what exists, what is missing, the slice)
- Exists: the engine (`requireApproval`, OWNER-APPROVER-1); the signed-in Customize page with one provider per form (`staff-role-draft.ts` is the pattern); the role form; invitations and company roles on Staff and Decisions.
- Missing: a form for the approval, and two things found on the way:
  1. Staff review admits a change without storage only for a staff role: `customization-service.ts` (`STAFF_REVIEWABLE`; `withoutStorage && kind !== 'saveStaffRole'` gives KIND_NOT_ADMITTED) and the SQL `staff_release_terms`, last defined in 0217. An approval changes no storage (measured: 0 storage elements).
  2. Asking for an approval on the record page is only on `packet/OWNER-REPAIR-1`, which this lane may not merge or copy.
- Slice built: the form up to a saved draft, its refusals, the assistant's parity. The page says that the draft cannot be sent yet.

## The decision this needs
1. May the lane add one migration that lets `staff_release_terms` admit `requireApproval` where it admits `saveStaffRole` without storage? With it go the two TypeScript checks above and "Send for review" on this form. It adds no permission or grant, but widens which changes reach the approver, a Critical gate that 0195 limited to roles on purpose. Nobody has run this, so there may be a further check behind it.
2. May the lane then join OWNER-REPAIR-1, so the journey can ask by clicking?

## Built
1. Customize, section "Approval of a move": any move of any record type the person may read (built-in ones too); needed or not; a staff role or anyone who may approve; whether the asker may decide. On an approval that is on, another role changes only who approves; "It needs no approval" takes it off.
2. The preview shows the sentences the design's reviewer reads, computed from the compiled result; the settings are read back from the change. Save needs that preview's token, bound to the person, record and release.
3. Refusals are the engine's own sentences beside the move or the approver ("may not “Approve Open”"). "Already the approver" now names the role by its label, not its key.
4. The assistant writes the same change (five measured parity rows; `requireApproval` left the no-form list) and is told the settings in force, which a change of approver must repeat. Its saved draft fills the form.

## Not built
- Build items 2 and 3: the approver role, invitation and role given by clicking, the journey with a second person, and the two controls that belong to it (an outsider offered the form; a step beside the browser). Both wait for the decision.
- Left to OWNER-REPAIR-1: its box "Opening a record needs an approval" on a new record with lines, and "Ask for approval" on the record page.
- Follow-ups: approval of edits and of a line's own moves; values the asker enters for review; the engine's sentence for a move the platform itself makes is technical.

## Decisions
- "No migration" for this packet was taken over the general "unless unavoidable".
- Two moves of one record that read the same are not offered: a change names a move by its label.
- Naming a role takes three published steps (approval on, right added to the role, role named); the form says so.
- Small edits in shared files: `app-server.ts`, `surface-runtime.ts`, `component-registry.ts`, `pilot-composition-root.ts`, `render.ts` (one export).

## Controls
`test/evidence/APPROVAL-FORM-1.expected-red.json` (2): form-role-picked-is-role-stored, form-save-keeps-the-role-shown. Both run red and restored on the final code.

## Gates
Sandbox, Node 22.22.2, PostgreSQL 16 via fake-docker, vendored zone data.
- PostgreSQL: owner-clicks-approval-form 1/1 on the final code (deployed processes, Chromium, blank company). Peak data directory 258 MB; its fixture already uses `LINEAGE_INSTALL_VOLUME`.
- Unit: the 108 files that reach the changed code, 1670/1670, before the form's markup moved into the component registry. After the move: the 28 files that import the page code 302/303, whose one red (the button list) is fixed; then the six nearest files 64/64.
- Architecture, all files: 393/401. Two reds were this packet's (markup outside the registry), fixed and re-run green. Six are the sandbox-only ones OWNER-APPROVER-1 lists: container guard 3, lock deadline 1, lease 2.
- Typecheck, eslint, prettier, `regen-shared --check`, `check-expected-red.sh` (4809 entries): clean. Preflight 16 of 18 steps: the button list (fixed since) and lock-observability (needs a folder root cannot write).
- Not run: full CI, browser specs, the older controls, other PostgreSQL files.

## Test it yourself
`PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-approval-form.test.ts` (about 2 min). Or, signed in as the owner: open a location, Customize, "Approval of a move"; pick "Quotes: Open", Preview approval, Save draft. The page says who will decide, then that the draft cannot be sent yet. Pick "Mechanic/Driver" as the approver and the page says what that role lacks.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"APPROVAL-FORM-1","base":"e63716c489a10628c2e159c169bf996a14aacd70","head":"0d96d918973411e0352ed733a6bdae8079d380d7","changedPaths":[".github/workflows/ci.yml","apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/staff-approval-screen.ts","apps/web/src/surface-runtime.ts","package.json","packages/customization/src/ai-draft.ts","packages/customization/src/apply/approval.ts","packages/customization/src/index.ts","packages/customization/src/move-approval-draft.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/staff-approval-draft.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/evidence/APPROVAL-FORM-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/owner-clicks-approval-form.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/learn-tour.test.ts","test/unit/move-approval-form.test.ts"],"symbols":[]}
```
