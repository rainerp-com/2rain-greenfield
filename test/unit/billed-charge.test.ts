/**
 * BILLED-CHARGE-1: which values of a collected record an invoice line is made
 * from, and that a type nobody collects is not even looked up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';

import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import {
  collectedFromIds,
  type DocumentGenerationBillableSource,
} from '../../packages/canonical-model/src/document-generation.js';
import { requireCollectedUnchanged } from '../../packages/postgres-provider/src/docgen-invoiced-guard.js';
import { assertRecordStateMove } from '../../packages/postgres-provider/src/record-state-move.js';
import { OPERATION_CATALOG_PAYLOAD_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';

const field = (name: string) => `northstar.app:field.${name}`;
const link = (name: string) => `northstar.app:relation.${name}`;
const entityId = 'northstar.app:entity.trip';
const source: DocumentGenerationBillableSource = {
  entityId,
  counterpartyRelationId: link('client'),
  currency: { fieldId: field('currency') },
  billableStateIds: ['northstar.app:state.done'],
  earnedFieldId: field('done_on'),
  quantity: {
    kind: 'duration',
    startFieldId: field('out'),
    endFieldId: field('back'),
  },
  price: { kind: 'field', fieldId: field('rate') },
};

test('a collected line is made from the customer, currency, day, quantity, price, tax code and copied texts of its record', () => {
  assert.deepEqual(
    [
      ...collectedFromIds({
        ...source,
        taxCode: { fieldId: field('tax') },
        copy: [{ from: field('name'), to: field('line_item') }],
        words: {
          toFieldId: field('line_words'),
          ownFieldId: field('text'),
          link: { relationId: link('part'), nameFieldId: field('part_name') },
        },
      }),
    ].sort(),
    [
      ...[
        'back',
        'currency',
        'done_on',
        'name',
        'out',
        'rate',
        'tax',
        'text',
      ].map(field),
      ...['client', 'part'].map(link),
    ].sort(),
  );
});

test('a calculated price also holds what its formula reads and its rate is looked up by, never a value of another record', () => {
  const ids = collectedFromIds({
    ...source,
    quantity: { kind: 'field', fieldId: field('miles') },
    price: {
      kind: 'calculated',
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: field('per_mile') },
        right: {
          kind: 'arithmetic',
          operator: 'add',
          left: { kind: 'field', fieldId: field('factor') },
          right: {
            kind: 'path',
            relationIds: [link('client')],
            fieldId: field('discount'),
          },
        },
      },
      lookups: [
        {
          tableEntityId: 'northstar.app:entity.rates',
          valueFieldId: field('per_mile'),
          band: { fromFieldId: field('from'), measureFieldId: field('weight') },
          match: [{ tableKey: field('table_zone'), recordKey: field('zone') }],
        },
      ],
    },
  } as DocumentGenerationBillableSource);
  assert.deepEqual(
    [...ids].sort(),
    [
      ...['currency', 'done_on', 'factor', 'miles', 'weight', 'zone'].map(
        field,
      ),
      link('client'),
    ].sort(),
  );
});

const collects = {
  documentGenerations: [
    {
      schemaVersion: 'v6',
      operationId: 'northstar.app:operation.collect',
      label: 'Collect',
      sourceEntityId: 'northstar.app:entity.invoice',
      target: {
        kind: 'collect',
        periodFromFieldId: field('from'),
        periodToFieldId: field('to'),
        sources: [source],
      },
    },
  ],
};

const refuse = (code: string, message: string) =>
  Object.assign(new Error(message), {
    name: 'ModuleRuntimeInterpreterError',
    code,
  });
const catalog = {
  kind: 'operationCatalogPayload',
  operations: [],
  schemaVersion: OPERATION_CATALOG_PAYLOAD_VERSION,
};
const issuedLine = () =>
  ({
    query: (text: string) =>
      Promise.resolve({
        // MONEY-ASKS-1: its invoice stands, so no void left it unbilled.
        rows: text.includes('open_item_lines_let_go')
          ? []
          : [{ line_id: '00000000-0000-4000-8000-000000000003', issued: true }],
      }),
  }) as unknown as PoolClient;
const archive = (client: PoolClient, surface: unknown) =>
  requireCollectedUnchanged(
    client,
    { entities: [], relations: [] } as unknown as StorageTargetPayloadV1,
    {
      surface,
      operation: catalog,
      query: { queries: [] },
    },
    {
      effectKind: 'archiveRecordEffect',
      entityId,
      recordId: '00000000-0000-4000-8000-000000000001',
      company: () => Promise.resolve('00000000-0000-4000-8000-000000000002'),
      columns: () => ({}),
      relations: {},
      linkSet: undefined,
      stage: undefined,
      label: () => undefined,
      mayOpen: () => Promise.resolve(false),
    },
    refuse,
  );

test('a company that collects nothing sees no difference: nothing is read for its writes', async () => {
  const asked: string[] = [];
  const client = {
    query: (text: string) => {
      asked.push(text);
      return Promise.resolve({ rows: [] });
    },
  } as unknown as PoolClient;
  await archive(client, {});
  assert.deepEqual(asked, []);
});

test('a person who may not open invoices is told what to do, without the number, on the page too', async () => {
  const client = issuedLine();
  const said =
    'This record cannot be archived: it is on an issued invoice. Ask someone who may open invoices to void it first, or to credit it and leave the record as it is.';
  await assert.rejects(archive(client, collects), (error: Error) => {
    assert.equal(error.message, said);
    assert.equal(plainRefusalSentence(error), said);
    return true;
  });
});

test('an engine that moves a stage by itself is refused by the single state writer check, and may move to another billed stage', async () => {
  const move = (toStateId: string, fromStateId = 'northstar.app:state.done') =>
    assertRecordStateMove(
      issuedLine(),
      {
        release: { releaseId: 'release' },
        projections: {
          operation: { payload: catalog },
          surface: { payload: collects },
          query: { payload: { queries: [] } },
        },
      } as unknown as Parameters<typeof assertRecordStateMove>[1],
      {
        operationId: 'northstar.app:operation.reverse',
        effect: { kind: 'registeredCapabilityEffect' },
      } as unknown as Parameters<typeof assertRecordStateMove>[2],
      {
        entityId,
        stateFieldId: field('state'),
        fromStateId,
        toStateId,
        recordId: '00000000-0000-4000-8000-000000000001',
        legalEntityId: '00000000-0000-4000-8000-000000000002',
      },
    );
  await move('northstar.app:state.done');
  await move('northstar.app:state.stored', 'northstar.app:state.filed');
  await assert.rejects(move('northstar.app:state.reversed'), (error: Error) => {
    assert.equal(
      plainRefusalSentence(error),
      'This record cannot leave the stage it was billed in: it is on an issued invoice. Ask someone who may open invoices to void it first, or to credit it and leave the record as it is.',
    );
    return true;
  });
});
