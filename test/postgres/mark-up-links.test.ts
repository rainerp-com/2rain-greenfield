// postgres-suite: postgres-603 (estimate 200 s)
/**
 * MARKUP-1 on PostgreSQL (ruling R6): a saved record gets another order. What
 * it costs follows the order; what a customer was told stays, and the record
 * says what the price would be now. (The link of a line is never changed.)
 *
 * Subcontracts and orders are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  beside,
  changeSet,
  entity,
  field,
  MARK_UP_TYPES,
  ORDERED,
  ORDERS,
  relation,
} from '../helpers/mark-up-fixture.js';
import { typed } from '../helpers/starting-values-world.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import { SCOPE, timeWorld } from '../helpers/time-clock-world.js';

type Json = Record<string, unknown>;
const N = 'northstar.app:';
const WORK = 'custom_subcontracts';
const SET = `${WORK}_set_ordered_as`;
const money = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});
const start = (name: string, from: string, more: object = {}) => ({
  kind: 'declareStartingValue',
  entity: entity(WORK),
  fieldId: field(`${WORK}_${name}`),
  from,
  ...more,
});
const STEPS = [
  changeSet([
    {
      kind: 'addRecordType',
      label: 'Subcontracts',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        money('Cost'),
        money('Price'),
      ],
    },
    {
      kind: 'addLink',
      entity: entity(WORK),
      target: entity(ORDERED),
      label: 'Ordered as',
      required: false,
    },
  ]),
  start(
    'cost',
    `${relation(`${WORK}_ordered_as`)} ${field(`${ORDERED}_amount`)}`,
  ),
  start('price', beside(WORK, 'cost'), { percent: '25' }),
];

/** No change kind writes this action yet: the link of a saved record is set. */
function design() {
  const { authored } = composeSteps([
    ...MARK_UP_TYPES,
    ...STEPS.map((one, at) => ({ name: String(at), draft: () => one })),
  ]);
  authored.package = (
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json
  ).package;
  const operations = authored.operations as Json[];
  const update = operations.find(
    (one) => one.operationId === `${N}operation.${WORK}_update`,
  )!;
  operations.push({
    ...update,
    operationId: `${N}operation.${SET}`,
    label: 'Set the order',
    confirmation: 'humanRequired',
    effect: {
      ...(update.effect as Json),
      kind: 'setRelationEffect',
      relationId: relation(`${WORK}_ordered_as`),
    },
  });
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}

test('another order on the record: the cost follows, the price stays', async () => {
  const w = await timeWorld('mark-up-links', design());
  const invoke = (operation: string, input: Json) =>
    w.run(w.ana.actor, async (view) => {
      const operationId = `${N}operation.${operation}`;
      const { operationMediation, operationGateway } = w.world.runtime;
      const done = await operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: input as never,
          idempotencyKey: randomUUID(),
          confirmationGrant:
            operation === SET
              ? operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input as never,
                )
              : null,
        },
        operationMediation.issueInvocation(view, 'UI', COMPANY),
      );
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    });
  const create = async (type: string, values: Json, links: Json = {}) => {
    const recordId = randomUUID();
    await invoke(`${type}_create`, {
      recordId,
      legalEntityId: COMPANY,
      values: Object.fromEntries(
        Object.entries(typed(values)).map(([key, value]) => [
          field(`${type}_${key}`),
          value,
        ]),
      ),
      relations: Object.fromEntries(
        Object.entries(links).map(([key, id]) => [
          relation(`${type}_${key}`),
          id,
        ]),
      ),
    });
    return recordId;
  };
  const read = async (id: string) =>
    (
      await w.run(w.ana.actor, (view) =>
        w.world.runtime.queryGateway.invoke(view, {
          schemaVersion: 'northstar.semantic-query-request/v1',
          queryId: `${N}query.${WORK}_get`,
          arguments: { recordId: id, [SCOPE(WORK)]: COMPANY },
        } as never),
      )
    ).records[0]!;
  const of = await create(ORDERS, { name: 'Order', currency: 'CAD' });
  const ordered = (number: string, amount: string) =>
    create(
      ORDERED,
      { line_number: number, what: 'Work', amount },
      { parent: of },
    );
  const [first, dearer] = [
    await ordered('1', '120'),
    await ordered('2', '200'),
  ];
  const work = await create(WORK, { name: 'Grinding' }, { ordered_as: first });
  const shown = async () => {
    const { values } = await read(work);
    return [
      Number(values[field(`${WORK}_cost`)]),
      Number(values[field(`${WORK}_price`)]),
      values[field(`${WORK}_price_comes_from`)],
    ];
  };
  assert.deepEqual(await shown(), [120, 150, 'Cost 120.00 plus 25 %']);
  await invoke(SET, {
    recordId: work,
    expectedRevision: (await read(work)).revision,
    target: dearer,
  });
  const [cost, price, note] = await shown();
  assert.deepEqual([cost, price], [200, 150]);
  assert.match(
    String(note),
    /^Cost 120\.00 plus 25 %\. Since then: Cost 200\.00 plus 25 %, which makes 250\.00, 100\.00 more than here/u,
  );
});
