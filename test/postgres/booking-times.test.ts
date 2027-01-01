// postgres-suite: postgres-201 (estimate 138 s)
/**
 * BOOKING-TIMES-1: a person says WHEN a hand-over or a return happened, on the
 * record page's own Task, driven here exactly as its form posts. What the
 * confirmation reads, what the booking keeps and what the stock movement keeps
 * are one instant; every refusal of a time is a sentence beside the field, and
 * nothing moves.
 *
 * The booking engine's clock is the database function booking_now(), so a
 * booking can be held yesterday. Stock keeps the real clock.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { chromium } from '@playwright/test';
import pg from 'pg';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { resolveTypedEntry } from '../../packages/canonical-model/src/date-time-field.js';
import {
  applyCustomizationPatches,
  customizationTargets,
} from '../../packages/customization/src/index.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import {
  PAGE,
  preparedId,
  SCOPE,
  taskDriver,
  visitWorld,
  type World,
} from '../helpers/booking-slot-ui-world.js';
import { NO_CALENDAR } from '../../packages/canonical-model/src/calendar-words.js';
import { saidOf } from '../helpers/page-says.js';
import { withoutCalendar } from '../helpers/without-calendar.js';
import {
  unitStockDefinition,
  unitStockRelease,
} from '../helpers/unit-stock-fixture.js';
import {
  unitStockWorld,
  type UnitStockWorld,
} from '../helpers/unit-stock-world.js';

let world!: World;
let admin!: pg.Pool;
let u!: UnitStockWorld;
let zone!: string;
const release = unitStockRelease();
/** Runs one test in its own world (closed whatever happens). */
const inWorld =
  (name: string, run: () => Promise<void>, of: unknown = release) =>
  async () => {
    ({ world } = await visitWorld(name, of));
    admin = new pg.Pool({ connectionString: world.databaseUrl });
    try {
      u = await unitStockWorld(world, admin);
      zone = (
        await admin.query<{ time_zone: string }>(
          'SELECT time_zone FROM platform.inventory_tenant_calendars',
        )
      ).rows[0]!.time_zone;
      await admin.query(
        'CREATE TABLE public.booking_test_clock(instant timestamptz)',
      );
      await admin.query('INSERT INTO public.booking_test_clock VALUES (NULL)');
      await admin.query(
        'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT coalesce(instant,clock_timestamp()) FROM public.booking_test_clock $$',
      );
      await run();
    } finally {
      await admin.end();
      await world.close();
    }
  };

/** The booking engine's clock; null is the real one. */
const clock = (at: string | null) =>
  admin.query('UPDATE public.booking_test_clock SET instant=$1', [at]);
/** The calendar day `back` days before today, in the business zone. */
const dayBefore = (back: number) => {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    dateStyle: 'short',
  }).format(new Date());
  return new Date(Date.parse(today + 'T00:00:00Z') - back * 86_400_000)
    .toISOString()
    .slice(0, 10);
};
const instantOf = (civil: string) => {
  const read = resolveTypedEntry(civil, zone);
  assert.ok(read.status === 'resolved', civil);
  return read.instant;
};
const YESTERDAY = () => dayBefore(1);

/** A unit in stock since three days ago, booked and confirmed for all of
 * yesterday from 09:00 and today; nothing is handed over yet. */
async function booked(stockSince = instantOf(dayBefore(3) + 'T08:00')) {
  const [from, out] = [await u.location('Yard'), await u.location('Out')];
  const unit = await u.unitOf(from, out);
  await openingStock(world, u.item, from, '1', stockSince);
  await clock(instantOf(YESTERDAY() + 'T08:00'));
  const visit = (await world.create('custom_visit', { name: 'Visit' }))
    .recordId;
  const invoke = async (verb: string, args: Record<string, unknown>) =>
    (
      await world.invoke('custom_visit_rental_' + verb, {
        recordId: visit,
        expectedRevision: (await world.read('custom_visit', visit)).revision,
        arguments: args as never,
      })
    ).capabilityResult as { bookingId: string; revision: number };
  const held = await invoke('hold', {
    resourceId: unit,
    quantity: '1',
    interval: {
      kind: 'time',
      start: YESTERDAY() + 'T09:00',
      end: dayBefore(-2) + 'T09:00',
    },
  });
  await invoke('confirm', {
    bookingId: held.bookingId,
    bookingRevision: held.revision,
  });
  await clock(null);
  const page = taskDriver(world, visit);
  const act = (verb: 'start' | 'return') => {
    page.reset();
    const action = `${NS}:action.custom_visit_rental_${verb}`;
    const note = `${NS}:input.custom_visit_rental_${verb}_reason`;
    return {
      open: () => page.post({ compositionAction: action }),
      review: (when: string, why = 'Written down later') =>
        page.post({
          compositionAction: action,
          taskStage: 'prepare',
          bookingWhen: when,
          [note]: why,
        }),
      confirm: (reviewed: string) =>
        page.post({
          compositionAction: action,
          taskStage: 'confirm',
          preparedId: preparedId(reviewed),
        }),
    };
  };
  return {
    from,
    out,
    visit,
    act,
    bookingId: held.bookingId,
    state: async () => (await u.booked(held.bookingId)).state,
    sides: async () => [await u.onHand(from), await u.onHand(out)],
  };
}
/** What the booking and its stock movements keep, by phase. */
const kept = async (bookingId: string) =>
  (
    await admin.query<{ phase: string; booking: Date; stock: Date; n: number }>(
      `SELECT g.reviewed#>>'{custody,phase}' AS phase, h.effective_at AS booking, m.effective_at AS stock, count(*)::int AS n
         FROM platform.inventory_document_grants g JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
         JOIN platform.booking_history h ON h.booking_id=$1::text::uuid
          AND h.after_fact->>'state'=CASE g.reviewed#>>'{custody,phase}' WHEN 'out' THEN 'inUse' ELSE 'returned' END
        WHERE g.reviewed#>>'{custody,bookingId}'=$1::text GROUP BY 1,2,3 ORDER BY 1 DESC`,
      [bookingId],
    )
  ).rows.map((r) => [
    r.phase,
    r.booking.toISOString(),
    r.stock.toISOString(),
    r.n,
  ]);
/** The sentence beside the time field, or null. */
const beside = (html: string) =>
  /id="bookingWhen-error">([^<]*)</u.exec(html)?.[1] ?? null;
const words = (html: string) =>
  /data-task-when>([^<]*)</u.exec(html)?.[1] ?? null;
const longDay = (day: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
    .format(new Date(day + 'T00:00:00Z'))
    .replace(',', '');

test(
  'a hand-over and a return stated for yesterday: the confirmation, the booking, the stock and the time in use say one thing',
  inWorld('booking-times-1', async () => {
    const b = await booked();
    const start = b.act('start');
    const opened = await start.open();
    assert.match(
      opened,
      /When it was handed over<input type="datetime-local"/u,
    );
    assert.ok(opened.includes(`Times are in ${zone}`), 'the zone is not named');
    // A past time needs its note, said beside the note before anything is sent.
    const bare = await start.review(YESTERDAY() + 'T12:00', '');
    assert.equal(preparedId(bare), '');
    assert.match(bare, /Recording this late needs a note saying why\./u);
    const reviewed = await start.review(YESTERDAY() + 'T12:00');
    assert.equal(
      words(reviewed),
      `Handed over on ${longDay(YESTERDAY())} at 12:00 (${zone}).`,
      'the confirmation reads another time than the one typed',
    );
    assert.deepEqual(await b.sides(), [1, 0], 'the review moved stock');
    assert.match(await start.confirm(reviewed), /data-task-result/u);
    const noon = instantOf(YESTERDAY() + 'T12:00');
    assert.deepEqual(
      await kept(b.bookingId),
      [['out', noon, noon, 2]],
      'the booking or its stock is at another instant than the one confirmed',
    );
    assert.deepEqual(await b.sides(), [0, 1]);

    const back = b.act('return');
    assert.match(await back.open(), /When it came back<input/u);
    const home = await back.review(YESTERDAY() + 'T15:30');
    assert.equal(
      words(home),
      `Came back on ${longDay(YESTERDAY())} at 15:30 (${zone}).`,
    );
    assert.match(await back.confirm(home), /data-task-result/u);
    const later = instantOf(YESTERDAY() + 'T15:30');
    assert.deepEqual(await kept(b.bookingId), [
      ['out', noon, noon, 2],
      ['back', later, later, 2],
    ]);
    assert.deepEqual(await b.sides(), [1, 0]);
    // The time in use, which billing by possession reads.
    const legs = await admin.query<{ from: Date; until: Date }>(
      `SELECT DISTINCT ON (evidence_id) effective_start AS from, effective_end AS until FROM platform.booking_use_revisions
      WHERE booking_id=$1 AND evidence_kind='use' ORDER BY evidence_id, revision DESC`,
      [b.bookingId],
    );
    assert.deepEqual(
      legs.rows.map((r) => [r.from.toISOString(), r.until.toISOString()]),
      [[noon, later]],
    );
  }),
);

test(
  'with no time stated the confirmation says so, and the move is recorded as it is confirmed',
  inWorld('booking-times-2', async () => {
    const b = await booked();
    const start = b.act('start');
    await start.open();
    const reviewed = await start.review('', '');
    assert.equal(
      words(reviewed),
      'Handed over at the moment this is confirmed.',
    );
    const before = Date.now();
    assert.match(await start.confirm(reviewed), /data-task-result/u);
    const [[, booking, stock] = []] = await kept(b.bookingId);
    assert.equal(Math.abs(Date.parse(String(booking)) - before) < 60_000, true);
    assert.ok(String(booking).startsWith(String(stock).slice(0, 19)));
  }),
);

test(
  'WORDS-PLAIN: hours are booked nowhere without a time zone, and the page says that',
  inWorld('booking-times-zone', async () => {
    const [from, out] = [await u.location('Yard'), await u.location('Out')];
    const unit = await u.unitOf(from, out);
    await openingStock(world, u.item, from, '1');
    const visit = (await world.create('custom_visit', { name: 'Visit' }))
      .recordId;
    const hold = async () =>
      world.invoke('custom_visit_rental_hold', {
        recordId: visit,
        expectedRevision: (await world.read('custom_visit', visit)).revision,
        arguments: {
          resourceId: unit,
          quantity: '1',
          interval: {
            kind: 'time',
            start: dayBefore(-2) + 'T09:00',
            end: dayBefore(-3) + 'T09:00',
          },
        } as never,
      });
    assert.equal(
      await withoutCalendar(admin, () => saidOf(hold())),
      NO_CALENDAR,
    );
    assert.equal((await hold()).outcome, 'succeeded');
  }),
);

test(
  'every refusal of a stated time is a sentence beside the field, keeps what was typed and moves nothing',
  inWorld('booking-times-3', async () => {
    const b = await booked();
    const start = b.act('start');
    await start.open();
    const refused = async (
      of: ReturnType<typeof b.act>,
      when: string,
      sentence: RegExp,
    ) => {
      const before = [await b.state(), await b.sides()];
      const html = await of.confirm(await of.review(when));
      assert.match(
        beside(html) ?? html,
        sentence,
        `was not refused beside the field: ${sentence.source}`,
      );
      assert.ok(html.includes(`value="${when}"`), 'the typed time was lost');
      assert.ok(html.includes('Written down later'), 'the note was lost');
      assert.deepEqual(
        [await b.state(), await b.sides()],
        before,
        'a refused time moved something',
      );
    };
    const bound = /too far back for this role, or in the future/u;
    // Later today or tomorrow, whichever engine is asked first.
    await refused(start, u.local(1).slice(0, 16), bound);
    await refused(start, dayBefore(-1) + 'T12:00', bound);
    // This role takes one day late.
    await refused(start, dayBefore(2) + 'T12:00', bound);
    // Before its booked hours.
    await refused(
      start,
      YESTERDAY() + 'T08:30',
      new RegExp(
        `is booked from ${YESTERDAY()} 09:00, so it cannot be handed over before that\\. Nothing was changed\\. To hand it over earlier, change the hours of the booking first, then hand it over\\.`,
        'u',
      ),
    );
    // A closed stock period.
    const lock = u.storage.entities.find((e) =>
      e.entityId.endsWith(':entity.inventory_period_lock'),
    )!;
    const through = lock.periodLock!.closedThroughColumn;
    const close = (at: string | null) =>
      admin.query(
        `UPDATE ${u.table('inventory_period_lock')} SET ${pg.escapeIdentifier(through)}=$1 WHERE legal_entity_id=$2`,
        [at, COMPANY],
      );
    assert.equal((await close(instantOf(YESTERDAY() + 'T13:00'))).rowCount, 1);
    try {
      await refused(
        start,
        YESTERDAY() + 'T12:00',
        /Stock is closed for that time/u,
      );
    } finally {
      await close(null);
    }
    // Corrected in the same Task, it is recorded once.
    assert.match(
      await start.confirm(await start.review(YESTERDAY() + 'T12:00')),
      /data-task-result/u,
    );
    // A return before the hand-over.
    const back = b.act('return');
    await back.open();
    await refused(back, YESTERDAY() + 'T11:00', /went out after that time/u);
    assert.equal((await kept(b.bookingId)).length, 1);
  }),
);

test(
  'a time before the stock was there is refused beside the field',
  inWorld('booking-times-4', async () => {
    // Counted in an hour after the time the person states.
    const b = await booked(instantOf(YESTERDAY() + 'T13:00'));
    const start = b.act('start');
    await start.open();
    const html = await start.confirm(
      await start.review(YESTERDAY() + 'T12:00'),
    );
    assert.match(beside(html) ?? html, /would leave less than nothing/u);
    assert.deepEqual([await b.state(), await b.sides()], ['confirmed', [1, 0]]);
  }),
);

/** The same application with the hand-over as a button the owner placed on the
 * record page: the page's script posts that Task and reviews it by itself. */
function placedButtonRelease() {
  const app = unitStockDefinition();
  const option = customizationTargets(
    normalizeApplicationPackage(app as never) as never,
  ).popupActions?.find((o) => o.label === 'Hand over Rental unit');
  assert.ok(option, 'Customize does not offer the Task as a button');
  const placed = applyCustomizationPatches(app, [
    popupCommand([option], {
      option: popupOptionId(option),
      label: 'Send it out',
      inputs: option.fields.map((f) => ({ binding: f.id, source: 'entry' })),
    }) as never,
  ]);
  assert.ok(placed.status === 'applied', JSON.stringify(placed).slice(0, 600));
  const authored = placed.authored as typeof app;
  authored.package = app.package;
  return unitStockRelease(authored);
}

test(
  'on a placed hand-over button the refusal stays until the time is changed, and the refused time is not offered again by itself',
  inWorld(
    'booking-times-5',
    async () => {
      const b = await booked();
      const { runtime } = world;
      const server = createSurfaceRuntimeServer(
        runtime.entry,
        {
          operationGateway: runtime.operationGateway,
          operationMediation: runtime.operationMediation,
          queryGateway: runtime.queryGateway,
        },
        runtime.localDemoActors,
      );
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
      const installed = [
        chromium.executablePath(),
        '/usr/bin/google-chrome',
      ].find(existsSync);
      const browser = await chromium.launch({
        ...(installed ? { executablePath: installed } : {}),
        args: ['--no-proxy-server'],
      });
      try {
        const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
        const context = await browser.newContext();
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: origin },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(15_000);
        let posts = 0;
        page.on('request', (r) => {
          if (r.method() === 'POST') posts++;
        });
        await page.goto(
          `${origin}/?surface=${encodeURIComponent(PAGE)}&record=${b.visit}&${encodeURIComponent(SCOPE)}=${COMPANY}`,
        );
        await page.locator('summary', { hasText: 'Custom actions' }).click();
        await page.getByRole('button', { name: 'Send it out' }).click();
        const task = page.locator('[data-composition-task]');
        const when = task.locator('input[name="bookingWhen"]');
        const sentence = task.locator('#bookingWhen-error');
        const confirm = task.locator('button[value="confirm"]');
        await when.waitFor();
        await task.locator('textarea').fill('Written down later');
        // Before its booked hours: a good preview, then the engine refuses.
        const refused = YESTERDAY() + 'T08:30';
        await when.fill(refused);
        await confirm.click();
        await sentence.waitFor();
        const answered = posts;
        // Longer than the script waits before it reviews a form by itself, and
        // an edit elsewhere on the form does not bring the time back either.
        await page.waitForTimeout(1_500);
        await task.locator('textarea').fill('Written down later, by hand');
        await page.waitForTimeout(1_500);
        assert.match(
          (await sentence.count()) ? await sentence.innerText() : 'wiped',
          /is booked from .* 09:00, so it cannot be handed over before that/u,
          'the page wiped the refusal of the stated time',
        );
        assert.equal(await confirm.count(), 0, 'the refused time is offered');
        assert.equal(posts, answered, 'the refused time was reviewed again');
        assert.equal(await when.inputValue(), refused);
        assert.deepEqual(
          [await b.state(), await b.sides()],
          ['confirmed', [1, 0]],
        );
        // Another time is reviewed by itself again, and is recorded once.
        await when.fill(YESTERDAY() + 'T12:00');
        await confirm.waitFor();
        assert.equal(await sentence.count(), 0);
        await confirm.click();
        await page.locator('[data-task-result]').first().waitFor();
        const noon = instantOf(YESTERDAY() + 'T12:00');
        assert.deepEqual(await kept(b.bookingId), [['out', noon, noon, 2]]);
      } finally {
        await browser.close();
        server.closeAllConnections();
        await new Promise((done) => server.close(done));
      }
    },
    placedButtonRelease(),
  ),
);
