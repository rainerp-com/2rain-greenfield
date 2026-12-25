// postgres-suite: postgres-247 (estimate 337 s)
/**
 * BOOKING-SLOT-UI slice 1 (docs/design-notes/BOOKING-SLOT-UI.md §3.1, §3.5,
 * §3.7, §4 P): booking from the record page through the generic Task, on the
 * Visit -> Equipment role built by the Customize members. A busy record keeps
 * its buttons (C9), a refused Hold returns to the entry step (T6), and an
 * owner's placed button shows while no booking is live (C5).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';

import {
  compositionValueResolver,
  loadSurfaceComposition,
} from '../../apps/web/src/surface-composition.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  customizationTargets,
} from '../../packages/customization/src/index.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { availablePopups } from '../../packages/runtime/src/popup-actions.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { bookingRuleBase, holdId } from '../helpers/booking-rule-fixture.js';

import { COMPANY, NS } from '../agent/agent-world.js';
import {
  PAGE,
  SCOPE,
  WHEN,
  WHICH,
  day,
  run,
  hold,
  liveRead,
  pastBookings,
  preparedId,
  task,
  taskDriver,
  verb,
  visitWorld,
} from '../helpers/booking-slot-ui-world.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

test('a record with more than 512 past bookings, and one with more than 4,096 history rows, still offers Cancel (and Confirm of a live hold)', async () => {
  const { world, unit } = await visitWorld('booking-busy-record');
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  try {
    const u7 = await unit('U-7');
    const u9 = await unit('U-9');
    const window = {
      from: '0001-01-01T00:00:00Z',
      until: '9999-12-30T00:00:00Z',
    };
    const busy = async (name: string, resource: string, past: number) => {
      const visit = await world.create('custom_visit', { name });
      const first = await hold(world, visit, resource, '06:00', '07:00');
      await verb(world, 'cancel', visit.recordId, first.bookingId, 1);
      await pastBookings(admin, first.bookingId, past);
      // Full mode refuses this record whatever its window.
      await assert.rejects(liveRead(world, visit.recordId, window), {
        message: 'booking.usageLimit',
      });
      return visit;
    };
    const many = await busy('Order 600', u7.recordId, 600);
    const long = await busy('Order 4100', u9.recordId, 4100);
    // Order 600 holds U-7; Order 4100 holds and confirms U-9.
    await hold(
      world,
      await world.read('custom_visit', many.recordId),
      u7.recordId,
      '09:00',
      '12:00',
    );
    const held = await hold(
      world,
      await world.read('custom_visit', long.recordId),
      u9.recordId,
      '09:00',
      '12:00',
    );
    await verb(world, 'confirm', long.recordId, held.bookingId, 1);
    const manyPage = await taskDriver(world, many.recordId).page();
    assert.match(
      manyPage,
      /Confirm Equipment/u,
      'a record with more than 512 past bookings lost Confirm',
    );
    assert.match(manyPage, /Cancel Equipment/u);
    assert.doesNotMatch(manyPage, /Hold Equipment/u);
    const longDriver = taskDriver(world, long.recordId);
    const longPage = await longDriver.page();
    assert.match(
      longPage,
      /Cancel Equipment/u,
      'a record with more than 4,096 history rows lost Cancel',
    );
    assert.doesNotMatch(longPage, /Confirm Equipment|Hold Equipment/u);
    // And the Cancel runs, with its booking id from the live answer.
    await longDriver.post({ compositionAction: task('cancel') });
    const review = await longDriver.post({
      compositionAction: task('cancel'),
      taskStage: 'prepare',
    });
    assert.match(review, /U-9/u);
    const done = await longDriver.post({
      compositionAction: task('cancel'),
      taskStage: 'confirm',
      preparedId: preparedId(review),
    });
    assert.match(done, /Cancel Equipment: done/u);
  } finally {
    await admin.end();
    await world.close();
  }
});

test('staff hold, confirm and cancel through the record Tasks; an overlapping hold returns to the entry step', async () => {
  const { world, unit } = await visitWorld('booking-task-walkthrough');
  try {
    const u7 = await unit('U-7');
    const first = await world.create('custom_visit', { name: 'Order A' });
    const second = await world.create('custom_visit', { name: 'Order B' });
    const a = taskDriver(world, first.recordId);
    const before = await a.page();
    assert.match(before, /Hold Equipment/u);
    assert.doesNotMatch(before, /Confirm Equipment|Cancel Equipment/u);
    const entry = await a.post({ compositionAction: task('hold') });
    assert.match(entry, /Times are in [A-Za-z_/]+, the business calendar\./u);
    const holdFields = (start: string, end: string) => ({
      compositionAction: task('hold'),
      [`${WHEN}:start`]: `${day}T${start}`,
      [`${WHEN}:end`]: `${day}T${end}`,
      [WHICH]: u7.recordId,
    });
    const review = await a.post({
      ...holdFields('09:00', '12:00'),
      taskStage: 'prepare',
    });
    assert.match(review, /U-7/u);
    const held = await a.post({
      compositionAction: task('hold'),
      taskStage: 'confirm',
      preparedId: preparedId(review),
    });
    assert.match(held, /Hold Equipment: done/u);
    const after = await taskDriver(world, first.recordId).page();
    assert.match(after, /Confirm Equipment/u);
    assert.match(after, /Cancel Equipment/u);
    assert.doesNotMatch(after, /Hold Equipment/u);

    // Order B: the same unit for overlapping hours.
    const b = taskDriver(world, second.recordId);
    await b.post({ compositionAction: task('hold') });
    const reviewB = await b.post({
      ...holdFields('11:00', '13:00'),
      taskStage: 'prepare',
    });
    const refused = await b.post({
      compositionAction: task('hold'),
      taskStage: 'confirm',
      preparedId: preparedId(reviewB),
    });
    assert.match(
      refused,
      /U-7 was taken for part of these hours while you were choosing\./u,
    );
    // Back at "1 · Enter details", the hours kept.
    assert.match(refused, new RegExp(`value="${day}T11:00"`, 'u'));
    assert.doesNotMatch(refused, /Retry same request/u);

    // Confirm, then Cancel, on Order A.
    a.reset();
    await a.post({ compositionAction: task('confirm') });
    const confirmReview = await a.post({
      compositionAction: task('confirm'),
      taskStage: 'prepare',
    });
    assert.match(confirmReview, /U-7/u);
    const confirmed = await a.post({
      compositionAction: task('confirm'),
      taskStage: 'confirm',
      preparedId: preparedId(confirmReview),
    });
    assert.match(confirmed, /Confirm Equipment: done/u);
    a.reset();
    await a.post({ compositionAction: task('cancel') });
    const cancelReview = await a.post({
      compositionAction: task('cancel'),
      taskStage: 'prepare',
      [`${NS}:input.custom_visit_equipment_cancel_reason`]:
        'Customer called off',
    });
    const cancelled = await a.post({
      compositionAction: task('cancel'),
      taskStage: 'confirm',
      preparedId: preparedId(cancelReview),
    });
    assert.match(cancelled, /Cancel Equipment: done/u);
    assert.match(
      await taskDriver(world, first.recordId).page(),
      /Hold Equipment/u,
    );
  } finally {
    await world.close();
  }
});

/** The rental release with the owner's "Reserve excavator" button placed on Hold. */
function placedButtonRelease() {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const authored = bookingRuleBase(base);
  const options =
    customizationTargets(normalizeApplicationPackage(authored) as never)
      .popupActions ?? [];
  const option = options.find(
    (o) =>
      o.target.kind === 'operation' &&
      o.target.operationId === holdId &&
      o.label === 'Hold Equipment',
  );
  assert.ok(
    option,
    `Customize offers Hold Equipment as a button: ${JSON.stringify(options.map((o) => o.label))}`,
  );
  const button = popupCommand([option], {
    option: popupOptionId(option),
    label: 'Reserve excavator',
    inputs: [
      { binding: WHEN, source: 'entry' },
      { binding: WHICH, source: 'entry' },
    ],
  });
  const placed = applyCustomizationPatches(authored, [button as never]);
  assert.equal(placed.status, 'applied', JSON.stringify(placed).slice(0, 800));
  const d = (placed as { authored: Record<string, unknown> }).authored;
  d.package = base.package;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    d,
    customPermissionBindings(d),
  );
}

test('placed Reserve excavator popup is available when no booking is live', async () => {
  const { world, unit } = await visitWorld(
    'booking-placed-button',
    placedButtonRelease(),
  );
  try {
    const u7 = await unit('U-7');
    const visit = await world.create('custom_visit', { name: 'Order P' });
    const offered = (recordId: string) =>
      run(world, async (view) => {
        const surface = readCompiledSurfaceManifest(view).surfaces.find(
          (s) => s.surfaceId === PAGE,
        )!;
        const record = await world.read('custom_visit', recordId);
        const gateways = {
          queryGateway: world.runtime.queryGateway,
          operationGateway: world.runtime.operationGateway,
          operationMediation: world.runtime.operationMediation,
        };
        const data = await loadSurfaceComposition(
          view,
          surface,
          record,
          `/?surface=${PAGE}&record=${recordId}`,
          COMPANY,
          gateways,
        );
        const popups = await availablePopups(
          view,
          surface.popupActions ?? [],
          record,
          COMPANY,
          world.runtime.operationGateway,
          compositionValueResolver(data),
        );
        return popups.map((p) => p.revision.label.text);
      });
    assert.deepEqual(
      await offered(visit.recordId),
      ['Reserve excavator'],
      "the owner's placed booking button is not shown",
    );
    // The same through the page the web serves (surface-runtime's call site),
    // not only through the resolver this test hands to availablePopups.
    const served = (recordId: string) =>
      run(world, (view) =>
        renderSurfaceRuntimeWithData(
          view,
          `/?surface=${encodeURIComponent(PAGE)}&record=${recordId}&${encodeURIComponent(SCOPE)}=${COMPANY}`,
          {
            queryGateway: world.runtime.queryGateway,
            operationGateway: world.runtime.operationGateway,
            operationMediation: world.runtime.operationMediation,
          },
        ),
      ).then((page) => page.html);
    assert.match(
      await served(visit.recordId),
      />Reserve excavator</u,
      "the served page does not show the owner's placed booking button",
    );
    // Once the role holds a unit, Hold's condition no longer holds.
    await hold(world, visit, u7.recordId, '09:00', '12:00');
    assert.deepEqual(await offered(visit.recordId), []);
    assert.doesNotMatch(
      await served(visit.recordId),
      />Reserve excavator</u,
      'the served page offers the placed button with a booking live',
    );
  } finally {
    await world.close();
  }
});

test('a person who cannot read the unit gets a refusal at Confirm and no confirm button', async () => {
  const { world, unit } = await visitWorld('booking-review-unit-unreadable');
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  try {
    const u7 = await unit('U-7');
    const visit = await world.create('custom_visit', { name: 'Order U' });
    await hold(world, visit, u7.recordId, '09:00', '12:00');
    // The person keeps the bookings read and the Confirm permission, and loses
    // the read of the Equipment record itself.
    const revoked = await admin.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp()
       WHERE tenant_id=$1 AND permission_id=$2 AND revoked_at IS NULL`,
      [
        world.runtime.identity.tenantId,
        `${NS}:permission.custom_equipment_read`,
      ],
    );
    assert.ok(
      (revoked.rowCount ?? 0) > 0,
      'no role held the unit read to revoke',
    );
    const page = taskDriver(world, visit.recordId);
    await page.post({ compositionAction: task('confirm') });
    const review = await page.post({
      compositionAction: task('confirm'),
      taskStage: 'prepare',
    });
    assert.match(
      review,
      /data-booking-refusal/u,
      'a booking was offered for confirmation without its unit',
    );
    assert.match(review, /cannot see which/u);
    assert.doesNotMatch(
      review,
      /name="preparedId"|name="taskStage" value="confirm"/u,
      'the refused review still offers a confirm button',
    );
  } finally {
    await admin.end();
    await world.close();
  }
});
