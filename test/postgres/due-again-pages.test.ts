// postgres-suite: postgres-236 (estimate 120 s)
/**
 * SERVICE-DUE-1 on the pages, over HTTP: the Due page and its choices, the
 * Due part of a record, the note beside a booking, and how long the page
 * takes over ten thousand records.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import {
  DUE,
  DUE_NS,
  HIRE,
  dueBookingChain,
  dueRelease,
} from '../helpers/due-fixture.js';
import { plusDays, withDueWorld } from '../helpers/due-world.js';

const RECORDS = 10_000;

test('what is due again on the pages', { timeout: 900_000 }, async (t) => {
  await withDueWorld(
    'due-pages',
    async (w) => {
      const { today } = w;
      const page = async (path: string, status = 200) => {
        const response = await fetch(w.app.baseUrl + path, {
          headers: { cookie: 'northstar-demo-actor=manager' },
        });
        const html = await response.text();
        assert.equal(response.status, status, html.slice(0, 600));
        return html;
      };
      const recordPage = (type: string, id: string) =>
        page(
          `/?surface=${DUE_NS}:surface.custom_${type}_detail&record=${id}&${DUE_NS}:parameter.custom_${type}_get_legal_entity_scope=${w.company}`,
        );
      const text = (html: string) =>
        html.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ');

      const press = await w.add('machine', { name: 'Press' });
      const mill = await w.add('machine', { name: 'Mill' });
      const plan = await w.add(
        'plan',
        {
          name: 'Grease',
          every_hours: '50',
          last_done: plusDays(today, -30),
          last_hours: '100',
        },
        { machine: press.recordId },
      );
      await w.add(
        'reading',
        { read_on: plusDays(today, -1), hours: '172.5' },
        { machine: press.recordId },
      );
      // Due in 28 to 31 days less 20: before a booking that ends in 25.
      const monthly = await w.add(
        'plan',
        { name: 'Belts', months: '1', last_done: plusDays(today, -10) },
        { machine: mill.recordId },
      );

      await t.test('the Due page, its link and its choices', async () => {
        const home = await page('/');
        assert.match(home, /<a href="\/\?due=[^"]*">Due<\/a>/u);
        const all = await page(`/?due&company=${w.company}&show=all`);
        assert.match(
          text(all),
          /Overdue: 1 · Due soon: 0 · Not known: 0 · Not due yet: 1/u,
        );
        // 172.5 - 100 = 72.5 used of 50: 22.5 over, due at 150.
        assert.match(text(all), /at 150 Hours, 22\.5 over/u);
        assert.match(all, new RegExp(`record=${plan.recordId}`, 'u'));
        const now = await page(`/?due&company=${w.company}`);
        assert.match(text(now), /Grease/u);
        assert.doesNotMatch(text(now), /Belts/u);
        const other = await page(
          `/?due&company=${w.company}&type=${DUE.machine}`,
        );
        assert.match(other, /data-due-refusal="undeclared"/u);
        await page('/?due&show=nonsense', 404);
        const list = await page(`/?surface=${DUE_NS}:surface.custom_plan_list`);
        assert.match(list, /data-due-list-link/u);
      });

      await t.test('the record and what it is about', async () => {
        for (const html of [
          await recordPage('plan', plan.recordId),
          await recordPage('machine', press.recordId),
        ]) {
          assert.match(html, /data-due-panel="due"/u);
          assert.match(text(html), /22\.5 over/u);
        }
        assert.doesNotMatch(
          text(await recordPage('machine', mill.recordId)),
          /Grease/u,
        );
        // A type nothing is due on says nothing.
        const job = await w.add('job', {});
        assert.doesNotMatch(
          await recordPage('job', job.recordId),
          /data-due-panel/u,
        );
      });

      await t.test('beside a booking: due before it ends', async () => {
        const book = async (unit: string, from: number, to: number) => {
          const hire = await w.add('hire', {});
          const result = await w.world.invoke('custom_hire_machine_hold', {
            recordId: hire.recordId,
            expectedRevision: hire.revision,
            arguments: {
              resourceId: unit,
              quantity: '1',
              interval: {
                kind: 'time',
                start: `${plusDays(today, from)}T08:00`,
                end: `${plusDays(today, to)}T17:00`,
              },
            },
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          return recordPage('hire', hire.recordId);
        };
        const { dueOn } = (
          await w.list({ record: { entityId: DUE.plan, id: monthly.recordId } })
        ).rows[0]!;
        const daysTo = (Date.parse(dueOn!) - Date.parse(today)) / 86_400_000;
        const note = /data-due-booked/u;
        // It ends the day before the belts are due: nothing is said.
        assert.doesNotMatch(await book(mill.recordId, 2, daysTo - 1), note);
        // It ends on the day itself.
        const late = await book(mill.recordId, daysTo, daysTo);
        assert.match(late, note);
        assert.match(
          text(late),
          new RegExp(`Mill is booked until ${dueOn!}\\. .*Belts`, 'u'),
        );
        // Overdue is said whatever the booking's end.
        assert.match(text(await book(press.recordId, 1, 1)), /22\.5 over/u);
        assert.equal(HIRE, `${DUE_NS}:entity.custom_hire`);
      });

      await t.test('ten thousand records in under a second', async () => {
        // Copies of three stored rows, made by the test's own database login.
        const plan0 = (
          await w.admin.query<{
            plan: {
              entities: {
                entityId: string;
                physicalTableName: string;
                columns: { canonicalFieldId: string; physicalName: string }[];
              }[];
              relations: {
                relationId: string;
                relationColumn: { physicalName: string };
              }[];
            };
          }>(
            `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
               FROM platform.active_release_pointers p
               JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
               JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
               JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
              WHERE p.tenant_id = $1 AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
            [w.app.runtime.identity.tenantId],
          )
        ).rows[0]!.plan;
        const table = (id: string) =>
          `north_star_module.${escapeIdentifier(plan0.entities.find((e) => e.entityId === id)!.physicalTableName)}`;
        const column = (entity: string, id: string) =>
          plan0.entities
            .find((e) => e.entityId === entity)!
            .columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
          plan0.relations.find((r) => r.relationId === id)!.relationColumn
            .physicalName;
        const copy = async (
          entity: string,
          from: string,
          set: string,
          series: string,
        ) => {
          const name = table(entity);
          const { rows } = await w.admin.query<{ list: string }>(
            `SELECT string_agg(quote_ident(attname), ',') AS list FROM pg_attribute
              WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`,
            [name],
          );
          const { list } = rows[0]!;
          await w.admin.query(
            `INSERT INTO ${name}(${list}) SELECT ${list
              .split(',')
              .map((c) => `(p).${c}`)
              .join(',')}
               FROM (SELECT jsonb_populate_record(x, ${set}) AS p FROM ${name} x, ${series} WHERE x.record_id = '${from}') made`,
          );
        };
        const uuid = (kind: string, n: string) =>
          `md5('${kind}' || (${n})::text)::uuid`;
        const reading = await w.add(
          'reading',
          { read_on: plusDays(today, -60), hours: '0' },
          { machine: mill.recordId },
        );
        const each = `generate_series(1, ${String(RECORDS)}) n`;
        await copy(
          DUE.machine,
          mill.recordId,
          `jsonb_build_object('record_id', ${uuid('m', 'n')})`,
          each,
        );
        await copy(
          DUE.plan,
          plan.recordId,
          `jsonb_build_object('record_id', ${uuid('p', 'n')}, '${column(DUE.plan, DUE.relation('plan_machine'))}', ${uuid('m', 'n')},
             '${column(DUE.plan, DUE.field('plan_last_hours'))}', 0, '${column(DUE.plan, DUE.field('plan_every_hours'))}', 100)`,
          each,
        );
        // Three readings a machine: 0, then n mod 60, then n mod 120.
        await copy(
          DUE.reading,
          reading.recordId,
          `jsonb_build_object('record_id', ${uuid('r', "n || '-' || k")}, '${column(DUE.reading, DUE.relation('reading_machine'))}', ${uuid('m', 'n')},
             '${column(DUE.reading, DUE.field('reading_read_on'))}', DATE '${today}' - (4 - k),
             '${column(DUE.reading, DUE.field('reading_hours'))}', CASE k WHEN 1 THEN 0 WHEN 2 THEN n % 60 ELSE n % 120 END)`,
          `${each}, generate_series(1, 3) k`,
        );
        // By hand: of 10,000 with n mod 120 used of 100, 25 ahead of time.
        const used = Array.from({ length: RECORDS }, (_, i) => (i + 1) % 120);
        const want = {
          overdue: used.filter((u) => u > 100).length + 1,
          soon: used.filter((u) => u >= 75 && u <= 100).length,
          later: used.filter((u) => u < 75).length + 1,
          unknown: 0,
        };
        const timed = async (label: string) => {
          const times: number[] = [];
          for (let k = 0; k < 5; k += 1) {
            const from = performance.now();
            const html = await page(`/?due&company=${w.company}&show=all`);
            times.push(performance.now() - from);
            assert.match(
              text(html),
              new RegExp(
                `Overdue: ${String(want.overdue)} · Due soon: ${String(want.soon)} · Not known: 0 · Not due yet: ${String(want.later)}`,
                'u',
              ),
            );
            assert.match(text(html), /more are not on this page/u);
          }
          t.diagnostic(
            `${label}: ${times.map((ms) => Math.round(ms)).join(', ')} ms`,
          );
          return Math.max(...times);
        };
        const fresh = await timed('10,000 records, just loaded');
        for (const id of [DUE.machine, DUE.plan, DUE.reading])
          await w.admin.query(`ANALYZE ${table(id)}`);
        const settled = await timed('10,000 records, analysed');
        assert.ok(
          Math.max(fresh, settled) < 1000,
          `the Due page took ${String(Math.round(Math.max(fresh, settled)))} ms`,
        );
      });
    },
    dueRelease(dueBookingChain()),
  );
});
