// postgres-suite: postgres-738 (estimate 23 s)
/**
 * BILL-TAKEN-1: the database's own rules for a billed stock quantity (supplied_quantity_claims),
 * called directly as the runtime role, so no check of the page or the press
 * can hide a missing one. Movements, receipts and issue grants are written as
 * the test owner; every rule is asked through the two functions every
 * supplier must use (`open_item_supply_lines`, `open_item_mark_supplied`).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { resolve } from 'node:path';

import type { Pool, PoolClient } from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  BILL,
  paperGrant,
  paperRelease,
  probeCreditCompany,
} from '../helpers/credit-papers.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const SUPPLIER = 'northstar.docgen:capability.generate';
const OTHER_SUPPLIER = 'northstar.billing:capability.generate';
const OPERATION = 'northstar.app:operation.press';
const DAY = '2026-01-05';

interface Claim {
  readonly origin: string;
  /** The slip line and quantity; absent bills the whole origin line. */
  readonly slipLine?: string;
  readonly quantity?: string;
  readonly item?: string;
  readonly line?: string;
}

function world(pool: Pool) {
  const tenant = randomUUID(),
    environment = randomUUID(),
    principal = randomUUID(),
    company = randomUUID();
  const scope = { tenant, environment, principal, release: randomUUID() };
  const setUp = async () => {
    await pool.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
      tenant,
      `t${tenant.slice(0, 8)}`,
    ]);
    await pool.query(
      "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'main')",
      [tenant, environment],
    );
    await transaction((client) =>
      asOwner(client, () => paperRelease(client, scope)),
    );
  };
  /** Written past foreign keys: only the rows the rules read are needed. */
  const asOwner = async (client: PoolClient, run: () => Promise<unknown>) => {
    await client.query('SET LOCAL session_replication_role = replica');
    await run();
    await client.query('SET LOCAL session_replication_role = origin');
  };
  const transaction = async <T>(
    run: (client: PoolClient) => Promise<T>,
    beforeCommit?: () => Promise<unknown>,
  ): Promise<T> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [tenant, environment, principal],
      );
      const value = await run(client);
      await beforeCommit?.();
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  /** Stock out of a slip line (negative) or back to it (positive). */
  const move = async (line: string, delta: string, of = company) =>
    transaction((client) =>
      asOwner(client, () =>
        client.query(
          `INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,
             operation_id,source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,
             disposition,item_id,location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id)
           VALUES ($1,$2,$3,$4,$5,'x:operation.move','x:entity.slip',$6,'x:entity.slip_line',$7,1,
             CASE WHEN $8::numeric < 0 THEN 'issue' ELSE 'return' END,'quantityOnly',$9,$10,'EA',$8,now(),now(),$11,
             CASE WHEN $8::numeric < 0 THEN NULL ELSE $12::uuid END)`,
          [
            tenant,
            environment,
            of,
            randomUUID(),
            randomUUID(),
            randomUUID(),
            line,
            delta,
            randomUUID(),
            randomUUID(),
            DAY,
            randomUUID(),
          ],
        ),
      ),
    );
  const row = (claim: Claim) => ({
    legalEntityId: company,
    itemId: claim.item ?? randomUUID(),
    lineId: claim.line ?? randomUUID(),
    lineRevision: 1,
    counterpartyId: principal,
    currency: 'CAD',
    // Never the reason a second claim refuses: every key differs.
    supplyKey: JSON.stringify(['key', randomUUID()]),
    sources: [
      { entityId: 'x:entity.order_line', recordId: claim.origin, revision: 1 },
    ],
    earnedThrough: DAY,
    consumeOnce: true,
    ...(claim.slipLine && {
      quantityLineId: claim.slipLine,
      originLineId: claim.origin,
      quantity: claim.quantity,
      amountMinor: '100',
    }),
  });
  /** One accepted press, as the runtime role. */
  const supply = async (
    claims: readonly Claim[],
    {
      withdrawn = [] as readonly string[],
      supplier = SUPPLIER,
      beforeCommit = undefined as (() => Promise<unknown>) | undefined,
    } = {},
  ) => {
    const rows = claims.map(row);
    await transaction(async (client) => {
      const request = randomUUID();
      await asOwner(client, () =>
        client.query(
          `INSERT INTO platform.semantic_operation_receipts(tenant_id,environment_id,principal_id,release_id,
             release_content_hash,action_id,idempotency_key,input_digest,mutation_result,invocation_id,correlation_id,
             change_document_id,domain_event_id,outbox_id,recorded_at)
           VALUES ($1,$2,$3,$4,repeat('a',64),$5,$6,repeat('b',64),'{}',$7,$7,$7,$7,$7,now())`,
          [
            tenant,
            environment,
            principal,
            randomUUID(),
            OPERATION,
            request,
            randomUUID(),
          ],
        ),
      );
      await client.query('SET LOCAL ROLE north_star_runtime');
      await client.query(
        'SELECT platform.open_item_supply_lines($1,$2,$3,$4::jsonb,$5::uuid[])',
        [supplier, OPERATION, request, JSON.stringify(rows), [...withdrawn]],
      );
    }, beforeCommit);
    return rows.map((r) => r.lineId);
  };
  /** One confirmed issue or void of an item, as the runtime role. */
  const settle = async (
    capability: 'open_item_issue' | 'open_item_void',
    item: string,
    lines: readonly string[] | null,
  ) =>
    transaction(async (client) => {
      // A real addressable paper and its typed lines are part of the fence.
      await client.query(
        `INSERT INTO north_star_module.probe_bill VALUES ($1,$2,$3,$4,NULL) ON CONFLICT DO NOTHING`,
        [tenant, environment, company, item],
      );
      await client.query(
        `INSERT INTO north_star_module.probe_bill_line
         SELECT tenant_id,environment_id,legal_entity_id,line_id,NULL,item_id,amount_minor/100.0
         FROM platform.open_item_supplied_lines
         WHERE (tenant_id,environment_id,legal_entity_id,item_id)=($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
        [tenant, environment, company, item],
      );
      const grant = await paperGrant(
        client,
        scope,
        BILL,
        item,
        capability === 'open_item_issue',
      );
      await client.query('SET LOCAL ROLE north_star_runtime');
      await client.query(
        'SELECT platform.open_item_mark_supplied($1,$2,$3::uuid[])',
        [grant, item, lines && [...lines]],
      );
    });
  const live = async (slipLine: string) =>
    Number(
      (
        await pool.query<{ n: string }>(
          `SELECT count(*)::text AS n FROM platform.open_item_supplied_lines
            WHERE tenant_id=$1 AND released_at IS NULL AND quantity_line_id=$2`,
          [tenant, slipLine],
        )
      ).rows[0]!.n,
    );
  /** Waits until another session of this database waits for a lock. */
  const someoneWaits = async (done: () => boolean) => {
    for (let i = 0; i < 200 && !done(); i += 1) {
      const waiting = await pool.query(
        "SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock'",
      );
      if (waiting.rowCount) return;
      await new Promise((ready) => setTimeout(ready, 10));
    }
  };
  return {
    scope,
    company,
    live,
    move,
    settle,
    setUp,
    someoneWaits,
    supply,
    transaction,
  };
}

const refusal = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return 'accepted';
};

test('BILL-TAKEN-1: the database bills a taken quantity once, never more than is out', async (t) => {
  await withEphemeralPostgres('taken-claims', async ({ pool }) => {
    const admin = await pool.connect();
    try {
      await runMigrations(
        admin,
        await loadMigrations(resolve('db/migrations')),
      );
    } finally {
      admin.release();
    }
    const w = world(pool);
    await w.setUp();
    const slip = async (quantity: string) => {
      const line = randomUUID();
      await w.move(line, `-${quantity}`);
      return line;
    };

    await t.test('one slip line has one live bill line', async () => {
      const origin = randomUUID();
      const slipLine = await slip('7');
      const claim = { origin, slipLine, quantity: '7' };
      // Two presses at once: the second waits for the first, then refuses.
      let second: Promise<string> | undefined;
      let settled = false;
      const [first] = await w.supply([claim], {
        beforeCommit: async () => {
          second = refusal(w.supply([claim])).finally(() => {
            settled = true;
          });
          await w.someoneWaits(() => settled);
        },
      });
      assert.equal(
        await second,
        'openItem.supplyDuplicate',
        'two presses at once billed one slip line twice',
      );
      // Another bill type's button is another supplier key, the same rule.
      assert.equal(
        await refusal(w.supply([claim], { supplier: OTHER_SUPPLIER })),
        'openItem.supplyDuplicate',
      );
      assert.equal(await w.live(slipLine), 1, 'one slip line is billed twice');
      // Withdrawn, the same quantity can be drafted again.
      await w.supply([claim], { withdrawn: [first!] });
      assert.equal(await w.live(slipLine), 1);
    });

    await t.test('a claim is never more than is out', async () => {
      const slipLine = await slip('7');
      const origin = randomUUID();
      assert.equal(
        await refusal(
          w.supply([{ origin, slipLine, quantity: '7.000000001' }]),
        ),
        'openItem.supplyOverTaken',
      );
      assert.equal(
        await refusal(
          w.supply([{ origin, slipLine: randomUUID(), quantity: '1' }]),
        ),
        'openItem.supplyOverTaken',
        'stock that never moved was billed',
      );
    });

    await t.test('a draft of goods that came back is not issued', async () => {
      const slipLine = await slip('7');
      const item = randomUUID();
      const lines = await w.supply([
        { origin: randomUUID(), slipLine, quantity: '7', item },
      ]);
      await w.move(slipLine, '7');
      assert.equal(
        await refusal(w.settle('open_item_issue', item, lines)),
        'openItem.supplyOverTaken',
        'a bill of goods that came back was issued',
      );
      // Taken off the draft, the item issues without it.
      await w.supply([], { withdrawn: lines });
      await w.settle('open_item_issue', item, []);
    });

    await t.test(
      'goods taken again are not billed while the first bill stands',
      async () => {
        const origin = randomUUID();
        const first = await slip('7');
        const item = randomUUID();
        const lines = await w.supply([
          { origin, slipLine: first, quantity: '7', item },
        ]);
        await w.settle('open_item_issue', item, lines);
        await w.move(first, '7');
        const again = await slip('7');
        const claim = { origin, slipLine: again, quantity: '7' };
        assert.equal(
          await refusal(w.supply([claim])),
          'openItem.supplyReturnedUnsettled',
          'the same goods were billed twice',
        );
        // Another line of the order is not held by it.
        await w.supply([
          { origin: randomUUID(), slipLine: await slip('1'), quantity: '1' },
        ]);
        await w.settle('open_item_void', item, null);
        await w.supply([claim]);
      },
    );

    await t.test('a line is billed whole or by slip, never both', async () => {
      const origin = randomUUID();
      const [whole] = await w.supply([{ origin }]);
      const claim = { origin, slipLine: await slip('7'), quantity: '7' };
      assert.equal(
        await refusal(w.supply([claim])),
        'openItem.supplyBilledOtherWay',
        'a line billed in full was billed again by slip',
      );
      const [taken] = await w.supply([claim], { withdrawn: [whole!] });
      assert.equal(
        await refusal(w.supply([{ origin }])),
        'openItem.supplyBilledOtherWay',
        'a line billed by slip was billed again in full',
      );
      await w.supply([{ origin }], { withdrawn: [taken!] });
    });

    await t.test(
      'both ways at once: the second waits, then refuses',
      async () => {
        const origin = randomUUID();
        const slipLine = await slip('7');
        let second: Promise<string> | undefined;
        let settled = false;
        await w.supply([{ origin }], {
          beforeCommit: async () => {
            second = refusal(
              w.supply([{ origin, slipLine, quantity: '7' }]),
            ).finally(() => {
              settled = true;
            });
            await w.someoneWaits(() => settled);
          },
        });
        assert.equal(
          await second,
          'openItem.supplyBilledOtherWay',
          'a whole line and a slip of it were billed at once',
        );
      },
    );

    await t.test('two issues sharing two lines never deadlock', async () => {
      for (let round = 0; round < 12; round += 1) {
        const origins = [randomUUID(), randomUUID()];
        const items = [randomUUID(), randomUUID()];
        const lines: string[][] = [];
        for (const [k, item] of items.entries())
          lines.push(
            await w.supply(
              await Promise.all(
                (k ? [...origins].reverse() : origins).map(async (origin) => ({
                  origin,
                  slipLine: await slip('1'),
                  quantity: '1',
                  item,
                })),
              ),
            ),
          );
        // A third press redrafts nothing but takes the same two locks.
        assert.deepEqual(
          await Promise.all([
            ...items.map((item, k) =>
              refusal(w.settle('open_item_issue', item, lines[k]!)),
            ),
            refusal(
              w.supply([
                {
                  origin: origins[1]!,
                  slipLine: await slip('1'),
                  quantity: '1',
                },
                {
                  origin: origins[0]!,
                  slipLine: await slip('1'),
                  quantity: '1',
                },
              ]),
            ),
          ]),
          ['accepted', 'accepted', 'accepted'],
        );
      }
    });

    await t.test('only this company’s movements count', async () => {
      const slipLine = await slip('7');
      await w.move(slipLine, '-5', randomUUID());
      const out = await w.transaction(async (client) => {
        await client.query('SET LOCAL ROLE north_star_runtime');
        return (
          await client.query<{ quantity: string }>(
            'SELECT trim_scale(quantity_out)::text AS quantity FROM north_star_internal.stock_line_out($1,$2)',
            [w.company, [slipLine]],
          )
        ).rows;
      });
      assert.deepEqual(
        out,
        [{ quantity: '7' }],
        'another company’s movement changed what is out',
      );
    });

    await t.test(
      'a claim is never edited, and grants stay narrow',
      async () => {
        const slipLine = await slip('2');
        const [line] = await w.supply([
          { origin: randomUUID(), slipLine, quantity: '2' },
        ]);
        for (const change of [
          'quantity = 1',
          'amount_minor = 1',
          'origin_line_id = gen_random_uuid()',
          'quantity_line_id = gen_random_uuid()',
        ])
          assert.equal(
            await refusal(
              pool.query(
                `UPDATE platform.open_item_supplied_lines SET ${change} WHERE line_id=$1`,
                [line],
              ),
            ),
            'openItem.suppliedImmutable',
            change,
          );
        // 0517 adds the type-aware lookup. Each signature must have
        // precisely the intended caller. The lock stays private.
        const granted = await pool.query<{
          name: string;
          role: string;
          delegable: boolean;
        }>(
          `SELECT format('%I.%I(%s)', n.nspname, p.proname, oidvectortypes(p.proargtypes)) AS name,
                  a.grantee::regrole::text AS role, a.is_grantable AS delegable
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) a
            WHERE p.proname IN ('stock_line_out','open_item_lock_origins',
              'open_item_paper_at','open_item_paper_lines','open_item_other_lines','open_item_credited_before','open_item_credit_claims','open_item_credit_named',
              'open_item_credit_whole','open_item_freed_for','open_item_freed_billed') AND a.grantee <> p.proowner
            ORDER BY p.pronargs, name, role`,
        );
        assert.deepEqual(granted.rows, [
          {
            name: 'north_star_internal.stock_line_out(uuid, uuid[])',
            role: 'north_star_runtime',
            delegable: false,
          },
          {
            name: 'north_star_internal.stock_line_out(uuid, text, uuid[])',
            role: 'north_star_runtime',
            delegable: false,
          },
        ]);
      },
    );

    await t.test(
      'the bill, its credit and the next draft stay in their company',
      async () => {
        const other = randomUUID();
        for (const [held, twin] of [
          [w.company, other],
          [other, w.company],
        ] as const) {
          const slipLine = randomUUID();
          await w.move(slipLine, '-1', held);
          await w.move(slipLine, '-1', twin);
          // The deliberately bare confirmations have no committed business
          // receipt. Roll back only after exercising the real writer and reads.
          const done = new Error('completed the company check');
          await w
            .transaction(async (client) => {
              await probeCreditCompany(
                client,
                w.scope,
                held,
                twin,
                slipLine,
                () => w.move(slipLine, '0.5', held),
              );
              throw done;
            })
            .catch((err: unknown) => {
              if (err !== done) throw err;
            });
        }
      },
    );
  });
});
