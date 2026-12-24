// postgres-suite: postgres-275 (estimate 170 s)
/**
 * UNIT-LINK-LATER-1: a record type already in use, with records and with links
 * that may be empty, becomes stock through the Customize screen of a running
 * application. A unit whose links were filled in afterwards ("Set link") goes
 * out and comes back with its stock; one that left before the change returns
 * without any; one with an empty link is refused in words, at the review and at
 * the press, before its booking or any stock changes.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  draftBookableResource,
  draftBookingSlot,
  type CustomizationPatch,
  type CustomizationTargets,
} from '../../packages/customization/src/index.js';
import { bookedStockRead } from '../../packages/postgres-provider/src/booked-stock-read.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS, withAgentWorlds } from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import type { Authored } from '../helpers/open-item-fixture.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

const [unitType, visitType] = ['equipment', 'visit'].map(
  (local) => `${NS}:entity.custom_${local}`,
) as [string, string];
const link = (name: string) => `${NS}:relation.custom_equipment_${name}`;
const LINKS = ['stock_item', 'available_at', 'out_at'] as const;

/** One type that books the other, with hand-over and return tracked. */
function trackedBooking(targets: CustomizationTargets) {
  const resources = targets.bookableResources ?? [];
  const resource = draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: unitType },
  });
  const slot = draftBookingSlot(
    resources,
    targets.bookingOwners ?? [],
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: visitType,
        resourceEntityId: unitType,
        role: 'equipment',
        roleLabel: 'Equipment',
        fulfilment: 'tracked',
      },
    },
    [resource],
  );
  return { kind: 'changeSet', patches: [resource, slot] };
}

/** The application both types are in use in: three links that may be empty,
 * each with its "Set link" operation. */
function typesInUse() {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Authored;
  const apply = (chain: readonly unknown[]) => {
    const result = applyCustomizationPatches(
      base,
      chain as CustomizationPatch[],
      undefined,
      true,
    );
    assert.equal(result.status, 'applied', JSON.stringify(result));
    return (result as { authored: Authored }).authored;
  };
  const types = [
    ...['Equipment', 'Visit'].map((label) => ({
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    })),
    ...(
      [
        ['Stock item', 'item'],
        ['Available at', 'location'],
        ['Out at', 'location'],
      ] as const
    ).map(([label, target]) => ({
      kind: 'addLink',
      entity: unitType,
      label,
      target: `${NS}:entity.${target}`,
      required: false,
    })),
  ];
  const authored = apply(types);
  authored.package = base.package;
  // As test/helpers/link-set-fixture.ts: no Customize change makes these yet.
  const operations = authored.operations as Authored[];
  const update = structuredClone(
    operations.find(
      (o) => o.operationId === `${NS}:operation.custom_equipment_update`,
    )!,
  );
  delete update.precondition;
  for (const name of LINKS)
    operations.push({
      ...structuredClone(update),
      operationId: `${NS}:operation.custom_equipment_set_${name}`,
      label: 'Set link',
      confirmation: 'humanRequired',
      effect: {
        entity: update.effect.entity,
        kind: 'setRelationEffect',
        relationId: link(name),
        schemaVersion: update.effect.schemaVersion,
      },
    });
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}

test('a type in use, whose links may be empty, is linked to stock on the Customize screen; an empty link is refused before anything is booked out', async () => {
  await withAgentWorlds('unit-link-later', async (worlds) => {
    const world = await worlds.fresh('unit-link', typesInUse());
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    const opened = await openCustomizeService({
      databaseUrl: world.databaseUrl,
      tenantSlug: world.tenantSlug,
      compiledApplication: world.compiledApplication,
    });
    try {
      const { service } = opened;
      const publish = async (patchId: string) => {
        await service.approve(patchId);
        await service.activate(patchId);
      };
      const booking = await service.draft(
        trackedBooking((await service.targets()) as CustomizationTargets),
        'visualBuilder',
      );
      assert.ok(booking.status === 'drafted', JSON.stringify(booking));
      await publish(booking.patchId);
      const made = { role: 'equipment', values: {} };
      let u = await unitStockWorld(world, admin, made);
      const [from, out] = [
        await u.location('Yard'),
        await u.location('Out with customers'),
      ];
      const place = { from, out };
      await openingStock(world, u.item, from, '3');
      const targets = {
        stock_item: u.item,
        available_at: from,
        out_at: out,
      };
      const make = async (name: string) =>
        (await world.create('custom_equipment', { name })).recordId;
      const setLink = async (
        recordId: string,
        name: (typeof LINKS)[number],
        target: string | null,
      ) => {
        const operationId = `${NS}:operation.custom_equipment_set_${name}`;
        const input = {
          recordId,
          expectedRevision: (await world.read('custom_equipment', recordId))
            .revision,
          target,
        };
        const { entry, operationGateway, operationMediation } = world.runtime;
        const done = await entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant: operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                ),
              },
              // A link is changed in the record's own company.
              operationMediation.issueInvocation(view, 'UI', COMPANY),
            ),
        );
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      const fill = async (recordId: string) => {
        for (const name of LINKS) await setLink(recordId, name, targets[name]);
      };

      // Records exist, with every link empty; one of them is already out.
      const [filled, empty, away] = [
        await make('Filled in later'),
        await make('Never filled in'),
        await make('Out before the change'),
      ];
      const before = await u.confirmedVisit(away);
      const left = await before.handOver();
      await fill(filled);
      await fill(away);

      // The owner links the booking to stock on the screen.
      const screen = (form: Record<string, string> | null) =>
        renderCustomizeScreen(service, 'http://local/?customize', form);
      const catalog = (await service.targets()).bookingSlotStock ?? [];
      assert.equal(catalog.length, 1);
      assert.equal(catalog[0]!.problem, undefined);
      const review = await screen({
        action: 'draft',
        kind: 'addBookingSlotTasks',
        slotId: catalog[0]!.slotId,
        stockAction: 'linkStock',
        stockItem: link('stock_item'),
        stockLocation: link('available_at'),
        stockOutLocation: link('out_at'),
      });
      assert.match(
        review.html,
        /An? Equipment with an empty “Stock item” or “Available at” or “Out at” cannot be handed over until it is filled in\./u,
      );
      assert.match(
        review.html,
        /already handed over when this goes live is not moved/u,
      );
      const drafted = (await service.status()).patches.find(
        (p) => p.state === 'drafted',
      );
      assert.ok(drafted, 'the screen drafted no change');
      await publish(drafted.patchId);
      // Read again: only the release that is live now has the stock plan.
      u = await unitStockWorld(world, admin, made);

      // Filled in: out with its stock, and back.
      const v = await u.confirmedVisit(filled);
      const sent = await v.handOver();
      assert.deepEqual(await u.sides(place), [2, 1]);
      await v.giveBack(sent.revision);
      assert.deepEqual(await u.sides(place), [3, 0]);

      // It left before the change: it comes back, and moves no stock.
      assert.equal(
        await u.review(before.visit, 'return', before.bookingId),
        null,
      );
      await before.giveBack(left.revision);
      assert.equal((await u.booked(before.bookingId)).state, 'returned');
      assert.deepEqual(await u.transfers(before.bookingId), []);
      assert.deepEqual(await u.sides(place), [3, 0]);

      // Each empty link is named, at the review and at the press. The booking
      // stays as it was, and no stock moves.
      const w = await u.confirmedVisit(empty);
      const args = { bookingId: w.bookingId, bookingRevision: w.revision };
      const claimed = { stockItem: u.item, stockFrom: from, stockTo: out };
      const unmoved = async () => {
        assert.deepEqual(await u.booked(w.bookingId), {
          state: 'confirmed',
          revision: w.revision,
        });
        assert.deepEqual(await u.transfers(w.bookingId), []);
        assert.deepEqual(await u.sides(place), [3, 0]);
      };
      const refusedAs = async (code: string) => {
        await assert.rejects(u.review(w.visit, 'start', w.bookingId), {
          message: code,
        });
        await assert.rejects(w.press('start', { ...args, ...claimed }), {
          message: code,
        });
        await unmoved();
      };
      // BOOKED-STOCK-1: a booked unit with an empty link holds no stock, is
      // named beside the table, and never takes the table away.
      const other = await u.confirmedVisit(filled);
      const booked = async (item: string | null) => {
        const stock = await world.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            bookedStockRead(world.runtime.queryGateway)(view, COMPANY, item),
        );
        assert.ok(stock?.status === 'ready', JSON.stringify(stock));
        return [
          ...stock.rows.map((r) => [
            r.onHand,
            r.booked,
            r.reserved,
            r.free,
            r.units.map((unit) => unit.name),
          ]),
          stock.uncounted,
        ];
      };
      const one = ['3', '1', '0', '2', ['Filled in later']];
      const loose = { count: 1, names: ['Never filled in'] };
      assert.deepEqual(await booked(null), [one, loose]);
      assert.deepEqual(await booked(u.item), [one, { count: 0, names: [] }]);
      await refusedAs('booking.stockItemEmpty');
      await setLink(empty, 'stock_item', u.item);
      assert.deepEqual(await booked(u.item), [one, loose]);
      await refusedAs('booking.stockLocationEmpty');
      await setLink(empty, 'available_at', from);
      assert.deepEqual(await booked(null), [
        ['3', '2', '0', '1', ['Filled in later', 'Never filled in']],
        { count: 0, names: [] },
      ]);
      await other.press('cancel', {
        bookingId: other.bookingId,
        bookingRevision: other.revision,
        reason: 'released',
      });
      await refusedAs('booking.stockOutLocationEmpty');
      await setLink(empty, 'out_at', out);

      // Reviewed complete, then cleared before the press.
      const shown = (await u.review(w.visit, 'start', w.bookingId))!;
      assert.deepEqual(shown.arguments, claimed);
      await setLink(empty, 'out_at', null);
      await assert.rejects(w.press('start', { ...args, ...claimed }), {
        message: 'booking.stockOutLocationEmpty',
      });
      await unmoved();
      await setLink(empty, 'out_at', out);

      // Cleared after the press read it, while the press waits for the unit.
      const column = pg.escapeIdentifier(
        u.storage.relations.find((r) => r.relationId === link('out_at'))!
          .relationColumn.physicalName,
      );
      const editor = await admin.connect();
      try {
        await editor.query('BEGIN');
        await editor.query(
          `UPDATE ${u.table('custom_equipment')} SET ${column}=NULL, revision=revision+1 WHERE record_id=$1 AND legal_entity_id=$2`,
          [empty, COMPANY],
        );
        const pressed = w.press('start', { ...args, ...claimed }).then(
          () => 'moved',
          (error: Error) => error.message,
        );
        for (let i = 0; ; i++) {
          const { rows } = await admin.query<{ waits: boolean }>(
            `SELECT EXISTS (SELECT FROM pg_stat_activity WHERE wait_event_type='Lock' AND datname=current_database()) AS waits`,
          );
          if (rows[0]!.waits) break;
          assert.ok(i < 400, 'the hand-over never waited for the unit');
          await new Promise((done) => setTimeout(done, 25));
        }
        await editor.query('COMMIT');
        assert.equal(await pressed, 'booking.stockOutLocationEmpty');
      } finally {
        editor.release();
      }
      await unmoved();

      // Filled in again, the same booking goes out with its stock.
      await setLink(empty, 'out_at', out);
      await w.handOver();
      assert.deepEqual(await u.sides(place), [2, 1]);
    } finally {
      await opened.close();
      await admin.end();
      await world.close();
    }
  });
});
