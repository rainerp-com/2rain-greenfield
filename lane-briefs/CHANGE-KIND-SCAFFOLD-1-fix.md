FIX LANE CHANGE-KIND-SCAFFOLD-1. Continue branch packet/CHANGE-KIND-SCAFFOLD-1 from its current tip (git fetch origin; git switch packet/CHANGE-KIND-SCAFFOLD-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L31.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
The packet was accepted for its migration of the five existing kinds, but the generator must not relax gates for future kinds, so fix these before it is merged: the generator must NOT auto-write an eval-case waiver (a new kind needs a real eval case or fails) and must NOT default 'AI may repair' to yes nor pre-fill the table that checks it; a scaffolded kind with a do-nothing apply or literal TODO text in the AI prompt must FAIL a gate (add the check) so it cannot merge unfinished; rename nothing to make a waiver look like a record.

===== REVIEW =====
VERDICT: ACCEPT c50d15fdef9bb152828e39d09b5668207d7eb858

Reviewed tip c50d15fdef9bb152828e39d09b5668207d7eb858 of origin/packet/CHANGE-KIND-SCAFFOLD-1, merge-base 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (expected). Read-only review: code and callers were read, nothing was run (the record's "3,736 recorded outputs identical" used wrappers that were never committed, so it cannot be re-checked; I checked the five migrations by reading). No migration, no GRANT/REVOKE/SECURITY DEFINER, no reader rung, no `.github/` or AGENTS.md change, no existing test edited.

You (the fix lane) have not seen this review. Nothing below blocks the merge. Items 1-3 change what the generator writes for FUTURE kinds and should be settled before the first scaffolded kind lands.

## Silent defects

None of medium or higher severity found.

What was checked and holds for the five migrated kinds (board, calendar, resource-row calendar, timeline, booking set):
- Registry order and content are the same as before: `CUSTOMIZATION_PATCH_KINDS`, `UPGRADE_PATCH_KINDS`, `DRAFTER_KINDS` (calendar, resource rows, timeline, booking set, board), `DRAFTER_SELECTION_SCHEMAS` (calendar, board), `AUTHORING_RULES`, `REPAIRABLE_REFUSAL_CODES`, and the `customizationTargets` keys (boards, calendars, resourceRows, timelines, bookingSets). Guidance and rule strings are verbatim.
- `applyOne` passes each apply the same arguments it got before (`declareBookingSet(authored, patch)`; the four views get `previous, board`).
- `upgrade-replay.ts` `applyRefusal`: the new `replayBlockingId` branch sits exactly where the three kinds were handled and returns the same code, subject and expected value. None of the five declares `replayEntity`, so the new entity branch is dead for them.
- `convertMember`: the moved conversions are verbatim; the descriptor lookup runs before the switch and only for the five kinds.
- No import cycle from `change-kinds/` back into `patch.ts`, `targets.ts`, `ai-draft-kinds.ts`, `authoring-rules.ts`, `apply.ts` or `upgrade-replay.ts` (walked the runtime import graph: 30 modules, none of those).
- The new declarative form drafts through `service.draft(..., 'visualBuilder')`, the same draft, preview and independent-approval path as every other form, and no existing kind has `builder.fields`, so no owner sees it yet.

Low (fix expected, in `scripts/new-change-kind.mjs`):
1. The generator writes a waiver for an existing gate by default. `insertions()` adds an `EVAL_CASE_EXCEPTIONS` entry to `test/agent/build-eval-cases.ts` for every new kind, so gate (a) in `test/unit/customization-ai-draft-gates.test.ts` ("every drafted kind has a scored eval case or a dated, named exception") is satisfied automatically, with a generated owner and reason nobody wrote. Scenario: a lane scaffolds `declareRecordTag`, never adds a scored case, and the gate stays green forever with owner `DECLARE-RECORD-TAG-1`. Hand-written dated exceptions are existing practice, so this is not a new exception class, but it turns a decision into a default. Fix: do not write the entry; print it as a next step (or write it with `owner: 'TODO'` and make the gate refuse a `TODO` owner), so the gate is red until a person decides.
2. Same pattern for repair authority. The descriptor template sets `refusal.repairable: true` and the generator pre-fills `CODE: true` in `EXPECTED_REPAIRABLE` in the gates test. That table was the independent, hand-kept answer to "may the model retry after this refusal"; it is now filled by the same tool that sets the value it checks. Fix: scaffold `repairable: false` and do not touch `EXPECTED_REPAIRABLE` (the `satisfies Record<keyof typeof AUTHORING_RULES, boolean>` type will then force a person to add the line).
3. A scaffolded kind is green while unfinished and nothing stops it merging: the apply stub "is accepted and changes nothing", and the literal strings `TODO: when to use ...` and `TODO: state every refusal apply produces.` go into `DRAFTER_KINDS` guidance and `AUTHORING_RULES`, i.e. into the AI drafter's prompt, and an owner could draft and publish a change that does nothing. Fix: add one row to `test/unit/change-kind-descriptors.test.ts` (or the hygiene test) that fails when any descriptor's `guidance` or `rules` contains `TODO`, and keep the scaffold on an unmerged branch until then; "starts green" should mean its own unit test, not the merge gate.
4. `AI-COVERAGE.md` row is written as `| kind | yes (schema) | no | - |` by the generator; make sure that file's audit test reads the row rather than trusting it (not checked here).

## Announce-themselves issues (one line each)

5. The generator's anchors are exact strings in eight files; `test/unit/new-change-kind.test.ts` runs a dry run so a moved anchor fails loudly. Good.
6. `changeKindSubmission` / `changeKindMembers` throw plain `Error` / Zod errors on a stale offer or bad input; confirm the Customize screen shows them as a refusal sentence rather than a 500 before the first kind uses the form.
7. The declarative form passes no `definitionAfter`, so a kind whose `toMembers` drafts against the definition (as three of the five do) cannot use it; fine today, state it in `builder.ts`.
8. Record line counts (268 removed, 181 added, 299 moved into descriptors) show the win is fewer places to edit, not fewer lines; "files per new kind 15-25 to 4 created + 8 auto-edited" is the real figure.

## Controls

- `described-apply-dispatch`: genuine but thin. It proves a described member is not applied by another kind's apply, using two malformed probes per kind (only `kind`, and a repeated `revisionId`) and comparing whatever refusal or exception comes back. It does not prove the arguments (`previous`, `board`) are passed through; a dispatch that dropped `board` would still pass. Add one real board probe with `check: 'identity'` if you want that covered.
- `described-repairable-authority`: genuine for what it names (the derived allowlist equals the descriptors), but the check is the registry against its own source; the independent check is `EXPECTED_REPAIRABLE`, see item 2.

## Rulings the packet made

- "The generator's EVAL_CASE_EXCEPTIONS entry is an eval-scoring record, not an AI authoring exception" — defensible as wording, but see item 1: it automates a waiver.

## Generic?

Yes: the descriptor and form are per change kind, not per industry, and the form and the scripted AI drafter are tested to propose the same member. Engineering-speed question: no existing check, test, CI job, budget, limit or review rule is relaxed by this diff; items 1 and 2 are the generator relaxing two gates for kinds added later.
