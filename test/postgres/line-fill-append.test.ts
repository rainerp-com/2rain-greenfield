// postgres-suite: postgres-68 (estimate 150 s)
/**
 * BOM-2: a Customize-built fill with `mode: 'append'` and `round: 'up'`
 * adds the source's lines after the record's own lines (the copied line
 * number continues after the last one, archived lines included), rounds each
 * multiplied value up once to whole units,
 * never adds the same source image twice (design read amendment 6, H7: the
 * claim records the source and its digest), allows it again after the source
 * changes, and refuses a restore that would put one source image on the
 * record twice. An unknown source (a claim without one) refuses an append in
 * its own words until its lines are removed.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier, type Pool } from 'pg';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { fillMember, memberFixture } from '../helpers/bom-fill-fixture.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { field, fill, id } from '../helpers/line-fill-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { tableHolding } from '../helpers/line-totals-suite.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const FILL = 'custom_sheet_fill_pattern';
const member = fillMember({ mode: 'append', round: 'up' });

async function rows(pool: Pool, ids: readonly string[]) {
  const table = await tableHolding(pool, ids[0]!);
  return (
    await pool.query(
      `SELECT to_jsonb(t) AS row FROM north_star_module.${escapeIdentifier(table)} t
        WHERE record_id = ANY($1::uuid[]) ORDER BY record_id`,
      [ids],
    )
  ).rows.map((r: { row: unknown }) => JSON.stringify(r.row));
}

test(
  'an append adds after the record’s lines, rounds up once, and never adds one source image twice',
  { timeout: 900000 },
  async () => {
    const slug = 'line-fill-append';
    await withEphemeralPostgres(
      slug,
      async ({ connection, pool }) => {
        const databaseUrl =
          'postgresql://' +
          String(connection.user) +
          '@' +
          String(connection.host) +
          ':' +
          String(connection.port) +
          '/' +
          String(connection.database);
        const { authored, bindings } = memberFixture(member);
        const runtime = await startRuntime(databaseUrl, slug, {
          compiledApplication: rentalApplication(authored, bindings),
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const cookie = {
            headers: { cookie: 'northstar-demo-actor=manager' },
          };
          const preview = (record: string) =>
            runtime.entry.run(cookie, (view) =>
              runtime.operationGateway.previewLineFill(
                view,
                id('operation', 'sheet_fill_pattern'),
                record,
              ),
            );
          const pattern = async (batch: string) =>
            (
              await world.invoke('custom_pattern_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [field('pattern_name')]: 'Frame',
                  [field('pattern_batch')]: batch,
                },
              })
            ).readBack!;
          const sourceLine = async (
            source: string,
            n: number,
            note: string,
            amount: string,
          ) =>
            (
              await world.invoke('custom_pattern_lines_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [field('pattern_lines_line_number')]: String(n),
                  [field('pattern_lines_note')]: note,
                  [field('pattern_lines_amount')]: amount,
                },
                relations: { [fill.sourceLines]: source },
              })
            ).readBack!;
          const sheet = async (source: string, ordered: string) =>
            (
              await world.invoke('custom_sheet_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [field('sheet_name')]: 'Job',
                  [field('sheet_ordered')]: ordered,
                },
                relations: { [fill.sourceLink]: source },
              })
            ).readBack!;
          const claims = async (target: string) =>
            (
              await pool.query(
                `SELECT count(*)::int AS n, count(source_id)::int AS sourced
                   FROM platform.line_fill_claims WHERE target_id=$1`,
                [target],
              )
            ).rows[0] as { n: number; sourced: number };
          const shown = (
            r: Awaited<ReturnType<typeof preview>>['rows'][number],
          ) => [
            r.values[field('sheet_lines_line_number')],
            r.values[field('sheet_lines_note')],
            r.values[field('sheet_lines_amount')],
          ];
          const press = async (target: string) => {
            const reviewed = await preview(target);
            const receipt = await world.invoke(FILL, reviewed.input);
            return {
              reviewed,
              lines: (receipt.capabilityResult as { lines: string[] }).lines,
            };
          };

          // ---- append after the record's own line; each value rounded up once
          const frame = await pattern('3');
          const strip = await sourceLine(frame.recordId, 1, 'Strip', '0.1');
          await sourceLine(frame.recordId, 2, 'Bolt', '1');
          const job = await sheet(frame.recordId, '1');
          const own = (
            await world.invoke('custom_sheet_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [field('sheet_lines_line_number')]: '5',
                [field('sheet_lines_note')]: 'Own',
                [field('sheet_lines_amount')]: '2',
              },
              relations: { [fill.targetLines]: job.recordId },
            })
          ).readBack!;
          const ownBefore = await rows(pool, [own.recordId]);
          const first = await press(job.recordId);
          assert.deepEqual(
            first.reviewed.rows.map(shown).sort(),
            [
              // up is to whole units: 0.1 × 1 ÷ 3 = 0.0333… and 1 ÷ 3 are 1
              ['6', 'Strip', '1'],
              ['7', 'Bolt', '1'],
            ],
            'an append did not continue after the record’s lines or round up',
          );
          assert.equal(first.lines.length, 2);
          assert.deepEqual(await rows(pool, [own.recordId]), ownBefore);
          assert.deepEqual(await claims(job.recordId), { n: 2, sourced: 2 });

          // ---- the same source image is never appended twice
          await assert.rejects(
            preview(job.recordId),
            { code: 'lineFill.sourceAlreadyFilled' },
            'an append of the same source doubled the lines',
          );
          await assert.rejects(
            world.invoke(FILL, first.reviewed.input),
            (e: { code?: string }) =>
              e.code === 'lineFill.sourceAlreadyFilled' ||
              e.code === 'lineFill.stalePreview',
          );
          assert.equal((await claims(job.recordId)).n, 2);

          // ---- after the source changes, it can be added again, after line 7
          await world.invoke('custom_pattern_lines_update', {
            recordId: strip.recordId,
            expectedRevision: strip.revision,
            patch: { [field('pattern_lines_amount')]: '0.2' },
          });
          const second = await press(job.recordId);
          assert.deepEqual(second.reviewed.rows.map(shown).sort(), [
            ['8', 'Strip', '1'],
            ['9', 'Bolt', '1'],
          ]);
          assert.deepEqual(await claims(job.recordId), { n: 4, sourced: 4 });

          // ---- a restore never puts one source image on the record twice
          const kit = await pattern('1');
          await sourceLine(kit.recordId, 1, 'Plate', '1.5');
          const other = await sheet(kit.recordId, '2');
          const before = await press(other.recordId);
          assert.deepEqual(before.reviewed.rows.map(shown), [
            ['1', 'Plate', '3'],
          ]);
          const archived = before.lines[0]!;
          await world.invoke('custom_sheet_lines_archive', {
            recordId: archived,
            expectedRevision: 1,
          });
          const again = await press(other.recordId);
          // The archived line keeps number 1, so a restore cannot repeat it.
          assert.deepEqual(
            again.reviewed.rows.map(shown),
            [['2', 'Plate', '3']],
            'an append reused an archived line’s number',
          );
          assert.equal(again.lines.length, 1);
          await assert.rejects(
            world.invoke('custom_sheet_lines_restore', {
              recordId: archived,
              expectedRevision: 2,
            }),
            { code: 'lineFill.sourceAlreadyFilled' },
            'a restore put one source image on the record twice',
          );
          await world.invoke('custom_sheet_lines_archive', {
            recordId: again.lines[0]!,
            expectedRevision: 1,
          });
          const restored = await world.invoke('custom_sheet_lines_restore', {
            recordId: archived,
            expectedRevision: 2,
          });
          assert.equal(
            restored.readBack!.values[field('sheet_lines_amount')],
            '3.00',
          );

          // ---- a claim with no recorded source (older, or empty-only) refuses
          await pool.query(
            `UPDATE platform.line_fill_claims SET source_id=NULL, source_digest=NULL
              WHERE target_id=$1 AND line_id=$2`,
            [other.recordId, archived],
          );
          await world.invoke('custom_pattern_update', {
            recordId: kit.recordId,
            expectedRevision: kit.revision,
            patch: { [field('pattern_name')]: 'Kit' },
          });
          const unknown = await preview(other.recordId).then(
            () => null,
            (e: { code?: string }) => e.code,
          );
          assert.notEqual(
            unknown,
            null,
            'an unknown source did not refuse an append',
          );
          // Changing the source never clears it: its own code and sentence.
          assert.equal(
            unknown,
            'lineFill.unknownSourceFilled',
            'an unknown source was refused as the same source',
          );
          // Its sentence's advice works: remove those lines, then add again.
          await world.invoke('custom_sheet_lines_archive', {
            recordId: archived,
            expectedRevision: restored.readBack!.revision,
          });
          assert.deepEqual((await preview(other.recordId)).rows.map(shown), [
            ['3', 'Plate', '3'],
          ]);
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
