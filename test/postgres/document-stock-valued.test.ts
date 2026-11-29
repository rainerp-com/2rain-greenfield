// postgres-suite: postgres-commercial
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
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
          'the locked snapshot must match the confirmed cost digest',
          async () => {
            const pending = await draft('1');
            const certificate = await review(pending.id);
            // Advance an input revision without changing the figures. Only the
            // comparison with the reviewed basis distinguishes the two snapshots.
            await pool.query(
              `UPDATE ${table(ns + 'entity.purchase_order')} SET revision=revision+1 WHERE record_id=$1`,
              [order],
            );
            await assert.rejects(
              post(certificate),
              { code: 'INVENTORY_DOCUMENT_REVIEW_CHANGED' },
              'changed cost digest spent the reviewed grant',
            );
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
    ),
);
