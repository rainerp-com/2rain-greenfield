// postgres-suite: postgres-60 (estimate 150 s)
/**
 * BOM-1: a fill declared through Customize (`declareLineFill`) runs on the
 * X29 runtime: it copies the source's live lines as they are at the press,
 * a repeat press never doubles them, later edits or archives of the source
 * never change them, and a fill that fails part way leaves nothing behind
 * (design read on BOM-PLANNING-DESIGN, H7 and H9; invariants I1, I10).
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

/** A code on both line tables, unique per Sheet: a repeated code refuses. */
const codes = [
  {
    kind: 'addField',
    entity: id('entity', 'pattern_lines'),
    field: { label: 'Code', type: 'text' },
  },
  {
    kind: 'addField',
    entity: id('entity', 'sheet_lines'),
    field: { label: 'Code', type: 'text', unique: 'parent' },
  },
];
const member = fillMember({
  map: [
    ...fill.map,
    {
      from: field('pattern_lines_code'),
      to: field('sheet_lines_code'),
      scaled: false,
    },
  ],
});

async function rows(pool: Pool, ids: readonly string[]) {
  if (!ids.length) return [];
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
  'a Customize-built fill copies live lines once, as a snapshot, all or nothing',
  { timeout: 900000 },
  async () => {
    const slug = 'line-fill-member';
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
        const { authored, bindings } = memberFixture(member, codes);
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
          const pattern = async () =>
            (
              await world.invoke('custom_pattern_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [field('pattern_name')]: 'Frame',
                  [field('pattern_batch')]: '4',
                },
              })
            ).readBack!;
          const sheet = async (source: string) =>
            (
              await world.invoke('custom_sheet_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [field('sheet_name')]: 'Job',
                  [field('sheet_ordered')]: '9',
                },
                relations: { [fill.sourceLink]: source },
              })
            ).readBack!;
          const line = async (
            source: string,
            n: number,
            note: string,
            amount: string,
            code: string,
          ) =>
            (
              await world.invoke('custom_pattern_lines_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [field('pattern_lines_line_number')]: String(n),
                  [field('pattern_lines_note')]: note,
                  [field('pattern_lines_amount')]: amount,
                  [field('pattern_lines_code')]: code,
                },
                relations: { [fill.sourceLines]: source },
              })
            ).readBack!;
          const liveLines = async (target: string, ids: readonly string[]) => {
            if (!ids.length) return 0;
            const table = await tableHolding(pool, ids[0]!);
            return (
              await pool.query(
                `SELECT count(*)::int AS n FROM north_star_module.${escapeIdentifier(table)}
                  WHERE record_id = ANY($1::uuid[]) AND archived_at IS NULL`,
                [ids],
              )
            ).rows[0].n as number;
          };
          /** Every row (live or archived) of the Sheet line table naming the target. */
          const linesOf = async (target: string) => {
            const table = await tableHolding(pool, filled[0]!);
            return (
              await pool.query(
                `SELECT count(*)::int AS n FROM north_star_module.${escapeIdentifier(table)} t
                  WHERE to_jsonb(t)::text LIKE '%' || $1 || '%'`,
                [target],
              )
            ).rows[0].n as number;
          };
          const sheetLines = async (target: string) => {
            const table = await tableHolding(pool, filled[0]!);
            return (
              await pool.query(
                `SELECT to_jsonb(t) AS row FROM north_star_module.${escapeIdentifier(table)} t
                  WHERE to_jsonb(t)::text LIKE '%' || $1 || '%' ORDER BY record_id`,
                [target],
              )
            ).rows.map((r: { row: unknown }) => JSON.stringify(r.row));
          };
          const claims = async (target: string) =>
            (
              await pool.query(
                'SELECT count(*)::int AS n FROM platform.line_fill_claims WHERE target_id=$1',
                [target],
              )
            ).rows[0].n as number;

          // ---- the press copies the source's live lines as they are now
          const frame = await pattern();
          const strip = await line(frame.recordId, 1, 'Strip', '2.5', 'A');
          const kept = [
            await line(frame.recordId, 2, 'Bolt', '1', 'B'),
            await line(frame.recordId, 3, 'Plate', '0.4', 'C'),
          ];
          const gone = await line(frame.recordId, 4, 'Old part', '3', 'D');
          await world.invoke('custom_pattern_lines_archive', {
            recordId: gone.recordId,
            expectedRevision: gone.revision,
          });
          const job = await sheet(frame.recordId);
          const reviewed = await preview(job.recordId);
          const key = randomUUID();
          const receipt = await world.invoke(FILL, reviewed.input, {
            idempotencyKey: key,
          });
          const filled = (receipt.capabilityResult as { lines: string[] })
            .lines;
          assert.equal(filled.length, 3, 'an archived source line was filled');
          assert.deepEqual(
            reviewed.rows
              .map((r) => [
                r.values[field('sheet_lines_note')],
                r.values[field('sheet_lines_amount')],
              ])
              .sort(),
            [
              ['Bolt', '2.25'],
              ['Plate', '0.9'],
              ['Strip', '5.63'],
            ],
          );

          // ---- a repeat press never doubles the lines
          const replay = await world.invoke(FILL, reviewed.input, {
            idempotencyKey: key,
          });
          assert.deepEqual(replay.trust, receipt.trust);
          await assert.rejects(
            preview(job.recordId),
            { code: 'lineFill.targetNotEmpty' },
            'a repeat press doubled the lines',
          );
          await assert.rejects(world.invoke(FILL, reviewed.input));
          assert.equal(await liveLines(job.recordId, filled), 3);
          assert.equal(await claims(job.recordId), 3);

          // ---- the filled lines are a snapshot of the press
          const before = await rows(pool, filled);
          const beforeAll = await sheetLines(job.recordId);
          await world.invoke('custom_pattern_lines_update', {
            recordId: strip.recordId,
            expectedRevision: strip.revision,
            patch: {
              [field('pattern_lines_amount')]: '7',
              [field('pattern_lines_note')]: 'Longer strip',
            },
          });
          const bolt = await line(frame.recordId, 5, 'Washer', '2', 'E');
          await world.invoke('custom_pattern_lines_archive', {
            recordId: bolt.recordId,
            expectedRevision: bolt.revision,
          });
          await world.invoke('custom_pattern_update', {
            recordId: frame.recordId,
            expectedRevision: frame.revision,
            patch: { [field('pattern_batch')]: '1' },
          });
          // Every source line archived; the header stays, as the Sheet links it.
          for (const source of [
            { recordId: strip.recordId, revision: strip.revision + 1 },
            ...kept,
          ])
            await world.invoke('custom_pattern_lines_archive', {
              recordId: source.recordId,
              expectedRevision: source.revision,
            });
          await assert.rejects(
            world.invoke('custom_pattern_archive', {
              recordId: frame.recordId,
              expectedRevision: frame.revision + 1,
            }),
            { code: 'MODULE_ARCHIVE_RESTRICTED' },
          );
          assert.deepEqual(
            await rows(pool, filled),
            before,
            'editing the source changed the filled lines',
          );
          assert.deepEqual(
            await sheetLines(job.recordId),
            beforeAll,
            'editing the source added or changed lines of the filled record',
          );

          // ---- a fill that fails part way leaves nothing behind
          const kit = await pattern();
          await line(kit.recordId, 1, 'Strip', '2.5', 'X');
          await line(kit.recordId, 2, 'Bolt', '1', 'Y');
          await line(kit.recordId, 1, 'Strip', '2.5', 'X');
          const other = await sheet(kit.recordId);
          const offered = await preview(other.recordId);
          assert.equal(offered.rows.length, 3);
          // The outcome is held, not asserted first: what was left behind is
          // checked before whether the press was refused (review 3).
          const outcome = await world.invoke(FILL, offered.input).then(
            () => null,
            (error: unknown) => error,
          );
          assert.equal(
            await linesOf(other.recordId),
            0,
            'a fill that failed part way left lines behind',
          );
          assert.equal(
            await claims(other.recordId),
            0,
            'a fill that failed part way left claims behind',
          );
          assert.notEqual(
            outcome,
            null,
            'a fill whose third line breaks a unique code was not refused',
          );
          const again = await preview(other.recordId);
          assert.equal(
            again.input.expectedRevision,
            offered.input.expectedRevision,
            'a fill that failed part way left a revision behind',
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
