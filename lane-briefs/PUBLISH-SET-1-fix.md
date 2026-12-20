FIX LANE PUBLISH-SET-1. Continue branch packet/PUBLISH-SET-1 from its current tip (git fetch origin; git switch packet/PUBLISH-SET-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/PUBLISH-SET-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final):
 1. The signature-consent limit goes back to 16 steps and 16,000 through its own named constant; restore the test's original pin. It does not follow the set cap.
 2. Add an effect class for price and customer access (rate plans, price rules, document generation, anything a customer outside the company can see or is charged), shown first like the others.
 3. Sets of up to 100 may be drafted. The panel never claims there is no effect: say none was detected and the whole diff must be read. If effect detection meets a member kind it has no entry for, it says so by name. Add a test that walks EVERY change kind and fails when a kind has no effect entry.
Fix M1 to M4 and the lows you can reach: measure publish-set.test.ts and move it if shard 132 would pass 450 s; add a PostgreSQL comparison of the resulting schema after the 3 sets against the fifteen steps, if it fits a shard within the limit, otherwise state it as open; controls for a hidden stock effect and a hidden stage effect. If a draft of a large set nears the 90 s sandbox limit, say at what size, and do not raise the limit.
REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE eb6ee14097874f43a885ba7f23435ef7f9b527ae

# PUBLISH-SET-1 — independent review

Range `96c50b349..eb6ee1409` (`origin/packet/PUBLISH-SET-1`). Read-only: code traced with `git show` / `git diff` / `git grep`. Nothing was run (no tests, no controls, no CI).
Line numbers are at `eb6ee1409`.

## Summary

The part that can do real harm is sound. A refused member refuses the whole set before anything is recorded, on every route. The compiled release, the bound diff and the approval binding are untouched by the preview. No migration, and no AGENTS.md §4 Critical path is in the diff. It does edit `.github/workflows/ci.yml`, so AGENTS.md §5 owes a Critical read before it is queued.

By the §4 test (silent harm against a failure that announces itself), items 1, 2 and the wording in 3 carry the verdict: each can mislead a reviewer or widen a limit without any signal. Item 4 announces itself and would not justify REVISE alone.

REVISE is for four small things, each a one-to-ten-line fix:

1. A member section is cut at the first blank line of its text, so a signature consent with a paragraph break is shown incomplete (against "never truncated").
2. The signature-consent step limit went from 16,000 to 100,000 revisions per release as a side effect of the shared constant, and its test pin was changed, without an owner ruling.
3. "Check these first" states "No change in this set touches permissions, postings, stock or stages" as a fact, but it comes from name matching, and price changes have no class of their own.
4. Several refusals inside a set name no member, and the CLI and the assistant drop the member even when the service names it. The record's claim 2 says every refusal names it.

## Findings

### Medium

**M1. Member sections are cut at the first blank line (confirmed in code).**
`packages/customization/src/change-set-preview.ts:235-236` takes `rendered.lines` up to the first `''`. `render.ts:2095` builds `lines` as `text.split('\n')`, and the renderer prints consent text raw (`render.ts:1264-1265`, `:1293`). `ConsentTextSchema` (`canonical-model/src/schemas.ts:3529`) allows newlines, up to 4,000 characters, and the `amendSignatureConsent` member uses it as is (`patch.ts:609`).
Scenario: a set holds `amendSignatureConsent` (or a signature `addDocumentField`) whose consent has two paragraphs. That member's section shows the first paragraph and stops, with no mark. Every later line of the same member is dropped too. The whole-set diff still shows it in full, so the approval binding is not affected.
Smallest fix: drop the renderer's fixed three-line tail instead of searching for a blank line (`rendered.lines.slice(0, -3)` in the forward direction), and add a unit case with a two-paragraph consent.

**M2. The consent step-up limit was widened sixfold by the shared constant (confirmed in code).**
`packages/customization/src/signature-consent.ts:60` reads `MAX_CUSTOMIZATION_CHANGE_PATCHES`. One release could raise a consent revision by at most 16 x 1,000; it can now raise it by 100 x 1,000. `test/unit/signature-slot-consent-plan.test.ts:44-47` was re-pinned from 16 / 16,000 to 100 / 100,000. Each step still obeys C17 (at most 1,000), and intermediate revisions are still never published. The owner's ruling covered the set cap for the builder, imports and the AI schema, not signing. The brief says never weaken a limit.
Second effect (inferred, `consentAmendMembers` and `draftConsentChange` not read): each amend member carries the full consent words, so a plan of 17 to 100 steps with long text now passes the plan and is then refused with `CUSTOMIZE_CHANGE_TOO_LARGE` ("Split the set in two"), a sentence about a set the person did not author. Before, 17 steps or more got the form's own C10 sentence.
Smallest fix: a separate `CONSENT_PLAN_MAX_STEPS = 16` in `signature-consent.ts` and the old pin restored. Or an owner ruling that 100 is intended.

**M3. "Check these first" says more than is computed (wording and kind table confirmed in code; which members actually get a line is not checked).**
- `change-set-preview.ts:457` and `apps/web/src/customize-screen.ts:3105` print "No change in this set touches permissions, postings, stock or stages." Detection is: permission and state-machine constructs, plus a name match on changed top-level sections and their direct properties (`OBSERVED`, `:62-68`; `changedKeys`, `:348`), plus a per-kind table (`change-member.ts:37-112`). A change deeper than two levels under a name that does not match (for example inside `operations[].effect`) is not seen.
- Price members have no class: `addRatePlanVersion`, `bindRatePlan` and `declareDocumentGeneration` (a button that bills or collects) have no kind effect, and the section names `billingPlans` / `documentGenerations` match no pattern. Whether such a member gets a line depends on incidental property names. I did not confirm that a price-only set shows the "No change…" sentence; a new plan version that adds only a `billingPlans` row probably does.
- The opposite noise is likely: every added operation or query row has a top-level `permission` property (`schemas.ts:2959-2985`, `:2692-2712`), and `changedKeys` reports every property of an added row. So any member that adds an operation or a query gets a permission line reading "changes operations.permission", next to the members that add real new permissions. Not run, so not confirmed.
- Grants are not in the definition. A new permission is listed as "N permissions added", but the panel does not say who receives it (a role with `applicationPermissions: 'all'` picks it up without any `staffRoles` change).
- There is no class for external customer access (`declareCustomerLink`), company ownership of a new record type, signing or retention. The brief asked for four classes, so this is an owner question, not a lane defect.
Smallest fix: reword to "No permission, posting, stock or stage change was detected. Read the full diff below." Give the rate-plan kinds and `declareDocumentGeneration` a `posting` effect, or add a `price` class (owner ruling 2).

**M4. Refusals that name no member, and routes that drop the member (confirmed in code).**
- Service pre-checks scan every member and return no `memberIndex`: posting shape (`customization-service.ts:2428-2437`), billing binding IDs, line-stock IDs, line-fill IDs, generation IDs (`:2438-2469`), and `CUSTOMIZE_POSTING_CONFLICT` (`:2577-2584`).
- `apply.ts:211` (`checkCreateTimeLinks`) and `:275-281` (header reads) return a set-level refusal with no member. The link check is about one specific `addLink`.
- The CLI prints only status, code, message and issues (`apps/api/scripts/customize-cli.ts:204-214`). The assistant prints only `message` (`apps/api/src/assistant-endpoint.ts:862`). Neither shows the member the service returned, and neither shows the effects list on a successful draft (`ChangeSetPreview.text` is built for this and has no reader).
- The AI repair loop gets `code: message` and issues, not the member (`classifyDraftOutcome`, `customization-service.ts:5027-5039`).
None of this lets anything be recorded; the set is refused whole in every case. It is a gap against the brief's item 3 and the record's claim 2 ("every refusal inside a set").
Smallest fix: return the first offending member's index from the five pre-checks and the link check; print `memberIndex`/`memberTitle` in the CLI and the assistant; add one diagnostics line in `classifyDraftOutcome`. Otherwise narrow claim 2 to what is true and file the rest.

### Low

**L1. A member that cannot be normalized hands its changes to the next member.** `change-set-preview.ts:100-103`: on a throw, `previous` is not advanced. The next member's section and observed effects then include the unshown member's changes. `addRecordType` has no kind effect, so its permission line would appear under the wrong change number. No effect is lost. I found no intermediate state that throws today, so this is defensive. Fix: mark the next shown section "includes change N".

**L2. Row matching keys on `entityId` first.** `ID_KEYS` (`change-set-preview.ts:322`) puts `entityId` before `fieldId`, `id` and the rest. Sections with several rows per entity (document fields, taxes, open items) collide in `changedRows`, so property detail and `entityIds` can be incomplete. The section name itself is still matched, so the effect line survives. This weakens `membersTouchingEntity`, which is not wired to activation yet. Fix: put `entityId` last.

**L3. The preview can make a draft fail for time alone.** The preview runs inside the sandbox worker (90 s, 1 GiB). Plain compile of 100 members is 1.5 s; with preview 18.1 s on the base application, and the PostgreSQL draft of set 2 took 37.8 s. Cost grows with members x definition size (about 70 ms per member here). An application two to three times the combined business, or a slow host, would hit 90 s and get a sandbox rejection that says nothing about the preview. Fails closed. Fix later: a time budget inside the builder that marks remaining sections "not shown" instead of failing the draft.

**L4. Preview drafts skip the applier resume and the step cache.** `apply.ts:182-191` replays the whole recorded chain from the base whenever a set is previewed. `changeSetPreview` is part of the step-cache key (`sandbox-step-cache.ts:107-117`), so the approve-time reproduce recompiles the last step. Cost only; no effect on bytes.

**L5. Shard 132 has no headroom and no measurement.** `builtin-links` 240 s + `publish-set` 240 s = 480 s, and the check is `> 480` (`test/helpers/postgres-shard-budget.ts:66`), so it passes exactly. The record gives no measured time for `publish-set.test.ts`, and the test's own timeout is 900 s. Give it its own shard or a shard with room, or record a measured time.

**L6. Nits.** `test/postgres/combined-business-publish-set-3.test.ts:16` is titled "set 2 of 3" and its header says "Set 2". The record's `record-claim` head is `db6631c04`, one commit before the record commit, which is normal.

## Answers to the seven questions

1. **Refused member refuses the whole set; nothing recorded.** Yes. Every persisted draft goes through `#draft` (`customization-service.ts:2395`): the builder (`customize-screen.ts`), the boot-time approval draft (`composition-root.ts:206`), the CLI (`customize-cli.ts:81-83`), the AI drafter (`:1847-1890`) and direct service calls. `importTemplate` is only a channel name passed to the same `draft` (`customization-service.ts:208`); no separate import entry point exists in `apps`, `packages` or `scripts`. The confirmed-change path at `:3092-3112` checks a change against a patch that is already recorded; it records nothing new. Parse refusals return before any read. Apply and compile refusals return at `:2569`, before the record step at `:2619`. The index and title come from the member's own position (`apply.ts:302-311`, `patch.ts:882-889`, `:908-917`). They are right where they are set; see M4 for where they are not set or not shown.
2. **Cap 16 to 100.** Readers of the constant: the schema and parser (`patch.ts:763`, `:880`), the AI schema and tool JSON (`ai-draft-kinds.ts:566-568`, `:917`), and signature consent (M2). Bounds that still hold: the 64 KiB patch record (now refused in words before compile and again after pinning, `:2550`, `:2608`); the sandbox 90 s / 1 GiB (unchanged; L3); the AI drafter's 8,000 output tokens (`composition-root.ts:650`), which cannot emit 100 members although the guidance now says "Two to 100". Verification covers the whole candidate whatever the set size; measured approve plus activate was 63-92 s against 78-99 s for one step of the old chain. Not traced: the storage transition for 100 members in one activation transaction (locks, swap `lock_timeout`), and the web request body limit.
3. **Preview.** Effects cannot cancel between members, because each member is compared with the state just before it. They can be missing (M3), cut (M1) or shifted to the next member (L1). After a reload, or for any approver who did not draft the set, only the bound whole-set diff is shown (`customize-screen.ts:1420`; `approve` and `reviewWorkflow` return `renderedDiff` only). The preview is not stored or bound, as the record says. The "No change…" sentence says more than is bound or computed (M3).
4. **3 sets versus 15 steps.** The unit test asserts the same normalized definition digest and that every manifest projection entry except storage-transition is identical. Storage-target is its own family, so the target storage is proved equal, provided each manifest entry carries its payload digest. I inferred that from `diff.ts:212-219` (`projectionReference(...).semanticDigest`), not from the manifest schema. The test does not prove the physical schema reached by 3 transitions equals the one reached by 15; no PostgreSQL comparison exists. Shard 142 only asserts every record type has a live create. Existing release bytes: the preview adds `changeSet` beside the candidate and the test asserts the same release root and rendered text with and without it. `diffSemanticModels` and `semanticModelConstructs` are additive.
5. **Excluded kinds, order, retry, races.** Excluded kinds are refused per member with an index (`patch.ts:930-959`); behaviour unchanged. Workflow saves are not set members by schema. Order dependence is unchanged (members apply in order; a later member may depend on an earlier one). Retry: the same payload on the same parent returns the existing patch (`:2632-2665`) and recomputes the preview. Two drafts on one parent: both record, and the second to activate is refused as stale. That code is unchanged.
6. **CI.** No shard is over 480 s by the repo's estimates: 140-142 are single-file at 400 s (sandbox: 177, 263, 214 s); 132 is at exactly 480 s (L5). All new estimates are lane numbers, not hosted medians. The only changed pins are the consent one (M2) and three `customization.test.ts` expectations that became stricter (they now require the member fields; 17 became 101).
7. **Controls.** Five entries, each a real mutation of production code with a unique `original` string and a specific expected message. Limits: the "refused member skipped" control runs the unit test, not the PostgreSQL test that checks nothing is live. The two "effect hidden" mutations remove a whole effect class when the list is assembled, and the test's posting expectations come from the same kind table, so a single member missed by detection would not be caught. There is no control or test for stock or stage effects.

## Follow-ups (not blocking)

- Wire `describeScenarioFailure` into activation (PUBLISH-SET-FAILURE-NAMES, already named in the record).
- L1 to L5 above.
- Add tests for stock and stage effect lines, and one for a member the detection must find without its kind table.
- A PostgreSQL comparison of the schema after 3 sets and after 15 steps, when the fifteen-step shards are retired.
- Re-measure shards 132 and 140-142 on the first hosted run and replace the estimates.

## What PUBLISH-SET-2 must handle

- Store the member sections and effects with the draft, and show them to the approver, including after a reload. Today only the drafter sees them, once.
- Bind them: the approval covers the ordered member-list digest and the digest of the effects text the approver saw.
- Approver independent of every member's author.
- Refuse activation when the member list changed after approval.
- Decide what the effects panel may assert once it is bound (M3), and which classes it has.

## Not checked

- Nothing was executed: unit tests, PostgreSQL tests, the five controls, typecheck, `regen-shared --check`.
- Hosted CI timing for shards 132 and 140-142.
- Activation transaction time and locks for a 100-member storage transition.
- The web request body limit and the sandbox IPC response size with a 100-member preview.
- Every property name of every normalized section against the `OBSERVED` patterns, and which members get which effect lines in practice; M3 is from reading the patterns, the kind table and the operation and query schemas.
- `consentAmendMembers` and `draftConsentChange` (M2, second effect).
- Whether any intermediate state fails normalization (L1).
- Node 22.22.2 digests.

## Owner rulings needed

1. Signature consent: may one release raise a consent revision by up to 100,000 (shared cap), or does it stay at 16,000 (M2)?
2. Should "Check these first" also list price changes (rate plans, billing buttons), external customer access, company ownership and signing? Recommended: prices and customer access, yes.
3. Until PUBLISH-SET-2 shows the effects to the approver, is a 100-member set acceptable when the approver sees only the long whole-set diff? Recommended: yes while pre-tenant, since today the drafter's review page is also the approve page.
