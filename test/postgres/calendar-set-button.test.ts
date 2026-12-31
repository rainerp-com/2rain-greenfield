// postgres-suite: postgres-745 (estimate 60 s)
/**
 * CALENDAR-SET-1: the time zone of the business and the start of its day, set
 * by the button a company put on its own page in Customize. An owner sets it,
 * from a day on that is still to come, once for one form. Who has every other
 * right has no button, and a press sent by hand is refused.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { COMPANY_PAGE, notAnOwner } from '../helpers/not-an-owner.js';
import { visibleText } from '../helpers/visible-text.js';

const LABEL = 'Where and when we work';
const NOT_THEIRS =
  'Only an owner of the business sets its time zone and the start of its day. Nothing was changed.';

test(
  'an owner sets the time zone and the start of the day by a button of the company',
  { timeout: 600_000 },
  async (t) => {
    const offered = allPopupOptions(
      booksAuthored([]) as unknown as LayoutDefinition,
    ).filter(({ engine }) => engine?.kind === 'setCalendar');
    assert.deepEqual(
      offered.map(({ surface }) => surface),
      [COMPANY_PAGE],
    );
    const option = offered[0]!;
    const button = popupCommand([option], {
      option: popupOptionId(option),
      inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
      label: LABEL,
    });
    // The ready page of a company has all the buttons that one place takes.
    const [first] = option.existing;
    const room = {
      ...first!,
      kind: 'addPopupActionRevision',
      revisionId: randomUUID(),
      predecessor: first!.revisionId,
      status: 'retired',
    };
    const chain = [room, button];
    await withMonthlyBooks('calendar-set-button', chain, async (books) => {
      const w = await ledgerFileWorld(books);
      const mill = await w.company('MILL', 'River Mill');
      const page = `/?${new URLSearchParams({ surface: COMPANY_PAGE, record: mill }).toString()}`;
      const as = (actor: string) => {
        const headers = { cookie: `northstar-demo-actor=${actor}` };
        const http = engineHttp(w.app.baseUrl, headers);
        return {
          page: async () =>
            (await fetch(new URL(page, w.app.baseUrl), { headers })).text(),
          open: () => http.open(page, button.actionId),
          review: (typed: Readonly<Record<string, string>>) =>
            http.review(page, button.actionId, typed),
          yes: (html: string) => http.post(page, engineForm(html, 'review')),
        };
      };
      const versions = async () =>
        (
          await w.pool.query<{
            version: number;
            zone: string;
            begins: string;
            by: string | null;
          }>(
            `SELECT v.version,v.time_zone AS zone,to_char(v.business_day_boundary,'HH24:MI') AS begins,x.set_by::text AS by
               FROM platform.business_calendar_versions v LEFT JOIN platform.business_calendar_changes x USING (calendar_id,version)
              WHERE v.calendar_id=$1 ORDER BY v.version`,
            [w.tenantId],
          )
        ).rows;
      const day = async (after: number) =>
        (
          await w.pool.query<{ day: string }>(
            `SELECT (north_star_internal.business_day_of(v.time_zone,v.business_day_boundary,now()+interval '10 minutes')+$2::int)::text AS day
               FROM platform.business_calendar_versions v WHERE v.calendar_id=$1 AND v.version=1`,
            [w.tenantId, after],
          )
        ).rows[0]!.day;
      const owner = as('manager');
      const [first] = await versions();
      assert.ok(first);
      const NEXT = {
        zone: 'America/Toronto',
        dayBegins: '04:00',
        from: await day(3),
      };

      await t.test('who is no owner has no button and no press', async () => {
        const principal = await w.as('buyer', (view) =>
          Promise.resolve(
            trustedContextForRequestRuntimeView(view).principalId,
          ),
        );
        await notAnOwner(w.pool, w, principal);
        const buyer = as('buyer');
        assert.ok((await owner.page()).includes(LABEL));
        assert.ok(!(await buyer.page()).includes(LABEL));
        const filled = await owner.review(NEXT);
        for (const pressed of [
          await buyer.open(),
          await buyer.review(NEXT),
          await buyer.yes(filled.html),
        ]) {
          assert.ok(pressed.status >= 403, String(pressed.status));
          assert.ok(visibleText(pressed.html).includes(NOT_THEIRS));
        }
        assert.equal((await versions()).length, 1);
      });

      await t.test('what does not fit is said beside the form', async () => {
        const form = visibleText((await owner.open()).html);
        assert.ok(form.includes(first.zone.replaceAll('_', ' ')), form);
        for (const [wrong, says] of [
          [{ zone: 'Etc/GMT+7' }, /Choose a time zone from the list/u],
          [{ dayBegins: '17:30' }, /Choose when the day begins/u],
          [{ from: await day(0) }, /Choose a day from/u],
          [{ from: await day(200) }, /Choose a day from/u],
          [
            { zone: first.zone, dayBegins: first.begins },
            /This is how it is already/u,
          ],
        ] as const) {
          const refused = await owner.review({ ...NEXT, ...wrong });
          assert.match(visibleText(refused.html), says);
        }
        assert.equal((await versions()).length, 1);
      });

      await t.test('one yes sets it once, and it is told', async () => {
        const early = await owner.review({ ...NEXT, dayBegins: '02:00' });
        const review = await owner.review(NEXT);
        const words = visibleText(review.html);
        assert.match(words, /What is dated already keeps its day/u);
        assert.match(words, /It holds for every company of the business/u);
        const done = await owner.yes(review.html);
        assert.match(
          visibleText(done.html),
          /the business lives by America\/Toronto, and its day begins at 04:00/u,
        );
        await owner.yes(review.html);
        const now = await versions();
        assert.deepEqual(
          now.map(({ version, zone, begins }) => [version, zone, begins]),
          [
            [1, first.zone, first.begins],
            [2, NEXT.zone, NEXT.dayBegins],
          ],
        );
        assert.ok(now[1]!.by, 'who set it is not kept');
        // A form that was read before it: what it was agreed to is no more.
        const late = await owner.yes(early.html);
        assert.ok(late.status >= 400, String(late.status));
        assert.equal((await versions()).length, 2);
        assert.match(
          visibleText((await owner.open()).html),
          /From [A-Z][a-z]{2} \d+, \d{4}\s*America\/Toronto, 04:00/u,
        );
      });

      const own = (
        run: string,
        values: readonly unknown[],
        actor: 'manager' | 'buyer' = 'manager',
      ) =>
        w.as(actor, async (view) => {
          const { principalId } = trustedContextForRequestRuntimeView(view);
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [w.tenantId, w.environmentId, principalId],
            );
            await client.query(
              'SET LOCAL SESSION AUTHORIZATION north_star_runtime',
            );
            const { rows } = await client.query<{ said: unknown }>(
              `SELECT ${run} AS said`,
              [...values],
            );
            await client.query('COMMIT');
            return rows[0]!.said;
          } catch (error) {
            await client.query('ROLLBACK');
            return (error as Error).message;
          } finally {
            client.release();
          }
        });
      const change = (
        form: string,
        zone: string,
        from: string,
        seen: number,
        actor?: 'buyer',
      ) =>
        own(
          `platform.business_calendar_change($1,$2,$3,'00:00',$4,$5)`,
          [mill, form, zone, from, seen],
          actor,
        );

      await t.test('the database holds it, whoever asks', async () => {
        const form = randomUUID();
        const from = await day(20);
        assert.equal(
          await change(form, 'Europe/Berlin', from, 2, 'buyer'),
          'agent.limitsByOwner',
        );
        assert.equal(
          await change(form, 'Europe/Berlin', from, 1),
          'calendar.changedSince',
        );
        assert.equal(
          await change(form, 'Nowhere/Town', from, 2),
          'calendar.timeZoneUnknown',
        );
        // Before the change that waits, and after the last day there is.
        for (const wrong of [await day(3), await day(200)])
          assert.equal(
            await change(form, 'Europe/Berlin', wrong, 2),
            'calendar.dayNotOffered',
          );
        // Two owners' forms at one moment: one is in, the other is told.
        const two = await Promise.all([
          change(randomUUID(), 'Europe/Berlin', from, 2),
          change(randomUUID(), 'Asia/Tokyo', from, 2),
        ]);
        assert.deepEqual(two.map(String).sort(), [
          '3',
          'calendar.changedSince',
        ]);
        assert.equal((await versions()).length, 3);
        // The form says it before the yes: a whole day in one step.
        const whole = await owner.review({
          zone: 'Pacific/Pago_Pago',
          dayBegins: '12:00',
          from: await day(40),
        });
        assert.match(visibleText(whole.html), /by a whole day at once/u);
        assert.doesNotMatch(whole.html, /data-step-review/u);
        assert.equal(
          await own(
            '(SELECT count(*) FROM platform.business_calendar_changes)',
            [],
          ),
          'permission denied for table business_calendar_changes',
        );
        for (const touch of [
          'UPDATE platform.business_calendar_changes SET first_day=first_day',
          'DELETE FROM platform.business_calendar_changes',
        ])
          await assert.rejects(w.pool.query(touch));
      });

      await t.test(
        'a second place of the business, or a calendar of the company alone, stops it',
        async () => {
          const calendar = randomUUID();
          await w.pool.query(
            'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)',
            [calendar, w.tenantId, w.environmentId, mill],
          );
          assert.match(
            visibleText((await owner.open()).html),
            /This company has a time zone and a day of its own/u,
          );
          assert.equal(
            await change(randomUUID(), 'UTC', await day(40), 3),
            'calendar.companyOwn',
          );
          await w.pool.query(
            "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'trial')",
            [w.tenantId, randomUUID()],
          );
          assert.equal(
            await change(randomUUID(), 'UTC', await day(40), 3),
            'calendar.sharedPlace',
          );
          assert.equal((await versions()).length, 3);
        },
      );
    });
  },
);
