// postgres-suite: postgres-885 (estimate 200 s)
/**
 * PARTS-2-FOLLOWED: one item that two own companies share. What today's
 * customers have is carried over as it is; then one company begins to follow an
 * item by batch and ends it again, and the other only ever counts it. Company
 * separation and stock: every sum is read from the ledger.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';

import { escapeIdentifier as q, type Pool } from 'pg';

import { sharedRecordPermissionId } from '../../packages/canonical-model/src/role-choices.js';
import { trackingInSource } from '../../packages/postgres-provider/src/item-followed.js';
import { lateStockSentence } from '../../packages/runtime/src/refusal-sentences.js';
import {
  adjusted,
  BATCHES,
  drafted,
  followedStorage,
  followedWorld,
  HUT,
  onHandIn,
  ownCompany,
  PIECES,
  said,
  VAN,
  whilePaperIsHeld,
} from '../helpers/followed-world.js';
import { MANAGER, prepareLineStockWorld } from '../helpers/line-stock-world.js';
import {
  recordSourceId,
  RECORDS_PROVIDER,
} from '../../packages/canonical-model/src/record-sources.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { engineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import {
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

const DAY = 86_400_000;

test(
  'PARTS-2-FOLLOWED: each company follows an item in its own way, from a day on',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres(
      'item-followed-day',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'item-followed-day',
          { lineStock: false },
        );
        try {
          await each(w, pool, t);
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);

async function each(
  w: Awaited<ReturnType<typeof prepareLineStockWorld>>,
  pool: Pool,
  t: TestContext,
) {
  const { tenantId, environmentId } = w.app.runtime.identity;
  const scope = { tenantId, environmentId };
  const { world, van: place } = w;
  const ns = 'northstar.app:';
  await ownCompany(world, pool, scope, VAN, 'Van');
  await ownCompany(world, pool, scope, HUT, 'Hut');
  const onHand = (company: string, one: string) => onHandIn(pool, company, one);
  const seat = await seatStaffAccount(pool, scope, 'staff-owner');
  await switchStockTracking(pool, scope, seat, VAN);
  const follow = followedWorld(pool, scope, seat);
  let made = 0;
  const item = async (mode?: 'batch' | 'unit') => {
    const recordId = randomUUID();
    made += 1;
    const created = await world.invoke('item_create', {
      recordId,
      relations: {},
      values: {
        [`${ns}field.item_sku`]: `FOL-${String(made)}`,
        [`${ns}field.item_name`]: `Followed ${String(made)}`,
        [`${ns}field.item_base_unit`]: 'EA',
        ...(mode && {
          [`${ns}field.item_tracking`]: `${ns}option.item_tracking_${mode}`,
        }),
      },
    });
    assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
    return recordId;
  };
  const modes = async (...items: string[]) =>
    Promise.all(
      [VAN, HUT].map((company) =>
        Promise.all(
          items.map(async (one) => (await follow.of(company, one)).mode),
        ),
      ),
    );
  const put = (
    company: string,
    one: string,
    number: string | null,
    quantity: string,
    at?: string,
  ) => said(adjusted(world, company, one, place, [[number, quantity]], at));
  const yesterday = new Date(Date.now() - DAY).toISOString();
  const tracking = `${ns}field.item_tracking`;
  const option = (mode: string) => `${ns}option.item_tracking_${mode}`;
  const get = (recordId: string, company?: string) =>
    w.app.runtime.entry.run(
      MANAGER,
      async (view) =>
        (
          await w.app.runtime.queryGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `${ns}query.item_get`,
              arguments: { recordId },
            },
            company ? { sharedCompany: company } : {},
          )
        ).records[0]!.values[tracking],
    );

  const wax = await item('batch');
  const saw = await item('unit');
  const rope = await item();
  assert.equal(await put(VAN, wax, 'L-1', '5'), 'posted');
  assert.equal(await put(VAN, saw, 'S-1', '1'), 'posted');
  assert.equal(await put(VAN, rope, null, '3'), 'posted');

  await t.test(
    'PARTS-2-FOLLOWED today: with no part of its own the box answers, and nothing is carried',
    async () => {
      assert.equal(await follow.carry(), 0);
      assert.deepEqual(await modes(wax, saw, rope), [
        ['batch', 'unit', 'none'],
        ['batch', 'unit', 'none'],
      ]);
      const { rows } = await pool.query('SELECT 1 FROM platform.part_rows');
      assert.equal(rows.length, 0);
    },
  );

  await t.test(
    'PARTS-2-FOLLOWED carried: every item is followed as before where the company has it, and once',
    async () => {
      // A way of following that no part answers stops the go-live.
      await follow.declare([[BATCHES, 'batch']]);
      await assert.rejects(follow.carry(), {
        message: 'part.followedOtherwise',
      });
      assert.deepEqual(await modes(wax, saw, rope), [
        ['batch', 'unit', 'none'],
        ['batch', 'unit', 'none'],
      ]);
      await follow.declare([[PIECES, 'number']]);
      // Two parts of the company, and the two items it follows.
      assert.equal(await follow.carry(), 4);
      assert.equal(await follow.carry(), 0, 'carried over twice');
      assert.deepEqual(await modes(wax, saw, rope), [
        ['batch', 'unit', 'none'],
        ['none', 'none', 'none'],
      ]);
      // As before in the one: its numbers go on, and nothing without.
      assert.equal(await put(VAN, wax, 'L-1', '-1'), 'posted');
      assert.match(
        await put(VAN, wax, null, '1'),
        /INVENTORY_TRACKING_NUMBER_REQUIRED/u,
      );
      assert.equal(
        await put(VAN, wax, 'L-0', '1', yesterday),
        'posted',
        'a paper of yesterday is entered as before',
      );
      assert.match(
        await put(VAN, saw, 'S-1', '1'),
        /INVENTORY_TRACKING_UNIT_DUPLICATE/u,
      );
    },
  );

  await t.test(
    'PARTS-2-FOLLOWED new: an item gets the answer of its box in the companies that follow',
    async () => {
      const oil = await item('batch');
      assert.deepEqual(await modes(oil), [['batch'], ['none']]);
      // Before it ever moved the box may be changed, both ways.
      const change = async (to: 'none' | 'unit') => {
        const { revision } = await world.read('item', oil);
        const done = await world.invoke('item_update', {
          recordId: oil,
          expectedRevision: revision,
          patch: {
            [`${ns}field.item_tracking`]: `${ns}option.item_tracking_${to}`,
          },
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      await change('unit');
      assert.deepEqual(await modes(oil), [['unit'], ['none']]);
      await change('none');
      assert.deepEqual(await modes(oil), [['none'], ['none']]);
      assert.equal(await put(VAN, oil, null, '2'), 'posted');
    },
  );

  await t.test(
    'PARTS-2-FOLLOWED later: a company that turns it on follows what never moved there, and goes on counting the rest',
    async () => {
      assert.equal(await put(HUT, wax, null, '2'), 'posted');
      await switchStockTracking(pool, scope, seat, HUT);
      assert.deepEqual(await modes(wax, saw, rope), [
        ['batch', 'unit', 'none'],
        ['none', 'unit', 'none'],
      ]);
      assert.equal(await put(HUT, wax, null, '1'), 'posted');
      assert.equal(await put(HUT, saw, 'S-9', '1'), 'posted');
    },
  );

  await t.test(
    'PARTS-2-FOLLOWED day: the start closes the days before it for that company alone',
    async () => {
      assert.equal(await put(HUT, rope, null, '5'), 'posted');
      assert.equal(await put(VAN, rope, null, '-3'), 'posted');
      await follow.begin(VAN, BATCHES, rope);
      await assert.rejects(follow.begin(VAN, PIECES, rope), {
        message: 'part.oneAnswer',
      });
      assert.equal(await put(VAN, rope, 'R-1', '3'), 'posted');
      const late = await adjusted(
        world,
        VAN,
        rope,
        place,
        [['R-1', '1']],
        yesterday,
      ).then(
        () => 'posted',
        (error: unknown) => lateStockSentence(error),
      );
      const { firstDay } = await follow.of(VAN, rope);
      assert.match(
        String(late),
        new RegExp(
          `since ${firstDay!}.*Date it ${firstDay!} or later and give its number`,
          'u',
        ),
      );
      assert.match(
        await put(VAN, rope, null, '1'),
        /INVENTORY_TRACKING_NUMBER_REQUIRED/u,
      );
      // The other company goes on as it did, also for yesterday.
      assert.equal(await put(HUT, rope, null, '1', yesterday), 'posted');
      assert.match(
        await put(HUT, rope, 'R-1', '1'),
        /INVENTORY_TRACKING_NUMBER_NOT_TRACKED/u,
      );
      assert.deepEqual(
        [await onHand(VAN, rope), await onHand(HUT, rope)],
        [3, 6],
      );
    },
  );

  await t.test(
    'PARTS-2-FOLLOWED end: it closes the days before it as well, and nothing is left that cannot move',
    async () => {
      assert.equal(await put(VAN, rope, 'R-1', '-3'), 'posted');
      await follow.end(VAN, BATCHES, rope);
      const late = await adjusted(
        world,
        VAN,
        rope,
        place,
        [['R-9', '5']],
        yesterday,
      ).then(
        () => 'posted',
        (error: unknown) => lateStockSentence(error),
      );
      assert.match(String(late), /or later, without a number/u);
      assert.equal(await put(VAN, rope, null, '5'), 'posted');
      assert.equal(await put(VAN, rope, null, '-5'), 'posted');
      assert.match(
        await put(VAN, rope, 'R-9', '1'),
        /INVENTORY_TRACKING_NUMBER_NOT_TRACKED/u,
      );
      // Begun again on the same day, and the same shelf goes on.
      await follow.begin(VAN, PIECES, rope);
      assert.equal(await put(VAN, rope, 'R-1', '1'), 'posted');
      assert.deepEqual(
        [await onHand(VAN, rope), await onHand(HUT, rope)],
        [1, 6],
      );
    },
  );

  await t.test(
    'PARTS-2-FOLLOWED at once: a posting beside a start waits, and is judged by what stands then',
    async () => {
      const yard = await (async () => {
        const recordId = randomUUID();
        const { values } = await world.read('location', place);
        const done = await world.invoke('location_create', {
          recordId,
          relations: {},
          values: {
            ...Object.fromEntries(
              Object.entries(values).filter(([, value]) => value !== null),
            ),
            [`${ns}field.location_code`]: 'YARD-2',
            [`${ns}field.location_name`]: 'Second yard',
          },
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return recordId;
      })();
      const nail = await item();
      const late: Promise<string>[] = [];
      const [near, far] = [
        await drafted(world, VAN, nail, place, [[null, '1']]),
        await drafted(world, VAN, nail, yard, [['N-1', '1']]),
      ];
      await follow.beginHeld(VAN, BATCHES, nail, place, async () => {
        // One at the very place, one at another, which waits later.
        late.push(said(near()), said(far()));
        await new Promise((resolve) => setTimeout(resolve, 1_500));
      });
      const [here, there] = await Promise.all(late);
      assert.match(here!, /INVENTORY_TRACKING_NUMBER_REQUIRED/u);
      // At the other place it waited for the item, and has its number.
      assert.equal(there, 'posted');
      assert.equal(await onHand(VAN, nail), 1);
      assert.equal(
        await get(nail, VAN),
        option('batch'),
        'the box tells what began in this company',
      );
      // One that took its moment before a start, and its item after it.
      const bolt = await item();
      const early = await drafted(world, VAN, bolt, yard, [['B-1', '1']]);
      const waits: Promise<string>[] = [];
      await whilePaperIsHeld(pool, early.id, async () => {
        waits.push(said(early()));
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        await follow.begin(VAN, BATCHES, bolt);
      });
      assert.match(
        (await waits[0])!,
        /INVENTORY_RECORDED_AT_REGRESSION/u,
        'kept as one of after the start',
      );
      assert.equal(await onHand(VAN, bolt), 0);
      assert.equal(await put(VAN, bolt, 'B-1', '1'), 'posted');
      assert.match(
        await said(
          follow.beginHeld(HUT, BATCHES, rope, place, async () => {
            throw new Error('changed my mind');
          }),
        ),
        /changed my mind/u,
      );
      assert.equal((await follow.of(HUT, rope)).mode, 'none');
    },
  );

  await t.test(
    'PARTS-2-FOLLOWED apart: another customer is told nothing',
    async () => {
      const { rows } = await followedWorld(
        pool,
        { tenantId: randomUUID(), environmentId: randomUUID() },
        seat,
      ).as('north_star_module_runtime', (client) =>
        client.query(
          'SELECT answer,first_day,since,carried FROM north_star_internal.item_followed($1,$2,current_date)',
          [VAN, [rope]],
        ),
      );
      assert.deepEqual(rows, [
        { answer: null, first_day: null, since: null, carried: false },
      ]);
    },
  );
  await t.test(
    'a shared item gives the tracking mode of the company that reads it',
    async () => {
      // Rope has a serial in Van. Hut counts pieces. A shared page with no
      // company selected cannot settle on either word.
      assert.deepEqual(await modes(rope), [['unit'], ['none']]);
      assert.equal(await get(rope, VAN), option('unit'));
      assert.equal(await get(rope, HUT), option('none'));
      assert.equal(await get(rope), null);
      const list = (company?: string, filter?: string) =>
        w.app.runtime.entry.run(MANAGER, async (view) => {
          const result = await w.app.runtime.queryGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `${ns}query.item_list`,
              arguments: {
                includeArchived: true,
                list: {
                  cursor: null,
                  matchMode: 'substring',
                  pageSize: 100,
                  relationLabels: [],
                  recordIds: [rope],
                  schemaVersion: SHARED_LIST_QUERY_VERSION,
                  search: '',
                  sort: [{ fieldId: tracking, direction: 'ascending' }],
                  ...(filter && {
                    fieldFilters: [
                      { fieldId: tracking, value: option(filter) },
                    ],
                  }),
                },
              },
            },
            company ? { sharedCompany: company } : {},
          );
          assert.equal(
            result.listCoverage?.totalCount,
            result.records.length,
            'the count used another company’s mode',
          );
          return result.records.find((row) => row.recordId === rope)?.values[
            tracking
          ];
        });
      assert.equal(await list(VAN, 'unit'), option('unit'));
      assert.equal(await list(HUT, 'unit'), undefined);
      assert.equal(await list(HUT, 'none'), option('none'));

      const ask = async (companyId: string) => {
        const session = new OperationsAgentSession({
          immediateEdits: [],
          runtime: w.app.runtime,
          personHeaders: MANAGER.headers,
          companyId,
          approve: () => Promise.resolve(false),
        });
        return JSON.stringify(
          await session.call('erp_query', {
            queryId: `${ns}query.item_get`,
            arguments: { recordId: rope },
          }),
        );
      };
      assert.ok(
        (await ask(VAN)).includes(option('unit')),
        'the assistant missed the serial',
      );
      assert.ok(
        (await ask(HUT)).includes(option('none')),
        'the assistant reported a serial where pieces are counted',
      );

      // Ask the record source itself so a report's comparisons and groups see
      // the same value, before any result could be changed for presentation.
      const principal = await w.app.runtime.entry.run(MANAGER, async (view) => {
        const storage = await followedStorage(pool, view);
        const source = recordSourceId(`${ns}surface.item_list`);
        await follow.as('north_star_module_runtime', async (client) => {
          for (const [company, mode] of [
            [VAN, 'unit'],
            [HUT, 'none'],
          ] as const) {
            const rows = await engineSourceReader(RECORDS_PROVIDER).source!(
              {
                client,
                view,
                storage,
                companies: [{ company }],
                declared: {
                  detail: { entityId: `${ns}entity.item`, civilDays: [] },
                  columns: [{ columnId: tracking, value: { kind: 'choice' } }],
                },
              } as never,
              source,
              [],
            );
            assert.equal(rows.kind, 'statement');
            if (rows.kind !== 'statement')
              throw new Error('the report has no rows');
            const result = await client.query<{ mode: string }>(
              `SELECT c0 AS mode FROM (${rows.text}) report WHERE row_id=$2`,
              [...rows.values, rope],
            );
            assert.equal(
              result.rows[0]?.mode,
              option(mode),
              'the report used the stored field',
            );
          }
          // A left join from an optional link must leave a blank where
          // there is no item. Only a real item can answer "counted".
          const item = storage.entities.find(
            (e) => e.entityId === `${ns}entity.item`,
          )!;
          const answer = trackingInSource(storage, tracking, 'i');
          assert.ok(answer);
          const linked = await client.query<{ mode: string | null }>(
            `SELECT ${answer} AS mode
              FROM (VALUES (1,NULL::uuid),(2,$2::uuid)) links(n,id)
              LEFT JOIN north_star_module.${q(item.physicalTableName)} i
                ON i.${q(item.recordIdentity.column)}=links.id
               AND i.tenant_id=north_star_internal.trusted_tenant_id()
               AND i.environment_id=north_star_internal.trusted_environment_id()
               AND i.${q(item.archive.archivedAtColumn)} IS NULL
              ORDER BY links.n`,
            [HUT, rope],
          );
          assert.deepEqual(
            linked.rows.map(({ mode }) => mode),
            [null, option('none')],
            'a missing item was counted as a real one',
          );
        });
        return view.principalId;
      });

      // Narrow this reader to Hut, including unscoped gets and lists and a
      // request trying to name the other company.
      const restricted = await pool.query<{ role_id: string }>(
        'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL AND legal_entity_id IS NULL RETURNING role_id',
        [tenantId, environmentId, principal, HUT],
      );
      assert.ok(restricted.rowCount);
      await assert.rejects(list(), SemanticQueryPolicyDeniedError);
      // The existing Items choice opens the shared item list for this role.
      // The person still has no role in Van.
      const resource = `${ns}entity.item`;
      await pool.query(
        `INSERT INTO platform.current_policy_permission_grants
          (tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES ($1,$2,$3,$4,$5)`,
        [
          tenantId,
          environmentId,
          restricted.rows[0]!.role_id,
          sharedRecordPermissionId(resource),
          resource,
        ],
      );
      assert.equal(
        await list(),
        option('none'),
        'the list told the mode of a different company',
      );
      assert.equal(await get(rope), option('none'));
      assert.equal(await list(undefined, 'unit'), undefined);
      assert.equal(await get(rope, VAN), null);
    },
  );
}
