// postgres-suite: postgres-914 (estimate 420 s)
/**
 * UPGRADE-REPAIR-1, slice 2: a version of ours that leaves the role or the set
 * of a booking out waits until nothing is out any more and nothing is still to
 * come: a single booking, one that is handed over, and one of a set, which
 * counts once. Then it goes live.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg from 'pg';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingSetIds,
  draftBookingSlot,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  bookingRuleChain,
  equipmentId,
  visitId,
} from '../helpers/booking-rule-fixture.js';
import { applied, setFixture } from '../helpers/booking-set-fixture.js';
import { setDay, withSetDispatch } from '../helpers/booking-set-dispatch.js';
import { interval, visitWorld } from '../helpers/booking-slot-ui-world.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { DELIVERY } from '../helpers/resource-rows-fixture.js';

type Row = Record<string, unknown>;
type Service = Awaited<ReturnType<typeof openCustomizeService>>['service'];

/** A version of ours after `previous`, of what a chain makes of it. */
const shipped = (previous: unknown, design: Row, base: Row) => {
  const authored: Row = { ...design, package: base.package };
  return nextPlatformRelease(
    previous,
    authored,
    customPermissionBindings(authored),
  );
};
/** A change of the company, so that a new version of ours is an upgrade. */
async function changed(service: Service, entity: string) {
  const draft = await service.draft(
    {
      kind: 'addField',
      entity,
      screens: 'record',
      field: { type: 'text', label: 'Shelf note' },
    },
    'visualBuilder',
  );
  assert.ok(draft.status === 'drafted', JSON.stringify(draft).slice(0, 900));
  await service.approve(draft.patchId);
  await service.activate(draft.patchId);
}
/** A server of ours with a newer version starts: what it prepared, and where a
 * person reads and approves it. */
async function starts(options: {
  readonly databaseUrl: string;
  readonly tenantSlug: string;
  readonly compiledApplication: unknown;
}) {
  const at = options as Parameters<typeof openCustomizeService>[0];
  const booted = await openComposedApplicationRuntime(at);
  const drafted = booted.customizationUpgrade;
  await booted.close();
  assert.ok(drafted?.status === 'drafted', JSON.stringify(drafted));
  return { ...(await openCustomizeService(at)), upgradeId: drafted.upgradeId };
}
const refusal = (message: string) => ({ code: 'CUSTOMIZE_UNDER_WAY', message });
const LATER = 'or keep this and change it to fit.';

test('a role that somebody has a thing of, or has booked, does not go; when all is back it does', async () => {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const chain = bookingRuleChain(base);
  const without = applied(chain, base);
  const slot = draftBookingSlot(
    bookableResourceTargets(without as never),
    bookingOwnerTargets(without as never),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: visitId,
        resourceEntityId: equipmentId,
        role: 'rental',
        roleLabel: 'Rental unit',
        fulfilment: 'tracked',
        maxBackdateDays: 1,
      },
    },
    [chain.at(-2)],
  );
  const result = applyCustomizationPatches(base, [
    ...chain,
    slot,
  ] as CustomizationPatch[]);
  assert.ok(result.status === 'applied');
  const now = shipped(
    readCompiledRelease('apps/web/release/app.compiled'),
    result.authored,
    base,
  );
  const next = shipped(now, without, base);
  const { world, unit } = await visitWorld('under-way-bookings', now);
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  const where = {
    databaseUrl: world.databaseUrl,
    tenantSlug: world.tenantSlug,
  };
  const own = await openCustomizeService({
    ...where,
    compiledApplication: now,
  });
  let newer: Awaited<ReturnType<typeof starts>> | undefined;
  try {
    await changed(own.service, equipmentId);
    const { upgradeId, service } = (newer = await starts({
      ...where,
      compiledApplication: next,
    }));
    const approve = () => service.approve(upgradeId);

    const order = async (name: string, unitName: string) => {
      const { recordId } = await world.create('custom_visit', { name });
      const resourceId = (await unit(unitName)).recordId;
      const act = async (verb: string, args: Row) =>
        (
          await world.invoke(`custom_visit_rental_${verb}`, {
            recordId,
            expectedRevision: (await world.read('custom_visit', recordId))
              .revision,
            arguments: args as never,
          })
        ).capabilityResult as { bookingId: string; revision: number };
      const held = await act('hold', {
        resourceId,
        quantity: '1',
        interval: interval('09:00', '17:00'),
      });
      const of = (one: { revision: number }) => ({
        bookingId: held.bookingId,
        bookingRevision: one.revision,
      });
      return { act, held, of };
    };
    const first = await order('Order A', 'U-7');
    const confirmed = await first.act('confirm', first.of(first.held));
    const second = await order('Order B', 'U-8');
    await assert.rejects(
      approve(),
      refusal(
        `2 bookings of “Rental unit” are still to come, and could not be called off any more. Cancel them first, on the record that holds them, ${LATER}`,
      ),
    );

    // An hour into the booked time: the first is handed over, and the time of
    // the second, which nobody confirmed, is over.
    const { rows } = await admin.query<{ at: Date }>(
      `SELECT lower(agreed_interval)+interval '1 hour' AS at FROM platform.booking_commitments WHERE booking_id=$1`,
      [first.held.bookingId],
    );
    await admin.query(
      `CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)`,
    );
    await admin.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
      rows[0]!.at,
    ]);
    await admin.query(
      'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
    );
    assert.ok(second.held.bookingId);
    const out = await first.act('start', {
      ...first.of(confirmed),
      effectiveAt: rows[0]!.at.toISOString(),
      reason: null,
    });
    await assert.rejects(
      approve(),
      refusal(
        '1 booking of “Rental unit” is out, and could not be taken back any more. Take it back first, on the record that holds it.',
      ),
      'a thing that is out was left without its Return',
    );
    await first.act('return', { ...first.of(out), reason: null });
    await approve();
    assert.equal((await service.activate(upgradeId)).status, 'activated');
  } finally {
    await newer?.close();
    await own.close();
    await admin.end();
    await world.close();
  }
});

test('a booking made as a set counts once, and its set does not go before it is called off', async () => {
  const f = setFixture();
  const viewed = [...f.chain, f.calendar];
  const ids = bookingSetIds(DELIVERY, 'crew');
  await withSetDispatch(
    [...viewed, f.crew],
    [
      ['custom_truck', 'T-12'],
      ['custom_technician', 'Bea'],
    ],
    ['D-32'],
    async (d) => {
      await changed(d.service, DELIVERY);
      // A server only starts on the calendar that it would set up itself.
      await seedBusinessCalendar(d.admin, {
        tenantId: null,
        timeZone: COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
      });
      const { upgradeId, service, close } = await starts({
        databaseUrl: d.world.databaseUrl,
        tenantSlug: 'booking-serving',
        compiledApplication: shipped(
          d.envelope,
          applied(viewed, f.base),
          f.base,
        ),
      });
      try {
        const held = await d.approve('D-32', {
          bookingSet: ids.operationIds.hold,
          day: setDay,
          resource0: d.units['T-12']!,
          resource1: d.units['Bea']!,
          start0: `${setDay}T08:00`,
          end0: `${setDay}T11:00`,
          start1: `${setDay}T08:00`,
          end1: `${setDay}T11:00`,
        });
        assert.equal(held.status, 200, held.html.slice(-1_600));
        const [groupId] = [...(await d.groups('D-32'))][0]!;
        const act = async (verb: 'confirm' | 'cancel') => {
          const done = await d.approve('D-32', {
            bookingSet: ids.operationIds[verb],
            groupId,
            day: setDay,
          });
          assert.equal(done.status, 200, done.html.slice(-1_600));
        };
        await act('confirm');
        await assert.rejects(
          service.approve(upgradeId),
          refusal(
            `1 booking of “Delivery crew” is still to come, and could not be called off any more. Cancel it first, on the record that holds it, ${LATER}`,
          ),
          'a booking made as a set was left without its Cancel',
        );
        await act('cancel');
        await service.approve(upgradeId);
        assert.equal((await service.activate(upgradeId)).status, 'activated');
      } finally {
        await close();
      }
    },
  );
});
