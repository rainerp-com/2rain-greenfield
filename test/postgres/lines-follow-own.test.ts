// postgres-suite: postgres-768 (estimate 200 s)
/**
 * LINES-FOLLOW-1, "my own request", on PostgreSQL, for a repair and for a sale:
 * a role that adds lines and changes only the ones it made itself. Ben is a
 * helper; Eva is the office. 4 hoses are held for Eva's line all the way
 * through, whatever Ben presses and through whichever door.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
} from '../../packages/canonical-model/src/shared-names.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type TrustedInvocationChannel,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  HELPER,
  TRADES,
  withFollowing,
  withOwnLines,
} from '../helpers/lines-follow-designs.js';
import { moverOf, moving } from '../helpers/batch-279-lines.js';
import { linesFollowWorld, refusal } from '../helpers/lines-follow-world.js';
import {
  entity,
  field,
  JOB,
  type Json,
  ns,
} from '../helpers/part-for-record-designs.js';

const BEN = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const NOT_OWN =
  /^MODULE_NOT_OWN_LINE: Another person made this line, and your role changes only the lines it made itself\. Nothing was changed\./u;

test(
  'LINES-FOLLOW-1: a role that changes only the lines it made itself',
  { timeout: 900_000 },
  async (t) => {
    const authored = TRADES.reduce(
      moving,
      withOwnLines(withFollowing({ itemLater: true })),
    );
    await withEphemeralPostgres(
      'lines-follow-own',
      async ({ connection, pool }) => {
        const w = await linesFollowWorld(
          authored,
          'lines-follow-own',
          connection,
          pool,
        );
        const [tenant, environment, company] = w.scope as [
          string,
          string,
          string,
        ];
        const idOf = (who: typeof BEN) =>
          w.runtime.entry.run(who, (view) => Promise.resolve(view.principalId));
        const ben = await idOf(BEN);
        /** Ben's roles from now on: every right the office has, by key. */
        const roles = async (
          ...held: readonly (readonly [key: string, company: string])[]
        ) => {
          await pool.query(
            `UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
              WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3 AND revoked_at IS NULL`,
            [tenant, environment, ben],
          );
          for (const [key, of] of held) {
            const role = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)',
              [tenant, environment, role, `staff-business:${key}:${role}`],
            );
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
               SELECT DISTINCT $1::uuid, $2::uuid, $3::uuid, g.permission_id, g.resource_id
                 FROM platform.current_policy_permission_grants g
                 JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
                WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $4
                  AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
              [tenant, environment, role, await idOf(w.manager)],
            );
            // He sees the names of items, as somebody of one company does.
            await pool.query(
              'INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
              [
                tenant,
                environment,
                role,
                SHARED_NAMES_PERMISSION_ID,
                SHARED_NAMES_RESOURCE_ID,
              ],
            );
            await pool.query(
              'INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1, $2, $3, $4, $5, $6)',
              [tenant, environment, randomUUID(), ben, role, of],
            );
          }
        };
        const act = async (
          who: typeof BEN,
          operationId: string,
          input: Json,
          channel: TrustedInvocationChannel = 'UI',
        ) =>
          w.runtime.entry.run(who, (view) =>
            w.runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: input as never,
                confirmationGrant: /_(?:archive|set)$/u.test(operationId)
                  ? w.runtime.operationMediation.issueOrdinaryGrant(
                      view,
                      operationId,
                      input as never,
                    )
                  : null,
                idempotencyKey: randomUUID(),
              },
              w.runtime.operationMediation.issueInvocation(
                view,
                channel,
                company,
              ),
            ),
          );
        try {
          for (const type of TRADES) {
            const r = w.of(type);
            const lineType = `${type}_lines`;
            const sku = (name: string) =>
              w.item(`${name}-${type === JOB ? 'R' : 'S'}`);
            const at = async (line: string) => ({
              recordId: line,
              expectedRevision: Number(
                (
                  await pool.query<{ revision: string }>(
                    `SELECT revision::text AS revision FROM ${w.table(entity(lineType)).name} WHERE record_id = $1`,
                    [line],
                  )
                ).rows[0]!.revision,
              ),
            });
            const change = async (
              who: typeof BEN,
              line: string,
              needed: string,
              channel?: TrustedInvocationChannel,
            ) =>
              act(
                who,
                `${ns}operation.${lineType}_update`,
                {
                  ...(await at(line)),
                  patch: { [field(`${lineType}_needed`)]: needed },
                },
                channel,
              );
            const remove = async (who: typeof BEN, line: string) =>
              act(who, `${ns}operation.${lineType}_archive`, await at(line));
            const restore = async (who: typeof BEN, line: string) =>
              act(who, `${ns}operation.${lineType}_restore`, await at(line));
            const choose = async (
              who: typeof BEN,
              line: string,
              target: string,
            ) =>
              act(
                who,
                `${r.itemLink.replace(':relation.', ':operation.')}_set`,
                { ...(await at(line)), target },
              );
            const asks = async (record: string, number: string) => {
              const recordId = randomUUID();
              const link = (name: string) =>
                `${ns}relation.${lineType}_${name}`;
              const made = await act(BEN, `${ns}operation.${lineType}_create`, {
                recordId,
                legalEntityId: company,
                relations: { [link('parent')]: record },
                values: {
                  [field(`${lineType}_line_number`)]: number,
                  [field(`${lineType}_description`)]: 'seal, about 40 mm',
                  [field(`${lineType}_needed`)]: '1',
                },
              });
              assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
              return recordId;
            };

            await t.test(
              `${type}: Ben adds, changes, removes, brings back and gives an item to his own line, and touches none of Eva's`,
              async () => {
                await roles([HELPER, company]);
                const hose = await sku('HOSE');
                const seal = await sku('SEAL');
                await w.shelve(hose, '4');
                await w.shelve(seal, '3');
                const a = await r.open('Office', [[hose, '4']]);
                const eva = a.lines[0]!;
                const mine = await asks(a.recordId, '2');
                await change(BEN, mine, '2');
                await choose(BEN, mine, seal);
                assert.equal(await w.heldFor(mine), 2);
                await remove(BEN, mine);
                assert.equal(await w.heldFor(mine), 0);
                await restore(BEN, mine);
                assert.equal(await w.heldFor(mine), 2);
                // The office changed it: it stays Ben's.
                await change(w.manager, mine, '3');
                await change(BEN, mine, '1');
                assert.equal(await w.heldFor(mine), 1);

                const stands = { here: 4, held: 4, free: 0 };
                for (const [name, press] of [
                  ['lowers', () => change(BEN, eva, '1')],
                  ['removes', () => remove(BEN, eva)],
                  ['gives another item to', () => choose(BEN, eva, seal)],
                ] as const) {
                  assert.match(await refusal(press()), NOT_OWN, `Ben ${name}`);
                  assert.deepEqual(await w.shelf(hose), stands, name);
                }
                for (const channel of ['IMPORT', 'API', 'AGENT'] as const)
                  assert.doesNotMatch(
                    await refusal(change(BEN, eva, '1', channel)),
                    /^saved/u,
                    channel,
                  );
                assert.match(
                  await refusal(change(BEN, eva, '1', 'IMPORT')),
                  NOT_OWN,
                );
                await remove(w.manager, eva);
                assert.match(await refusal(restore(BEN, eva)), NOT_OWN);
                assert.deepEqual(await w.shelf(hose), {
                  here: 4,
                  held: 0,
                  free: 4,
                });
                await restore(w.manager, eva);
                assert.deepEqual(await w.shelf(hose), stands);
              },
            );

            await t.test(
              `${type}: Ben moves his own line to another record, and none of Eva's`,
              async () => {
                await roles([HELPER, company]);
                const { move } = moverOf(w, authored, type);
                const belt = await sku('BELT');
                const bolt = await sku('BOLT');
                await w.shelve(belt, '4');
                await w.shelve(bolt, '3');
                const from = await r.open('Leaves', [[belt, '4']]);
                const to = await r.open('Comes', [[bolt, '1']]);
                const eva = from.lines[0]!;
                const mine = await asks(from.recordId, '2');
                await choose(BEN, mine, bolt);
                const into = to.recordId;
                assert.match(
                  await move(from.recordId, { lines: [eva], into }, 'buyer'),
                  /your role changes only the lines it made itself/u,
                );
                assert.match(
                  await move(
                    from.recordId,
                    { lines: [mine, eva], into },
                    'buyer',
                  ),
                  /your role changes only the lines it made itself/u,
                );
                assert.equal(await w.heldFor(eva), 4);
                const table = w.table(entity(lineType));
                const parent = async (line: string) =>
                  (
                    await pool.query<{ parent: string }>(
                      `SELECT ${table.link(`${ns}relation.${lineType}_parent`)}::text AS parent FROM ${table.name} WHERE record_id = $1`,
                      [line],
                    )
                  ).rows[0]!.parent;
                assert.equal(await parent(mine), from.recordId);
                assert.equal(
                  await move(from.recordId, { lines: [mine], into }, 'buyer'),
                  'Moved: 1 line to Comes.',
                );
                assert.equal(await parent(mine), into);
                assert.equal(await parent(eva), from.recordId);
              },
            );

            await t.test(
              `${type}: another role lifts it only in the company of the record, and a line nobody is known to have made is not his`,
              async () => {
                const hose = await sku('TUBE');
                await w.shelve(hose, '4');
                const a = await r.open('Elsewhere', [[hose, '4']]);
                const eva = a.lines[0]!;
                // The office in another company, a helper in this one.
                await roles([HELPER, company], ['office', randomUUID()]);
                assert.match(await refusal(change(BEN, eva, '1')), NOT_OWN);
                // A line made together with its record has no maker of its own.
                const table = w.table(entity(lineType));
                const copied = randomUUID();
                const mine = await asks(a.recordId, '2');
                const columns = (
                  await pool.query<{ name: string }>(
                    `SELECT attname AS name FROM pg_attribute
                      WHERE attrelid = '${table.name}'::regclass AND attnum > 0
                        AND NOT attisdropped AND attgenerated = '' AND attname NOT IN ('record_id', $1)`,
                    [table.column(field(`${lineType}_line_number`))],
                  )
                ).rows.map(({ name }) => `"${name}"`);
                await pool.query(
                  `INSERT INTO ${table.name} (record_id, ${table.column(field(`${lineType}_line_number`))}, ${columns.join(', ')})
                   SELECT $1, 3, ${columns.join(', ')} FROM ${table.name} WHERE record_id = $2`,
                  [copied, mine],
                );
                assert.match(await refusal(change(BEN, copied, '2')), NOT_OWN);
                // That he changed it once, as the office, makes it no line of his.
                await roles([HELPER, company], ['office', company]);
                await change(BEN, copied, '3');
                await roles([HELPER, company]);
                assert.match(
                  await refusal(change(BEN, copied, '2')),
                  NOT_OWN,
                  'who changed a line is taken for who made it',
                );
                // The office here as well: every line.
                await roles([HELPER, company], ['office', company]);
                await change(BEN, eva, '2');
                assert.equal(await w.heldFor(eva), 2);
                // Asked and answered with the office's right, and without it.
                const input = {
                  ...(await at(eva)),
                };
                const operationId = `${ns}operation.${lineType}_archive`;
                const refused = await refusal(
                  w.runtime.entry.run(BEN, async (view) => {
                    const grant =
                      w.runtime.operationMediation.issueOrdinaryGrant(
                        view,
                        operationId,
                        input,
                      );
                    await roles([HELPER, company]);
                    return w.runtime.operationGateway.invoke(
                      view,
                      {
                        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId,
                        input,
                        confirmationGrant: grant,
                        idempotencyKey: randomUUID(),
                      },
                      w.runtime.operationMediation.issueInvocation(
                        view,
                        'UI',
                        company,
                      ),
                    );
                  }),
                );
                assert.doesNotMatch(refused, /^saved/u);
                assert.deepEqual(await w.shelf(hose), {
                  here: 4,
                  held: 2,
                  free: 2,
                });
              },
            );
          }
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
