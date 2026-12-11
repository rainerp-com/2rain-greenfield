# DRAFTER-COVERAGE-S1 — the AI drafter creates, edits and retires document templates through the screen form's own builder

Status: AMENDED (integrates on TRAIN-2; full CI rides TRAIN-3)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48557366506 (green on e94c9b481, the merge of origin/main)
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
- Revising keeps renamed labels by field, in the shared builder (fix round 1): the nth showing of a field takes the
  label the nth showing had, so a removal, reorder or column change never moves a label to another field.
- Eval cases: two dated `EVAL_CASE_EXCEPTIONS` (owner slice 2), scored offline by a scripted model on the release's
  Customer invoice; the walkthrough's S23 now reads "drafter: true".
- DOCS-1's `documents-template-shape` control is re-pointed at the moved file (same text, same test).
- CUSTOMIZE-FORMS-1 (open) touches the same three files; this slice's edits are additive (new kinds, a new prompt
  section, two new cases); whichever lands second merges the other.

## Fix round 1 (review verdict FIX; orchestrator: fix all 8, never by removing capability)
1. Line currency: an omitted `table.currencyField` keeps the prior table's when relation and query are the same;
   `null` clears it on purpose (schema now nullable).
2. Labels by field id (header; columns within the same table) in the shared builder, so form and drafter agree.
3. Query binding: a revision keeps the prior table's query; otherwise the one listed table/query that lists every
   requested column, a plain refusal when more than one does or none does. Create picks the header query the same way
   (issued number plus requested fields). Optional `query` keys (header, and `table.query`); the prompt prints each line
   table's query id.
4. `removeFields` of a field the template does not show is refused in a plain sentence.
5. `DEFAULT_TEMPLATE_DATE_STYLE` ('medium') is the one create default; the form pre-selects it.
6. Every composed id must be exactly a listed one before 'query/field' is built.
7. Only duplicates the edit itself adds (`fields`) are refused; a template already showing a field twice edits normally.
8. customerStatement: the builder carries `previous.statementSource`, so a drafted revision compiles (also the form's
   revise path). Creating a statement template by drafting is refused in a plain sentence: its account and certified
   companies are not drafted; the form's create path does not offer them either (slice 2 decides).
Tests: new cases in `test/unit/document-template-draft.test.ts` (16 pass); the statement case fails without the fix.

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

## Integration update (2026-12-10)
Merged `origin/packet/TRAIN-2` (two-parent; shared registration files by union, `node scripts/regen-shared.mjs`).
- `test/unit/fab-project-discovery.test.ts` B30 `drafter: false` -> `true`: this packet makes the drafter cover
  `addDocumentTemplateRevision`, so the fab audit's drafter column says yes. B31 and the final compile failures were
  knock-ons (B30's assertion aborted before its template joined the chain); no pin of theirs changed.
- `FAB-PROJECT-GAPS.md` B30-B34 row and `RENTAL-CUSTOMIZE-GAPS.md` S23 row and drafter summary: templates now yes.
- `rental-customize-discovery.test.ts` S23 already pinned `drafter: true`; unchanged.
