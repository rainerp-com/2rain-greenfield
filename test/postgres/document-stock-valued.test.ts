// postgres-suite: postgres-707 (estimate 105 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { escapeIdentifier, type PoolClient } from 'pg';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { COMPANY } from '../agent/agent-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { seedInventoryValuation } from '../helpers/inventory-valuation-fixture.js';
import { BULK_SAYS } from '../../packages/postgres-provider/src/bulk-jobs.js';
import { whileItStillRests } from '../../packages/postgres-provider/src/write-fence.js';

const DAY = 86_400_000;

test(
  'a valued issue and its return persist the reviewed company book basis',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      true,
      async ({
        world,
        runtime,
        manager,
        f,
        pool,
        review,
        post,
        draft,
        item,
        location,
        master,
        createHeader,
        createReturn,
        table,
        lineTable,
        ns,
      }) => {
        const customer = await master('party');
        await world.invoke('party_role_create', {
          recordId: randomUUID(),
          values: {
            [ns + 'field.party_role_kind']: ns + 'option.supplier',
            [ns + 'field.party_role_status']: ns + 'option.active',
          },
          relations: { [ns + 'relation.party_role_party']: customer },
        });
        const fixture = {
          item,
          location,
          customer,
          scope: COMPANY,
          invoke: world.invoke,
          create: (local, values, relations) =>
            world.create(local, values, relations),
        } satisfies Parameters<typeof seedInventoryValuation>[0];
        const initial = await seedInventoryValuation(fixture, { costs: ['8'] });
        assert.equal(
          (
            await pool.query(
              "SELECT FROM platform.inventory_movement_facts WHERE effect='receipt' AND source_record_id=$1",
              [initial.receipts[0]!.receipt.recordId],
            )
          ).rowCount,
          1,
        );
        const source = await draft('11'),
          certificate = await review(source.id);
        assert.deepEqual(certificate.review.rows[0]?.slice(-3), [
          'partial · receipt cost absent',
          'CAD -40.00',
          '-6/1',
        ]);
        const order = initial.receipts[0]!.order.recordId;
        const signed = certificate;
        const key = randomUUID();
        const issued = await post(signed, key);
        assert.equal(issued.outcome, 'succeeded');
        const later = await seedInventoryValuation(fixture, { costs: ['12'] });
        assert.ok(later.receipts.length);
        assert.deepEqual((await post(signed, key)).trust, issued.trust);
        const factRead = await world.read(f.name, source.id);
        assert.ok(factRead.postingFacts && factRead.postingFacts.length === 1);
        assert.deepEqual(factRead.postingFacts, issued.readBack?.postingFacts);
        assert.deepEqual(
          (
            factRead.postingFacts[0] as { components: { minorDelta: string }[] }
          ).components.map((c) => c.minorDelta),
          ['-4000'],
        );
        const rid = await createReturn(source.id),
          op = f.fullReturn!.operation.operationId;
        const r = await review(rid, op);
        assert.equal(
          (await post(r, randomUUID(), r.grant, op)).outcome,
          'succeeded',
        );
        const result = await pool.query(
          `SELECT m.disposition,c.currency,c.minor_delta::text,m.unvalued_quantity_delta AS uncovered,
      m.basis_digest=g.reviewed->>'costDigest' AS confirmed
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components c USING(tenant_id,environment_id,company_id,movement_id)
      JOIN platform.inventory_document_grants g USING(tenant_id,environment_id,company_id,transaction_id)
      WHERE m.source_record_id=ANY($1::uuid[]) ORDER BY m.effect`,
          [[source.id, rid]],
        );
        assert.deepEqual(result.rows, [
          {
            disposition: 'partial',
            currency: 'CAD',
            minor_delta: '-4000',
            uncovered: { n: '-6', d: '1' },
            confirmed: true,
          },
          {
            disposition: 'partial',
            currency: 'CAD',
            minor_delta: '4000',
            uncovered: { n: '6', d: '1' },
            confirmed: true,
          },
        ]);
        await t.test(
          'a whole return is the whole slip: the database refuses a shorter one',
          async () => {
            const deps = f.storage.documentStock;
            assert.ok(deps && 'members' in deps);
            const movement = f.storage.entities.find(
              (e) => e.entityId === deps.members.movementEntity,
            )!;
            const quantity = escapeIdentifier(
              movement.factStorage!.fieldColumns.quantityDelta!,
            );
            const client = await pool.connect();
            // Review, movement and fact all say `restored`; only the comparison
            // with the issue can tell that the rest of it is missing.
            const admitted = async (restored: string) => {
              await client.query(
                `UPDATE ${table(movement.entityId)} m SET ${quantity}=$2::numeric FROM platform.inventory_movement_facts x
                  WHERE x.source_record_id=$1 AND m.record_id=x.movement_id`,
                [rid, restored],
              );
              return (
                await client.query<{ admitted: boolean }>(
                  `SELECT north_star_internal.inventory_reviewed_movements(
                     jsonb_populate_record(g,jsonb_build_object('reviewed',jsonb_set(g.reviewed,'{lines,0,quantity}',to_jsonb($2::text)))),
                     g.transaction_id,(SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object('quantity_delta',$2::numeric))
                       FROM platform.inventory_movement_facts x WHERE x.transaction_id=g.transaction_id)) AS admitted
                   FROM platform.inventory_document_grants g WHERE g.source_record_id=$1 AND g.consumed_at IS NOT NULL`,
                  [rid, restored],
                )
              ).rows[0]!.admitted;
            };
            try {
              await client.query('BEGIN');
              await client.query(
                "SET LOCAL session_replication_role='replica'",
              );
              assert.equal(await admitted('11'), true);
              assert.equal(
                await admitted('5'),
                false,
                'a whole return of less than the slip was admitted',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );
        await t.test(
          'the locked snapshot must match the confirmed cost digest',
          async () => {
            const pending = await draft('1');
            const certificate = await review(pending.id);
            // Advance an input revision without changing the figures. Only the
            // comparison with the reviewed basis distinguishes the two snapshots.
            const blocker = await pool.connect();
            try {
              await blocker.query('BEGIN');
              const locked = await blocker.query<{ pid: number }>(
                `SELECT pg_backend_pid() AS pid FROM ${table(ns + 'entity.item')} WHERE record_id=$1 FOR NO KEY UPDATE`,
                [item],
              );
              const result = post(certificate).then(
                () => null,
                (error: unknown) => error,
              );
              const deadline = performance.now() + 15_000;
              for (;;) {
                const wait = await pool.query(
                  'SELECT FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid)) AND query LIKE $2',
                  [locked.rows[0]!.pid, '%FOR NO KEY UPDATE%'],
                );
                if (wait.rowCount) break;
                assert.ok(
                  performance.now() < deadline,
                  'posting did not reach the item lock',
                );
                await new Promise((resolve) => setTimeout(resolve, 10));
              }
              await blocker.query(
                `UPDATE ${table(ns + 'entity.purchase_order')} SET revision=revision+1 WHERE record_id=$1`,
                [order],
              );
              await blocker.query('COMMIT');
              const error = await result;
              assert.equal(
                (error as { code?: string } | null)?.code,
                'INVENTORY_DOCUMENT_REVIEW_CHANGED',
                'changed cost digest spent the reviewed grant',
              );
            } finally {
              await blocker.query('ROLLBACK');
              blocker.release();
            }
            assert.equal(
              (
                await pool.query(
                  'SELECT FROM platform.inventory_movement_facts WHERE source_record_id=$1',
                  [pending.id],
                )
              ).rowCount,
              0,
            );
          },
        );
        // BULK-1: each slip that is posted changes the company's whole book of
        // costs, and with it the review of every other slip.
        const bulk = runtime.bulkJobs!;
        const as = <T>(
          work: (view: Parameters<typeof bulk.look>[0]) => Promise<T>,
        ) => runtime.entry.run(manager, work);
        const shown = async (recordIds: readonly string[]) =>
          (
            await as((view) =>
              bulk.prepare(view, COMPANY, {
                operationId: f.operation.operationId,
                queryId: `${ns}query.${f.name}_list`,
                list: {
                  [`${ns}parameter.${f.name}_list_legal_entity_scope`]: COMPANY,
                },
                recordIds,
                change: {},
              }),
            )
          ).job;
        const advance = (jobId: string) =>
          as((view) => bulk.advance(view, COMPANY, jobId, 60_000));
        const begin = (jobId: string) =>
          as((view) => bulk.begin(view, COMPANY, jobId, randomUUID()));
        const numberColumn = f.storage.entities
          .find(({ entityId }) => entityId === f.block.header.entity + '_line')!
          .columns.find(
            ({ canonicalFieldId }) =>
              canonicalFieldId === `${ns}field.${f.name}_line_number`,
          )!.physicalName;
        const slipAt = (at: string) =>
          draft('1', undefined, false, undefined, undefined, [], at);
        const left = (jobId: string) =>
          as((view) =>
            bulk.records(view, COMPANY, jobId, ['skipped', 'failed']),
          );
        await t.test(
          'ten slips of one part in one change, and an eleventh that got a line',
          async () => {
            // Of one moment: goods that left before others cannot follow them.
            const at = new Date().toISOString();
            const slips: Awaited<ReturnType<typeof draft>>[] = [];
            for (let one = 0; one < 11; one += 1) slips.push(await slipAt(at));
            const more = slips[10]!;
            const { jobId, total, skipped } = await shown(
              slips.map(({ id }) => id),
            );
            assert.deepEqual([total, skipped], [11, 0]);
            // Its lines are closed while it is ready, so it comes from below.
            const { rows: own } = await pool.query<{ names: string }>(
              `SELECT string_agg(quote_ident(attname),',') AS names FROM pg_attribute
                WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
              [lineTable],
            );
            await pool.query(
              `INSERT INTO ${lineTable}(${own[0]!.names}) SELECT ${own[0]!.names} FROM (
                 SELECT (jsonb_populate_record(l,jsonb_build_object('record_id',$2::text,$3::text,'2'))).* FROM ${lineTable} l WHERE l.record_id=$1) x`,
              [more.line, randomUUID(), numberColumn],
            );
            await begin(jobId);
            const now = await advance(jobId);
            const not = await left(jobId);
            assert.deepEqual(
              [now.state, now.done, now.skipped, now.failed],
              ['done', 10, 1, 0],
              JSON.stringify(not),
            );
            assert.deepEqual(
              not.map(({ recordId, why }) => [recordId, why]),
              [[more.id, BULK_SAYS.changed]],
            );
            const { rows } = await pool.query<{ id: string; moved: string }>(
              `SELECT source_record_id AS id,sum(quantity_delta)::text AS moved FROM platform.inventory_movement_facts
                WHERE source_record_id=ANY($1::uuid[]) GROUP BY 1`,
              [slips.map(({ id }) => id)],
            );
            assert.deepEqual(
              new Map(rows.map(({ id, moved }) => [id, Number(moved)])),
              new Map(slips.slice(0, 10).map(({ id }) => [id, -1])),
            );
          },
        );
        const outside = AsyncLocalStorage.snapshot();
        await t.test(
          'a slip whose neighbour is posted between its review and its write',
          async () => {
            const at = new Date().toISOString();
            const slip = await slipAt(at);
            const neighbour = await slipAt(at);
            const { jobId } = await shown([slip.id]);
            await begin(jobId);
            const gateway = bulk['operations'];
            const read = gateway.prepareIssueConfirmation;
            let reviews = 0;
            gateway.prepareIssueConfirmation = async (...input) => {
              const reviewed = await read.apply(gateway, input);
              reviews += 1;
              // Somebody else's request, not a part of this one.
              if (reviews === 1)
                await outside(async () => {
                  gateway.prepareIssueConfirmation = read;
                  const other = await review(neighbour.id);
                  gateway.prepareIssueConfirmation = again;
                  await post(other);
                });
              return reviewed;
            };
            const again = gateway.prepareIssueConfirmation;
            const now = await advance(jobId).finally(() => {
              gateway.prepareIssueConfirmation = read;
            });
            assert.deepEqual(
              [reviews, now.state, now.done, now.skipped, now.failed],
              [2, 'done', 1, 0, 0],
              JSON.stringify(await left(jobId)),
            );
          },
        );
        /** The first word after the fence of a write ends in a deadlock, once. */
        const engine = bulk['pool'];
        const deadlocked = async (work: () => Promise<unknown>) => {
          const own = engine.connect;
          const connect = own.bind(engine) as () => Promise<PoolClient>;
          const known = new Set<PoolClient>();
          let [fenced, ended] = [false, false];
          engine.connect = (async () => {
            const client = await connect();
            if (known.has(client)) return client;
            known.add(client);
            const query = client.query.bind(client) as (
              ...input: unknown[]
            ) => Promise<unknown>;
            client.query = ((...input: unknown[]) => {
              const [text] = input as [string | { text: string }];
              if (fenced && !ended) {
                ended = true;
                return Promise.reject(
                  Object.assign(new Error('deadlock detected'), {
                    code: '40P01',
                  }),
                );
              }
              fenced ||= /hold_business_write_fence/u.test(
                typeof text === 'string' ? text : text.text,
              );
              return query(...input);
            }) as never;
            return client;
          }) as never;
          try {
            await work();
          } finally {
            engine.connect = own;
            for (const client of known) Reflect.deleteProperty(client, 'query');
          }
          assert.ok(ended);
        };
        await t.test(
          'a writer that tries again after a deadlock asks again',
          async () => {
            const asksAgain = async (write: () => Promise<unknown>) => {
              let asked = 0;
              await deadlocked(() =>
                whileItStillRests(() => {
                  asked += 1;
                  return Promise.resolve();
                }, write),
              );
              assert.equal(asked, 2);
            };
            const slip = await review((await draft('1')).id);
            await asksAgain(() => post(slip));
            const option = (one: string) => `${ns}option.stock_count_${one}`;
            const count = await world.create('stock_count', {
              state: option('state_draft'),
              kind: option('kind_initial'),
              counted_at: new Date().toISOString(),
              location_id: location,
              count_type: option('count_type_cycle'),
              counting_mode: option('counting_mode_open'),
              reason_code: 'COUNT',
              reason_narrative: 'What is here',
            });
            await world.create(
              'stock_count_line',
              {
                line_number: '1',
                item_id: item,
                unit_id: 'EA',
                expected_quantity: '0',
                counted_quantity: '0',
                variance_quantity: '0',
                physical_quantity: '3',
              },
              { session: count.recordId },
            );
            for (const [step, expectedRevision] of [
              ['start', 1],
              ['review', 2],
            ] as const)
              await world.invoke(`stock_count_${step}`, {
                recordId: count.recordId,
                expectedRevision,
              });
            await asksAgain(() =>
              world.invoke('stock_count_post', {
                recordId: count.recordId,
                expectedRevision: 3,
              }),
            );
          },
        );
        /** Parts of their own, each with so many on hand for thirty days. */
        const sample = composedApplicationSeed('distributor').find(
          ({ operationId }) => operationId === `${ns}operation.item_create`,
        )!;
        const partsOnHand = async (count: number, quantity: string) => {
          const moment = new Date(Date.now() - 30 * DAY).toISOString();
          const parts = Array.from({ length: count }, () => randomUUID());
          for (const part of parts)
            await world.invoke('item_create', {
              recordId: part,
              values: {
                ...sample.values,
                [`${ns}field.item_sku`]: `P-${part}`,
              },
              relations: {},
            });
          const arrival = randomUUID();
          await world.create(
            'inventory_transaction',
            {
              actor_id: 'fixture',
              effective_at: moment,
              recorded_at: moment,
              reason_code: 'SETUP',
              reason_narrative: 'What is on hand',
              source_id: arrival,
              source_type: 'inventoryTransaction',
              state: `${ns}option.inventory_transaction_state_draft`,
              type: `${ns}option.inventory_transaction_type_adjustment`,
            },
            {},
            arrival,
          );
          for (const [index, part] of parts.entries())
            await world.create(
              'inventory_transaction_line',
              {
                item_id: part,
                to_location_id: location,
                line_number: String(index + 1),
                quantity,
                unit_id: 'EA',
              },
              { transaction: arrival },
            );
          const operationId = `${ns}operation.inventory_transaction_post`;
          const reviewed = await review(arrival, operationId);
          const posted = await post(
            reviewed,
            randomUUID(),
            reviewed.grant,
            operationId,
          );
          assert.equal(posted.outcome, 'succeeded');
          return parts;
        };
        await pool.query(
          'UPDATE platform.inventory_posting_configurations SET maximum_backdate_days=40',
        );
        /** A slip of each part on each day, the last day with the lowest ids. */
        const lastWeeks = async (parts: readonly string[], days: number) => {
          const ids = Array.from({ length: parts.length * days }, () =>
            randomUUID(),
          ).sort();
          const slips: { id: string; at: string; part: string }[] = [];
          for (const [index, id] of ids.entries()) {
            const part = parts[index % parts.length]!;
            const at = new Date(
              Date.now() - (Math.floor(index / parts.length) + 1) * DAY,
            ).toISOString();
            await draft('1', undefined, false, part, undefined, [], at, id);
            slips.push({ id, at, part });
          }
          return slips;
        };
        /** In which order they were booked. */
        const booked = async (slips: readonly { id: string }[]) =>
          (
            await pool.query<{ id: string }>(
              `SELECT source_record_id AS id FROM platform.inventory_movement_facts
                WHERE source_record_id=ANY($1::uuid[]) ORDER BY recorded_at,effective_at`,
              [slips.map(({ id }) => id)],
            )
          ).rows.map(({ id }) => id);
        await t.test(
          'twenty slips of one part on twenty days, in the worst order of ids',
          async () => {
            const slips = await lastWeeks(await partsOnHand(1, '30'), 20);
            const { jobId } = await shown(slips.map(({ id }) => id));
            await begin(jobId);
            const now = await advance(jobId);
            assert.deepEqual(
              [now.state, now.done, now.skipped, now.failed],
              ['done', 20, 0, 0],
              JSON.stringify(await left(jobId)),
            );
            assert.deepEqual(
              await booked(slips),
              slips.map(({ id }) => id).reverse(),
            );
          },
        );
        await t.test(
          'a slip whose review cannot be read says so, and is tried once',
          async () => {
            const bare = await createHeader();
            await world.invoke(`${f.name}_ready`, {
              recordId: bare,
              expectedRevision: 1,
            });
            const slip = await draft('1');
            const { jobId, total, skipped } = await shown([bare, slip.id]);
            assert.deepEqual([total, skipped], [2, 0]);
            await begin(jobId);
            await post(await review(slip.id));
            const gateway = bulk['operations'];
            const read = gateway.prepareIssueConfirmation;
            let reviews = 0;
            gateway.prepareIssueConfirmation = (...input) => {
              reviews += 1;
              return read.apply(gateway, input);
            };
            const now = await advance(jobId).finally(() => {
              gateway.prepareIssueConfirmation = read;
            });
            assert.deepEqual(
              [reviews, now.state, now.done, now.skipped, now.failed],
              [2, 'done', 0, 0, 2],
            );
            for (const { why } of await left(jobId))
              assert.equal(why, BULK_SAYS.noReview);
          },
        );
      },
      true,
      'unmanaged',
    ),
);
