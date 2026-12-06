VERDICT: FIX  (3 production defects, none corrupts data; test/doc nits below)

Packet CUSTOMIZE-LINK-LATER, tip 30241b146 (code 16d080d41), base ec5e1a62b.
Method: read-only. Diff and files read from a git archive. NOTHING WAS EXECUTED
(no node_modules outside the shared dir), so every finding below is by reading
the code; each names the lines so it can be confirmed with a short test.
Shard-58 collision not reported, as instructed.

Existing data is safe. The new column is nullable with no default and no
backfill, and the compiler independently refuses a required relation on an
existing table (packages/compiler/src/storage.ts:2769), so a required link
cannot reach storage even if the Customize gate is bypassed.

------------------------------------------------------------------------
DEFECTS
------------------------------------------------------------------------

1. PRODUCTION. A later link is not placed into an arranged layout, so the
   change is rejected with a technical message on any record type whose
   create form or record page was arranged.
   Where: packages/customization/src/apply/link.ts:167-255 (addLink never
   calls placeAddedLayoutField; addField does, apply/field.ts:428).
   Why it fails: baseLayout adds every relation of the type to the create
   form (packages/canonical-model/src/layout.ts:321-340) and every shown link
   column to the record page (layout.ts:238-250). An adopted layout must hold
   exactly the base's fields (layout.ts:392, checked at
   canonical-model/src/surface-workspace.ts:215-223). That check is on the
   normalize path (validateSurfaceWorkspaces, imported by
   canonical-model/src/normalize.ts:18), which every candidate compile runs.
   Scenario: owner creates Site, arranges the Site create form (or record
   page) with the layout editor, activates. Later asks "add a Billing contact
   link to Sites". Draft compile returns status "rejected" with "Every bound
   field needs exactly one compatible placement." No link, no plain sentence.
   New with this packet: before it, a link could only arrive with the type,
   before any layout existed.
   Fix direction: extend adopted layouts for the new link as addField does
   (placeAddedLayoutField), and add a unit case: addRecordType,
   addLayoutRevision (create and detail), then a later addLink, then
   normalizeApplicationPackage. I did not check what a new member does to the
   up-front/More tier of members past the eighth on the record page
   (layout.ts:248), so the fix needs that case too.
   Breaks the "generic for every Customize-built type" ruling.

2. PRODUCTION (functional gap) plus DOC error. Records that existed before
   the link can never be given it.
   Where: links are create-only platform-wide. The compiler gives every
   update operation the closed argument set expectedRevision, patch, recordId
   with no "relations" key (packages/compiler/src/projections.ts:3400-3409);
   the gateway refuses relations on any non-create effect
   (packages/runtime/src/semantic-operation-gateway.ts:2671-2673, :2712);
   the layout offers relation inputs in create mode only
   (canonical-model/src/layout.ts:199-204, :321); link.ts:264-266 says so in
   its own comment ("create-only, like a header link").
   Scenario: the packet's own "Test it yourself" step 3 ("Open an old Site,
   edit it, pick a customer, save") cannot be done. The audit's S04 case
   ("owner forgot a link") leaves every existing Site without a billing
   contact permanently. The PG test only sets the link on a NEW record
   (test/postgres/customize-link-later.test.ts:135-161) and never updates the
   old one, so it does not notice.
   Not data harm, and "existing records keep it empty" is literally true. But
   it is not said that they keep it empty for good.
   Fix (owner's choice): either route "set a link on an existing record" as
   owed and correct the packet record and the message, or hold the packet
   until update can set an optional link.

3. PRODUCTION (wording). The AI drafter gives the old, now untrue refusal for
   a required later link.
   Where: packages/customization/src/ai-draft.ts:163 tells the model to
   report "links on a published record type" for a required later link;
   ai-draft.ts:1438 turns that into "Links can be added when the record type
   is first created; adding one later is coming soon" (apply/link.ts:43-48).
   Scenario: owner types "every Site needs a billing contact". A model that
   follows the prompt reports the capability, and the owner is told adding a
   link later is "coming soon", when the true answer is "add it without
   required" (requiredLinkLaterRefusal, link.ts:57-62). The correct sentence
   is only reached if the model ignores the prompt and drafts the patch.
   The unit test scripts the model to draft the patch
   (test/unit/customize-link-later.test.ts:187-195), so this path is untested.
   Fix: name REQUIRED_LINK_LATER_CAPABILITY in the prompt line and map it at
   ai-draft.ts:1438. Also reword the old refusal: for a first-party source
   (Customer) or published lines, "can be added when the record type is first
   created ... coming soon" no longer describes what is refused.

------------------------------------------------------------------------
TEST / DOC NITS
------------------------------------------------------------------------

4. TEST. PG "required is refused" passes vacuously.
   test/postgres/customize-link-later.test.ts:75-86 uses a required link to
   the SAME type, which addLink refuses on its own (apply/link.ts:141), and
   asserts only status !== 'drafted'. It stays green with the new rule
   deleted (and the compiler guard would also refuse). Use a different target
   and assert missingCapability === 'a required link on a published record
   type'.

5. TEST. Unit "replays to the identical package"
   (test/unit/customize-link-later.test.ts:84-95) applies the same chain with
   the gate flag on and off. The flag only gates, so equality is true by
   construction; it is not upgrade replay (replayCustomizationPatches) and
   not a compile. Real replay is covered only by the PG fresh boot, and no
   upgrade-replay fixture (test/unit/customization-upgrade.test.ts) holds a
   later link.

6. TEST. Unit "first-party types and line tables stay refused"
   (customize-link-later.test.ts:138-151) asserts nothing about line tables.
   That boundary is covered elsewhere (test/unit/line-rows.test.ts:337-346),
   so only the title is wrong.

7. TEST. PG rollback (lines 179-187) checks rows and stored link values only.
   It does not check that the rolled-back release hides the link, or that a
   record can still be created on the old release with the extra nullable
   column in place. The packet names this as review focus.

8. TEST. No case adds a later link to a type that already has a layout, a
   saved list view, a lifecycle or a line table (document editor path,
   link.ts:248-254). Defect 1 lives in that gap.

9. DOC. docs/execution/packets/CUSTOMIZE-LINK-LATER.md "Test it yourself"
   step 3 is wrong (defect 2).

------------------------------------------------------------------------
ANSWERS TO THE FIVE QUESTIONS
------------------------------------------------------------------------

1. Existing data. No default, NOT NULL, backfill or rewrite: addColumn
   (nullable uuid) + foreign key + index (storage.ts:2766-2823). A required
   link cannot sneak in: gate at link.ts:99-100 on drafting; AI drafts pass
   the same gate (ai-draft.ts:1472-1483); no patch kind in the vocabulary
   tightens a relation later; compiler backstop at storage.ts:2769.
   Upgrade replay, proven half: the diff changes only the gate, never addLink
   or the applied package, and the gate runs only on the last change of a new
   draft (apply.ts:154-168). So a chain published before this change compiles
   to the same package and schema after it, and such a chain cannot contain a
   later link.
   Upgrade replay, NOT verified: a chain stored after this change can hold a
   standalone addLink whose source type came from an earlier patch.
   replayCustomizationPatches (upgrade-replay.ts:466 on) admits addLink and
   runs it through its generic path, but I did not trace that shape through
   its binding checks, and no replay fixture contains a later link (test gap,
   nit 5). Also not verified: an older binary reading a release with a later
   link (packet lists it as owed).

2. Scope. Source must be in linkableLaterTypes(authored): custom_ types of
   the tenant's own authored package that are not line tables
   (link.ts:370-379), computed from the package, not from the request. The
   drafter derives its set from customizationTargets of the package
   (ai-draft.ts:1476-1481). First-party sources and published line tables
   keep the old refusal. Target rules are unchanged from create time
   (first-party targets with a list and record page were already allowed).
   Another company's type cannot be named: both ends are looked up in the
   tenant's own package (link.ts:111-117) and the foreign key carries
   tenant_id and environment_id (PG test 124-132). Self-link: optional
   allowed, required refused (link.ts:141). I found no patch kind that
   archives a record type, so that case does not arise. Not verified:
   company-ownership combinations (tenantShared source to entityOwned
   target) on an existing table, and a later link carrying recipientScope
   (the schema allows it, patch.ts:352, and it feeds the company semantics at
   storage.ts:1445-1449); the rules are the create-time ones and no test
   covers either on an existing table.

3. Refusals. The two gate refusals are plain sentences. A required later link
   gets the NEW sentence through the apply gate and when the drafter drafts
   the patch; it gets the OLD "coming soon" sentence when the drafter reports
   the capability as its prompt tells it to (defect 3). First-party sources
   and published lines get the old sentence on both paths. The other
   exception is defect 1 (technical compile message). If the gate were ever
   bypassed the compiler answers COMPILER_STORAGE_RELATION_MUTATION_UNSUPPORTED,
   which is not plain, but no path reaches it today.

4. Tests and controls. Both expected-red controls kill by reading:
   - link-later-required-refused: apply returns 'applied', the status
     assertion at customize-link-later.test.ts:104 fails.
   - link-later-first-party-refused: checkCreateTimeLinks returns null for
     party, the assertion at :146-149 fails.
   Widening linkableLaterTypes to first-party is caught (:145). Dropping the
   line-table filter is caught by line-rows.test.ts:337. Vacuous or weak:
   nits 4, 5, 6. I did not run the controls.

5. Audit test (rental-customize-discovery). A real test, not a report: each
   of the steps asserts the exact outcome and exact refusal text through the
   real parser and apply path with the link gate on (:321-326, :346-352),
   then compiles everything accepted in the isolated worker (:388-405). It
   goes red when any step flips; S04 was flipped by this packet as designed.
   It belongs in test:unit by the repo's own convention (customization.test.ts
   already runs compileInSandbox there). Two cautions: any wording fix to a
   refusal reddens it (intended, but it is a ledger every packet must edit),
   and the final compile treats the whole chain as one step against the tip,
   so it does NOT exercise the later-link storage transition; only the PG
   test does.
