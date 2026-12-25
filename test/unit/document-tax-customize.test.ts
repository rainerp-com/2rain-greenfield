/**
 * TAX-2 slice 2 (MIGRATION-RULE rule 12): the declareDocumentTax Customize
 * member. Applied to the open-item fixture's fee note it adds the fields the
 * tax block names and the `documentTaxes` entry, and the patched package
 * compiles with the fee note's issue binding carrying `tax`. Each refusal is
 * by name. The drafter emits it from listed taxable document types, and the
 * dated eval cases are scored here with a scripted (fake) model.
 */
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindOpenItems,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  PROJECTION_FAMILY_IDS,
  type CompileResult,
} from '../../packages/compiler/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  ACCOUNT,
  CREDIT,
  ISSUE_NOTE,
  NOTE,
  RECEIPT,
  compileOpenItems,
  line,
  note,
  openItemAuthored,
  type Authored,
} from '../helpers/open-item-fixture.js';
import {
  CAPABILITY_BUCKETS,
  DOCUMENT_TAX_CASES,
  EVAL_CASE_EXCEPTIONS,
  documentTaxMisses,
} from '../agent/build-eval-cases.js';

const parse = (input: unknown) =>
  customization.CustomizationPatchSchema.parse(input);
const declare = (entity: string, extra: Record<string, unknown> = {}) => ({
  kind: 'declareDocumentTax',
  schemaVersion: 'v6',
  entity,
  ...extra,
});

/** The fixture with the fee note's document date declared (the tax point's fallback). */
function taxable(): { authored: Authored; bindings: readonly unknown[] } {
  const fixture = openItemAuthored();
  fixture.authored.openItems.find(
    (item: Authored) => item.entityId === NOTE,
  ).documentDateFieldId = note('document_date');
  return fixture;
}

function apply(authored: Authored, change: unknown) {
  return customization.applyCustomizationPatches(authored, [parse(change)]);
}

function applied(authored: Authored, change: unknown): Authored {
  const result = apply(authored, change);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
}

function operationCatalog(compiled: CompileResult) {
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics),
  );
  const reference = compiled.bundle.releaseManifest.projections.find(
    (projection) =>
      projection.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  )!;
  const artifact = (hash: string) =>
    compiled.bundle.artifacts.find((a) => a.contentHash === hash)!;
  const decode = (bytes: Uint8Array) =>
    JSON.parse(new TextDecoder().decode(bytes)) as Authored;
  const root = decode(artifact(reference.artifactRoot).canonicalBytes);
  return (root.chunks as { contentHash: string }[]).flatMap(
    ({ contentHash }) =>
      (decode(artifact(contentHash).canonicalBytes).operations ??
        []) as Authored[],
  );
}

test('declareDocumentTax on the fee note compiles and its issue carries the tax block', () => {
  const { authored, bindings } = taxable();
  const patched = applied(
    authored,
    declare(NOTE, { taxPoint: true, lineExemptions: true }),
  );
  const expected = {
    schemaVersion: 'v6',
    entityId: NOTE,
    lineTaxCodeFieldId: line('tax_code'),
    lineExemptionReasonFieldId: line('exemption_reason'),
    lineExemptComponentsFieldId: line('exempt_components'),
    taxPointFieldId: note('tax_point'),
    taxTotalFieldId: note('tax'),
  };
  assert.deepEqual(patched.documentTaxes, [expected]);
  const field = (fieldId: string) =>
    patched.fields.find((f: Authored) => f.fieldId === fieldId);
  // SALES-TAX-T3A: a live type takes it, and Issue stops at a line without one.
  assert.equal(field(line('tax_code')).presence, 'optional');
  assert.equal(field(note('tax')).presence, 'optional');
  assert.deepEqual(
    field(note('tax')).fieldType,
    field(note('total')).fieldType,
  );
  // The tax total is core-written: no editor offers it; the line fields are offered.
  const editor = patched.surfaces.find(
    (s: Authored) =>
      s.surfaceId === 'northstar.app:surface.custom_fee_note_form',
  ).documentEditor;
  assert.ok(
    !JSON.stringify(editor.headerFields).includes(note('tax') + '"'),
    'the tax total is an editor input',
  );
  assert.ok(
    editor.headerFields.some((f: Authored) => f.fieldId === note('tax_point')),
  );
  for (const local of ['tax_code', 'exemption_reason', 'exempt_components'])
    assert.ok(
      editor.lineFields.some((f: Authored) => f.fieldId === line(local)),
      local,
    );
  const bound = bindOpenItems(normalizeApplicationPackage(patched));
  assert.ok(bound.status === 'bound', JSON.stringify(bound));
  const issue = bound.binding.operations.get(ISSUE_NOTE);
  assert.ok(issue?.bindingVersion === 'openItem.issue/v1');
  assert.equal(issue.tax?.taxTotalFieldId, note('tax'));
  const compiled = operationCatalog(compileOpenItems(patched, bindings));
  const compiledIssue = compiled.find((o) => o.operationId === ISSUE_NOTE);
  assert.deepEqual(compiledIssue?.openItem?.tax, {
    bindingVersion: 'documentTax/v1',
    direction: 'output',
    effect: 'charge',
    documentDateFieldId: note('document_date'),
    taxPointFieldId: note('tax_point'),
    taxTotalFieldId: note('tax'),
    lineTaxCodeFieldId: line('tax_code'),
    lineExemptionReasonFieldId: line('exemption_reason'),
    lineExemptComponentsFieldId: line('exempt_components'),
  });
});

test('declareDocumentTax without options adds only the tax code and the tax total', () => {
  const { authored, bindings } = taxable();
  const patched = applied(authored, declare(NOTE));
  assert.deepEqual(patched.documentTaxes, [
    {
      schemaVersion: 'v6',
      entityId: NOTE,
      lineTaxCodeFieldId: line('tax_code'),
      taxTotalFieldId: note('tax'),
    },
  ]);
  assert.equal(
    patched.fields.some((f: Authored) => f.fieldId === note('tax_point')),
    false,
  );
  const compiled = operationCatalog(compileOpenItems(patched, bindings));
  assert.equal(
    compiled.find((o) => o.operationId === ISSUE_NOTE)?.openItem?.tax
      ?.taxTotalFieldId,
    note('tax'),
  );
});

test('declareDocumentTax refuses by name what the tax block could not keep safe', () => {
  const { authored } = taxable();
  const refusal = (entity: string, extra = {}, source = authored) => {
    const result = apply(source, declare(entity, extra));
    assert.notEqual(result.status, 'applied', entity);
    return result as Exclude<typeof result, { status: 'applied' }>;
  };
  // No issuing role at all, and an issuing role without lines.
  for (const entity of [ACCOUNT, RECEIPT])
    assert.equal(
      (refusal(entity) as { missingCapability?: string }).missingCapability,
      'document tax on a document type without an issuing role with lines',
    );
  // An issuing role with lines but no document date (the credit note).
  assert.equal(
    (refusal(CREDIT, { taxPoint: true }) as { missingCapability?: string })
      .missingCapability,
    'document tax without a document date',
  );
  // A credit without its tax point (once it has a document date). The
  // fixture's credit note carries a Document date field (G12); bind it.
  const dated = structuredClone(authored);
  dated.openItems.find(
    (item: Authored) => item.entityId === CREDIT,
  ).documentDateFieldId =
    `northstar.app:field.custom_credit_note_document_date`;
  assert.equal(
    (refusal(CREDIT, {}, dated) as { missingCapability?: string })
      .missingCapability,
    customization.DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY,
  );
  // With its tax point, the credit binds as a credit.
  const credit = applied(dated, declare(CREDIT, { taxPoint: true }));
  const bound = bindOpenItems(normalizeApplicationPackage(credit));
  assert.ok(bound.status === 'bound', JSON.stringify(bound));
  // Already taxed.
  const taxed = applied(authored, declare(NOTE));
  const twice = refusal(NOTE, {}, taxed);
  assert.equal(twice.status, 'refused');
  assert.match(twice.message, /already declares tax/u);
  // A generated label already in use.
  const clash = applied(authored, {
    kind: 'addField',
    entity: NOTE,
    field: { label: 'Tax', type: 'text' },
  });
  const duplicate = refusal(NOTE, {}, clash);
  assert.ok(
    duplicate.status === 'refused' &&
      duplicate.code === 'CUSTOMIZE_DUPLICATE_LABEL',
    JSON.stringify(duplicate),
  );
  // The credit-side refusal is a draft mistake, so the drafter repairs it.
  assert.ok(
    customization.DRAFT_SHAPE_CAPABILITIES.includes(
      customization.DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY,
    ),
  );
});

test('the drafter lists taxable document types and describes the member from its schema', () => {
  const { authored } = taxable();
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(authored) as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  assert.deepEqual(targets.documentTaxTargets, [
    {
      entityId: NOTE,
      label: 'Fee note',
      side: 'debit',
      direction: 'receivable',
    },
  ]);
  const system = customization.draftingSystemPrompt(targets);
  assert.match(system, /Taxable document types/u);
  assert.ok(system.includes(`- ${NOTE} — Fee note (a charge; output tax)`));
  const line = customization.describeDrafterKind('declareDocumentTax');
  assert.match(line, /entity: ID, taxPoint\?: true\|false/u);
  assert.ok(customization.DRAFTING_TOOL.description.includes(line));
  // A taxed type is no longer offered.
  const taxed = customization.customizationTargets(
    normalizeApplicationPackage(
      applied(authored, declare(NOTE)),
    ) as unknown as Parameters<typeof customization.customizationTargets>[0],
  );
  assert.deepEqual(taxed.documentTaxTargets ?? [], []);
});

function scripted(inputs: readonly unknown[]): customization.DraftingModel {
  let turn = 0;
  return {
    modelId: 'scripted',
    next(request) {
      if (choosesKinds(request))
        return Promise.resolve(
          kindChoice(inputs.slice(Math.min(turn, inputs.length - 1))),
        );
      const input = inputs[Math.min(turn, inputs.length - 1)];
      turn += 1;
      return Promise.resolve({
        text: '',
        toolCalls: [
          {
            id: `call-${String(turn)}`,
            name: customization.DRAFT_CUSTOMIZATION_TOOL,
            input,
          },
        ],
      });
    },
  };
}

test('the dated document-tax eval cases score a scripted model', async () => {
  assert.ok(
    'declareDocumentTax' in EVAL_CASE_EXCEPTIONS,
    'the kind names where its cases are',
  );
  const { authored } = taxable();
  const definition = normalizeApplicationPackage(authored) as unknown as Record<
    string,
    unknown
  >;
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const answers: Record<string, unknown> = {
    DT01: declare(NOTE, { taxPoint: true }),
    DT02: {
      kind: 'unsupported',
      missingCapability: 'tax on a document type that is not issued with lines',
    },
  };
  assert.deepEqual(
    Object.keys(answers).sort(),
    DOCUMENT_TAX_CASES.map((c) => c.id).sort(),
  );
  for (const c of DOCUMENT_TAX_CASES) {
    const drafted = await customization.draftPatchFromRequest(
      scripted([answers[c.id]]),
      c.request,
      targets,
      { definition },
    );
    if (c.expect.outcome === 'documentTax') {
      assert.equal(drafted.status, 'parsed', JSON.stringify(drafted));
      if (drafted.status !== 'parsed') continue;
      const result = customization.applyCustomizationPatches(authored, [
        drafted.patch,
      ]);
      assert.ok(result.status === 'applied', JSON.stringify(result));
      assert.deepEqual(
        documentTaxMisses(c.expect, result.authored as Authored),
        [],
        c.id,
      );
      // The scorer fails a draft that misses what was asked.
      const plain = customization.applyCustomizationPatches(authored, [
        parse(declare(NOTE)),
      ]);
      assert.ok(plain.status === 'applied');
      assert.notDeepEqual(
        documentTaxMisses(c.expect, plain.authored as Authored),
        [],
      );
    } else {
      assert.equal(c.expect.outcome, 'unsupported');
      assert.equal(drafted.status, 'unsupported', JSON.stringify(drafted));
      if (
        c.expect.outcome !== 'unsupported' ||
        drafted.status !== 'unsupported'
      )
        continue;
      const text = `${drafted.missingCapability ?? ''} ${drafted.message}`;
      assert.ok(
        c.expect.capabilities.some((bucket) =>
          CAPABILITY_BUCKETS[bucket].test(text),
        ),
        text,
      );
    }
  }
});
