// Build tenant-shaped records with the same authoring blocks a customer uses.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { withoutDocumentPosting } from '../helpers/without-document-posting.js';
import type { Authored } from '../helpers/line-totals-fixture.js';

export function progressFixture(
  source = 'Repair approval',
  targets = ['Work ticket', 'Service visit'],
) {
  const base = withoutDocumentPosting(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Record<string, unknown>,
  );
  const ns = 'northstar.app';
  const local = (label: string) =>
    'custom_' + label.toLowerCase().replaceAll(' ', '_');
  const entity = (label: string) => ns + ':entity.' + local(label);
  const sourceLine = entity(source) + '_lines';
  const patches: unknown[] = [];
  for (const label of [source, ...targets]) {
    patches.push(
      {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLineTable',
        entity: entity(label),
        label: 'Lines',
        fields: [
          { label: 'Hours', type: 'decimal', scale: 2 },
          { label: 'Unit', type: 'text' },
        ],
      },
    );
    if (label === source) continue;
    patches.push(
      {
        kind: 'addLink',
        entity: entity(label) + '_lines',
        target: sourceLine,
        label: 'Authority',
        required: true,
      },
      {
        kind: 'declareLifecycle',
        entity: entity(label),
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Issued' }],
        transitions: [
          { label: 'Issue', from: 'Draft', to: 'Issued' },
          { label: 'Reopen', from: 'Issued', to: 'Draft' },
        ],
      },
    );
  }
  const result = applyCustomizationPatches(
    base,
    patches.map((p) => CustomizationPatchSchema.parse(p)),
  );
  assert.ok(
    result.status === 'applied',
    JSON.stringify(result.status === 'refused' && result),
  );
  const authored = result.authored as Authored;
  const measure = {
    id: ns + ':measure.authorized',
    sourceLineType: sourceLine,
    sourceParentRelation: ns + ':relation.' + local(source) + '_lines_parent',
    cap: {
      kind: 'storedField',
      fieldId: ns + ':field.' + local(source) + '_lines_hours',
    },
    unitField: ns + ':field.' + local(source) + '_lines_unit',
  };
  authored.progressMeasures = [measure];
  authored.progressLinks = targets.map((label) => {
    const key = local(label);
    const operation = (suffix: string) =>
      authored.operations.find(
        (o: Authored) => o.operationId === ns + ':operation.' + key + suffix,
      );
    const guard = operation('_action_issue').precondition;
    for (const suffix of ['_update', '_archive', '_restore']) {
      const op = operation(suffix);
      if (op) op.precondition = structuredClone(guard);
    }
    return {
      id: ns + ':link.' + key,
      measureId: measure.id,
      targetHeaderType: entity(label),
      targetLineType: entity(label) + '_lines',
      sourceRelation: ns + ':relation.' + key + '_lines_authority',
      lineParentRelation: ns + ':relation.' + key + '_lines_parent',
      quantityField: ns + ':field.' + key + '_lines_hours',
      unitField: ns + ':field.' + key + '_lines_unit',
      applyTransition: ns + ':transition.' + key + '_issue',
      undoTransition: ns + ':transition.' + key + '_reopen',
    };
  });
  const get = (type: string) =>
    authored.queries.find(
      (q: Authored) =>
        q.sourceEntity.targetId === type && q.queryType === 'get',
    );
  const detail = get(sourceLine);
  const key = local(source) + '_remaining';
  const scopeId = ns + ':parameter.' + key + '_legal_entity_scope';
  const capability = 'northstar.progress:capability.remaining';
  authored.capabilityRequirements.push({
    ...authored.capabilityRequirements[0],
    capabilityId: capability,
    declaredEffects: ['read'],
  });
  authored.queries.push({
    ...structuredClone(detail),
    queryId: ns + ':query.' + key,
    tier: 'q2',
    parameters: detail.parameters.map((p: Authored) => ({
      ...p,
      parameterId: scopeId,
    })),
    legalEntityScope: {
      ...detail.legalEntityScope,
      operand: { ...detail.legalEntityScope.operand, parameterId: scopeId },
    },
    selections: detail.selections.map((s: Authored, i: number) => ({
      ...s,
      selectionId: ns + ':selection.' + key + '_' + String(i),
    })),
    readModel: {
      capability: {
        kind: 'capabilityReference',
        schemaVersion: 'v6',
        targetId: capability,
      },
      binding: measure.id,
      queries: Object.fromEntries(
        [source, ...targets]
          .flatMap((label) => [entity(label), entity(label) + '_lines'])
          .map((type) => [
            type,
            {
              kind: 'queryReference',
              schemaVersion: 'v6',
              targetId: get(type).queryId,
            },
          ]),
      ),
      resultFields: { progress: ns + ':field.' + key },
    },
  });
  return authored;
}
