"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-255 (estimate 86 s)
/**
 * BOM-1: a fill declared through Customize (`declareLineFill`) runs on the
 * X29 runtime: it copies the source's live lines as they are at the press,
 * a repeat press never doubles them, later edits or archives of the source
 * never change them, and a fill that fails part way leaves nothing behind
 * (design read on BOM-PLANNING-DESIGN, H7 and H9; invariants I1, I10).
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
/** A code on both line tables, unique per Sheet: a repeated code refuses. */
const codes = [
    {
        kind: 'addField',
        entity: (0, line_fill_fixture_js_1.id)('entity', 'pattern_lines'),
        field: { label: 'Code', type: 'text' },
    },
    {
        kind: 'addField',
        entity: (0, line_fill_fixture_js_1.id)('entity', 'sheet_lines'),
        field: { label: 'Code', type: 'text', unique: 'parent' },
    },
];
const member = (0, bom_fill_fixture_js_1.fillMember)({
    map: [
        ...line_fill_fixture_js_1.fill.map,
        {
            from: (0, line_fill_fixture_js_1.field)('pattern_lines_code'),
            to: (0, line_fill_fixture_js_1.field)('sheet_lines_code'),
            scaled: false,
        },
    ],
});
async function rows(pool, ids) {
    if (!ids.length)
        return [];
    const table = await (0, line_totals_suite_js_1.tableHolding)(pool, ids[0]);
    return (await pool.query(`SELECT to_jsonb(t) AS row FROM north_star_module.${(0, pg_1.escapeIdentifier)(table)} t
        WHERE record_id = ANY($1::uuid[]) ORDER BY record_id`, [ids])).rows.map((r) => JSON.stringify(r.row));
}
(0, node_test_1.default)('a Customize-built fill copies live lines once, as a snapshot, all or nothing', { timeout: 900000 }, async () => {
    const slug = 'line-fill-member';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const databaseUrl = 'postgresql://' +
            String(connection.user) +
            '@' +
            String(connection.host) +
            ':' +
            String(connection.port) +
            '/' +
            String(connection.database);
        const { authored, bindings } = (0, bom_fill_fixture_js_1.memberFixture)(member, codes);
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, slug, {
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, bindings),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const cookie = {
                headers: { cookie: 'northstar-demo-actor=manager' },
            };
            const preview = (record) => runtime.entry.run(cookie, (view) => runtime.operationGateway.previewLineFill(view, (0, line_fill_fixture_js_1.id)('operation', 'sheet_fill_pattern'), record));
            const pattern = async () => (await world.invoke('custom_pattern_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('pattern_name')]: 'Frame',
                    [(0, line_fill_fixture_js_1.field)('pattern_batch')]: '4',
                },
            })).readBack;
            const sheet = async (source) => (await world.invoke('custom_sheet_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('sheet_name')]: 'Job',
                    [(0, line_fill_fixture_js_1.field)('sheet_ordered')]: '9',
                },
                relations: { [line_fill_fixture_js_1.fill.sourceLink]: source },
            })).readBack;
            const line = async (source, n, note, amount, code) => (await world.invoke('custom_pattern_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_line_number')]: String(n),
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_note')]: note,
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_amount')]: amount,
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_code')]: code,
                },
                relations: { [line_fill_fixture_js_1.fill.sourceLines]: source },
            })).readBack;
            const liveLines = async (target, ids) => {
                if (!ids.length)
                    return 0;
                const table = await (0, line_totals_suite_js_1.tableHolding)(pool, ids[0]);
                return (await pool.query(`SELECT count(*)::int AS n FROM north_star_module.${(0, pg_1.escapeIdentifier)(table)}
                  WHERE record_id = ANY($1::uuid[]) AND archived_at IS NULL`, [ids])).rows[0].n;
            };
            /** Every row (live or archived) of the Sheet line table naming the target. */
            const linesOf = async (target) => {
                const table = await (0, line_totals_suite_js_1.tableHolding)(pool, filled[0]);
                return (await pool.query(`SELECT count(*)::int AS n FROM north_star_module.${(0, pg_1.escapeIdentifier)(table)} t
                  WHERE to_jsonb(t)::text LIKE '%' || $1 || '%'`, [target])).rows[0].n;
            };
            const sheetLines = async (target) => {
                const table = await (0, line_totals_suite_js_1.tableHolding)(pool, filled[0]);
                return (await pool.query(`SELECT to_jsonb(t) AS row FROM north_star_module.${(0, pg_1.escapeIdentifier)(table)} t
                  WHERE to_jsonb(t)::text LIKE '%' || $1 || '%' ORDER BY record_id`, [target])).rows.map((r) => JSON.stringify(r.row));
            };
            const claims = async (target) => (await pool.query('SELECT count(*)::int AS n FROM platform.line_fill_claims WHERE target_id=$1', [target])).rows[0].n;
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
            const key = (0, node_crypto_1.randomUUID)();
            const receipt = await world.invoke(FILL, reviewed.input, {
                idempotencyKey: key,
            });
            const filled = receipt.capabilityResult
                .lines;
            strict_1.default.equal(filled.length, 3, 'an archived source line was filled');
            strict_1.default.deepEqual(reviewed.rows
                .map((r) => [
                r.values[(0, line_fill_fixture_js_1.field)('sheet_lines_note')],
                r.values[(0, line_fill_fixture_js_1.field)('sheet_lines_amount')],
            ])
                .sort(), [
                ['Bolt', '2.25'],
                ['Plate', '0.9'],
                ['Strip', '5.63'],
            ]);
            // ---- a repeat press never doubles the lines
            const replay = await world.invoke(FILL, reviewed.input, {
                idempotencyKey: key,
            });
            strict_1.default.deepEqual(replay.trust, receipt.trust);
            await strict_1.default.rejects(preview(job.recordId), { code: 'lineFill.targetNotEmpty' }, 'a repeat press doubled the lines');
            await strict_1.default.rejects(world.invoke(FILL, reviewed.input));
            strict_1.default.equal(await liveLines(job.recordId, filled), 3);
            strict_1.default.equal(await claims(job.recordId), 3);
            // ---- the filled lines are a snapshot of the press
            const before = await rows(pool, filled);
            const beforeAll = await sheetLines(job.recordId);
            await world.invoke('custom_pattern_lines_update', {
                recordId: strip.recordId,
                expectedRevision: strip.revision,
                patch: {
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_amount')]: '7',
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_note')]: 'Longer strip',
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
                patch: { [(0, line_fill_fixture_js_1.field)('pattern_batch')]: '1' },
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
            await strict_1.default.rejects(world.invoke('custom_pattern_archive', {
                recordId: frame.recordId,
                expectedRevision: frame.revision + 1,
            }), { code: 'MODULE_ARCHIVE_RESTRICTED' });
            strict_1.default.deepEqual(await rows(pool, filled), before, 'editing the source changed the filled lines');
            strict_1.default.deepEqual(await sheetLines(job.recordId), beforeAll, 'editing the source added or changed lines of the filled record');
            // ---- a fill that fails part way leaves nothing behind
            const kit = await pattern();
            await line(kit.recordId, 1, 'Strip', '2.5', 'X');
            await line(kit.recordId, 2, 'Bolt', '1', 'Y');
            await line(kit.recordId, 1, 'Strip', '2.5', 'X');
            const other = await sheet(kit.recordId);
            const offered = await preview(other.recordId);
            strict_1.default.equal(offered.rows.length, 3);
            // The outcome is held, not asserted first: what was left behind is
            // checked before whether the press was refused (review 3).
            const outcome = await world.invoke(FILL, offered.input).then(() => null, (error) => error);
            strict_1.default.equal(await linesOf(other.recordId), 0, 'a fill that failed part way left lines behind');
            strict_1.default.equal(await claims(other.recordId), 0, 'a fill that failed part way left claims behind');
            strict_1.default.notEqual(outcome, null, 'a fill whose third line breaks a unique code was not refused');
            const again = await preview(other.recordId);
            strict_1.default.equal(again.input.expectedRevision, offered.input.expectedRevision, 'a fill that failed part way left a revision behind');
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
