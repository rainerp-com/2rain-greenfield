# DRAFTER-COVERAGE · Templates, automations and a "my" dashboard as generic Customize blocks

Design only (cloud lane, 2026-12-10), LIGHT mode: no separate design read, one code review after the build. Base
`origin/main` `506750fd6`. Owner ruling 2026-12-10: **generic Customize blocks; go fast.** Every capability below is a
block any record type can use, drafted by the AI as a structured change the owner previews as a plain diff and
approves; nothing the model writes is free HTML, free JavaScript or an unlisted ID. Parallel lane:
`packet/CUSTOMIZE-FORMS-1` (open) edits `targets.ts`, `ai-draft.ts` and `ai-draft-kinds.ts` and removes three
exceptions (§5); this note's slices stay additive in those files.

## 1. What exists (file:line on `origin/main` `506750fd6`)

- **Coverage rule.** `packages/customization/src/ai-draft-kinds.ts:38-45`: every patch kind is a `DRAFTER_KINDS` entry
  or a dated `DRAFTER_EXCEPTIONS` entry (`:417-492`); `test/unit/customization-ai-draft-slice2.test.ts:86-114` fails
  closed on anything else. Choice-shaped kinds (`DRAFTER_SELECTION_SCHEMAS`, `:72-170`) are turned into members by
  `convertMember` (`packages/customization/src/ai-draft.ts:1147`), never by the model (rule 10).
- **Template member.** `DocumentTemplateRevisionSchema` (`packages/canonical-model/src/document-template-schema.ts:12-87`):
  a closed layout of at most 24 blocks — `heading` (80 chars), `text` (500 chars), `field` (a listed header field) and
  `table` (a listed child list, 1-6 columns) — plus format and page numbers. Applied by `applyDocumentTemplate`
  (`packages/customization/src/apply/document.ts:17-110`): the revision must name the current active revision.
- **The screen form's sanitiser.** `templatePatchFromForm` and `canReviseTemplateInForm`
  (`apps/web/src/document-template-form.ts:12-173`): every field must come from the target's listed header query or
  one listed line table, the issued number and currency share the header query, a revision keeps its template ID and
  document kind, and a layout the form cannot express is refused (`unsupportedTemplateLayout`). The catalog is
  `documentTemplateTargets` (`packages/customization/src/targets.ts:96-115`, built at `:442-521`).
- **Rendering.** The PDF worker draws `heading` at 14 pt and `text` at 11 pt as PDFKit text, never markup
  (`packages/postgres-provider/src/document-pdf-worker.ts:173-177`); a field reaches a document only if its
  classification is public or internal and its query selects it (`packages/postgres-provider/src/document-template-sources.ts:127-141`).
- **Workflow engine.** `saveWorkflow` stores a `WorkflowDefinition` (`packages/canonical-model/src/schemas.ts:3725-3735`:
  trigger, body digest, operation and query grants) whose body is TypeScript verified in the sandbox against fixtures
  (`packages/customization/src/workflow-draft.ts:21-25`; `packages/postgres-provider/src/customization-service.ts:1398-1420`,
  `verifyWorkflowBundle`). Triggers (`schemas.ts:3701-3717`): goods receipt posted, record created (WORKFLOW-2),
  record transitioned (WORKFLOW-3), engine fact changed, scheduled on a date field (X4-date) and condition on a
  record (X4-CONDITION-TRIGGERS: a v6 predicate over own stored fields, `once`/`eachTimeTurnsTrue`,
  `schemas.ts:3650-3700`). The drafter offers `saveWorkflow` as code (`ai-draft-kinds.ts:395-399`).
- **"Mine".** LIST-FILTERS-1 (X6-W5): a saved view filter `{field, viewer:'linkedRecord'}` resolved server-side per
  viewer (`packages/customization/src/apply/list-view.ts:361-440`); list arguments carry it
  (`apps/web/src/list-declaration.ts:546-554`, `declaredViewerFilters`).
- **Today cards.** `addMetricCard` (`packages/customization/src/apply/metric-card.ts:15-80`) pins a count or a declared
  sum of a list's saved view to Today; `launcherMetrics` (`apps/web/src/surface-launcher.ts:78-130`) counts it through
  `declaredListArguments`, so a card over a "mine" view already resolves per viewer. REPORTS-1 slice 3 (pin a report
  measure to Today) is not built (`docs/execution/packets/REPORTS-1.md` slice plan).

## 2. (a) Template edits as structured changes

**Shape.** The drafter never writes a template. It writes a **template edit** over a listed template target, and the
draft is turned into the member by **the same function the screen form uses** (moved from
`apps/web/src/document-template-form.ts` into `packages/customization/src/document-template-draft.ts`; the web module
re-exports it). One sanitiser, two callers.

```
{kind:'addDocumentTemplateRevision', entity:<listed record type>, templateEdit:{
  template?:<listed active template ID — omit to create>, label?, documentKind? (create only),
  identityField?, heading?, text?, fields?:[header field IDs, in order], addFields?:[header field IDs],
  removeFields?:[header field IDs], table?:{relation, label?, columns:[1-6 IDs], currencyField?} | null,
  currencyField?: ID | null, format?:{locale?, timeZone?, currency?, dateStyle?, pageSize?, numberGrouping?},
  pageNumbers?}}
{kind:'retireDocumentTemplate', template:<listed active template ID>}
```

On a revision every omitted key keeps the current revision's value (labels the owner renamed are kept, as the form
keeps them). "Show the customer PO on invoices" is `{entity: invoice, templateEdit:{template: the invoice template,
addFields:[the PO field]}}`; the preview is the member diff the form would have produced. A template that publishes a
customer link is refused with the sentence that sends the owner to the form (which offers *Retire customer links for
this revision*); the drafter never retires a customer link silently.

**Layout additions (slice 2).** "Terms on a separate page in smaller text" needs two things the vocabulary lacks. One
new block, last in the layout: `{kind:'terms', text (1-4000 chars), size:'normal'|'small', newPage:boolean}`. The
worker draws `small` at 9 pt and starts a page when `newPage`; the form gains a *Terms* textarea with two controls;
`canReviseTemplateInForm` admits it only last. It is a canonical widening, so a release holding a `terms` block lifts
the reader floor by one rung and an older reader refuses it by name (rungs renumbered at merge).

**Scoping.** Fields are only those the target lists (company-owned header query and its child lists), so the model
cannot disclose an unlisted field; the document gate (`document-template-sources.ts:127-141`) still refuses a
restricted one at render. Text is data rendered as PDF text; nothing is interpreted.

## 3. (b) Automations as declarative data

**Shape.** A closed, declarative automation compiled to the existing engine — no new runtime, no migration:

```
{automationId, label, trigger:<one existing trigger member: recordCreated | recordTransitioned | scheduledOnField |
  conditionOnRecord>, when?:<ConditionPredicate over the trigger record's own fields, depth ≤ 3>,
  action: {kind:'runOperation', operationId:<listed o0 operation on the trigger record or a linked record>,
           inputs:[{inputId, from:{field:<trigger record field>} | {literal}}]}
        | {kind:'transition', operationId:<listed generic transition of the trigger record>}
        | {kind:'requestApproval', ...then one of the two above}}
```

**Compilation.** `compileAutomation(catalog, automation)` is a pure function that emits the existing `saveWorkflow`
draft: the `WorkflowDefinition` (trigger, grants = exactly the queries and operations the action names), a generated
body (a fixed template per action kind, values serialised as JSON literals, never spliced as code), and one fixture per
branch (condition true, condition false). The body goes through `verifyWorkflowBundle` and the sandbox like any
other; the engine, its admission (compiler `workflows.ts`), loop bound and approval are unchanged. The declarative
source rides in the body's first line, `// northstar.automation/v1 <canonical JSON>`, so the screen form can reopen an
automation for editing; a body whose header is missing or does not regenerate to the same body byte for byte is
"written in code" and opens read-only (no schema change, digest unchanged).

**Made by** a screen form (Customize → Automations → *New automation*: trigger, up to four condition rows, one
action, from the catalog) and by the drafter (`saveAutomation` choice draft over the same catalog; `saveWorkflow` stays
offered for requests the catalog cannot express). Both call `compileAutomation`.

**What stays code-only, and why.** Loops, waiting (`waitForEvent`, `sleep`), more than one action, values computed from
a query, branching beyond one condition, and anything that writes through the posting kernel: each needs the fixture
and sandbox review that the code path gives, and the catalog cannot state their limits in a form. Goods-receipt and
engine-fact triggers stay code-only in v1 (their events carry no single record to read a condition from).

## 4. (c) A "my" dashboard

**Shape.** Today's metric cards are the dashboard; a "my" card is a card whose saved view filters by the viewer
(`viewer:'linkedRecord'`). This exists end to end (§1) except for three things this note adds:
1. The card says so: a card over a "mine" view carries *Yours* and, for a viewer with no worker link, shows "—" with
   "You are not linked to a worker" instead of a count (today the list arguments give zero rows, which reads as 0).
2. The drafter guidance for `addMetricCard` names "mine" views and proposes `saveListView` with a viewer filter first
   when none exists (a change set: view, then card).
3. Report cards (REPORTS-1 slice 3, not built): a report filter gains the same operand; a pinned report card resolves
   it per viewer. This waits on REPORTS-1 slice 3 and is listed, not built here.

**Scoping.** The viewer resolves in the read transaction from the session (LIST-FILTERS-1); the card href carries the
view ID only. A card is not a permission: everyone with the list sees their own count.

## 5. DRAFTER_EXCEPTIONS today (`ai-draft-kinds.ts` on `506750fd6`) and the plan for each

| Line | Kind | Since | Owner | Plan |
|---|---|---|---|---|
| 420 | addDocumentTemplateRevision | 2026-11-21 | AI-BUILD-1 s3 | **This packet, slice 1**: template edit choice draft through the form's sanitiser. |
| 474 | retireDocumentTemplate | 2026-11-21 | AI-BUILD-1 s3 | **This packet, slice 1**: retire a listed active template. |
| 426 | addBookingSlotTasks | 2026-12-06 | BOOKING-SLOT-UI s3 | Stays with its owner (slot role targets). |
| 432 | bindRatePlan | 2026-12-06 | BILLING-BINDINGS s2 | Removed by CUSTOMIZE-FORMS-1 (open). |
| 438 | declareLineStock | 2026-12-06 | PARTS-FROM-STOCK s5 | Removed by CUSTOMIZE-FORMS-1 (open). |
| 468 | addLinkedStep | 2026-12-08 | LINKED-STEP s2 | Removed by CUSTOMIZE-FORMS-1 (open). |
| 444 | addTimeEntries | 2026-12-08 | TIME-CLOCK s3 | Stays with its owner; this packet's slice 6 takes it if TIME-CLOCK s3 is not chartered by 2026-12-17. |
| 450 | addWorkLog | 2026-12-08 | WORK-LOG s4 | Same as addTimeEntries. |
| 456 | setTimeClockRules | 2026-12-08 | TIME-CLOCK s3 | Same as addTimeEntries. |
| 462 | declareDocumentGeneration | 2026-12-06 | X5-DOCGEN s4 | Stays with its owner (bill target first). |
| 480 | amendSignatureConsent | 2026-12-06 | SIGN-SLOT-CUSTOMIZE s4 | Stays with its owner. |
| 486 | retireSignatureSlot | 2026-12-06 | SIGN-SLOT-CUSTOMIZE s4 | Stays with its owner. |

New members this packet adds (`terms` widens an existing member; `saveAutomation` is a drafter kind over
`saveWorkflow`, not a patch kind) never enter the list: each ships with its drafter entry.

## 6. Tests and expected-red controls

Silent-harm claims only (a document discloses what the owner did not choose; an automation does more than it says):
- **C1** (s1) a drafted template field not listed for the target is refused — kill: drop the listed-field check in
  the shared builder; `test/unit/document-template-draft.test.ts` goes red.
- **C2** (s1) a drafted revision keeps the current revision's template ID and names it as previous — kill: build
  the revision without `previousRevisionId`; red.
- **C3** (s1) the drafter refuses a template that a customer link publishes — kill: remove the check; red.
- **C4** (s2) an older reader refuses a release with a `terms` block — floor unit test.
- **C5** (s3) an automation's grants are exactly the operations and queries its action names — kill: grant the
  target's whole operation list; red.
- **C6** (s3) a literal input value with quotes or backticks stays a JSON literal in the body — kill: splice the
  raw value; the generated body fails to regenerate / the fixture differs.
- **C7** (s5) an unlinked viewer sees "—", never a count — kill: drop the unlinked branch; PostgreSQL case red.
Everything else is tests: form and drafter produce the same member for the same choices (s1), page break and 9 pt in
the PDF (s2), regenerate-from-header round trip (s3), two linked viewers see their own counts (s5).

## 7. Slices

| Slice | What the owner can do | Test it yourself |
|---|---|---|
| 1 | Ask the assistant "show the customer PO on invoices" or "retire the old work order sheet"; preview and approve. | `node --import tsx --test test/unit/document-template-draft.test.ts test/unit/customization-ai-draft-slice2.test.ts`: the PO request becomes a revision with the PO field added after the existing fields; an unlisted field and a linked template are refused with a sentence. In the app: Customize → Documents → Revise shows the same form as before. |
| 2 | "Put the terms on a separate page in smaller text." | Issue an invoice; page 2 holds the terms at 9 pt. |
| 3 | "When a repair order moves to Done, create its invoice"; preview shows the trigger, condition and action in words. | The automation runs once per Done; a hand-written workflow opens read-only. |
| 4 | Customize → Automations → New automation (form). | Same automation by form; reopen and edit it. |
| 5 | "Give me a card with my open jobs." | Two linked workers see their own counts; an unlinked person sees "—". |
| 6 | Report cards filtered to the viewer (after REPORTS-1 s3). | — |

No slice needs a migration. Slice 2 needs one reader rung (`node scripts/renumber-rungs.mjs --base origin/main`).

## 8. One-way doors

- The `terms` block's name and its two settings are canonical language: once released they are read forever.
- The automation header `northstar.automation/v1` is a stored format inside workflow bodies; its version is permanent.
- No money, time or identity ruling is taken; "mine" reuses LIST-FILTERS-1's ruling.

## 9. Owner questions (recommended answers; the build takes the recommendation unless told otherwise)

1. *May the drafter revise a template that a customer link publishes?* **Recommended: no** — it refuses and points to
   the form, where retiring the link is an explicit tick.
2. *Terms: a separate block, or size and page options on any text?* **Recommended: one `terms` block, last**, 4000
   characters, normal or small, own page or not. Simpler to preview, and the form's order rule stays.
3. *Automation actions in v1?* **Recommended: one existing operation (a generic create or a transition), with inputs
   copied from the record or literals, optionally behind an approval.** Notifications wait for a notify operation.
4. *Where does the declarative source live?* **Recommended: the body's first line**, no schema change; a mismatch
   makes the automation code-only.
5. *Does a "my" card show anything to an unlinked viewer?* **Recommended: "—" and the sentence**, never 0.
