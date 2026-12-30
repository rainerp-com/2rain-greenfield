// postgres-suite: postgres-786 (estimate 170 s)
/**
 * TOTALS-RULE-1 on PostgreSQL: records that a button makes from a record, and
 * lines that a fill copies, take from it like typed ones, on made-up types. The
 * button "Make a call" on a frame makes the call and its lines in one
 * transaction: 480 of 500 taken lets 20 go and not 21, also when two press it
 * at once, and one line too much refuses the call and all of its lines.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const id = (local: string) => `${NS}:${local}`;
const entity = (local: string) => id(`entity.custom_${local}`);
const field = (local: string) => id(`field.custom_${local}`);
const relation = (local: string) => id(`relation.custom_${local}`);
const name = { label: 'Name', type: 'text', required: true };
const decimal = (label: string, required = false) => ({
  label,
  type: 'decimal',
  scale: 2,
  ...(required && { required }),
});
const type = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [name, ...fields],
});
const lines = (of: string) => ({
  kind: 'addLineTable',
  entity: entity(of),
  label: 'Lines',
  fields: [{ label: 'What', type: 'text' }, decimal('Quantity', true)],
});
const link = (from: string, to: string, label: string) => ({
  kind: 'addLink',
  entity: entity(from),
  target: entity(to),
  label,
});
const total = (of: string, label: string, by: string, amount: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(of),
  value: {
    kind: 'total',
    label,
    relationId: relation(by),
    operator: 'sum',
    aggregandFieldId: field(amount),
    showOn: ['page'],
  },
});
const limit = (of: string, taken: string, atMost: string) => ({
  kind: 'declareTakenLimit',
  entity: entity(of),
  total: field(`${of}_${taken}`),
  atMost: field(`${of}_${atMost}`),
  message: `The ${of} has no more.`,
});
const copy = (from: string, to: string, one: string) => ({
  from: field(`${from}_${one}`),
  to: field(`${to}_${one}`),
});

const DESIGN = [
  type('Part', [decimal('Quantity')]),
  type('Frame', [decimal('Agreed'), decimal('Quantity', true)]),
  lines('frame'),
  link('frame_lines', 'part', 'Part'),
  type('Call', [decimal('Quantity', true)]),
  lines('call'),
  link('call', 'frame', 'Frame'),
  link('call_lines', 'part', 'Part'),
  {
    kind: 'declareLifecycle',
    entity: entity('call'),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Sent' }],
    transitions: [{ label: 'Send', from: 'Open', to: 'Sent' }],
  },
  total('frame', 'Called', 'call_frame', 'call_quantity'),
  total('part', 'Used', 'call_lines_part', 'call_lines_quantity'),
  limit('frame', 'called', 'agreed'),
  limit('part', 'used', 'quantity'),
  // CHOICE-MEMORY-1: a pick without a part is of the one that was chosen last
  // for a pick of that name.
  type('Pick', [decimal('Quantity', true)]),
  link('pick', 'part', 'Part'),
  total('part', 'Picked', 'pick_part', 'pick_quantity'),
  limit('part', 'picked', 'quantity'),
  {
    kind: 'declareStartingValue',
    entity: entity('pick'),
    fieldId: relation('pick_part'),
    from: 'chosenBefore',
    same: [field('pick_name')],
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make a call',
    source: entity('frame'),
    target: {
      kind: 'create',
      entity: entity('call'),
      backLink: relation('call_frame'),
      header: ['name', 'quantity'].map((one) => copy('frame', 'call', one)),
      lines: {
        from: relation('frame_lines_parent'),
        to: relation('call_lines_parent'),
        map: [
          ...['what', 'quantity'].map((one) =>
            copy('frame_lines', 'call_lines', one),
          ),
          {
            from: relation('frame_lines_part'),
            to: relation('call_lines_part'),
          },
        ],
      },
      repeat: 'eachPress',
    },
  },
  {
    kind: 'declareLineFill',
    schemaVersion: 'v6',
    recordType: entity('call'),
    lines: relation('call_lines_parent'),
    sourceLink: relation('call_frame'),
    sourceLines: relation('frame_lines_parent'),
    quantity: field('call_quantity'),
    map: [
      ...['line_number', 'what', 'quantity'].map((one) => ({
        ...copy('frame_lines', 'call_lines', one),
        scaled: false,
      })),
      {
        from: relation('frame_lines_part'),
        to: relation('call_lines_part'),
        scaled: false,
      },
    ],
    states: [id('state.custom_call_open')],
  },
];

test(
  'what a button makes and what a fill copies takes no more than there is',
  { timeout: 900_000 },
  (t) =>
    withEphemeralPostgres(
      'totals-rule-made',
      async ({ connection, pool }) => {
        const url = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(url, 'totals-rule-made', {
          compiledApplication: installableRelease(DESIGN as never),
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            url,
            'totals-rule-made',
          );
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
          const made = async (
            local: string,
            given: Record<string, string>,
            links: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const said = await tried(`custom_${local}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: Object.fromEntries(
                Object.entries(given).map(([k, v]) => [
                  field(`${local}_${k}`),
                  v,
                ]),
              ),
              relations: Object.fromEntries(
                Object.entries(links).map(([k, v]) => [
                  relation(`${local}_${k}`),
                  v,
                ]),
              ),
            });
            assert.equal(said, 'done');
            return recordId;
          };
          const shown = async (local: string, recordId: string, one: string) =>
            (await world.read(`custom_${local}`, recordId)).values[
              field(`${local}_${one}`)
            ];
          const button = {
            make: 'custom_frame_call_generate',
            fill: 'custom_call_fill_frame',
          };
          const make = async (frame: string) =>
            tried(button.make, {
              recordId: frame,
              expectedRevision: (await world.read('custom_frame', frame))
                .revision,
            });
          /** A frame that calls `next` at a time, with a line for each part. */
          const framed = async (
            agreed: string,
            next: string,
            parts: readonly (readonly [string, string])[] = [],
          ) => {
            const frame = await made('frame', {
              name: 'Year',
              agreed,
              quantity: next,
            });
            for (const [at, [part, quantity]] of parts.entries())
              await made(
                'frame_lines',
                { line_number: String(at + 1), what: 'Peg', quantity },
                { parent: frame, part },
              );
            return frame;
          };
          await t.test(
            '480 taken: the button makes 20 and not 21',
            async () => {
              const over = await framed('500', '21');
              await made(
                'call',
                { name: 'May', quantity: '480' },
                { frame: over },
              );
              assert.match(
                await make(over),
                /^The frame has no more\. .*20 is left: “Agreed” is 500 and “Called” is 480 already\.$/u,
              );
              assert.equal(await shown('frame', over, 'called'), '480.00');
              const right = await framed('500', '20');
              await made(
                'call',
                { name: 'May', quantity: '480' },
                { frame: right },
              );
              const both = await Promise.all([make(right), make(right)]);
              assert.equal(
                both.filter((said) => said === 'done').length,
                1,
                JSON.stringify(both),
              );
              assert.ok(
                both.some((said) => said.startsWith('The frame has no more.')),
                JSON.stringify(both),
              );
              assert.equal(await shown('frame', right, 'called'), '500.00');
            },
          );

          await t.test(
            'a part filled in by what was chosen before is held like a typed one, also for six at once',
            async () => {
              // How often PostgreSQL had to end one of two that waited for each
              // other; such a press is done again, a second later.
              const inEachOthersWay = async () =>
                Number(
                  (
                    await pool.query<{ n: string }>(
                      `SELECT deadlocks AS n FROM pg_stat_database WHERE datname = current_database()`,
                    )
                  ).rows[0]!.n,
                );
              const before = await inEachOthersWay();
              for (const name of ['Harbour', 'Quay', 'Jetty']) {
                const part = await made('part', { name, quantity: '100' });
                await made('pick', { name, quantity: '80' }, { part });
                const pick = () =>
                  tried('custom_pick_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    values: {
                      [field('pick_name')]: name,
                      [field('pick_quantity')]: '5',
                    },
                    relations: {},
                  });
                // Six wait in line for the 20 that are left.
                const all = await Promise.all(Array.from({ length: 6 }, pick));
                assert.deepEqual(
                  all.map((said) => said.split('.')[0]).sort(),
                  [
                    'The part has no more',
                    'The part has no more',
                    'done',
                    'done',
                    'done',
                    'done',
                  ],
                  `six picks of one remembered part: ${JSON.stringify(all)}`,
                );
                assert.equal(await shown('part', part, 'picked'), '100.00');
              }
              // A session tells its counts within a second.
              await new Promise((resolve) => setTimeout(resolve, 1_500));
              assert.equal(
                await inEachOthersWay(),
                before,
                'six picks of one remembered part stood in each other’s way',
              );
            },
          );

          await t.test(
            'one line too much refuses the record and all its lines',
            async () => {
              const oak = await made('part', { name: 'Oak', quantity: '500' });
              const elm = await made('part', { name: 'Elm', quantity: '500' });
              const frame = await framed('9000', '1', [
                [oak, '300'],
                [elm, '10'],
                [oak, '201'],
              ]);
              assert.match(
                await make(frame),
                /^The part has no more\. Oak: 500 is left: “Quantity” is 500 and “Used” is 0 already\.$/u,
              );
              assert.equal(await shown('part', elm, 'used'), '0');
              assert.equal(await shown('frame', frame, 'called'), '0');
              const fits = await framed('9000', '1', [
                [oak, '300'],
                [elm, '10'],
                [oak, '200'],
              ]);
              assert.equal(await make(fits), 'done');
              assert.equal(await shown('part', oak, 'used'), '500.00');
            },
          );

          await t.test(
            'lines in opposite order at once, by the button and by a fill',
            async () => {
              for (let round = 0; round < 4; round += 1) {
                const a = await made('part', { name: 'A', quantity: '40' });
                const b = await made('part', { name: 'B', quantity: '40' });
                const one = await framed('9000', '1', [
                  [a, '10'],
                  [b, '10'],
                ]);
                const other = await framed('9000', '1', [
                  [b, '10'],
                  [a, '10'],
                ]);
                const filled = await Promise.all(
                  [one, other].map((frame) =>
                    made('call', { name: 'Fill', quantity: '1' }, { frame }),
                  ),
                );
                const fill = async (call: string) => {
                  const seen = await runtime.entry.run(
                    { headers: { cookie: 'northstar-demo-actor=manager' } },
                    (view) =>
                      runtime.operationGateway.previewLineFill(
                        view,
                        id(`operation.${button.fill}`),
                        call,
                      ),
                  );
                  return tried(button.fill, seen.input);
                };
                assert.deepEqual(
                  await Promise.all([
                    make(one),
                    make(other),
                    ...filled.map((call) => fill(call)),
                  ]),
                  ['done', 'done', 'done', 'done'],
                );
                for (const part of [a, b])
                  assert.equal(await shown('part', part, 'used'), '40.00');
                // Each part is empty now: a fill is stopped like a button.
                const late = await made(
                  'call',
                  { name: 'Late', quantity: '1' },
                  { frame: one },
                );
                assert.match(await fill(late), /^The part has no more\./u);
              }
            },
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
