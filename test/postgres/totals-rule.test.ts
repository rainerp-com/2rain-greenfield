// postgres-suite: postgres-766 (estimate 150 s)
/**
 * TOTALS-RULE-1 on PostgreSQL, on made-up types: a pool of 500 with 480 drawn
 * lets 20 go and not 21, whoever writes it and also when two do at once. The
 * refusal says in the company's words what is left, to a person who may read
 * it, and stops everybody else as well without a figure. A pool is not lowered
 * below what is drawn. A second company has none of it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { linkLaterPages, reasonOf } from '../helpers/link-later-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const id = (local: string) => `${NS}:${local}`;
const POOL = 'custom_pool';
const DRAW = 'custom_draw';
const PART = 'custom_pool_lines';
const TAKE = 'custom_draw_lines';
const decimal = (label: string) => ({ label, type: 'decimal', scale: 2 });
const amount = { ...decimal('Quantity'), required: true };
const record = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const lines = (of: string, label: string) => ({
  kind: 'addLineTable',
  entity: id(`entity.${of}`),
  label,
  fields: [{ label: 'What', type: 'text' }, amount],
});
const link = (from: string, to: string, label: string) => ({
  kind: 'addLink',
  entity: id(`entity.${from}`),
  target: id(`entity.${to}`),
  label,
});
const total = (of: string, value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: id(`entity.${of}`),
  value: { kind: 'total', operator: 'sum', showOn: ['page'], ...value },
});
const limit = (of: string, taken: string, atMost: string, message: string) => ({
  kind: 'declareTakenLimit',
  entity: id(`entity.${of}`),
  total: id(`field.${of}_${taken}`),
  atMost: id(`field.${of}_${atMost}`),
  message,
});
const TOO_MUCH = 'More than the pool still has.';
const PART_TOO_MUCH = 'More than this part still has';
const TYPES = [
  record('Pool', [decimal('Quantity')]),
  record('Draw', [amount]),
  link(DRAW, POOL, 'Pool'),
  {
    kind: 'declareLifecycle',
    entity: id(`entity.${DRAW}`),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Called off' }],
    transitions: [
      { label: 'Call off', from: 'Open', to: 'Called off' },
      { label: 'Open again', from: 'Called off', to: 'Open' },
    ],
  },
  // What was called off is drawn no more.
  total(POOL, {
    label: 'Drawn',
    relationId: id(`relation.${DRAW}_pool`),
    aggregandFieldId: id(`field.${DRAW}_quantity`),
    stages: ['Open'],
  }),
  {
    kind: 'declareLinkLater',
    entity: id(`entity.${DRAW}`),
    links: [id(`relation.${DRAW}_pool`)],
    change: 'yes',
  },
  // A link on a line works the same: a line of a draw takes from a part.
  lines(POOL, 'Parts'),
  lines(DRAW, 'Takes'),
  link(TAKE, PART, 'Part'),
  total(PART, {
    label: 'Taken',
    relationId: id(`relation.${TAKE}_part`),
    aggregandFieldId: id(`field.${TAKE}_quantity`),
  }),
];
const LIMITS = [
  limit(POOL, 'drawn', 'quantity', TOO_MUCH),
  limit(PART, 'taken', 'quantity', PART_TOO_MUCH),
];

test(
  'other records take no more from a record than it has',
  { timeout: 900_000 },
  (t) =>
    withEphemeralPostgres(
      'totals-rule',
      async ({ connection, pool }) => {
        const url = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(url, 'totals-rule', {
          compiledApplication: installableRelease([
            ...TYPES,
            ...LIMITS,
          ] as never),
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            url,
            'totals-rule',
          );
          const values = (type: string, given: Record<string, unknown>) =>
            Object.fromEntries(
              Object.entries(given).map(([k, v]) => [
                id(`field.${type}_${k}`),
                v,
              ]),
            ) as never;
          type Options = Parameters<typeof world.invoke>[2];
          /** 'done', or the sentence the write is refused with. */
          const tried = async (
            operation: string,
            input: unknown,
            options?: Options,
          ) => {
            try {
              const done = await world.invoke(
                operation,
                input as never,
                options,
              );
              return done.outcome === 'succeeded'
                ? 'done'
                : JSON.stringify(done);
            } catch (error) {
              return (error as Error).message;
            }
          };
          const add = async (
            type: string,
            given: Record<string, unknown>,
            links: Record<string, string> = {},
            company: string = COMPANY,
            options?: Options,
          ) => {
            const recordId = randomUUID();
            const said = await tried(
              `${type}_create`,
              {
                recordId,
                legalEntityId: company,
                values: values(type, given),
                relations: Object.fromEntries(
                  Object.entries(links).map(([k, v]) => [
                    id(`relation.${type}_${k}`),
                    v,
                  ]),
                ),
              },
              options,
            );
            return { recordId, said };
          };
          const made = async (...of: Parameters<typeof add>) => {
            const { recordId, said } = await add(...of);
            assert.equal(said, 'done');
            return recordId;
          };
          const at = async (type: string, recordId: string) => {
            const { rows } = await pool.query<{ revision: string }>(
              `SELECT revision::text FROM north_star_module.${await tableOf(type)} WHERE record_id = $1`,
              [recordId],
            );
            return { recordId, expectedRevision: Number(rows[0]!.revision) };
          };
          const tables = new Map<string, string>();
          const tableOf = async (type: string) => {
            if (!tables.has(type)) {
              const { rows } = await pool.query<{ name: string }>(
                `SELECT e->>'physicalTableName' AS name
                   FROM platform.release_artifact_blobs blob,
                        jsonb_array_elements(CASE WHEN blob.artifact_kind='projectionChunk' AND convert_from(blob.canonical_bytes,'UTF8') LIKE '%"storageTargetPayload"%'
                          THEN convert_from(blob.canonical_bytes,'UTF8')::jsonb->'entities' ELSE '[]'::jsonb END) e
                  WHERE e->>'entityId' = $1`,
                [id(`entity.${type}`)],
              );
              tables.set(type, `"${rows[0]!.name}"`);
            }
            return tables.get(type)!;
          };
          const edit = async (
            type: string,
            recordId: string,
            given: Record<string, unknown>,
          ) =>
            tried(`${type}_update`, {
              ...(await at(type, recordId)),
              patch: values(type, given),
            });
          const press = async (type: string, action: string, of: string) =>
            tried(`${type}_${action}`, await at(type, of));
          const pooled = (quantity: string | null, name = 'Year of pegs') =>
            made(POOL, { name, ...(quantity !== null && { quantity }) });
          const draw = (pool_: string, quantity: string, options?: Options) =>
            add(
              DRAW,
              { name: 'May', quantity },
              { pool: pool_ },
              COMPANY,
              options,
            );
          const drawn = async (of: string) =>
            (await world.read(POOL, of)).values[id(`field.${POOL}_drawn`)];
          const LEFT = `${TOO_MUCH} Year of pegs: 20 is left: “Quantity” is 500 and “Drawn” is 480 already.`;

          await t.test('500 with 480 taken lets 20 go and not 21', async () => {
            const of = await pooled('500');
            assert.equal((await draw(of, '480')).said, 'done');
            assert.equal((await draw(of, '21')).said, LEFT);
            assert.equal(await drawn(of), '480.00');
            assert.equal((await draw(of, '20')).said, 'done');
            assert.equal(
              (await draw(of, '0.01')).said,
              `${TOO_MUCH} Year of pegs: nothing is left: “Quantity” is 500 and “Drawn” is 500 already.`,
            );
            assert.equal(await drawn(of), '500.00');
          });

          await t.test(
            'two at the same moment cannot both take the last 20',
            async () => {
              for (let round = 0; round < 10; round += 1) {
                const of = await pooled('500');
                assert.equal((await draw(of, '480')).said, 'done');
                const both = await Promise.all([
                  draw(of, '20'),
                  draw(of, '20'),
                  draw(of, '20'),
                ]);
                assert.equal(
                  both.filter(({ said }) => said === 'done').length,
                  1,
                  JSON.stringify(both),
                );
                assert.ok(
                  both.every(
                    ({ said }) => said === 'done' || said.startsWith(TOO_MUCH),
                  ),
                  JSON.stringify(both),
                );
                assert.equal(await drawn(of), '500.00');
              }
            },
          );

          await t.test(
            'behind a slow press it waits a few seconds, and then says so',
            async () => {
              const of = await pooled('500');
              const one = await draw(of, '20');
              const slow = await pool.connect();
              try {
                await slow.query('BEGIN');
                await slow.query(
                  `SELECT 1 FROM north_star_module.${await tableOf(POOL)} WHERE record_id = $1 FOR UPDATE`,
                  [of],
                );
                const began = Date.now();
                const said = await press(DRAW, 'archive', one.recordId);
                assert.match(
                  said,
                  /Somebody else is changing the same record/u,
                );
                assert.ok(Date.now() - began < 15_000, 'it waited too long');
              } finally {
                await slow.query('ROLLBACK');
                slow.release();
              }
              assert.equal(await drawn(of), '20.00');
              assert.equal(await press(DRAW, 'archive', one.recordId), 'done');
            },
          );

          await t.test(
            'a change, a move, the archive and back ask it too',
            async () => {
              const of = await pooled('500');
              const first = await draw(of, '480');
              const second = await draw(of, '20');
              assert.match(
                await edit(DRAW, second.recordId, { quantity: '21' }),
                /nothing is left/u,
              );
              // Less is always let through, and gives its room to others.
              assert.equal(
                await edit(DRAW, second.recordId, { quantity: '5' }),
                'done',
              );
              assert.equal(
                await press(DRAW, 'action_call_off', first.recordId),
                'done',
              );
              assert.equal(await drawn(of), '5.00');
              const third = await draw(of, '400');
              assert.equal(third.said, 'done');
              assert.match(
                await press(DRAW, 'action_open_again', first.recordId),
                /95 is left: “Quantity” is 500 and “Drawn” is 405 already/u,
              );
              assert.equal(
                await press(DRAW, 'archive', third.recordId),
                'done',
              );
              assert.equal(
                await press(DRAW, 'action_open_again', first.recordId),
                'done',
              );
              assert.match(
                await press(DRAW, 'restore', third.recordId),
                /15 is left/u,
              );
              assert.equal(await drawn(of), '485.00');
            },
          );

          const pages = linkLaterPages({
            run: (actor, body) =>
              runtime.entry.run(
                { headers: { cookie: `northstar-demo-actor=${actor}` } },
                body,
              ),
            gateway: runtime.linkChanges,
          });

          await t.test(
            'a link that is changed on a saved record asks it as well',
            async () => {
              const small = await pooled('10', 'Small');
              const large = await pooled('100', 'Large');
              const { recordId } = await draw(large, '50');
              const refused = await pages
                .change(pages.ask(DRAW, 'pool', recordId, small))
                .then(JSON.stringify, (error: Error) => error.message);
              assert.match(refused, /More than the pool still has/u);
              assert.equal(await drawn(small), '0');
              assert.equal(await drawn(large), '50.00');
              const other = await pooled('50', 'Other');
              assert.equal(
                reasonOf(
                  await pages.change(pages.ask(DRAW, 'pool', recordId, other)),
                ),
                'changed',
              );
              assert.equal((await draw(large, '100')).said, 'done');
            },
          );

          await t.test(
            'the record a link leaves is asked, too: a draw that gave back goes',
            async () => {
              const from = await pooled('500', 'From');
              const to = await pooled('500', 'To');
              assert.equal((await draw(from, '480')).said, 'done');
              const back = await draw(from, '-30');
              assert.equal((await draw(from, '50')).said, 'done');
              // Without the 30 that came back, 530 are drawn.
              assert.match(
                await pages
                  .change(pages.ask(DRAW, 'pool', back.recordId, to))
                  .then(JSON.stringify, (error: Error) => error.message),
                /More than the pool still has/u,
              );
              assert.equal(await drawn(from), '500.00');
            },
          );

          await t.test(
            'the pool is not lowered below what is taken',
            async () => {
              const of = await pooled('500');
              const one = await draw(of, '480');
              assert.equal(
                await edit(POOL, of, { quantity: '479' }),
                `${TOO_MUCH} Year of pegs: “Drawn” is 480 already, more than “Quantity” would then allow.`,
              );
              assert.equal(await edit(POOL, of, { quantity: '480' }), 'done');
              // Lowered while somebody takes more: one of the two stands.
              assert.equal(await edit(POOL, of, { quantity: '500' }), 'done');
              const both = await Promise.all([
                edit(POOL, of, { quantity: '480' }),
                edit(DRAW, one.recordId, { quantity: '500' }),
              ]);
              assert.equal(
                both.filter((said) => said === 'done').length,
                1,
                JSON.stringify(both),
              );
            },
          );

          await t.test(
            'no quantity on the pool is no limit, nor is no pool',
            async () => {
              const open = await pooled(null);
              assert.equal((await draw(open, '9000')).said, 'done');
              assert.match(
                await edit(POOL, open, { quantity: '1' }),
                /“Drawn” is 9,000 already/u,
              );
              assert.equal(
                (await add(DRAW, { name: 'Free', quantity: '9000' })).said,
                'done',
              );
            },
          );

          await t.test(
            'the assistant is asked as a person is, and a press sent again takes once',
            async () => {
              const of = await pooled('500');
              assert.equal((await draw(of, '480')).said, 'done');
              assert.equal(
                (await draw(of, '21', { channel: 'AGENT' })).said,
                LEFT,
              );
              // Sent again, the same press is answered and takes nothing more.
              const idempotencyKey = randomUUID();
              const input = {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: values(DRAW, { name: 'Twice', quantity: '20' }),
                relations: { [id(`relation.${DRAW}_pool`)]: of },
              };
              for (const time of ['first', 'again'])
                assert.equal(
                  await tried(`${DRAW}_create`, input, { idempotencyKey }),
                  'done',
                  time,
                );
              assert.equal(await drawn(of), '500.00');
            },
          );

          await t.test(
            'a line takes from a line, and opposite orders never wait for each other',
            async () => {
              const of = await pooled('500');
              const part = (what: string, quantity: string, n: string) =>
                made(PART, { line_number: n, what, quantity }, { parent: of });
              const oak = await part('Oak', '100', '1');
              const elm = await part('Elm', '100', '2');
              const [a, b] = [
                (await draw(of, '1')).recordId,
                (await draw(of, '1')).recordId,
              ];
              let n = 0;
              const take = (parent: string, from: string, quantity: string) =>
                add(
                  TAKE,
                  { line_number: String((n += 1)), quantity },
                  { parent, part: from },
                );
              assert.equal((await take(a, oak, '60')).said, 'done');
              assert.match(
                (await take(b, oak, '50')).said,
                /^More than this part still has\. .*40 is left: “Quantity” is 100 and “Taken” is 60 already\.$/u,
              );
              const crowd = await Promise.all(
                Array.from({ length: 12 }, (_, at_) =>
                  take(at_ % 2 ? a : b, at_ % 3 ? oak : elm, '10'),
                ),
              );
              assert.equal(
                crowd.filter(({ said }) => said === 'done').length,
                8,
                JSON.stringify(crowd),
              );
              assert.ok(
                crowd.every(
                  ({ said }) => said === 'done' || said.startsWith('More than'),
                ),
                JSON.stringify(crowd),
              );
            },
          );

          await t.test('a second company has none of it', async () => {
            const other = randomUUID();
            assert.equal(
              await tried('legal_entity_create', {
                recordId: other,
                values: {
                  [id('field.legal_entity_code')]: 'SECOND',
                  [id('field.legal_entity_name')]: 'Second',
                  [id('field.legal_entity_status')]: id(
                    'option.legal_entity_status_active',
                  ),
                  [id('field.legal_entity_is_default')]: false,
                },
              }),
              'done',
            );
            const of = await pooled('500');
            assert.equal((await draw(of, '480')).said, 'done');
            const { said } = await add(
              DRAW,
              { name: 'Theirs', quantity: '21' },
              { pool: of },
              other,
            );
            assert.notEqual(said, 'done');
            assert.doesNotMatch(said, /left|500|480|pegs/u, said);
            assert.equal(await drawn(of), '480.00');
            // A record of theirs may have the very same number: each company
            // counts its own.
            const twin = await tried(`${POOL}_create`, {
              recordId: of,
              legalEntityId: other,
              values: values(POOL, { name: 'Pegs', quantity: '500' }),
              relations: {},
            });
            assert.equal(twin, 'done');
            const theirs = { name: 'Theirs', quantity: '500' };
            assert.equal(
              (await add(DRAW, theirs, { pool: of }, other)).said,
              'done',
            );
            assert.equal((await draw(of, '20')).said, 'done');
          });

          await t.test(
            'who may not read what is drawn is stopped, and learns no figure',
            async () => {
              const of = await pooled('500');
              assert.equal((await draw(of, '480')).said, 'done');
              // The company's records are not for this person to open.
              const { rowCount } = await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
                  WHERE permission_id = $1 AND revoked_at IS NULL`,
                [LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID],
              );
              assert.ok(rowCount);
              const { said } = await draw(of, '21');
              assert.equal(said, TOO_MUCH);
            },
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
