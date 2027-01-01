/** The old switch (0244): one transcript, run on the base and on the tip, word
 * for word the same. On the tip it goes on through the first switch. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import test from 'node:test';

import type { Pool } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE as s } from '../../apps/api/src/composition-root.js';
import { COMPANY } from '../../test/agent/agent-world.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
  TAKE,
} from '../../test/helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../../test/helpers/postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../../test/helpers/stock-tracking-owner.js';
import { itemsOf } from '../../test/helpers/tracked-documents.js';
import { said, under } from './lib.js';

const HUT = 'd0000000-0000-4000-8000-000000000001';
type W = Awaited<ReturnType<typeof prepareLineStockWorld>>;

async function hut(w: W, pool: Pool, t: string, e: string) {
  w.succeeded(
    await w.world.invoke('legal_entity_create', {
      recordId: HUT,
      relations: {},
      values: {
        [`${NS}field.legal_entity_name`]: 'Hut',
        [`${NS}field.legal_entity_code`]: 'HUT',
        [`${NS}field.legal_entity_is_default`]: false,
        [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
      },
    }),
  );
  await pool.query(
    `SELECT platform.provision_inventory_scope($1,$2,$3,'HUT','Hut',$4,$5,(SELECT contract_release_root FROM platform.inventory_posting_configurations LIMIT 1),
    $6::smallint,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
    [
      t,
      e,
      HUT,
      s.timeZone,
      s.businessDayBoundary,
      s.configurationVersion,
      s.negativeStock,
      s.maximumBackdateDays,
      s.adjustmentReasonRequirement,
      s.transferReasonRequirement,
      s.countReasonRequirement,
      s.correctionReasonRequirement,
      s.rebaselineReasonRequirement,
      s.adjustmentApprovalThreshold,
      s.transferApprovalThreshold,
      s.countApprovalThreshold,
      s.correctionApprovalThreshold,
      s.rebaselineApprovalThreshold,
    ],
  );
}

test('D: a customer of the old switch', { timeout: 900_000 }, () =>
  withEphemeralPostgres(
    'read-followed-switch',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'read-followed-switch',
        { member: { partReturns: true } },
      );
      const told: string[] = [];
      const ids = new Map<string, string>();
      const plain = (x: string) =>
        x
          .replace(
            /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu,
            (id) => {
              if (!ids.has(id)) ids.set(id, `#${String(ids.size)}`);
              return '#';
            },
          )
          .replace(/\d{4}-\d\d-\d\d[T ][0-9:.]+Z?/gu, '<time>')
          .replace(/\b[0-9a-f]{40,64}\b/gu, '<hash>');
      const tell = (what: string, x: unknown) =>
        told.push(
          `${what}: ${plain(typeof x === 'string' ? x : JSON.stringify(x))}`,
        );
      try {
        const { tenantId, environmentId } = w.app.runtime.identity;
        const scope = { tenantId, environmentId };
        await hut(w, pool, tenantId, environmentId);
        const seat = await seatStaffAccount(pool, scope, 'staff-owner');
        const make = itemsOf(w);
        const post = async (
          company: string,
          item: string,
          number: string | null,
          quantity: string,
          daysAgo = 0,
        ) => {
          const id = randomUUID();
          const at = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
          const v = (kind: string, of: object) =>
            Object.fromEntries(
              Object.entries(of).map(([k, x]) => [
                `${NS}field.${kind}_${k}`,
                x as string,
              ]),
            );
          w.succeeded(
            await w.world.invoke('inventory_transaction_create', {
              recordId: id,
              legalEntityId: company,
              relations: {},
              values: v('inventory_transaction', {
                actor_id: 'fixture',
                effective_at: at,
                recorded_at: at,
                reason_code: 'FOUND',
                reason_narrative: 'By hand',
                source_id: id,
                source_type: 'inventoryTransaction',
                state: `${NS}option.inventory_transaction_state_draft`,
                type: `${NS}option.inventory_transaction_type_adjustment`,
              }),
            }),
          );
          w.succeeded(
            await w.world.invoke('inventory_transaction_line_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              relations: {
                [`${NS}relation.inventory_transaction_line_transaction`]: id,
              },
              values: v('inventory_transaction_line', {
                item_id: item,
                [quantity.startsWith('-')
                  ? 'from_location_id'
                  : 'to_location_id']: w.van,
                line_number: '1',
                quantity,
                unit_id: 'EA',
                ...(number && { tracking_number: number }),
              }),
            }),
          );
          return said(
            w.world
              .invoke('inventory_transaction_post', {
                recordId: id,
                expectedRevision: 1,
              })
              .then((r) => w.succeeded(r)),
          );
        };
        const early = await said(make('batch', 'EARLY'));
        tell('an item by batch before the switch', early);
        await switchStockTracking(pool, scope, seat, COMPANY);
        const items = {
          wax: await make('batch', 'WAX'),
          saw: await make('unit', 'SAW'),
          rope: await make('none', 'ROPE'),
        };
        const session = async (when: string) => {
          for (const [name, item] of Object.entries(items)) {
            for (const [c, company] of [
              ['here', COMPANY],
              ['hut', HUT],
            ] as const) {
              for (const [number, quantity, ago] of [
                [null, '2', 0],
                ['N-1', '2', 0],
                ['N-2', '1', 0],
                ['N-2', '1', 0],
                ['N-3', '1', 1],
                ['N-9', '-1', 0],
              ] as const)
                tell(
                  `${when} ${name} ${c} ${String(number)} ${quantity} ${String(ago)}`,
                  await post(company, item, number, quantity, ago),
                );
              tell(
                `${when} ${name} ${c} held`,
                await under(pool, company, item),
              );
            }
            const { values, revision } = await w.world.read('item', item);
            tell(
              `${when} ${name} box`,
              values[`${NS}field.item_tracking`] as string,
            );
            tell(
              `${when} ${name} note`,
              (await w.app.runtime.entry.run(MANAGER, (view) =>
                w.app.runtime.stockTracking.itemNote(view, {
                  entityId: `${NS}entity.item`,
                  recordId: item,
                  values,
                } as never),
              )) ?? 'none',
            );
            for (const mode of ['none', 'batch', 'unit'])
              tell(
                `${when} ${name} edited to ${mode}`,
                await said(
                  w.world
                    .invoke('item_update', {
                      recordId: item,
                      expectedRevision: revision,
                      patch: {
                        [`${NS}field.item_tracking`]: `${NS}option.item_tracking_${mode}`,
                      },
                    })
                    .then((r) => w.succeeded(r)),
                ),
              );
            const order = await w.order(`${when} ${name}`, [
              { description: 'Of it', qty: '1', item },
            ]);
            const line = order.lineIds[0]!;
            for (const n of [null, 'N-7', 'N-2']) {
              const taken = await said(
                w.world
                  .invoke(TAKE, {
                    recordId: order.recordId,
                    quantities: [
                      {
                        lineId: line,
                        quantity: '1',
                        ...(n && { trackingNumber: n }),
                      },
                    ],
                  })
                  .then((r) => w.succeeded(r)),
              );
              tell(`${when} ${name} take ${String(n)}`, taken);
              const slip = (await w.slips(order.recordId)).find((x) =>
                x.state.endsWith('_ready'),
              );
              if (!slip) continue;
              const posted = await said(
                w
                  .review(slip.id)
                  .then((r) => w.post(r))
                  .then((r) => w.succeeded(r)),
              );
              tell(`${when} ${name} slip ${String(n)}`, posted);
              if (posted !== 'done') {
                w.succeeded(
                  await w.world.invoke(
                    'custom_repair_order_lines_stock_slip_action_discard',
                    { recordId: slip.id, expectedRevision: 2 },
                  ),
                );
                continue;
              }
              const { rows } = await pool.query<{ l: string }>(
                'SELECT source_line_id::text AS l FROM platform.inventory_movement_facts WHERE source_record_id=$1',
                [slip.id],
              );
              for (const b of ['N-8', null])
                tell(
                  `${when} ${name} back ${String(b)}`,
                  await said(
                    w.world
                      .invoke(
                        'custom_repair_order_lines_stock_draft_put_back',
                        {
                          recordId: slip.id,
                          sendAgain: false,
                          quantities: [
                            {
                              lineId: rows[0]!.l,
                              quantity: '1',
                              ...(b && { trackingNumber: b }),
                            },
                          ],
                        },
                      )
                      .then(async (r) => {
                        const op = `${NS}operation.custom_repair_order_lines_stock_return_put_back`;
                        return w.succeeded(
                          await w.post(
                            await w.review(w.succeeded(r).recordId, op),
                            op,
                          ),
                        );
                      }),
                  ),
                );
              break;
            }
            const url = new URL(w.app.baseUrl);
            url.searchParams.set('surface', `${NS}surface.item_detail`);
            url.searchParams.set('record', item);
            const page = await (
              await fetch(url, {
                headers: { cookie: 'northstar-demo-actor=manager' },
              })
            ).text();
            tell(
              `${when} ${name} page`,
              page
                .replace(
                  /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gu,
                  '',
                )
                .replace(/<[^>]*>/gu, ' ')
                .replace(/\s+/gu, ' '),
            );
          }
        };
        await session('today');
        const world = `${process.cwd()}/test/helpers/followed-world.ts`;
        if (existsSync(world)) {
          const { followedWorld } = (await import(
            world
          )) as typeof import('../../test/helpers/followed-world.js');
          const follow = followedWorld(pool, scope, seat);
          await follow.declare();
          assert.equal(await follow.carry(), 4);
          await session('after the first switch');
        }
      } finally {
        writeFileSync(process.env.TOLD ?? '/dev/null', `${told.join('\n')}\n`);
        await w.close();
      }
      assert.ok(told.length > 60);
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
