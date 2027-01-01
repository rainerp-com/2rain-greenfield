import assert from 'node:assert/strict';
import test from 'node:test';

import { roleReadsProblem } from '../../packages/canonical-model/src/role-reads.js';
import { KIT } from '../../packages/canonical-model/src/program-source.js';
import { kitRelation } from '../../packages/postgres-provider/src/program-kit-read.js';
import { fieldsClosed } from '../../packages/postgres-provider/src/program-lists.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { OPERATION_CATALOG_PAYLOAD_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';

const JOB = 'northstar.app:entity.custom_job';
const field = (name: string) => `northstar.app:field.custom_${name}`;
const of = (name: string, classification: string, entity = JOB) => ({
  fieldId: field(name),
  classification,
  entity: { targetId: entity },
});
const design = {
  fields: [
    of('name', 'internal'),
    of('rate', 'confidential'),
    of('health', 'restricted'),
    of('cost', 'internal'),
    { ...of('margin', 'internal'), tellsFieldId: field('cost') },
    { ...of('bonus', 'internal'), tellsFieldId: field('rate') },
  ],
};
const all = design.fields.map(({ fieldId }) => fieldId);
type History = Pick<
  RequestRuntimeView,
  'formerStarts' | 'formerCopies' | 'formerUnread'
>;
const closed = (
  named: string[],
  hidden: string[],
  told = all,
  history: History = {},
  shown: string[] = [],
) =>
  [
    ...fieldsClosed(design, { told, named, hidden, shown, does: [] }, {
      projections: {
        operation: { payload: { operations: [] } },
        query: { payload: { queries: [] } },
        surface: { payload: {} },
      },
      ...history,
    } as unknown as RequestRuntimeView),
  ].sort();

// DOOR-1: what the last yes of the owner does not cover, an app is not given.
test('a confidential field, and what tells it, waits until a yes names it', () => {
  assert.deepEqual(closed([], []), ['bonus', 'health', 'rate'].map(field));
  assert.deepEqual(closed([field('rate')], []), [field('health')]);
  assert.deepEqual(closed([field('rate'), field('health')], []), []);
});
test('a field hidden at the yes stays closed, with what tells it', async () => {
  assert.deepEqual(
    closed([field('rate'), field('health')], [field('cost')]),
    ['cost', 'margin'].map(field),
  );
  // Today's design says margin tells cost, and bonus tells rate.
  // A former rule looked up margin for rate. A former calculation used
  // bonus for health. The two rules are gone, their values are not.
  const named = [field('rate'), field('health')];
  const before = {
    entityId: JOB,
    fieldId: field('rate'),
    basisFieldId: field('basis'),
    referenceValueFieldId: field('kept'),
    sources: [JOB],
    from: [field('margin')],
    copies: [field('margin')],
    markUp: [],
    prices: [],
  };
  const history = {
    formerStarts: [before],
    formerCopies: [
      {
        entityId: JOB,
        fieldId: field('health'),
        from: { expression: { fieldId: field('bonus') } },
        by: 'an earlier calculation',
        prices: [],
      },
    ],
  };
  const waits = [
    'basis',
    'bonus',
    'cost',
    'health',
    'kept',
    'margin',
    'rate',
  ].map(field);
  assert.deepEqual(
    closed(named, [field('cost')], all, history),
    waits,
    'an ended rule exposed what the owner kept from the app',
  );
  assert.deepEqual(
    closed(named, [], all, history),
    [],
    'an owner who signed for the value still lost it',
  );
  assert.deepEqual(
    closed(
      named,
      [field('cost')],
      all,
      { formerStarts: [{ ...before, copies: [] }] },
      [field('rate')],
    ),
    ['basis', 'cost', 'kept', 'margin'].map(field),
    'a shown price and its evidence were treated as the same thing',
  );
  assert.deepEqual(
    closed(named, [], all, {
      ...history,
      formerUnread: [{ entityId: JOB, fieldId: field('cost') }],
    }),
    waits,
    'a value was given before its source was known',
  );
  await checkPreview(named);
});

test('an approved copy still depends on the fields on the other record type', () => {
  const named = [field('rate'), field('health')];
  const source = of(
    'source',
    'confidential',
    'northstar.app:entity.custom_supplier',
  );
  const signedBefore = (told: string[], named: string[]) =>
    [
      ...fieldsClosed(
        { fields: [...design.fields, source] },
        { told, named, hidden: [], shown: [], does: [] },
        {
          projections: {
            operation: { payload: { operations: [] } },
            query: { payload: { queries: [] } },
            surface: { payload: {} },
          },
          formerCopies: [
            {
              entityId: JOB,
              fieldId: field('rate'),
              from: source.fieldId,
              by: 'a field on a linked record',
              prices: [],
            },
          ],
        } as unknown as RequestRuntimeView,
      ),
    ].sort();
  const told = [...all, source.fieldId];
  const approved = [...named, source.fieldId];
  const waits = ['bonus', 'rate', 'source'].map(field);
  assert.deepEqual(
    signedBefore(all, approved),
    waits,
    'a copy told a new field from another record type',
  );
  assert.deepEqual(
    signedBefore(told, named),
    waits,
    'a copy told a field that became confidential on another record type',
  );
  assert.deepEqual(
    signedBefore(told, approved),
    [],
    'the signed field and its approved copy were withheld',
  );
});

// The preview must keep two apps' choices apart even on the same list.
async function checkPreview(named: string[]) {
  const COST = field('cost');
  const RATE = field('rate');
  const NAME = field('name');
  const app = (role: string, hidden: string[]) => ({
    connection_id: role,
    role_key: role,
    name: role,
    pairs: [['read', JOB]],
    fields: { hidden, told: all, named, shown: [], does: [] },
  });
  const queries = [
    {
      queryId: 'jobs',
      permissionId: 'read',
      sourceEntityId: JOB,
      queryType: 'list',
      lifecycle: 'active',
      maximumResultCount: 10,
      legalEntityScope: { operand: { parameterId: 'company' } },
      selections: [NAME, RATE].map((fieldId) => ({ fieldId })),
    },
  ];
  const fields = design.fields.map((one) => ({
    ...one,
    label: one.fieldId === RATE ? 'Rate' : 'Other',
  }));
  const kit = await kitRelation({
    companies: [{ company: 'one' }],
    client: {
      query: async (sql: string) => ({
        rows: sql.includes('program_kit_apps')
          ? [app('at-the-yes', [COST]), app('now', []), app('always', [])]
          : [{ design: { fields, operations: [], permissions: [] } }],
      }),
    },
    view: {
      projections: {
        operation: {
          payload: {
            kind: 'operationCatalogPayload',
            schemaVersion: OPERATION_CATALOG_PAYLOAD_VERSION,
            operations: [],
          },
        },
        query: {
          payload: {
            queries,
            roleReads: [
              {
                roleKey: 'now',
                entityId: JOB,
                hiddenFieldIds: [COST],
                own: null,
              },
            ],
          },
        },
        surface: {
          payload: { surfaces: [{ dataSourceQueryId: 'jobs', label: 'Jobs' }] },
        },
      },
      formerCopies: [
        {
          entityId: JOB,
          fieldId: RATE,
          from: COST,
          by: 'a former button',
          prices: [],
        },
      ],
    },
  } as never);
  assert.equal(kit.kind, 'rows');
  assert.equal(kit.rows.length, 3);
  const gives = kit.rows.map(({ values }) => String(values[KIT.gives]));
  assert.ok(gives.every((one) => one.includes(NAME)));
  assert.equal(
    gives[0]!.includes(RATE),
    false,
    'the preview offered a field withheld when the owner signed',
  );
  assert.equal(
    gives[1]!.includes(RATE),
    false,
    'the preview offered a field withheld from the current role',
  );
  assert.equal(
    gives[2]!.includes(RATE),
    true,
    'one app hid a field from a second app',
  );
}
test('any field that the yes did not tell waits, also an ordinary new one', () => {
  const both = [field('rate'), field('health')];
  assert.deepEqual(
    closed(
      both,
      [],
      all.filter((id) => id !== field('cost')),
    ),
    ['cost', 'margin'].map(field),
  );
});
test('an app has no records of its own', () => {
  const problem = (choices?: string[]) =>
    roleReadsProblem({
      entities: [{ entityId: JOB, label: 'Job' }],
      staffRoles: [
        {
          roleKey: 'yard-app',
          label: 'Yard app',
          applicationPermissions: [],
          ...(choices && { choices }),
        },
      ],
      roleReads: [
        {
          roleKey: 'yard-app',
          entityId: JOB,
          ownRelationId: 'northstar.app:relation.custom_job_person',
        },
      ],
    })?.rule;
  assert.match(problem(['app'])!, /an app has no records of its own/u);
  assert.doesNotMatch(problem()!, /for an app/u);
});
