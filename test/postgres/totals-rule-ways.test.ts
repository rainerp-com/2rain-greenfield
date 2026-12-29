// postgres-suite: postgres-860 (estimate 170 s)
/**
 * TOTALS-RULE-1 on PostgreSQL, the ways round a limit, on made-up types: a
 * period that is moved, an amount that is worked out or still empty, one press
 * that changes several lines, and two links from one record. And a rule over a total that stops an action in the company's words.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customizationTargets,
} from '../../packages/customization/src/index.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { changeKindBase } from '../helpers/change-kind-cases.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { installableRelease } from '../helpers/combined-business.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const id = (local: string) => `${NS}:${local}`;
const name = { label: 'Name', type: 'text', required: true };
const decimal = (label: string, required = false) => ({
  label,
  type: 'decimal',
  scale: 2,
  ...(required && { required }),
});
const date = (label: string) => ({ label, type: 'date', required: true });
const type = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [name, ...fields],
});
const lines = (of: string, fields: readonly unknown[]) => ({
  kind: 'addLineTable',
  entity: id(`entity.custom_${of}`),
  label: 'Lines',
  fields,
});
const link = (from: string, to: string, label: string) => ({
  kind: 'addLink',
  entity: id(`entity.custom_${from}`),
  target: id(`entity.custom_${to}`),
  label,
});
const value = (of: string, member: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: id(`entity.custom_${of}`),
  value: member,
});
const total = (
  of: string,
  label: string,
  by: string,
  amount: string,
  more: Record<string, unknown> = {},
) =>
  value(of, {
    kind: 'total',
    label,
    relationId: id(`relation.custom_${by}`),
    operator: 'sum',
    aggregandFieldId: id(`field.custom_${amount}`),
    showOn: ['page'],
    ...more,
  });
const limit = (of: string, taken: string, atMost: string) => ({
  kind: 'declareTakenLimit',
  entity: id(`entity.custom_${of}`),
  total: id(`field.custom_${of}_${taken}`),
  atMost: id(`field.custom_${of}_${atMost}`),
  message: `Too much of the ${of}.`,
});
const field = (local: string) => ({
  kind: 'field',
  fieldId: id(`field.custom_${local}`),
});

const DESIGN = [
  // A plan holds hours between two of its dates.
  type('Plan', [decimal('Agreed'), date('From'), date('Until')]),
  type('Work', [date('Day'), decimal('Hours', true)]),
  link('work', 'plan', 'Plan'),
  total('plan', 'Used', 'work_plan', 'work_hours', {
    window: {
      fieldId: id('field.custom_work_day'),
      from: { fieldId: id('field.custom_plan_from') },
      to: { fieldId: id('field.custom_plan_until') },
    },
  }),
  limit('plan', 'used', 'agreed'),
  // A box gives to the lines of orders, ten for each they count; what the lines
  // cost goes by the factor of their order, which has a budget.
  type('Box', [decimal('Holds'), decimal('Sends')]),
  type('Order', [decimal('Factor', true), decimal('Budget')]),
  lines('order', [
    { label: 'What', type: 'text' },
    decimal('Count'),
    decimal('Amount'),
    decimal('Cost'),
    { label: 'Wrong', type: 'yesNo' },
  ]),
  link('order_lines', 'box', 'Box'),
  value('order_lines', {
    kind: 'derived',
    fieldId: id('field.custom_order_lines_amount'),
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: field('order_lines_count'),
      right: { kind: 'decimalLiteral', value: '10' },
    },
  }),
  value('order_lines', {
    kind: 'derived',
    fieldId: id('field.custom_order_lines_cost'),
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: field('order_lines_count'),
      right: {
        kind: 'path',
        relationIds: [id('relation.custom_order_lines_parent')],
        fieldId: id('field.custom_order_factor'),
      },
    },
  }),
  total('box', 'Taken', 'order_lines_box', 'order_lines_amount'),
  limit('box', 'taken', 'holds'),
  total('order', 'Spent', 'order_lines_parent', 'order_lines_cost'),
  limit('order', 'spent', 'budget'),
  // A trip takes from one box and is counted at another.
  type('Trip', [decimal('Load', true)]),
  link('trip', 'box', 'Leaves'),
  link('trip', 'box', 'Reaches'),
  total('box', 'Left with', 'trip_leaves', 'trip_load'),
  total('box', 'Come in', 'trip_reaches', 'trip_load'),
  limit('box', 'left_with', 'sends'),
  limit('box', 'come_in', 'sends'),
  // Lines that do not go together, and an action they stop.
  value('order', {
    kind: 'total',
    label: 'Wrong pairs',
    relationId: id('relation.custom_order_lines_parent'),
    operator: 'count',
    where: [
      {
        fieldId: id('field.custom_order_lines_wrong'),
        operator: 'equal',
        value: 'true',
      },
    ],
    showOn: ['page'],
  }),
  {
    kind: 'declareLifecycle',
    entity: id('entity.custom_order'),
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Accepted' }],
    transitions: [{ label: 'Accept', from: 'Draft', to: 'Accepted' }],
  },
  // Two that are both counted at a bank and at a quay, each limited at one.
  type('Bank', [decimal('Room')]),
  type('Quay', [decimal('Room')]),
  ...['ferry', 'barge'].flatMap((one) => [
    type(one === 'ferry' ? 'Ferry' : 'Barge', [decimal('Load', true)]),
    link(one, 'bank', 'Bank'),
    link(one, 'quay', 'Quay'),
    total('bank', `By ${one}`, `${one}_bank`, `${one}_load`),
    total('quay', `By ${one}`, `${one}_quay`, `${one}_load`),
  ]),
  limit('bank', 'by_ferry', 'room'),
  limit('quay', 'by_barge', 'room'),
  // An action that asks for the number its own rule reads.
  type('Shift', [decimal('Allowed')]),
  type('Task', [decimal('Hours', true)]),
  link('task', 'shift', 'Shift'),
  total('shift', 'Worked', 'task_shift', 'task_hours'),
  {
    kind: 'declareLifecycle',
    entity: id('entity.custom_shift'),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Closed' }],
    transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }],
  },
  {
    kind: 'extendLifecycle',
    entity: id('entity.custom_shift'),
    states: [{ label: 'Settled' }],
    transitions: [
      {
        label: 'Settle',
        from: 'Open',
        to: 'Settled',
        asks: [id('field.custom_shift_allowed')],
      },
    ],
  },
];
const NO_PAIRS = 'Two options on the lines do not go together.';
const WORKED = 'More was worked than is allowed.';
/** A rule on an action, drafted as the form of Customize drafts it. */
function atMostZero(of: string, on: string, total_: string, message: string) {
  const applied = applyCustomizationPatches(changeKindBase, DESIGN as never);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const target = customizationTargets(
    normalizeApplicationPackage(applied.authored) as unknown as Parameters<
      typeof customizationTargets
    >[0],
  ).validationTargets?.find(
    ({ entityId }) => entityId === id(`entity.custom_${of}`),
  );
  assert.ok(target);
  const action = target.actions?.find(({ label }) => label === on);
  assert.ok(action);
  return literalValidationDraft(target, {
    fieldId: id(`field.custom_${of}_${total_}`),
    check: 'maximum',
    limit: '0',
    message,
    action: action.operationIds[0],
  });
}
const pairsRule = () => atMostZero('order', 'Accept', 'wrong_pairs', NO_PAIRS);
/** The same with a field of the record in the place of the 0. */
function workedRule() {
  const drafted = atMostZero(
    'shift',
    'Settle',
    'worked',
    WORKED,
  ) as unknown as {
    rule: { predicate: { left: object; right: object } };
  };
  const { left } = drafted.rule.predicate;
  drafted.rule.predicate.right = {
    ...left,
    fieldId: id('field.custom_shift_allowed'),
  };
  return drafted;
}

test(
  'no way round a limit, and a total stops an action',
  { timeout: 900_000 },
  (t) =>
    withEphemeralPostgres(
      'totals-rule-ways',
      async ({ connection, pool }) => {
        const url = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(url, 'totals-rule-ways', {
          compiledApplication: installableRelease([
            ...DESIGN,
            pairsRule(),
            workedRule(),
          ] as never),
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            url,
            'totals-rule-ways',
          );
          const values = (local: string, given: Record<string, unknown>) =>
            Object.fromEntries(
              Object.entries(given).map(([k, v]) => [
                id(`field.custom_${local}_${k}`),
                v,
              ]),
            ) as never;
          const tried = async (operation: string, input: unknown) => {
            try {
              const done = await world.invoke(operation, input as never);
              return done.outcome === 'succeeded'
                ? 'done'
                : JSON.stringify(done);
            } catch (error) {
              return (error as Error).message;
            }
          };
          const add = async (
            local: string,
            given: Record<string, unknown>,
            links: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const said = await tried(`custom_${local}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: values(local, given),
              relations: Object.fromEntries(
                Object.entries(links).map(([k, v]) => [
                  id(`relation.custom_${local}_${k}`),
                  v,
                ]),
              ),
            });
            return { recordId, said };
          };
          const made = async (...of: Parameters<typeof add>) => {
            const { recordId, said } = await add(...of);
            assert.equal(said, 'done');
            return recordId;
          };
          const at = async (local: string, recordId: string) => ({
            recordId,
            expectedRevision: (await world.read(`custom_${local}`, recordId))
              .revision,
          });
          const edit = async (
            local: string,
            recordId: string,
            given: Record<string, unknown>,
          ) =>
            tried(`custom_${local}_update`, {
              ...(await at(local, recordId)),
              patch: values(local, given),
            });
          const shown = async (local: string, recordId: string, one: string) =>
            (await world.read(`custom_${local}`, recordId)).values[
              id(`field.custom_${local}_${one}`)
            ];

          await t.test('a period that is moved is asked', async () => {
            const plan = await made('plan', {
              name: 'Half a year',
              agreed: '500',
              from: '2027-01-01',
              until: '2027-06-30',
            });
            const work = (day: string, hours: string) =>
              add('work', { name: 'Hours', day, hours }, { plan });
            assert.equal((await work('2027-06-30', '480')).said, 'done');
            const july = await work('2027-07-10', '200');
            assert.equal(july.said, 'done', 'outside its dates it takes none');
            assert.match(
              await edit('plan', plan, { until: '2027-07-31' }),
              /^Too much of the plan\. Half a year: “Used” would be 680, and “Agreed” is 500\.$/u,
            );
            assert.equal(await shown('plan', plan, 'used'), '480.00');
            // The day of what is counted is asked just so.
            assert.match(
              await edit('work', july.recordId, { day: '2027-06-01' }),
              /20 is left/u,
            );
            assert.equal(
              await edit('plan', plan, { until: '2027-07-09' }),
              'done',
            );
          });

          let n = 0;
          const line = (
            order: string,
            box: string,
            given: Record<string, unknown>,
          ) =>
            add(
              'order_lines',
              { line_number: String((n += 1)), ...given },
              { parent: order, box },
            );
          const box = (holds: string, sends = '1000') =>
            made('box', { name: 'Box', holds, sends });

          await t.test(
            'a line without an amount yet does not open the box',
            async () => {
              const of = await box('500');
              const order = await made('order', { name: 'A', factor: '10' });
              assert.equal(
                (await line(order, of, { count: '48' })).said,
                'done',
              );
              const empty = await line(order, of, {});
              assert.equal(empty.said, 'done');
              assert.match(
                (await line(order, of, { count: '3' })).said,
                /20 is left: “Holds” is 500 and “Taken” is 480 already/u,
              );
              assert.match(
                await edit('order_lines', empty.recordId, { count: '3' }),
                /20 is left/u,
              );
              assert.equal(
                await edit('order_lines', empty.recordId, { count: '2' }),
                'done',
              );
            },
          );

          await t.test(
            'one press that changes several lines is judged by what it leaves',
            async () => {
              const of = await box('1000');
              const order = await made('order', {
                name: 'B',
                factor: '40',
                budget: '100',
              });
              // Added in this order, so that no step between is over: 80.
              assert.equal(
                (await line(order, of, { count: '-8' })).said,
                'done',
              );
              assert.equal(
                (await line(order, of, { count: '10' })).said,
                'done',
              );
              assert.equal(await shown('order', order, 'spent'), '80.00');
              // 500 less 400: line by line one of them would be far over.
              assert.equal(
                await edit('order', order, { factor: '50' }),
                'done',
              );
              assert.equal(await shown('order', order, 'spent'), '100.00');
              assert.equal(
                await edit('order', order, { factor: '51' }),
                'Too much of the order. B: “Spent” would be 102, and “Budget” is 100.',
              );
              assert.equal(await shown('order', order, 'spent'), '100.00');
            },
          );

          await t.test(
            'over already: it comes down and never goes further over',
            async () => {
              const of = await made('box', { name: 'Late', sends: '1000' });
              const order = await made('order', { name: 'C', factor: '1' });
              const one = await line(order, of, { count: '52' });
              assert.equal(one.said, 'done', 'no number, no limit');
              assert.match(
                await edit('box', of, { holds: '500' }),
                /“Taken” is 520 already/u,
              );
              assert.equal(await edit('box', of, { holds: '520' }), 'done');
              assert.equal(await edit('box', of, { name: 'Later' }), 'done');
              assert.match(
                await edit('order_lines', one.recordId, { count: '52.5' }),
                /nothing is left/u,
              );
              assert.equal(
                await edit('order_lines', one.recordId, { count: '51' }),
                'done',
              );
            },
          );

          await t.test(
            'from A to B and from B to A at once never wait for each other',
            async () => {
              const [a, b] = [await box('1', '1000'), await box('1', '1000')];
              for (let round = 0; round < 8; round += 1) {
                const both = await Promise.all(
                  [
                    [a, b],
                    [b, a],
                    [a, b],
                    [b, a],
                  ].map(([leaves, reaches]) =>
                    add(
                      'trip',
                      { name: 'Trip', load: '1' },
                      { leaves: leaves!, reaches: reaches! },
                    ),
                  ),
                );
                assert.deepEqual(
                  both.map(({ said }) => said),
                  ['done', 'done', 'done', 'done'],
                );
              }
              assert.equal(await shown('box', a, 'left_with'), '16.00');
              assert.equal(await shown('box', b, 'come_in'), '16.00');
            },
          );

          await t.test(
            'two types with limits at different records never wait in a circle',
            async () => {
              const [bank, quay] = [
                await made('bank', { name: 'Bank', room: '1000' }),
                await made('quay', { name: 'Quay', room: '1000' }),
              ];
              const circles = async () => {
                // The numbers of a connection are handed over after a moment.
                await new Promise((then) => setTimeout(then, 1_500));
                const { rows } = await pool.query<{ found: string }>(
                  'SELECT deadlocks::text AS found FROM pg_stat_database WHERE datname = current_database()',
                );
                return Number(rows[0]!.found);
              };
              const before = await circles();
              const later = (ms: number) =>
                new Promise((then) => setTimeout(then, ms));
              // New records of a company wait for each other anyway; saved ones
              // do not, so two are archived.
              const saved = async (local: string) =>
                at(
                  local,
                  await made(local, { name: 'A', load: '1' }, { bank, quay }),
                );
              const stored = await pool.query<{ name: string }>(
                `SELECT format('%I.%I', table_schema, table_name) AS name
                   FROM information_schema.tables
                  WHERE table_schema = 'north_star_module'
                    AND table_name = $1`,
                [physicalNameFor('table', id('entity.custom_bank'))],
              );
              for (let round = 0; round < 3; round += 1) {
                const [first, second] = [
                  await saved('ferry'),
                  await saved('barge'),
                ];
                // While somebody has the bank, a ferry waits for it, and then a
                // barge comes: it must not take the quay and wait for the bank.
                const other = await pool.connect();
                try {
                  await other.query('BEGIN');
                  await other.query(
                    `SELECT 1 FROM ${stored.rows[0]!.name} WHERE record_id = $1 FOR UPDATE`,
                    [bank],
                  );
                  const ferry = tried('custom_ferry_archive', first);
                  await later(700);
                  const barge = tried('custom_barge_archive', second);
                  await later(700);
                  await other.query('COMMIT');
                  assert.deepEqual(
                    [await ferry, await barge],
                    ['done', 'done'],
                  );
                } finally {
                  other.release();
                }
              }
              assert.equal(await circles(), before);
              assert.equal(await shown('bank', bank, 'by_ferry'), '0');
              assert.equal(await shown('quay', quay, 'by_barge'), '0');
            },
          );

          await t.test(
            'at the end a rule reads what the action itself wrote',
            async () => {
              const shift = await made('shift', { name: 'A', allowed: '5' });
              await made('task', { name: 'A', hours: '3' }, { shift });
              const settle = async (allowed: string) =>
                tried('custom_shift_action_settle', {
                  ...(await at('shift', shift)),
                  arguments: { [id('field.custom_shift_allowed')]: allowed },
                });
              assert.equal(await settle('2'), WORKED);
              assert.equal(await shown('shift', shift, 'allowed'), '5.00');
              assert.equal(await settle('4'), 'done');
              assert.equal(await shown('shift', shift, 'allowed'), '4.00');
            },
          );

          await t.test(
            'a wrong combination over the lines stops “Accept” in words',
            async () => {
              const of = await box('1000');
              const order = await made('order', { name: 'D', factor: '1' });
              const accept = async () =>
                tried('custom_order_action_accept', await at('order', order));
              const right = await line(order, of, { count: '1', wrong: false });
              assert.equal(right.said, 'done');
              const wrong = await line(order, of, { count: '1', wrong: true });
              assert.equal(wrong.said, 'done');
              assert.equal(await accept(), NO_PAIRS);
              assert.equal(
                await tried(
                  'custom_order_lines_archive',
                  await at('order_lines', wrong.recordId),
                ),
                'done',
              );
              assert.equal(await accept(), 'done');
              // Without any line the total is nothing, and not an error.
              const bare = await made('order', { name: 'E', factor: '1' });
              assert.equal(
                await tried(
                  'custom_order_action_accept',
                  await at('order', bare),
                ),
                'done',
              );
            },
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
