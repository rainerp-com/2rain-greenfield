// postgres-suite: postgres-564 (estimate 237 s)
/**
 * BUILDER-RESERVE-LIVE-1: the reservation read of an owner-built order line,
 * end to end on PostgreSQL. A signed-in staff owner publishes a dispatch
 * order with demand and take through the builder; a second person approves
 * it and it is activated. The owner creates a stocked item, an order and a
 * line, and opens the order. The read then runs on that owner's own issued
 * request view, the serving release's stored storage target and the real
 * semantic query gateway, so the current policy decides every get.
 *
 * Nothing here fabricates a record or a gateway answer. The test database's
 * grants are set the way the other signed-in staff cases set them
 * (`planGrant` on the owner's role); production grants are untouched.
 *
 * BUILDER-RESERVE-PLACE-LIVE-1: the same line's place figures, through the
 * same signed-in gateway. The owner receives ten of the item at the place
 * through the existing purchase and receipt operations; the release's stock
 * read model, reservation list and balance get then state what is on hand
 * and held there, compared with the stored balance. The owner starts without
 * the reservation read grant (the fixture's own exclusion), so the first
 * read is refused; a narrowed gateway is never stated a total.
 *
 * A dispatch order is a test case only.
 */
import '../helpers/use-orders-design.js';
import { unseatOwner } from '../helpers/staff-books-start.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  ReservationLineReadError,
  readReservationOrderLine,
} from '../../packages/postgres-provider/src/reservation-line-read.js';
import {
  fulfillmentDecimal,
  fulfillmentQuantity,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { readReservationPlaceFigures } from '../../packages/postgres-provider/src/reservation-place-figures.js';
import {
  loadServingRelease,
  readVerifiedServing,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import {
  planGrant,
  planningSession,
} from '../helpers/staff-planning-session.js';
import {
  staffPricedReceipt,
  staffStockCommands,
} from '../helpers/staff-priced-receipt.js';
import { createMaterial, field } from '../helpers/staff-preview-client.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const ns = 'northstar.app:';
const local = 'custom_dispatch_orders';
const RESERVATION_READ = ns + 'permission.reservation_read';

test('a signed-in owner reads an open demand line as the subject of a proposed reservation', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { pool, review, handle, visit, builder, actor, active } = session;
      const { tenantId, environmentId } = session;
      const stock = deriveLineStockIds(ns + 'entity.' + local + '_lines');

      // ---- the owner publishes the plan; a second person approves it
      const before = await active();
      const form = new URLSearchParams({
        _csrf: csrf(handle),
        previewBase: field((await visit(builder)).html, 'previewBase'),
        previewLabel: 'Dispatch orders',
        previewHeaderLink: ns + 'entity.party',
        previewHeaderLinkLabel: 'Customer',
        previewLink: ns + 'entity.item',
        previewLinkLabel: 'Product',
        previewLines: 'Entries',
        previewValue: 'Requested',
        previewType: 'exactDecimal',
        previewStock: 'demandAndTakeWithCost',
        previewStockLimit: 'Batch size',
        previewColumn1: 'Discount',
        previewFormat1: 'money',
        previewColumn2: 'Charge',
        previewFormat2: 'money',
      });
      const proposal = await visit(builder, form);
      assert.equal(proposal.status, 200, 'expected a stock proposal');
      form.set('previewSave', field(proposal.html, 'previewSave'));
      const saved = await visit(builder, form);
      assert.equal(saved.status, 200, 'expected a saved plan');
      form.delete('previewSave');
      const token = field(saved.html, 'previewReview');
      form.set('previewReview', token);
      const sent = await visit(builder, form);
      assert.equal(sent.status, 200);
      assert.match(sent.html, /Sent for review/u);
      const patch = token.split('.')[0]!;
      const pending = await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
         FROM platform.release_activation_preparations
         WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, patch],
      );
      assert.equal(pending.rowCount, 1);
      const terms = pending.rows[0].terms;
      const decision = await review.approve(
        terms.preparation,
        actor.principalId,
      );
      assert.notEqual(decision.approver, actor.principalId);
      assert.equal((await review.activate(patch)).status, 'activated');
      const model = await active();
      assert.equal(model.release, terms.candidate);
      assert.notEqual(model.release, before.release);
      const [flow, ...others] = model.flows;
      assert.ok(flow && !others.length, 'expected one released demand flow');
      assert.equal(flow.direction, 'demand');
      assert.equal(flow.settledStockOperationId, stock.takeOperationId);

      // ---- the owner's grants on the new types; lines are read later
      const grant = planGrant(f, model.permissions);
      for (const suffix of ['read', 'create', 'lines_create', 'action_open'])
        await grant(ns + 'permission.' + local + '_' + suffix);

      // ---- what the owner enters: a stocked item, two open orders
      const item = await createMaterial(f, handle);
      const { create, invoke } = await staffStockCommands(f, handle);
      const customer = await create('party', {
        number: 'C-01',
        name: 'Customer A',
      });
      const open = async (name: string) => {
        const recordId = await create(
          local,
          { name, currency: 'CAD' },
          { location: f.locationId, customer },
        );
        const lineId = await create(
          local + '_lines',
          {
            description: 'Six pieces',
            line_number: '1',
            requested: '6',
            discount: '1.23',
            charge: '33.06',
            batch_size: '8',
          },
          { parent: recordId, product: item },
        );
        await invoke(local + '_action_open', { recordId, expectedRevision: 1 });
        return { recordId, lineId };
      };
      const first = await open('Order 1');
      const second = await open('Order 2');
      // OWNER-SEAT-1: the seat holds the line read from the verified design;
      // unseat it so the first read meets current policy's refusal. Only now:
      // creating a line needs its read too (LABOUR-COST-1, owner ruling 4).
      await unseatOwner(
        pool,
        f.realm,
        ns + 'permission.' + local + '_lines_read',
      );

      // ---- the release the request is served from, read independently
      const serving = await readVerifiedServing(review.runtime, actor);
      assert.ok(serving);
      assert.equal(serving.releaseId, model.release);
      const loaded = await loadServingRelease(
        review.runtime,
        actor,
        serving.releaseId,
      );
      const release = {
        releaseId: loaded.releaseId,
        contentHash: loaded.releaseRoot,
        storage: loaded.projection(PROJECTION_FAMILY_IDS.storageTarget)
          .payload as unknown as StorageTargetPayloadV1,
      };
      const { entry, queryGateway } = await staffDocumentGateway(f, handle);
      const read = (orderId: string, lineId: string) =>
        entry.run({}, (view) =>
          readReservationOrderLine({
            gateway: queryGateway,
            view,
            release,
            lines: flow.parentRelationId,
            orderId,
            lineId,
            legalEntityId: f.company,
          }),
        );
      const refused = async (
        name: string,
        reading: Promise<unknown>,
        reason: string,
      ) => {
        try {
          await reading;
        } catch (error) {
          assert.ok(
            error instanceof ReservationLineReadError,
            `${name}: ${String(error)}`,
          );
          assert.equal(
            error.reason,
            reason,
            `${name}: refused for ${error.reason}: ${error.message}`,
          );
          return;
        }
        assert.fail(`${name}: read a line it should have refused`);
      };

      // Compare the stored order and line and count movement and slip rows.
      const scope = [tenantId, environmentId];
      const countOf = async (table: string) =>
        Number(
          (
            await pool.query(
              `SELECT count(*)::int AS n FROM ${table} WHERE tenant_id=$1 AND environment_id=$2`,
              scope,
            )
          ).rows[0].n,
        );
      const tables = [
        'north_star_module.' +
          physicalNameFor('table', ns + 'entity.inventory_movement'),
        'platform.inventory_movement_facts',
        'north_star_module.' + physicalNameFor('table', stock.slipEntityId),
        'north_star_module.' + physicalNameFor('table', stock.slipLineEntityId),
      ];
      const stored = async () => {
        const row = async (entityId: string, recordId: string) =>
          (
            await pool.query(
              `SELECT row_to_json(r)::jsonb AS row FROM north_star_module.${physicalNameFor('table', entityId)} r
               WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
              [...scope, recordId],
            )
          ).rows[0]?.row as Record<string, unknown> | undefined;
        return {
          counts: await Promise.all(tables.map(countOf)),
          order: await row(ns + 'entity.' + local, first.recordId),
          line: await row(ns + 'entity.' + local + '_lines', first.lineId),
        };
      };
      const untouched = await stored();
      assert.ok(untouched.order && untouched.line);

      // ---- a line hidden from the owner refuses through current policy
      await refused(
        'lines not granted',
        read(first.recordId, first.lineId),
        'access',
      );
      await grant(ns + 'permission.' + local + '_lines_read');

      // ---- the open line, as stored
      const result = await read(first.recordId, first.lineId);
      const columnOf = (fieldId: string) => physicalNameFor('column', fieldId);
      const quantity = await pool.query(
        `SELECT ${columnOf(flow.quantityFieldId)}::text AS q FROM north_star_module.${physicalNameFor('table', ns + 'entity.' + local + '_lines')}
         WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
        [...scope, first.lineId],
      );
      assert.equal(Number(quantity.rows[0].q), 6);
      const revisions = (entityId: string, row: Record<string, unknown>) =>
        Number(
          row[
            release.storage.entities.find((e) => e.entityId === entityId)!
              .optimisticRevision.column
          ],
        );
      assert.deepEqual(result, {
        releaseId: model.release,
        legalEntityId: f.company,
        orderId: first.recordId,
        orderRevision: revisions(ns + 'entity.' + local, untouched.order),
        lineId: first.lineId,
        lineRevision: revisions(
          ns + 'entity.' + local + '_lines',
          untouched.line,
        ),
        itemId: item,
        locationId: f.locationId,
        unit: 'EA',
        quantity: quantity.rows[0].q,
        availability: 'notEvaluated',
      });
      assert.equal(result.orderRevision, 2, 'opened order revision');
      assert.equal(result.lineRevision, 1, 'line revision');

      // ---- the line read under another open order refuses
      await refused(
        'line of another order',
        read(second.recordId, first.lineId),
        'order',
      );
      // ---- and a line that does not exist
      await refused(
        'no such line',
        read(first.recordId, '00000000-0000-4000-8000-000000000999'),
        'missing',
      );

      // The selected order and line, movement counts and slip counts stay unchanged.
      assert.deepEqual(await stored(), untouched);

      // ---- BUILDER-RESERVE-PLACE-LIVE-1: ten of the item at the place
      await staffPricedReceipt(f, handle, item);
      const fieldColumn = (local_: string) =>
        physicalNameFor('column', ns + 'field.' + local_);
      const atPlace = async () => {
        const balances = await pool.query(
          `SELECT record_id, ${fieldColumn('posted_stock_balance_posted_quantity')}::text AS quantity,
                  ${fieldColumn('posted_stock_balance_unit_id')} AS unit, legal_entity_id
             FROM north_star_module.${physicalNameFor('table', ns + 'entity.posted_stock_balance')}
            WHERE tenant_id=$1 AND environment_id=$2
              AND ${fieldColumn('posted_stock_balance_item_id')}=$3
              AND ${fieldColumn('posted_stock_balance_location_id')}=$4`,
          [...scope, item, f.locationId],
        );
        const held = await pool.query(
          `SELECT count(*)::int AS n
             FROM north_star_module.${physicalNameFor('table', ns + 'entity.reservation')}
            WHERE tenant_id=$1 AND environment_id=$2
              AND ${fieldColumn('reservation_item_id')}=$3
              AND ${fieldColumn('reservation_location_id')}=$4`,
          [...scope, item, f.locationId],
        );
        return {
          balances: balances.rows,
          reservations: held.rows[0].n as number,
          counts: await Promise.all(tables.map(countOf)),
        };
      };
      const placeBefore = await atPlace();
      assert.equal(placeBefore.balances.length, 1, 'one stored balance');
      const [storedBalance] = placeBefore.balances;
      assert.equal(storedBalance.legal_entity_id, f.company);
      assert.equal(storedBalance.unit, 'EA');
      assert.equal(placeBefore.reservations, 0, 'no stored reservation');

      const figures = (narrowing: 'none' | 'configured') =>
        entry.run({}, (view) =>
          readReservationPlaceFigures({
            gateway: queryGateway,
            view,
            line: result,
            // staffDocumentGateway composes its gateway with no narrowing.
            queryPolicyNarrowing: narrowing,
          }),
        );
      // Without the reservation read grant, nothing is stated.
      const denied = await figures('none');
      assert.equal(denied.status, 'unavailable', JSON.stringify(denied));
      assert.equal(
        denied.status === 'unavailable' && denied.reason,
        'access',
        'refused without the reservation grant',
      );
      assert.ok(!('figures' in denied), 'a refusal stated stock');
      await planGrant(f, (await active()).permissions)(RESERVATION_READ);

      // A gateway that may narrow rows is never stated a total.
      const narrowed = await figures('configured');
      assert.deepEqual(
        narrowed.status === 'unavailable' && [narrowed.status, narrowed.reason],
        ['unavailable', 'narrowed'],
        'a narrowed read stated stock',
      );
      assert.ok(!('figures' in narrowed), 'a narrowed read stated stock');

      // The place's figures, as stored: ten on hand, nothing held.
      const placed = await figures('none');
      assert.deepEqual(
        placed,
        {
          status: 'available',
          figures: {
            releaseId: model.release,
            legalEntityId: f.company,
            itemId: item,
            locationId: f.locationId,
            unit: 'EA',
            usable: true,
            onHand: fulfillmentDecimal(
              fulfillmentQuantity(String(storedBalance.quantity)),
            ),
            held: '0',
          },
        },
        'place figures differ from the stored stock',
      );
      assert.equal(
        placed.status === 'available' && placed.figures.onHand,
        '10',
        'the received quantity',
      );

      // Reading the place changed nothing, and the line still reads the same.
      assert.deepEqual(await atPlace(), placeBefore);
      assert.deepEqual(await read(first.recordId, first.lineId), result);
    },
    {
      drafts: true,
      // The owner's role is seeded with every released permission but this
      // one, so the first place read meets current policy's refusal.
      initial: {
        authored: JSON.parse(
          readFileSync('apps/web/release/app.authored.json', 'utf8'),
        ),
        compiled: readCompiledRelease('apps/web/release/app.compiled'),
        excludePermissions: [RESERVATION_READ],
      },
    },
  );
});
