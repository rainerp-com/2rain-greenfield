// postgres-suite: postgres-21 (estimate 325 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { businesses, id } from '../helpers/dispatch-definition.js';
import {
  withDispatchDay,
  manager,
  assignmentHours,
  day,
} from '../helpers/dispatch-journey.js';
import { parseServerTiming } from '../../packages/postgres-provider/src/request-work-meter.js';
for (const business of businesses)
  test(
    business.job + ': each confirmed assignment opens the same job',
    async () => {
      await withDispatchDay(
        business,
        async ({ definition, owner, url, window, ids }) => {
          const part = await window();
          assert.equal(
            part.zone,
            'America/New_York',
            'the dispatch day used the tenant calendar',
          );
          assert.equal(
            Date.parse(part.end) - Date.parse(part.start),
            25 * 3600000,
          );
          assert.ok(
            part.segments.some(
              (s) =>
                s.kind === 'booking' &&
                s.ownerId === owner.recordId &&
                s.state === 'confirmed',
            ),
          );
          const serve = async (target: URL) => {
            const response = await fetch(target, { headers: manager }),
              html = await response.text();
            assert.equal(response.status, 200, html.slice(-1800));
            return { response, html };
          };
          await serve(url);
          const { response, html } = await serve(url);
          const start = html.indexOf(
            'data-platform-slot="calendar:calendarEntries"',
          );
          assert.ok(start >= 0, html.slice(-1800));
          const rows = html.slice(start);
          const links = [
            ...rows.matchAll(
              /<a class="timeline-assignment" href="([^"]+)"><svg[^>]*><rect[^>]*\/><\/svg><span>R-204<\/span><\/a>/gu,
            ),
          ].map((m) => m[1]!);
          assert.equal(
            links.length,
            business.positions.length,
            'an assigned typed diary lost its job',
          );
          assert.equal(
            new Set(links).size,
            1,
            'bars for the same job opened different records',
          );
          assert.ok(links[0]!.includes(owner.recordId));
          for (const [index, source] of definition.sources.entries()) {
            const opening =
              '<section class="timeline-row" data-resource-type="' +
              source.resourceEntityId +
              '" data-resource-id="' +
              ids[index] +
              '">';
            const typedRow = rows.split(opening)[1]?.split('</section>')[0];
            assert.ok(
              typedRow?.includes(' · ' + source.roleLabel + ' · confirmed'),
            );
            const [entry] = (await window({}, index)).segments;
            assert.ok(
              entry?.kind === 'booking' && entry.slotId === source.slotId,
            );
            assert.deepEqual(
              [Date.parse(entry.start), Date.parse(entry.end)],
              assignmentHours[index]!.map((h) =>
                Date.parse(day + 'T' + h + 'Z'),
              ),
            );
          }
          assert.match(rows, /GMT-4/u);
          assert.match(rows, /GMT-5/u);
          assert.ok(new Set(ids).size < ids.length);
          const work = parseServerTiming(response.headers.get('server-timing'));
          assert.ok(work);
          assert.ok(
            work.transactions <= 2 &&
              work.statements <= 40 &&
              work.authorization <= 3,
            JSON.stringify(work),
          );
          const followed = await serve(
            new URL(links[0]!.replaceAll('&amp;', '&'), url),
          );
          assert.ok(followed.html.includes(owner.recordId));
          const generic = new URL(url);
          generic.searchParams.set('surface', definition.ordinary.surfaceId);
          const ordinary = await serve(generic);
          assert.match(ordinary.html, />R-204<\/span><\/a>/u);
          // X17 slice 2 (A1): the linked worker's My jobs lists the same job
          // once, with the hours of their own person position only.
          const mine = new URL(url);
          mine.searchParams.set(
            'surface',
            id('surface', definition.job + '_list'),
          );
          mine.searchParams.set('view', id('view', definition.job + '_mine'));
          mine.searchParams.set('day', day);
          const jobs = await serve(mine);
          const position = business.positions.indexOf(2);
          assert.deepEqual(
            [...jobs.html.matchAll(/data-record-id="([^"]+)"/gu)].map(
              (m) => m[1],
            ),
            [owner.recordId],
            'My jobs did not list the booked job exactly once',
          );
          assert.deepEqual(
            [...jobs.html.matchAll(/data-booked-start="([^"]+)"/gu)].map(
              (m) => m[1],
            ),
            [
              new Date(
                Date.parse(day + 'T' + assignmentHours[position]![0] + 'Z'),
              ).toISOString(),
            ],
            'My jobs showed hours other than the linked worker’s own',
          );
        },
        'individual',
        true,
      );
    },
  );
