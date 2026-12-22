import assert from 'node:assert/strict';
import test from 'node:test';

import { capabilityStateGuard } from '../../apps/web/src/surface-contract.js';
import {
  readRecordLabel,
  recordLabel,
  recordLabelFields,
  UNOPENABLE_RECORD,
  UNTITLED_RECORD,
} from '../../packages/postgres-provider/src/record-labels.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import type { RegisteredOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  SemanticQueryPolicyDeniedError,
  type RegisteredQueryDefinition,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';

// UI-GAPS-1 item 1: the stock review names linked records by their declared
// title and code, read as the person; never by id, never a name they may not see.

const ITEM = 'northstar.app:entity.item';
const NAME = 'northstar.app:field.item_name';
const CODE = 'northstar.app:field.item_code';
const row = (
  values: Record<string, string>,
  withheld?: string[],
): SemanticRecordDto => ({
  archived: false,
  entityId: ITEM,
  recordId: 'r',
  revision: 1,
  values,
  ...(withheld ? { withheldFieldIds: withheld } : {}),
});
const fields = { title: NAME, code: CODE };

test('a record is named by its title with its code, or what the person may see', () => {
  assert.equal(
    recordLabel(row({ [NAME]: 'Field notebook', [CODE]: 'OFF-100' }), fields),
    'Field notebook (OFF-100)',
  );
  assert.equal(
    recordLabel(row({ [NAME]: 'Field notebook' }), fields),
    'Field notebook',
  );
  assert.equal(recordLabel(row({ [CODE]: 'OFF-100' }), fields), 'OFF-100');
  assert.equal(
    recordLabel(row({ [NAME]: 'Same', [CODE]: 'Same' }), fields),
    'Same',
  );
  assert.equal(recordLabel(row({ [NAME]: '  ' }), fields), UNTITLED_RECORD);
  assert.equal(recordLabel(row({}, [NAME, CODE]), fields), UNOPENABLE_RECORD);
  assert.equal(
    recordLabel(row({ [NAME]: 'Secret', [CODE]: 'S-1' }, [NAME, CODE]), fields),
    UNOPENABLE_RECORD,
  );
  assert.equal(recordLabel(undefined, fields), UNOPENABLE_RECORD);
});

const view = (queries: unknown[]) =>
  ({
    projections: { query: { payload: { queries } } },
  }) as unknown as RequestRuntimeView;
const resolve = {
  queryId: 'northstar.app:query.item_resolve',
  queryType: 'resolve',
  lifecycle: 'active',
  sourceEntityId: ITEM,
  resolveMatchKeys: [
    { authority: 'identifier', fieldId: CODE, matchKeyId: 'k1', orderKey: 20 },
    { authority: 'advisory', fieldId: NAME, matchKeyId: 'k2', orderKey: 10 },
  ],
  selections: [],
};

test('a label read the gateway refuses names "a record you cannot open", never the id', async () => {
  const id = '3f0c2d1e-0000-4000-8000-000000000001';
  const query = {
    queryId: 'northstar.app:query.item_get',
  } as unknown as RegisteredQueryDefinition;
  const refusing = {
    invoke: () => {
      throw new SemanticQueryPolicyDeniedError(
        'northstar.app:query.item_get',
        view([]) as never,
      );
    },
  } as unknown as SemanticQueryGateway;
  assert.equal(
    await readRecordLabel(refusing, view([]), query, fields, id, 'c'),
    UNOPENABLE_RECORD,
  );
  const answering = {
    invoke: async () => ({
      outcome: 'exact',
      records: [
        {
          ...row({ [NAME]: 'Field notebook', [CODE]: 'OFF-100' }),
          recordId: id,
        },
      ],
    }),
  } as unknown as SemanticQueryGateway;
  assert.equal(
    await readRecordLabel(answering, view([]), query, fields, id, 'c'),
    'Field notebook (OFF-100)',
  );
  const absent = {
    invoke: async () => ({ outcome: 'not-found', records: [] }),
  } as unknown as SemanticQueryGateway;
  assert.equal(
    await readRecordLabel(absent, view([]), query, fields, id, 'c'),
    UNOPENABLE_RECORD,
  );
});

test("the title and code come from the type's one resolve query", () => {
  assert.deepEqual(recordLabelFields(view([resolve]), ITEM), fields);
  assert.deepEqual(recordLabelFields(view([resolve, resolve]), ITEM), {
    title: undefined,
    code: undefined,
  });
});

// UI-GAPS-1 item 3: Issue is offered from the status its binding leaves.
test("a capability Issue is guarded by its binding's draft status", () => {
  const issue = {
    effect: { kind: 'registeredCapabilityEffect' },
    openItem: {
      bindingVersion: 'openItem.issue/v2',
      item: {
        stateFieldId: 'f.state',
        states: { draft: 's.draft', open: 's.open' },
      },
    },
  } as unknown as RegisteredOperationDefinition;
  assert.deepEqual(capabilityStateGuard(issue), {
    stateGuard: { stateFieldId: 'f.state', fromStateId: 's.draft' },
  });
  const voided = {
    effect: { kind: 'registeredCapabilityEffect' },
    openItem: { bindingVersion: 'openItem.void/v1' },
  } as unknown as RegisteredOperationDefinition;
  assert.deepEqual(capabilityStateGuard(voided), {});
  const stock = {
    effect: { kind: 'registeredCapabilityEffect' },
    documentPosting: {
      state: { field: 'f.s', from: 's.ready', to: 's.posted' },
    },
  } as unknown as RegisteredOperationDefinition;
  assert.deepEqual(capabilityStateGuard(stock), {
    stateGuard: { stateFieldId: 'f.s', fromStateId: 's.ready' },
  });
});
