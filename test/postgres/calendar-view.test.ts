// postgres-suite: postgres-31 (estimate 180 s)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { draftCalendarRevision } from '../../packages/customization/src/calendar-revision.js';
import { CALENDAR_READER } from '../../packages/canonical-model/src/calendar-view.js';
import { parseServerTiming } from '../../packages/postgres-provider/src/request-work-meter.js';
import { catalogParseCount } from '../../packages/runtime/src/catalog-parse-count.js';
import {
  withEphemeralPostgres,
  LINEAGE_INSTALL_VOLUME,
} from '../helpers/postgres.js';
import {
  withArchivedCustomizationRuntime,
  archivedRuntimeRead,
  assertArchivedTenantEnvelope,
} from '../helpers/archived-customization-runtime.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { appointment, value } from '../helpers/date-time-field-suite.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
const tenantSlug = 'calendar-view';
const calendarPredecessor = '55b430f365a8b49fb5a028fba4a78120c029165b';
test(
  'a tenant absence Calendar spans and pages within the served budget and admits only its reader',
  { timeout: 600000 },
  async () => {
    await withEphemeralPostgres(
      tenantSlug,
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Calibrate both reads against the predecessor's own application. Later
        // inquiry query rungs would reject even the pre-calendar positive control.
        const compiledApplication: unknown = JSON.parse(
          execFileSync(
            'git',
            [
              'show',
              calendarPredecessor + ':apps/web/release/app.compiled.json',
            ],
            { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
          ),
        );
        const options = { databaseUrl, tenantSlug, compiledApplication };
        const app = await startComposedApplication({ ...options, port: 0 }),
          opened = await openCustomizeService(options);
        try {
          await seedBusinessCalendar(pool, {
            tenantId: app.runtime.identity.tenantId,
            timeZone: 'America/Edmonton',
            boundary: '04:00',
          });
          const draft = async (p: unknown) => {
            const d = await opened.service.draft(p, 'visualBuilder');
            assert.ok(d.status === 'drafted', JSON.stringify(d));
            await opened.service.approve(d.patchId);
            return d.patchId;
          };
          await opened.service.activate(
            await draft({
              kind: 'addRecordType',
              label: 'Absence',
              fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'First day', type: 'date' },
                { label: 'Last day', type: 'date' },
              ],
            }),
          );
          const prefix = 'northstar.app:field.custom_absence_',
            entity = 'northstar.app:entity.custom_absence';
          const appointmentField = {
            ...appointment,
            target: { kind: 'tenantRecordType', recordTypeId: entity },
            fieldId: prefix + 'appointment',
          };
          await opened.service.activate(await draft(appointmentField));
          const targets = (await opened.service.targets()).calendars!;
          const target = targets.find((t) => t.frame.entityId === entity);
          assert.ok(target);
          const rev = draftCalendarRevision(target, 'Leave days', {
            startFieldId: prefix + 'first_day',
            endFieldId: prefix + 'last_day',
            endConvention: 'inclusiveCivil',
            axis: { kind: 'iana', zone: 'America/Vancouver' },
            factFieldIds: [],
          });
          const axis = rev.body.axis;
          const typed = draftCalendarRevision(target, 'Appointments', {
            startFieldId: appointmentField.fieldId,
            axis,
            factFieldIds: [],
          });
          assert.equal(typed.body.sources[0].kind, 'typedPoint');
          const due = draftCalendarRevision(target, 'Due dates', {
            startFieldId: prefix + 'first_day',
            axis: { kind: 'companyBusinessCalendar' },
            factFieldIds: [],
          });
          const changedAt = 'northstar.app:field.location_status_changed_at';
          const location = targets.find((t) =>
            t.points.some((p) => p.point.fieldId === changedAt),
          )!;
          const changes = draftCalendarRevision(location, 'Location changes', {
            startFieldId: changedAt,
            axis,
            factFieldIds: ['northstar.app:field.location_name'],
          });
          const patch = await draft({
            kind: 'changeSet',
            patches: [rev, typed, due, changes],
          });
          await withArchivedCustomizationRuntime(
            calendarPredecessor,
            async (run) => {
              await assertArchivedTenantEnvelope(run);
              const read = () =>
                archivedRuntimeRead(run, {
                  databaseUrl,
                  identity: app.runtime.identity,
                });
              assert.equal((await read()).outcome, 'loaded');
              await opened.service.activate(patch);
              const refused = await read();
              assert.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
              assert.ok(
                refused.message?.includes(
                  'surface-manifest requires version ' +
                    CALENDAR_READER +
                    ' and this runtime supports ' +
                    (CALENDAR_READER - 1),
                ),
                refused.message,
              );
            },
          );
          const world = worldOver(app.runtime, String(connection.database));
          const create = async (
            name: string,
            start?: string,
            end?: string,
            civil?: string,
          ) => {
            const result = await world.invoke('custom_absence_create', {
              recordId: randomUUID(),
              values: {
                [prefix + 'name']: name,
                ...(civil
                  ? {
                      [appointmentField.fieldId]: value(civil, {
                        zone: 'America/Toronto',
                      }),
                    }
                  : {}),
                ...(start ? { [prefix + 'first_day']: start } : {}),
                ...(end ? { [prefix + 'last_day']: end } : {}),
              },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          await create(
            'Toronto leave',
            '2026-03-08',
            '2026-03-08',
            '2026-03-08T05:59',
          );
          await create(
            'Long absence',
            '2026-01-31',
            '2026-03-10',
            '2026-03-08T06:01',
          );
          await create('Unscheduled leave');
          await create('Incomplete leave', '2026-03-08');
          const url = new URL('/', app.baseUrl);
          url.searchParams.set('surface', rev.surfaceId);
          url.searchParams.set('date', '2026-03-08');
          url.searchParams.set('collectionCompany', COMPANY);
          const served = async (surface: string, date: string) => {
            const target = new URL(url);
            target.searchParams.set('surface', surface);
            target.searchParams.set('collectionCompany', COMPANY);
            target.searchParams.set('date', date);
            target.searchParams.set('period', 'day');
            const response = await fetch(target);
            const html = await response.text();
            assert.equal(response.status, 200, html.slice(-1500));
            const entries = html.indexOf(
              'data-platform-slot="calendar:calendarEntries"',
            );
            assert.ok(entries >= 0, html.slice(-1500));
            return html.slice(entries);
          };
          for (const [code, instant] of [
            ['PRE', '2026-03-08T09:59:00.000Z'],
            ['POST', '2026-03-08T10:01:00.000Z'],
          ] as const) {
            const recordId = randomUUID();
            const created = await world.invoke('location_create', {
              recordId,
              relations: {},
              values: {
                'northstar.app:field.location_code': 'DST-' + code,
                'northstar.app:field.location_name': 'Depot ' + code,
                'northstar.app:field.location_type':
                  'northstar.app:option.warehouse',
              },
            });
            assert.ok(
              created.outcome === 'succeeded' && created.readBack,
              JSON.stringify(created),
            );
            const updated = await world.invoke('location_update', {
              recordId,
              expectedRevision: created.readBack.revision,
              patch: {
                [changedAt]: instant,
                'northstar.app:field.location_status':
                  'northstar.app:option.location_status_quarantine',
                'northstar.app:field.location_status_reason': 'Inspection',
              },
            });
            assert.equal(updated.outcome, 'succeeded', JSON.stringify(updated));
          }
          const depots = await served(changes.surfaceId, '2026-03-08');
          assert.match(depots, /DST-PRE/u);
          assert.match(depots, /Depot PRE/u);
          assert.match(depots, /DST-POST/u);
          assert.match(depots, /Depot POST/u);
          assert.match(depots, /01:59:00 (?:GMT|UTC)[−-]8/u);
          assert.match(depots, /03:01:00 (?:GMT|UTC)[−-]7/u);
          const appointments = await served(typed.surfaceId, '2026-03-08');
          assert.match(appointments, /01:59:00 (?:GMT|UTC)[−-]8/u);
          assert.match(appointments, /03:01:00 (?:GMT|UTC)[−-]7/u);
          assert.match(appointments, /America\/Toronto/u);
          const duePage = await served(due.surfaceId, '2026-03-08');
          assert.match(duePage, /Toronto leave/u);
          assert.match(duePage, /America\/Edmonton/u);
          assert.doesNotMatch(
            await served(rev.surfaceId, '2026-03-07'),
            /Toronto leave/u,
          );
          assert.doesNotMatch(
            await served(rev.surfaceId, '2026-03-09'),
            /Toronto leave/u,
          );
          const personHeaders = { cookie: 'northstar-demo-actor=buyer' };
          const read = async (period: string, page?: string) => {
            const target = new URL(page ?? url.href, app.baseUrl);
            target.searchParams.set('period', period);
            const response = await fetch(target, { headers: personHeaders });
            const html = await response.text();
            assert.equal(response.status, 200, html.slice(-1800));
            assert.match(html, /<h1>Leave days<\/h1>/u);
            return {
              html,
              work: parseServerTiming(response.headers.get('server-timing')),
            };
          };
          assert.match((await read('unscheduled')).html, /Unscheduled leave/u);
          assert.match((await read('diagnostics')).html, /Incomplete leave/u);
          const day = (await read('day')).html;
          assert.match(day, /Toronto leave/u);
          assert.match(day, /Long absence/u);
          assert.match(day, /Continues from before this window/u);
          const measure = async () => {
            await read('month');
            const before = catalogParseCount();
            const { html, work } = await read('month');
            const after = catalogParseCount();
            assert.ok(work);
            assert.ok(
              work.transactions <= 2 &&
                work.statements <= 40 &&
                work.authorization <= 3 &&
                work.repeats === 0,
              JSON.stringify(work),
            );
            assert.equal(after.surfaceManifest, before.surfaceManifest);
            assert.equal(after.queryCatalog, before.queryCatalog);
            assert.equal(after.operationCatalog, before.operationCatalog);
            assert.match(html, /Long absence/u);
            return { html, work };
          };
          const assistant = new OperationsAgentSession({
            runtime: app.runtime,
            immediateEdits: [],
            companyId: COMPANY,
            personHeaders,
            approve: () => Promise.resolve(false),
          });
          const context = await assistant.turnContext({
            surfaceId: rev.surfaceId,
            search: url.search + '&period=day',
          });
          assert.match(context, /Toronto leave/u);
          assert.match(context, /America\/Vancouver/u);
          assert.match(context, /"continuation":false/u);
          assert.doesNotMatch(context, /Unscheduled leave|Incomplete leave/u);
          const sparse = await measure();
          for (let i = 0; i < 100; i++)
            await create('Other leave ' + i, '2026-03-09', '2026-03-09');
          const full = await measure();
          assert.equal(full.work.statements, sparse.work.statements);
          assert.equal(
            (full.html.match(/<li><a href=/gu) ?? []).length >= 100,
            true,
          );
          const more = full.html.match(/<a href="([^"]+)">Next page<\/a>/u);
          assert.ok(more);
          assert.match(full.html, /Not fully loaded/u);
          const nextPage = new URL(
            more[1]!.replaceAll('&amp;', '&'),
            app.baseUrl,
          );
          const second = await read('month', nextPage.href);
          assert.ok(second.work);
          assert.ok(
            second.work.transactions <= 2 &&
              second.work.statements <= 40 &&
              second.work.authorization <= 3 &&
              second.work.repeats === 0,
            JSON.stringify(second.work),
          );
          assert.match(second.html, /Other leave/u);
          assert.doesNotMatch(
            second.html,
            /Toronto leave|Long absence|>Next page</u,
          );
          assert.match(second.html, /<h2>[^<]* · Continuation<\/h2>/u);
          const firstPage = new URL(nextPage);
          firstPage.searchParams.delete('entries');
          const days = [
            ...second.html.matchAll(
              /<section class="calendar-day" data-empty="(true|false)"><h3><time datetime="([^"]+)">[^<]+<\/time><\/h3>([\s\S]*?)<\/section>/gu,
            ),
          ];
          assert.equal(days.length, 42);
          for (const [, empty, date, contents] of days) {
            const previous = contents!.match(
              /<a href="([^"]+)">Earlier entries on the previous page<\/a>/u,
            );
            // March 8 was on page one, March 9 is split, and the earlier long absence spans March 10.
            if (date! <= '2026-03-10') {
              assert.equal(empty, 'false', date);
              assert.ok(previous, date);
              assert.equal(
                new URL(previous[1]!.replaceAll('&amp;', '&'), app.baseUrl)
                  .href,
                firstPage.href,
                date,
              );
            } else {
              assert.equal(empty, 'true', date);
              assert.equal(previous, null, date);
            }
          }
          const continuation = await assistant.turnContext({
            surfaceId: rev.surfaceId,
            search: nextPage.search,
          });
          assert.match(continuation, /"continuation":true/u);
          assert.match(continuation, /"previousEntriesThrough":"2026-03-10"/u);
          assert.match(continuation, /"partial":true/u);
          assert.match(continuation, /"more":false/u);
          assert.match(continuation, /Other leave/u);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
