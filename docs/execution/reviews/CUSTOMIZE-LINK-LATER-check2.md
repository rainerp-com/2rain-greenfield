VERDICT: FIX  (1 production wording defect left over from defect 2; no new silent harm found; everything else is fixed)

Packet CUSTOMIZE-LINK-LATER, fix round 1. Code tip 8b328dfea, record tip 2a3d6bb76.
Method: read-only. Fix commits b1a20f7f8, 94de17594, 22aab71b1, 8b328dfea and
the record commit 2a3d6bb76 read one by one (main's merge fa0a43044 ignored
except for the shard move). Files read from a git archive of 8b328dfea.
NOTHING WAS EXECUTED: every finding is by reading the code. CI results are
taken from the record, not re-run.

------------------------------------------------------------------------
PRODUCTION DEFECT (numbered)
------------------------------------------------------------------------

1. Defect 2 is only half closed: the one sentence an owner reads when a later
   link is ACCEPTED still does not say earlier records cannot be given it.
   Where: packages/customization/src/render.ts:1029-1031 (not touched by the
   fix round):
     New optional link "<label>" from <source> to <target>. Choose it when
     creating a record.
   What the fix round did change: the refusal for a REQUIRED later link
   (apply/link.ts:67), the drafter prompt (ai-draft.ts:166), the addLink
   guidance (ai-draft-kinds.ts:224) and the authoring rule
   (authoring-rules.ts:43). The last three are read by the model, not the
   owner; the first is shown only to someone who asked for "required".
   Scenario: owner has 40 Sites, asks "add a Billing contact link to Sites".
   The draft is accepted. The approval preview says "Choose it when creating
   a record." Nothing tells them the 40 existing Sites cannot be given a
   billing contact. They approve, activate, open an old Site and find no way
   to set it. This is the S04 "owner forgot a link" case, and the ruling was
   that the messages must say it plainly.
   Fix direction (not verified by running): at render.ts:1018-1032 the source
   type is an earlier one when it is already in the "from" package's
   entities (the definition type carries entities, render.ts:101; I did not
   confirm "from" is the pre-change package at this call); add the sentence
   for that case only (a link created with its type has no earlier records),
   and assert it in test/unit/customize-link-later.test.ts. One line plus
   one assertion.
   Not data harm. This is a defect only if the approval preview counts as
   one of the "messages" in the ruling. I read it that way, because it is
   the only sentence the owner sees on the accepted path. If the
   orchestrator reads "Choose it when creating a record" as plain enough,
   this packet is MERGE.

No other production defect. The fixes did not add a new silent harm that I
could find by reading (details under "New harm check" below).

------------------------------------------------------------------------
DEFECTS 1-3
------------------------------------------------------------------------

Defect 1 (later link not placed in an arranged layout): FIXED.
  packages/customization/src/apply/link.ts:267-268 calls
  reseatAdoptedLayouts (record page) then placeAddedLayoutField (create form).
  reseatAdoptedLayouts is new, packages/customization/src/layout-revision.ts:140-167.
  Why a plain placeAddedLayoutField was not enough for the record page, and
  the fix is right to do more: a tenant type has no record-page composition
  until its first link or lifecycle (apply/editor.ts:118-149). Creating it
  moves the first field into the page header and changes every remaining
  field's binding (column id, not field id) and tier
  (canonical-model/src/layout.ts:238-250). The re-seat drops fields the base
  no longer holds, rebinds the rest keeping the owner's sections and labels,
  places new ones after their base predecessor and recomputes the digest.
  That satisfies every check in layoutProblem (layout.ts:353-394).
  The "past the eighth member" case I left open is covered: all base fields
  are rebound, so a tier that flips (including a calculated display pushed
  past eight by the new link) is carried.
  Test: test/unit/customize-link-later.test.ts:122-187 (ten fields, create
  and detail revisions, later link, normalize, placement and tier asserted,
  replay equal).

Defect 2 (earlier records cannot be given the link): record and three of
  four messages fixed; see production defect 1 above for the fourth.
  Record: docs/execution/packets/CUSTOMIZE-LINK-LATER.md step 3 corrected,
  "Fix round 1" and "Owed" both say it. No update-time link setting was
  added (checked: no change to compiler, gateway or runtime in the fix
  commits), as ruled.

Defect 3 (drafter gave the old refusal for a required later link): FIXED.
  Prompt names the new capability: ai-draft.ts:166.
  Mapping: ai-draft.ts:1466-1468.
  Old refusal reworded truthfully for built-in types and published lines:
  apply/link.ts:53.
  Test: customize-link-later.test.ts:323-365 scripts the model to REPORT the
  capability (the path that was untested) and asserts the sentence.

------------------------------------------------------------------------
NITS 4-8
------------------------------------------------------------------------

4. FIXED. test/postgres/customize-link-later.test.ts:77-92: target is party,
   not the same type, and asserts missingCapability ===
   'a required link on a published record type'. No longer vacuous.
5. FIXED. customize-link-later.test.ts:94-108 uses
   replayCustomizationPatches and compares with the direct apply; :184-186
   does the same for the arranged-layout chain.
6. FIXED. Title is now "first-party record types stay refused and a tenant
   type is linkable" (:263); the control's namePattern was updated to match.
7. FIXED. PG test :197-236 reopens the rolled-back release, creates a record
   on it with the nullable column in place, and asserts a create that names
   the link is rejected with MODULE_RELATION_UNSUPPORTED.
8. PARTLY FIXED. Layout: :122-187. Saved list view and lifecycle: :189-220,
   but that case only checks apply and normalize succeed; it does not assert
   the saved view or the lifecycle is unchanged. A type with a line table
   (document editor path, apply/link.ts:255-261) still has no later-link
   case. This is the one combination the layout fix reaches with no test:
   the header type of a line table is linkable later (linkableLaterTypes
   filters out only the lines, link.ts:384-392) and its form can be arranged
   (baseLayout is null only for the line type, which is the source of the
   parent relation: layout.ts:117-123, apply/line-table.ts:175-180).
   Traced by reading, it passes: appendEditorLink (apply/editor.ts:84-100)
   adds the header-relation entry first, then placeAddedLayoutField copies
   the new member straight from the rebuilt create base, so its contract
   (editor entry, editorInput true in create mode, label) equals the base's
   by construction, and no other member's contract changes. The edit-mode
   base holds no links, so an arranged edit layout is untouched. The header's
   record page already has its composition (the line table declared it), so
   the re-seat only adds the one field and keeps the tables block.
   No defect seen, only the missing test. Not blocking.

------------------------------------------------------------------------
CONTROLS (test/evidence/CUSTOMIZE-LINK-LATER.expected-red.json)
------------------------------------------------------------------------

All three fail for the right reason, by reading. I did not run them; the
record says controls run 47680547153 was green.
- link-later-required-refused: gate off, the required link to party applies,
  status is 'applied', the strict-equal at customize-link-later.test.ts:229
  fails. Right reason.
- link-later-first-party-refused: gate off, checkCreateTimeLinks returns null
  for party, the strict-equal at :271-274 fails. Right reason.
- link-later-places-in-arranged-layouts (new): both calls at link.ts:267-268
  removed, the package is the pre-fix one, normalize at :163 throws from the
  layout check (canonical-model/src/surface-workspace.ts:215-223), whose
  fail() raises CANON_SCHEMA_INVALID (surface-workspace.ts:39-48). Right
  reason. Small weakness: the expected text is the general code
  CANON_SCHEMA_INVALID, not the layout sentence, so any other schema failure
  in that test would also count as a kill. And the one control removes both
  calls together; removing either alone is still caught by the same test
  (it asserts one placement on the form and on the page), but that is not
  separately recorded.
- No control for defect 3 (the mapping at ai-draft.ts:1467). The unit test
  covers it; a control was not required.

------------------------------------------------------------------------
SHARD 59
------------------------------------------------------------------------

Consistent everywhere the shard is wired:
  .github/workflows/ci.yml:528 (matrix), :725-727 (step)
  package.json:101 (test:postgres:59) and the test:postgres chain
  scripts/run-matrix.sh:262
  test/helpers/reachability-producers.ts:193-194
  test/architecture/repository-hygiene.test.ts:879
  test/architecture/test-lock-observability.test.ts:1169
  test/architecture/test-reachability.test.ts:608 (comment)
  test/postgres/customize-link-later.test.ts:1 (header)
58 is BILLING-BINDINGS-1A throughout (its test header is
test/postgres/billing-binding-interval.test.ts:1). Searched all of scripts/,
test/, .github/ and package.json at 8b328dfea for "postgres-58",
"postgres:58" and "shard 58": every hit is billing's. package.json names
test:postgres:59 three times (the script, the test:postgres chain, the test
chain), the same count as 58. No leftover 58 for this packet in code.
One doc leftover: the record's "Tests" bullet still says "in NEW shard 58
(wired like 54; 55-57 reserved ...)"; the "Fix round 1" bullet and the
"Evidence" line say 59. Doc only.

------------------------------------------------------------------------
NEW HARM CHECK (what the fixes could have broken)
------------------------------------------------------------------------

Layout: no new harm. reseatAdoptedLayouts is called only on the source
  type's own record page; placeAddedLayoutField walks all surfaces but acts
  only where the base holds the new relation id, which is the source's create
  form and record page. An arranged edit-mode layout is untouched and stays
  valid (links are not in the edit base, layout.ts:321). The revision id is
  kept, so a later layout revision's predecessor still matches. A header
  type with a line table is reached and passes by reading (see nit 8); it
  has no test.
  One visible effect the owner should expect, not a defect: on a type that
  had no link or lifecycle, the first later link moves the first field from
  the arranged record page into the page header. The approval preview shows
  it ("<type> · detail layout / Previously ... / Now ...",
  render.ts:1170-1204), so it is not silent.
List view: no harm. The link adds a list column only under the display
  limit (link.ts:245-254); a saved view names its own columns.
Lifecycle: no harm. With a lifecycle the composition already exists; the
  re-seat then only adds the one field and keeps the progression block.
Replay: no harm found. The layout calls are deterministic functions of the
  package; upgrade-replay.ts has no special case for addLink and the unit
  test compares replay with direct apply for both chains. Not verified: an
  upgrade replay onto a CHANGED first-party base with an arranged layout and
  a later link (the test replays onto the same base).
First-party / line tables: not reached. The gate is unchanged
  (link.ts:97-108); addLink returns for a line table at :133 and refuses a
  non-tenant source at :143-147, both before the layout calls.

Seen in passing, NOT this packet, by reading only:
- declareLifecycle also creates the record-page composition
  (apply/lifecycle.ts:584) and has no layout call. An owner who arranged a
  type's record page and later declares a lifecycle on it would hit the same
  rejection defect 1 described. Older than this packet; worth its own check.
- A later link that is not shown on the record page (a fifth link, or past
  the field limit, link.ts:219-222) gets no "New ... link" preview line,
  because render.ts:1019-1020 takes the label from the record page. Same rule
  as at create time, but a later link is now the whole change, so the preview
  may say little. Not verified by running.
- Live-eval case T05 (test/agent/build-eval-cases.ts:1563) still expects the
  old refusal; the record lists it as owed.
