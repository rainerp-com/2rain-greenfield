"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-222 (estimate 66 s)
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
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const agent_world_js_1 = require("../agent/agent-world.js");
const bom_fill_fixture_js_1 = require("../helpers/bom-fill-fixture.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const line_totals_suite_js_1 = require("../helpers/line-totals-suite.js");
const postgres_js_1 = require("../helpers/postgres.js");
const FILL = 'custom_sheet_fill_pattern';
const member = (0, bom_fill_fixture_js_1.fillMember)({ mode: 'append', round: 'up' });
async function rows(pool, ids) {
    const table = await (0, line_totals_suite_js_1.tableHolding)(pool, ids[0]);
    return (await pool.query(`SELECT to_jsonb(t) AS row FROM north_star_module.${(0, pg_1.escapeIdentifier)(table)} t
        WHERE record_id = ANY($1::uuid[]) ORDER BY record_id`, [ids])).rows.map((r) => JSON.stringify(r.row));
}
(0, node_test_1.default)('an append adds after the record’s lines, rounds up once, and never adds one source image twice', { timeout: 900000 }, async () => {
    const slug = 'line-fill-append';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const databaseUrl = 'postgresql://' +
            String(connection.user) +
            '@' +
            String(connection.host) +
            ':' +
            String(connection.port) +
            '/' +
            String(connection.database);
        const { authored, bindings } = (0, bom_fill_fixture_js_1.memberFixture)(member);
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, slug, {
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, bindings),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const cookie = {
                headers: { cookie: 'northstar-demo-actor=manager' },
            };
            const preview = (record) => runtime.entry.run(cookie, (view) => runtime.operationGateway.previewLineFill(view, (0, line_fill_fixture_js_1.id)('operation', 'sheet_fill_pattern'), record));
            const pattern = async (batch) => (await world.invoke('custom_pattern_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('pattern_name')]: 'Frame',
                    [(0, line_fill_fixture_js_1.field)('pattern_batch')]: batch,
                },
            })).readBack;
            const sourceLine = async (source, n, note, amount) => (await world.invoke('custom_pattern_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_line_number')]: String(n),
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_note')]: note,
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_amount')]: amount,
                },
                relations: { [line_fill_fixture_js_1.fill.sourceLines]: source },
            })).readBack;
            const sheet = async (source, ordered) => (await world.invoke('custom_sheet_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('sheet_name')]: 'Job',
                    [(0, line_fill_fixture_js_1.field)('sheet_ordered')]: ordered,
                },
                relations: { [line_fill_fixture_js_1.fill.sourceLink]: source },
            })).readBack;
            const claims = async (target) => (await pool.query(`SELECT count(*)::int AS n, count(source_id)::int AS sourced
                   FROM platform.line_fill_claims WHERE target_id=$1`, [target])).rows[0];
            const shown = (r) => [
                r.values[(0, line_fill_fixture_js_1.field)('sheet_lines_line_number')],
                r.values[(0, line_fill_fixture_js_1.field)('sheet_lines_note')],
                r.values[(0, line_fill_fixture_js_1.field)('sheet_lines_amount')],
            ];
            const press = async (target) => {
                const reviewed = await preview(target);
                const receipt = await world.invoke(FILL, reviewed.input);
                return {
                    reviewed,
                    lines: receipt.capabilityResult.lines,
                };
            };
            // ---- append after the record's own line; each value rounded up once
            const frame = await pattern('3');
            const strip = await sourceLine(frame.recordId, 1, 'Strip', '0.1');
            await sourceLine(frame.recordId, 2, 'Bolt', '1');
            const job = await sheet(frame.recordId, '1');
            const own = (await world.invoke('custom_sheet_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('sheet_lines_line_number')]: '5',
                    [(0, line_fill_fixture_js_1.field)('sheet_lines_note')]: 'Own',
                    [(0, line_fill_fixture_js_1.field)('sheet_lines_amount')]: '2',
                },
                relations: { [line_fill_fixture_js_1.fill.targetLines]: job.recordId },
            })).readBack;
            const ownBefore = await rows(pool, [own.recordId]);
            const first = await press(job.recordId);
            strict_1.default.deepEqual(first.reviewed.rows.map(shown).sort(), [
                // up is to whole units: 0.1 × 1 ÷ 3 = 0.0333… and 1 ÷ 3 are 1
                ['6', 'Strip', '1'],
                ['7', 'Bolt', '1'],
            ], 'an append did not continue after the record’s lines or round up');
            strict_1.default.equal(first.lines.length, 2);
            strict_1.default.deepEqual(await rows(pool, [own.recordId]), ownBefore);
            strict_1.default.deepEqual(await claims(job.recordId), { n: 2, sourced: 2 });
            // ---- the same source image is never appended twice
            await strict_1.default.rejects(preview(job.recordId), { code: 'lineFill.sourceAlreadyFilled' }, 'an append of the same source doubled the lines');
            await strict_1.default.rejects(world.invoke(FILL, first.reviewed.input), (e) => e.code === 'lineFill.sourceAlreadyFilled' ||
                e.code === 'lineFill.stalePreview');
            strict_1.default.equal((await claims(job.recordId)).n, 2);
            // ---- after the source changes, it can be added again, after line 7
            await world.invoke('custom_pattern_lines_update', {
                recordId: strip.recordId,
                expectedRevision: strip.revision,
                patch: { [(0, line_fill_fixture_js_1.field)('pattern_lines_amount')]: '0.2' },
            });
            const second = await press(job.recordId);
            strict_1.default.deepEqual(second.reviewed.rows.map(shown).sort(), [
                ['8', 'Strip', '1'],
                ['9', 'Bolt', '1'],
            ]);
            strict_1.default.deepEqual(await claims(job.recordId), { n: 4, sourced: 4 });
            // ---- a restore never puts one source image on the record twice
            const kit = await pattern('1');
            await sourceLine(kit.recordId, 1, 'Plate', '1.5');
            const other = await sheet(kit.recordId, '2');
            const before = await press(other.recordId);
            strict_1.default.deepEqual(before.reviewed.rows.map(shown), [
                ['1', 'Plate', '3'],
            ]);
            const archived = before.lines[0];
            await world.invoke('custom_sheet_lines_archive', {
                recordId: archived,
                expectedRevision: 1,
            });
            const again = await press(other.recordId);
            // The archived line keeps number 1, so a restore cannot repeat it.
            strict_1.default.deepEqual(again.reviewed.rows.map(shown), [['2', 'Plate', '3']], 'an append reused an archived line’s number');
            strict_1.default.equal(again.lines.length, 1);
            await strict_1.default.rejects(world.invoke('custom_sheet_lines_restore', {
                recordId: archived,
                expectedRevision: 2,
            }), { code: 'lineFill.sourceAlreadyFilled' }, 'a restore put one source image on the record twice');
            await world.invoke('custom_sheet_lines_archive', {
                recordId: again.lines[0],
                expectedRevision: 1,
            });
            const restored = await world.invoke('custom_sheet_lines_restore', {
                recordId: archived,
                expectedRevision: 2,
            });
            strict_1.default.equal(restored.readBack.values[(0, line_fill_fixture_js_1.field)('sheet_lines_amount')], '3.00');
            // ---- a claim with no recorded source (older, or empty-only) refuses
            await pool.query(`UPDATE platform.line_fill_claims SET source_id=NULL, source_digest=NULL
              WHERE target_id=$1 AND line_id=$2`, [other.recordId, archived]);
            await world.invoke('custom_pattern_update', {
                recordId: kit.recordId,
                expectedRevision: kit.revision,
                patch: { [(0, line_fill_fixture_js_1.field)('pattern_name')]: 'Kit' },
            });
            const unknown = await preview(other.recordId).then(() => null, (e) => e.code);
            strict_1.default.notEqual(unknown, null, 'an unknown source did not refuse an append');
            // Changing the source never clears it: its own code and sentence.
            strict_1.default.equal(unknown, 'lineFill.unknownSourceFilled', 'an unknown source was refused as the same source');
            // Its sentence's advice works: remove those lines, then add again.
            await world.invoke('custom_sheet_lines_archive', {
                recordId: archived,
                expectedRevision: restored.readBack.revision,
            });
            strict_1.default.deepEqual((await preview(other.recordId)).rows.map(shown), [
                ['3', 'Plate', '3'],
            ]);
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
