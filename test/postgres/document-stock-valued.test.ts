// postgres-suite: postgres-243 (estimate 80 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { escapeIdentifier } from 'pg';
import { COMPANY } from '../agent/agent-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { seedInventoryValuation } from '../helpers/inventory-valuation-fixture.js';

test(
  'a valued issue and its return persist the reviewed company book basis',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      true,
      async ({
        world,
        f,
        pool,
        review,
        post,
        draft,
        item,
        location,
        master,
        createReturn,
        table,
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
      },
      true,
      'unmanaged',
    ),
);
