// postgres-suite: postgres-170 (estimate 398 s)
/**
 * BATCH-266: DELIVER-UNIT-1 beside PAUSE-RENT-1. A unit went out, was marked as
 * down later, and the driver enters a pick-up from before that. The booking
 * refuses it; the page of the job says that the down time stands in the way,
 * and not that the unit went out after that time, which is false.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';

import {
  submitSurfaceRuntimeIntent,
  type SurfaceRuntimeSubmission,
} from '../../apps/web/src/surface-runtime.js';
import { slotPauseMember } from '../../packages/customization/src/booking-slot-pause.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, NS, withAgentWorlds } from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import { manager } from '../helpers/booking-slot-ui-world.js';
import {
  pickupCompleteOp,
  withJobs,
} from '../helpers/delivered-unit-fixture.js';
import { jobsWorld } from '../helpers/delivered-unit-world.js';
import { textOf } from '../helpers/step-posting-world.js';
import {
  unitStockDefinition,
  unitStockRelease,
} from '../helpers/unit-stock-fixture.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

/** The delivery and pick-up jobs, on a role that also records down time. */
const release = () =>
  unitStockRelease(
    withJobs(
      unitStockDefinition(true, true, true, [
        slotPauseMember(`${NS}:slot.custom_visit_rental`, true),
      ] as CustomizationPatch[]),
      true,
    ),
  );
const HOUR = 3_600_000;
const fieldsOf = (html: string): Record<string, string> => {
  const form = /<form (?:(?!<\/form>).)*?name="bookingWhen".*?<\/form>/su.exec(
    html,
  )?.[0];
  assert.ok(form, `no form asks for the time: ${textOf(html)}`);
  return Object.fromEntries(
    Array.from(form.matchAll(/<input[^>]*>/gu), ([input]) => {
      const read = (name: string) =>
        new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(input)?.[1] ?? '';
      return [read('name'), read('value').replaceAll('&quot;', '"')];
    }),
  );
};

test('a pick-up entered before the unit was marked as down says so, and does nothing', async () => {
  await withAgentWorlds('collected-while-down', async (worlds) => {
    const world = await worlds.fresh('collected-down', release());
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    try {
      const u = await unitStockWorld(world, admin);
      const j = jobsWorld(world, admin);
      const at = (hours: number) =>
        new Date(Date.now() + hours * HOUR).toISOString();
      const from = await u.location('Yard');
      const out = await u.location('Out');
      const unit = await u.unitOf(from, out);
      await openingStock(world, u.item, from, '1', at(-60));
      const visit = (await world.create('custom_visit', { name: 'Down' }))
        .recordId;
      const press = async (verb: string, args: Record<string, unknown>) =>
        (
          await world.invoke(`custom_visit_rental_${verb}`, {
            recordId: visit,
            expectedRevision: (await world.read('custom_visit', visit))
              .revision,
            arguments: args as never,
          })
        ).capabilityResult as unknown as {
          bookingId: string;
          revision: number;
        };
      const real = (
        await admin.query<{ sql: string }>(
          "SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql",
        )
      ).rows[0]!.sql;
      // FIXTURE: only the booking engine's clock is set back, while the hire is
      // held and confirmed: a hold cannot start in the past.
      await admin.query(
        `CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp()-interval '13 hours' $$`,
      );
      let held: { bookingId: string; revision: number };
      try {
        held = await press('hold', {
          resourceId: unit,
          quantity: '1',
          interval: { kind: 'time', start: u.local(-12), end: u.local(24) },
        });
        held = await press('confirm', {
          bookingId: held.bookingId,
          bookingRevision: held.revision,
        });
      } finally {
        await admin.query(real);
      }
      const delivery = await j.job('delivery', visit);
      await delivery.confirm(
        await delivery.review({ at: at(-10), reason: 'Pressed at the office' }),
      );
      const booking = await u.booked(held.bookingId);
      await press('down', {
        bookingId: held.bookingId,
        bookingRevision: booking.revision,
        pauseReason: 'serviceInterrupted',
        effectiveAt: at(-3),
        reason: 'The pump stopped',
      });

      const pickup = await j.job('pickup', visit);
      const send = (fields: SurfaceRuntimeSubmission) => {
        const url = `/?surface=${encodeURIComponent(`${NS}:surface.custom_pickup_detail`)}&record=${pickup.recordId}&${encodeURIComponent(`${NS}:parameter.custom_pickup_get_legal_entity_scope`)}=${COMPANY}`;
        const { queryGateway, operationGateway, operationMediation } =
          world.runtime;
        return world.runtime.entry.run(manager, (view) =>
          submitSurfaceRuntimeIntent(view, url, fields, {
            queryGateway,
            operationGateway,
            operationMediation,
          }),
        );
      };
      const page = await send({
        operationId: pickupCompleteOp,
        recordId: pickup.recordId,
        expectedRevision: String(await pickup.revision()),
        idempotencyKey: randomUUID(),
      });
      const before = await j.written();
      const typed = await send({
        ...fieldsOf(page.html),
        bookingWhen: u.local(-6),
        bookingWhenNote: 'Collected earlier',
        bookingWhenUse: 'yes',
      });
      const answer = /recorded as down/u.test(textOf(typed.html))
        ? typed
        : await send(fieldsOf(typed.html));
      const said = textOf(answer.html);
      assert.match(
        said,
        /It is recorded as down since [^,]+, so it cannot have come back before that\. Correct the down time first, or enter a later time\. Nothing was changed\./u,
      );
      assert.doesNotMatch(said, /went out after that time/u);
      assert.deepEqual(await j.written(), before, 'something was written');
      assert.deepEqual([await u.onHand(from), await u.onHand(out)], [0, 1]);

      // From after it, the same press takes the unit back.
      await pickup.confirm(
        await pickup.review({ at: at(-1), reason: 'Collected' }),
      );
      assert.deepEqual([await u.onHand(from), await u.onHand(out)], [1, 0]);
    } finally {
      await admin.end();
    }
  });
});
