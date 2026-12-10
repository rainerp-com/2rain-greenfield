# DRAFTER-COVERAGE-S1 — the AI drafter creates, edits and retires document templates through the screen form's own builder

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48478408450
LIGHT mode (owner 2026-12-10): one code review after. Not Critical by pathspec: no migration, no grant SQL, no rung, no
runtime change. Slice 1 of `docs/design-notes/DRAFTER-COVERAGE.md` (design: `DRAFTER-COVERAGE-DESIGN.md`). Stops: none.

## Claims
1. One sanitiser, two callers: `templatePatchFromForm` and `canReviseTemplateInForm` move verbatim to
   `packages/customization/src/document-template-draft.ts`; `apps/web/src/document-template-form.ts` re-exports them,
   so the Customize screen is unchanged.
2. `draftDocumentTemplate` turns a structured `templateEdit` over a listed target (create, or revise a listed active
   template with `addFields`/`removeFields`/`fields`, `heading`, `text`, `table`, `currencyField`, `format`,
   `pageNumbers`; omitted keys keep the current revision) into the form's fields and calls the form's builder.
3. `draftDocumentTemplateRetirement` retires a listed active template, naming its current revision.
4. A template a customer link publishes is refused by both, with the sentence that names the links and the form.
   The issued number must be a listed text or whole-number header field (checked in the shared builder).
5. The drafter prompt lists document template targets (header fields, line tables, active templates and their
   layouts, linked ones marked); conversion in `convertMember` reads the targets after earlier change-set members.
6. `addDocumentTemplateRevision` and `retireDocumentTemplate` leave `DRAFTER_EXCEPTIONS` (dated 2026-11-21).

## Decisions
- Revising keeps the renamed labels exactly as the form does (index-matched); removing a field can return a later
  field's label to its catalog label — the preview shows it.
- Eval cases: two dated `EVAL_CASE_EXCEPTIONS` (owner slice 2), scored offline by a scripted model on the release's
  Customer invoice; the walkthrough's S23 now reads "drafter: true".
- DOCS-1's `documents-template-shape` control is re-pointed at the moved file (same text, same test).
- CUSTOMIZE-FORMS-1 (open) touches the same three files; this slice's edits are additive (new kinds, a new prompt
  section, two new cases); whichever lands second merges the other.

## Controls (test/evidence/DRAFTER-COVERAGE-S1.expected-red.json)
- C1 `drafter-template-listed-field` -> an unlisted field never reaches a document.
- C2 `drafter-template-previous-revision` -> a revision names the revision it replaces.
- C3 `drafter-template-customer-link` -> a customer-linked template is never drafted.

## Gates
Local: typecheck, `tsc -p tsconfig.build.json`, eslint and prettier on changed files, the template, drafter, upgrade,
screen and walkthrough suites green; `test:unit` reds only where a test reads commits a shallow clone lacks.
CI: full tier green on `6b054ffbb` (URL above). The new test is registered in the suite inventories.

## Test it yourself
1. `node --import tsx --test test/unit/document-template-draft.test.ts` — 8 pass: "customer PO" adds the field after
   the existing ones with everything else kept; the drafter and the form give the same member; unlisted fields,
   templates and a customer-linked template are refused with a sentence; the end-to-end case creates a Customer
   invoice template on the release and then adds Payment terms to it.
2. In the app (with a model): Customize → ask "make an invoice template with the customer and due date", approve;
   then "also show the payment terms on invoices" — the preview is a revision of the same template.
3. Customize → Documents → Revise still shows the same form and drafts the same member.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"DRAFTER-COVERAGE-S1","base":"506750fd6cedcc70ecb109ed580564d5a7d63ce3","head":"6b054ffbb1c854cc81da368d4e9d005fbe8e419d","changedPaths":["apps/web/src/document-template-form.ts","package.json","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/document-template-draft.ts","packages/customization/src/index.ts","test/agent/build-eval-cases.ts","test/architecture/repository-hygiene.test.ts","test/evidence/DOCS-1.expected-red.json","test/evidence/DRAFTER-COVERAGE-S1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/document-template-draft.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/customization/src/document-template-draft.ts","name":"draftDocumentTemplate"},{"path":"packages/customization/src/document-template-draft.ts","name":"draftDocumentTemplateRetirement"},{"path":"packages/customization/src/ai-draft.ts","name":"documentTemplatePromptLines"}]}
```
