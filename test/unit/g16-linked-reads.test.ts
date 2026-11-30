import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveValidationPath } from '../../packages/canonical-model/src/formula-validation-path.js';

const NS = 'northstar.app';
const job = `${NS}:entity.custom_job`;
const account = `${NS}:entity.custom_account`;
const limit = `${NS}:field.custom_account_credit_limit`;
const relationId = `${NS}:relation.custom_job_account`;
const ref = (targetId: string) => ({ targetId });
const scope = {
  cardinality: 'exactlyOne',
  kind: 'queryLegalEntityScope',
  operand: { parameterId: `${NS}:parameter.custom_account_get_scope` },
};

function revision(options: {
  readonly source?: 'entityOwned' | 'tenantShared' | undefined;
  readonly target?: 'entityOwned' | 'tenantShared' | undefined;
  readonly scoped: boolean;
}) {
  return {
    entities: [
      { entityId: job, lifecycle: 'active', companyOwnership: options.source },
      {
        entityId: account,
        lifecycle: 'active',
        companyOwnership: options.target,
      },
    ],
    relations: [
      {
        relationId,
        lifecycle: 'active',
        cardinality: 'manyToOne',
        sourceEntity: ref(job),
        targetEntity: ref(account),
      },
    ],
    fields: [
      {
        fieldId: limit,
        lifecycle: 'active',
        entity: ref(account),
        classification: 'internal',
      },
    ],
    queries: [
      {
        queryId: `${NS}:query.custom_account_get`,
        lifecycle: 'active',
        tier: 'q0',
        queryType: 'get',
        filter: { kind: 'booleanPredicate', value: true },
        ...(options.scoped ? { legalEntityScope: scope } : {}),
        sourceEntity: ref(account),
        selections: [{ field: ref(limit) }],
      },
    ],
  } as unknown as Parameters<typeof resolveValidationPath>[2];
}

const operand = {
  schemaVersion: 'v6',
  kind: 'path',
  relationIds: [relationId],
  fieldId: limit,
} as const;

test('G16: a company-owned link target is read through its company-scoped get', () => {
  const owned = revision({
    source: 'entityOwned',
    target: 'entityOwned',
    scoped: true,
  });
  assert.equal(
    resolveValidationPath(operand, job, owned)?.reader.queryId,
    `${NS}:query.custom_account_get`,
  );
});

test('G16: a company-owned target is refused from a shared source or without a scoped get', () => {
  for (const shape of [
    { source: 'tenantShared', target: 'entityOwned', scoped: true },
    { source: undefined, target: 'entityOwned', scoped: true },
    { source: 'entityOwned', target: 'entityOwned', scoped: false },
    { source: 'entityOwned', target: 'tenantShared', scoped: true },
  ] as const)
    assert.equal(
      resolveValidationPath(operand, job, revision(shape)),
      null,
      JSON.stringify(shape),
    );
});

test('G16: a shared target keeps its unscoped reader', () => {
  const shared = revision({ source: 'entityOwned', scoped: false });
  assert.ok(resolveValidationPath(operand, job, shared));
});
