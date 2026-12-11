import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';

export const UNIT = 'northstar.app:entity.custom_unit';
export const UNIT_LINK = 'northstar.app:relation.custom_journal_unit';
export function manualRepairDefinition(scope: 'line' | 'header' = 'line') {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const change = CustomizationPatchSchema.parse({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Unit',
        companyOwnership: 'entityOwned',
        fields: [{ type: 'text', label: 'Name' }],
      },
      {
        kind: 'declareJournalCostObject',
        entityId: UNIT,
        scope,
        relationId: UNIT_LINK,
        operationId: 'northstar.app:operation.bookkeeping_draft_post',
      },
    ],
  });
  const result = applyCustomizationPatches(base, [change]);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status !== 'applied' && result),
  );
  return { authored: result.authored, bindings: result.permissionBindings };
}

export const DEPARTMENT = 'northstar.app:entity.custom_department';
export const CLASS = 'northstar.app:entity.custom_class';
export const DEPARTMENT_LINK =
  'northstar.app:relation.custom_journal_department';
export const CLASS_LINK = 'northstar.app:relation.custom_journal_class';

/** ME-3a: the manual repair journal with three kinds on each line: Class
 * (company-owned), the X21 Unit cost object and Department (tenant-shared). */
export function manualDimensionsDefinition() {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const change = CustomizationPatchSchema.parse({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Unit',
        companyOwnership: 'entityOwned',
        fields: [{ type: 'text', label: 'Name' }],
      },
      {
        kind: 'addRecordType',
        label: 'Class',
        companyOwnership: 'entityOwned',
        fields: [{ type: 'text', label: 'Name' }],
      },
      {
        kind: 'addRecordType',
        label: 'Department',
        companyOwnership: 'tenantShared',
        fields: [{ type: 'text', label: 'Name' }],
      },
      {
        kind: 'declareJournalCostObject',
        entityId: UNIT,
        scope: 'line',
        relationId: UNIT_LINK,
        operationId: 'northstar.app:operation.bookkeeping_draft_post',
      },
    ],
  });
  const result = applyCustomizationPatches(base, [change]);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status !== 'applied' && result),
  );
  const authored = structuredClone(result.authored) as Record<string, unknown>;
  type Json = Record<string, unknown>;
  const relations = authored.relations as Json[];
  const unitLink = relations.find((r) => r.relationId === UNIT_LINK)!;
  for (const [relationId, target, orderKey] of [
    [CLASS_LINK, CLASS, 1],
    [DEPARTMENT_LINK, DEPARTMENT, 2],
  ] as const)
    relations.push({
      ...unitLink,
      relationId,
      targetEntity: { ...(unitLink.targetEntity as Json), targetId: target },
      orderKey: Number(unitLink.orderKey) + orderKey,
      // A company-owned line may point at a tenant-shared Department.
      ...(target === DEPARTMENT ? { recipientScope: 'tenantShared' } : {}),
    });
  authored.ledgerDimensions = [
    { dimensionId: 'class', entityId: CLASS },
    { dimensionId: 'department', entityId: DEPARTMENT },
  ];
  const op = (authored.operations as Json[]).find(
    (o) => o.operationId === 'northstar.app:operation.bookkeeping_draft_post',
  )!;
  const binding = op.documentPosting as Json;
  delete binding.costObject;
  binding.bindingVersion = 'documentPosting/v3';
  binding.dimensions = [
    { dimensionId: 'class', scope: 'line', relationId: CLASS_LINK },
    { dimensionId: 'costObject', scope: 'line', relationId: UNIT_LINK },
    { dimensionId: 'department', scope: 'line', relationId: DEPARTMENT_LINK },
  ];
  return { authored, bindings: result.permissionBindings };
}
