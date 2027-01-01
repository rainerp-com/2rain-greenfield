// postgres-suite: postgres-910 (estimate 120 s)
/**
 * COPY-LEFT-1 on PostgreSQL: a button copies only what is left of each line,
 * where what a line has is worked out from the records that link to it. Read at
 * the moment of the press, under the key that keeps two presses apart; refused
 * to whoever may not see all it counts. Made-up types only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { registeredSemanticQueryFromPinnedView } from '../../packages/runtime/src/semantic-query-gateway.js';
import { worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  CAME,
  CRATE,
  DESIGN,
  field,
  id,
  nextCrate,
  relation,
  value,
  WISH,
  WISHED,
} from '../helpers/copy-left-design.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  entity,
  technicianRole,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorld } from '../helpers/role-reads-world.js';

const PRESS = 'custom_wish_crate_generate';
const plain = (value: unknown) =>
  typeof value === 'string' && value.includes('.')
    ? value.replace(/\.?0+$/u, '')
    : value;

test('a button copies what is left and never more', { timeout: 600_000 }, (t) =>
  withEphemeralPostgres(
    'copy-left-press',
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const runtime = await startRuntime(databaseUrl, 'copy-left-press', {
        compiledApplication: installableRelease([
          ...DESIGN,
          nextCrate('done_with'),
        ] as never),
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      });
      try {
        const world = worldOver(runtime, String(connection.database));
        let number = 0;
        const wish = async (...lines: Record<string, string>[]) => {
          const head = await world.create(WISH, { name: 'Spring' });
          const ids: string[] = [];
          for (const values of lines)
            ids.push(
              (
                await world.create(
                  WISHED,
                  { line_number: String(++number), ...values },
                  { parent: head.recordId },
                )
              ).recordId,
            );
          return { recordId: head.recordId, lines: ids };
        };
        const crate = async (
          of: { recordId: string },
          line: string,
          kite: string,
          came: string,
        ) => {
          const head = await world.create(
            CRATE,
            { name: 'By hand' },
            { wish: of.recordId },
          );
          return world.create(
            CAME,
            { line_number: String(++number), kite, came },
            { parent: head.recordId, of: line },
          );
        };
        const press = async (
          of: { recordId: string },
          idempotencyKey: string = randomUUID(),
        ) =>
          world.invoke(
            PRESS,
            {
              recordId: of.recordId,
              expectedRevision: (await world.read(WISH, of.recordId)).revision,
            },
            { idempotencyKey },
          );
        /** What came of these kites, crate by crate. */
        const came = async (...kites: readonly string[]) =>
          (await world.list(id('query', `${CAME}_list`)))
            .filter((row) =>
              kites.includes(String(row.values[field(`${CAME}_kite`)])),
            )
            .map((row) => plain(row.values[field(`${CAME}_came`)]))
            .sort();

        await t.test('twelve of twenty are there: eight go over', async () => {
          const one = await wish(
            { kite: 'Red', wanted: '20', lost: '0' },
            { kite: 'Blue', wanted: '5', lost: '0.75' },
            { kite: 'Green', wanted: '3', lost: '0' },
          );
          await crate(one, one.lines[0]!, 'Red', '12');
          await crate(one, one.lines[2]!, 'Green', '4');
          const key = randomUUID();
          await press(one, key);
          // Green has more than it needs and is left out.
          assert.deepEqual(await came('Red', 'Blue', 'Green'), [
            '12',
            '4',
            '4.25',
            '8',
          ]);
          // The same press again is the same crate.
          await press(one, key);
          assert.deepEqual(await came('Red', 'Blue', 'Green'), [
            '12',
            '4',
            '4.25',
            '8',
          ]);
          await assert.rejects(press(one), /nothing is left/u);
          assert.deepEqual(await came('Red', 'Blue', 'Green'), [
            '12',
            '4',
            '4.25',
            '8',
          ]);
        });

        await t.test('what is taken back is left again', async () => {
          const one = await wish({ kite: 'Amber', wanted: '20', lost: '0' });
          const line = await crate(one, one.lines[0]!, 'Amber', '20');
          await assert.rejects(press(one), /nothing is left/u);
          await world.invoke(`${CAME}_archive`, {
            recordId: line.recordId,
            expectedRevision: line.revision,
          });
          await press(one);
          assert.deepEqual(await came('Amber'), ['20']);
        });

        await t.test('presses at once never both take the rest', async () => {
          const one = await wish({ kite: 'Pink', wanted: '20', lost: '0' });
          await crate(one, one.lines[0]!, 'Pink', '12');
          const all = await Promise.allSettled(
            Array.from({ length: 6 }, () => press(one)),
          );
          assert.equal(
            all.filter(({ status }) => status === 'fulfilled').length,
            1,
            'two presses at once both took the rest',
          );
          for (const ended of all)
            if (ended.status === 'rejected')
              assert.match(
                String(ended.reason),
                /Something changed|nothing is left/u,
              );
          assert.deepEqual(await came('Pink'), ['12', '8']);
        });

        await t.test(
          'a figure without a value is never taken for nothing',
          async () => {
            const one = await wish({ kite: 'Teal', wanted: '20' });
            await crate(one, one.lines[0]!, 'Teal', '12');
            await assert.rejects(
              press(one),
              /what it has cannot be worked out/u,
              'a figure without a value was taken for nothing, and too much was copied',
            );
            assert.deepEqual(await came('Teal'), ['12']);
          },
        );

        await t.test(
          'who may not see all that came is refused and told no number',
          async () => {
            const one = await wish({ kite: 'Grey', wanted: '20', lost: '0' });
            await crate(one, one.lines[0]!, 'Grey', '12');
            // Its figure has no value: that is told to nobody else either.
            const empty = await wish({ kite: 'Grey', wanted: '20' });
            const { tenantId, environmentId } = runtime.identity;
            const permission = await runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                Promise.resolve(
                  registeredSemanticQueryFromPinnedView(
                    view,
                    id('query', `${CAME}_list`),
                  )!.permissionId,
                ),
            );
            const revoked = await pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
                  WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                    AND revoked_at IS NULL`,
              [tenantId, environmentId, permission],
            );
            assert.ok(revoked.rowCount);
            const crates = await world.list(id('query', `${CRATE}_list`));
            await assert.rejects(press(one), (error: Error) => {
              assert.match(
                error.message,
                /you may not see all that it counts/u,
                'a figure was told to somebody who may not see what it counts',
              );
              assert.doesNotMatch(error.message, /\d/u);
              return true;
            });
            await assert.rejects(press(empty), (error: Error) => {
              assert.match(
                error.message,
                /you may not see all that it counts/u,
                'a figure was told: that it has no value',
              );
              assert.doesNotMatch(error.message, /\d|worked out/u);
              return true;
            });
            assert.equal(
              (await world.list(id('query', `${CRATE}_list`))).length,
              crates.length,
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

// A figure may count a type that the button neither reads from nor makes; then
// Customize has nothing to refuse, and the press is where it is asked.
const PARCEL = 'custom_parcel';
/** Pressed once: what it makes is no parcel. */
const byParcels = nextCrate('in_parcels');
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
  required: false,
});
/** One press on a round makes the next crate of every wish that names it. */
const ROUND = 'custom_round';
const ROUNDS = [
  {
    kind: 'addRecordType',
    label: 'Round',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  link(WISH, 'Round', ROUND),
  {
    kind: 'declareLifecycle',
    entity: entity(WISH),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Met' }],
    transitions: [{ label: 'Meet', from: 'Open', to: 'Met' }],
  },
];
const crateForEach = {
  ...byParcels,
  label: 'Crates of the round',
  source: entity(ROUND),
  target: {
    kind: 'create',
    entity: byParcels.target.entity,
    backLink: byParcels.target.backLink,
    header: byParcels.target.header,
    perLinked: {
      link: relation(`${WISH}_round`),
      states: [id('state', `${WISH}_open`)],
    },
    repeat: 'once',
  },
};
test(
  'who sees only their own of what is counted is refused and told no number',
  { timeout: 600_000 },
  async () => {
    const w = await roleReadsWorld(
      'copy-left-own',
      ...DESIGN,
      {
        kind: 'addRecordType',
        label: 'Parcel',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Held', type: 'decimal', scale: 2, required: true },
        ],
      },
      ...ROUNDS,
      link(PARCEL, 'Of', WISHED),
      link(PARCEL, 'Bringer', 'party'),
      value(WISHED, {
        kind: 'total',
        label: 'In parcels',
        relationId: relation(`${PARCEL}_of`),
        aggregandFieldId: field(`${PARCEL}_held`),
      }),
      { ...byParcels, target: { ...byParcels.target, repeat: 'once' } },
      crateForEach,
      technicianRole,
      {
        kind: 'declareRoleReads',
        roleKey: TECHNICIAN,
        entity: entity(PARCEL),
        hiddenFields: [],
        ownBy: relation(`${PARCEL}_bringer`),
      },
    );
    try {
      const wish = await w.made(WISH, { name: 'Spring' });
      const line = await w.made(
        WISHED,
        { line_number: '1', kite: 'Red', wanted: '20' },
        { parent: wish },
      );
      const bringers = [await w.link(w.ana), await w.link(w.ben)];
      for (const [k, held] of ['9', '3'].entries())
        await w.made(
          PARCEL,
          { name: 'By hand', held },
          { of: line, bringer: bringers[k]! },
        );
      const press = (who: typeof w.ana) =>
        w.said(w.act(who, WISH, 'crate_generate', wish));
      const crates = async () => (await w.list(w.ana, CRATE)).records.length;
      assert.equal((await w.list(w.ben, PARCEL)).records.length, 1);
      assert.match(
        JSON.stringify(await press(w.ben)),
        /you may not see all that it counts/u,
        'a figure was told to somebody who sees only their own of what it counts',
      );
      assert.equal(await crates(), 0);
      // Ana sees both parcels: eight are left.
      const pressed = JSON.stringify(await press(w.ana));
      assert.equal(await crates(), 1, pressed);
      assert.deepEqual(
        (await w.list(w.ana, CAME)).records.map((row) =>
          plain(row.values[field(`${CAME}_came`)]),
        ),
        ['8'],
      );
      // One press for two wishes: the rest of each, by the same figure.
      const round = await w.made(ROUND, { name: 'May' });
      for (const [kite, wanted, held] of [
        ['Blue', '20', '12.5'],
        ['Green', '5', '1'],
      ] as const) {
        const one = await w.made(WISH, { name: kite }, { round });
        const of = await w.made(
          WISHED,
          { line_number: '1', kite, wanted },
          { parent: one },
        );
        await w.made(
          PARCEL,
          { name: kite, held },
          { of, bringer: bringers[0]! },
        );
      }
      const all = (who: typeof w.ana) =>
        w.said(w.act(who, ROUND, 'crate_generate', round));
      assert.match(
        JSON.stringify(await all(w.ben)),
        /you may not see all that it counts/u,
      );
      assert.equal(await crates(), 1);
      const made = JSON.stringify(await all(w.ana));
      assert.equal(await crates(), 3, made);
      assert.deepEqual(
        (await w.list(w.ana, CAME)).records
          .map((row) => plain(row.values[field(`${CAME}_came`)]))
          .sort(),
        ['4', '7.5', '8'],
      );
    } finally {
      await w.close();
    }
  },
);
