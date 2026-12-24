// postgres-suite: postgres-318 (estimate 150 s)
/**
 * DELIVER-UNIT-1: the real time on the page of the action. What a person typed
 * is what they confirm: a time that was not read back to them confirms nothing.
 * It can still be given once the booked hours are over, by the same rule as on
 * the booking's own button, and one that is too far back is refused before the
 * yes. Each time is compared in the hire and in its stock.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';

import {
  submitSurfaceRuntimeIntent,
  type SurfaceRuntimeSubmission,
} from '../../apps/web/src/surface-runtime.js';
import { COMPANY, NS, withAgentWorlds } from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import { manager } from '../helpers/booking-slot-ui-world.js';
import {
  completeOp,
  deliveredUnitRelease,
} from '../helpers/delivered-unit-fixture.js';
import { textOf } from '../helpers/step-posting-world.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

const HOUR = 3_600_000;
/** What “Use this time” sends beside the fields; Confirm sends them alone. */
const USE = { bookingWhenUse: 'yes' };
/** The fields of the form that holds a time, as a browser would send them. */
const fieldsOf = (html: string): Record<string, string> => {
  const form = /<form (?:(?!<\/form>).)*?name="bookingWhen".*?<\/form>/su.exec(
    html,
  )?.[0];
  assert.ok(form, 'no form asks for the time');
  return Object.fromEntries(
    Array.from(form.matchAll(/<input[^>]*>/gu), ([input]) => {
      const read = (name: string) =>
        new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(input)?.[1] ?? '';
      return [read('name'), read('value').replaceAll('&quot;', '"')];
    }),
  );
};

test('the time on the page of a delivery', async (t) => {
  await withAgentWorlds('delivered-unit-page', async (worlds) => {
    const world = await worlds.fresh('delivered-page', deliveredUnitRelease());
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    try {
      const u = await unitStockWorld(world, admin);
      const at = (hours: number) =>
        new Date(Date.now() + hours * HOUR).toISOString();
      const real = (
        await admin.query<{ sql: string }>(
          "SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql",
        )
      ).rows[0]!.sql;
      /** A stocked unit booked for hours around now, and its delivery. */
      const booked = async (from: number, until: number) => {
        const s = {
          from: await u.location('Yard'),
          out: await u.location('Out'),
        };
        const unit = await u.unitOf(s.from, s.out);
        await openingStock(world, u.item, s.from, '1', at(-60));
        const visit = (await world.create('custom_visit', { name: 'Hours' }))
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
        // FIXTURE: only the booking engine's clock is set back, while the hire
        // is held and confirmed: a hold cannot start in the past.
        await admin.query(
          `CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp()+interval '${String(from - 1)} hours' $$`,
        );
        let held: { bookingId: string; revision: number };
        try {
          held = await press('hold', {
            resourceId: unit,
            quantity: '1',
            interval: {
              kind: 'time',
              start: u.local(from),
              end: u.local(until),
            },
          });
          await press('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
          });
        } finally {
          await admin.query(real);
        }
        const { recordId } = await world.create(
          'custom_delivery',
          { name: 'Late' },
          { visit },
        );
        return { s, recordId, bookingId: held.bookingId };
      };
      const send = (recordId: string, fields: SurfaceRuntimeSubmission) => {
        const url = `/?surface=${encodeURIComponent(`${NS}:surface.custom_delivery_detail`)}&record=${recordId}&${encodeURIComponent(`${NS}:parameter.custom_delivery_get_legal_entity_scope`)}=${COMPANY}`;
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
      const open = async (recordId: string) =>
        send(recordId, {
          operationId: completeOp,
          recordId,
          expectedRevision: String(
            (await world.read('custom_delivery', recordId)).revision,
          ),
          idempotencyKey: randomUUID(),
        });
      const instants = async (bookingId: string) =>
        (
          await admin.query<{ hire: string; stock: string }>(
            `SELECT to_char(h.effective_at AT TIME ZONE c.time_zone,'YYYY-MM-DD"T"HH24:MI:SS') AS hire,
                    to_char(max(m.effective_at) AT TIME ZONE c.time_zone,'YYYY-MM-DD"T"HH24:MI:SS') AS stock
               FROM platform.booking_history h
               JOIN platform.inventory_document_grants g ON g.reviewed#>>'{custody,bookingId}'=h.booking_id::text
               JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(g.tenant_id,g.environment_id,g.company_id,g.transaction_id)
               CROSS JOIN platform.inventory_tenant_calendars c
              WHERE h.booking_id=$1 AND h.after_fact->>'state'='inUse' GROUP BY h.effective_at, c.time_zone`,
            [bookingId],
          )
        ).rows;
      const untouched = async (one: Awaited<ReturnType<typeof booked>>) => {
        assert.deepEqual(await u.sides(one.s), [1, 0], 'stock moved');
        assert.equal((await u.booked(one.bookingId)).state, 'confirmed');
        assert.deepEqual(await instants(one.bookingId), []);
      };

      await t.test(
        'typed and confirmed at once: nothing is done, the time is read back, and the next yes starts the hire then',
        async () => {
          const one = await booked(-20, 6);
          const page = await open(one.recordId);
          assert.match(page.html, /Confirm Complete/u);
          const left = u.local(-18);
          const typed = {
            ...fieldsOf(page.html),
            bookingWhen: left,
            bookingWhenNote: 'Pressed at the office',
          };
          const again = await send(one.recordId, typed);
          await untouched(one);
          const said = textOf(again.html);
          assert.match(
            said,
            /Nothing was confirmed yet: the time you entered/u,
          );
          assert.ok(said.includes(`at ${left.slice(11)} (`), said);
          const shown = fieldsOf(again.html);
          assert.equal(shown.bookingWhen, left, 'the typed time was dropped');
          assert.equal(shown.bookingWhenNote, 'Pressed at the office');
          const done = await send(one.recordId, shown);
          assert.equal(done.statusCode, 200, textOf(done.html));
          assert.deepEqual(
            await instants(one.bookingId),
            [{ hire: `${left}:00`, stock: `${left}:00` }],
            textOf(done.html),
          );
          assert.deepEqual(await u.sides(one.s), [0, 1]);
        },
      );

      await t.test(
        'a reviewed time that is changed or emptied before Confirm confirms nothing',
        async () => {
          const one = await booked(-20, 6);
          const page = await open(one.recordId);
          const read = await send(one.recordId, {
            ...fieldsOf(page.html),
            bookingWhen: u.local(-18),
            bookingWhenNote: 'Late',
            ...USE,
          });
          assert.match(textOf(read.html), /Handed over on /u);
          for (const change of [
            { bookingWhen: u.local(-17) },
            { bookingWhen: '', bookingWhenNote: '' },
            { bookingWhen: '' },
          ]) {
            const fields: Record<string, string> = {
              ...fieldsOf(read.html),
              ...change,
            };
            await send(one.recordId, fields);
            await untouched(one);
          }
        },
      );

      // The booking engine marks a booking nobody handed over once its hours
      // are over: in the same moment as the press, or by its own sweep before
      // the page was opened, or while the person reads it.
      const sweep = () => admin.query('SELECT platform.booking_sweep_due(64)');
      for (const swept of ['never', 'before', 'while it is read'] as const)
        await t.test(
          `the booked hours are over (marked by the engine: ${swept}): the page asks for the real time, and the hire starts then`,
          async () => {
            const one = await booked(-10, -1);
            if (swept === 'before') {
              await sweep();
              assert.equal((await u.booked(one.bookingId)).state, 'noShow');
            }
            const nothing = async () => {
              assert.deepEqual(await u.sides(one.s), [1, 0], 'stock moved');
              assert.deepEqual(await instants(one.bookingId), []);
            };
            const page = await open(one.recordId);
            const said = textOf(page.html);
            assert.match(said, /The booked hours on .+ ended at /u);
            assert.match(said, /enter the time it really left below/u);
            assert.doesNotMatch(page.html, /name="confirmationGrant"/u);
            await nothing();
            // A time after those hours is still no time it can have left.
            const after = await send(one.recordId, {
              ...fieldsOf(page.html),
              bookingWhen: u.local(-0.5),
              ...USE,
              bookingWhenNote: 'Late',
            });
            assert.match(textOf(after.html), /the time you entered is later/u);
            assert.doesNotMatch(after.html, /name="confirmationGrant"/u);
            const left = u.local(-9);
            const read = await send(one.recordId, {
              ...fieldsOf(after.html),
              bookingWhen: left,
              ...USE,
            });
            assert.match(textOf(read.html), /Handed over on /u);
            const fields = fieldsOf(read.html);
            if (swept === 'while it is read') await sweep();
            const done = await send(one.recordId, fields);
            assert.equal(done.statusCode, 200, textOf(done.html));
            assert.deepEqual(
              await instants(one.bookingId),
              [{ hire: `${left}:00`, stock: `${left}:00` }],
              textOf(done.html),
            );
            assert.deepEqual(await u.sides(one.s), [0, 1]);
            assert.equal((await u.booked(one.bookingId)).state, 'inUse');
          },
        );

      await t.test(
        'further back than the role takes, in the future, or without a note: refused before the yes',
        async () => {
          const one = await booked(-20, 6);
          const page = await open(one.recordId);
          assert.match(textOf(page.html), /A time up to 1 day back/u);
          for (const [when, note, words] of [
            [u.local(-72), 'Late', /too far back for this role/u],
            [u.local(2), 'Late', /too far back for this role, or in the/u],
            [u.local(-18), '', /note/u],
            ['', 'Only a note', /The note goes with an earlier time/u],
          ] as const) {
            const told = await send(one.recordId, {
              ...fieldsOf(page.html),
              bookingWhen: when,
              bookingWhenNote: note,
              ...USE,
            });
            assert.match(textOf(told.html), words);
            assert.doesNotMatch(
              told.html,
              /name="confirmationGrant"/u,
              `a yes was offered for “${when}”`,
            );
            assert.equal(fieldsOf(told.html).bookingWhen, when);
          }
          await untouched(one);
        },
      );
    } finally {
      await admin.end();
      await world.close();
    }
  });
});
