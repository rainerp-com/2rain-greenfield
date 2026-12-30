"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-516 (estimate 215 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('two line tables on a work order scope reads and restrict archive independently', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('multi-line-tables', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'multi-line-tables',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const ns = 'northstar.app';
        const header = 'custom_work_order';
        const entity = `${ns}:entity.${header}`;
        const tables = ['custom_work_order_lines', 'custom_work_order_parts'];
        try {
            const draft = await opened.service.draft({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: 'Work order',
                        companyOwnership: 'entityOwned',
                        fields: [{ label: 'Name', type: 'text' }],
                    },
                    ...['Labour', 'Parts'].map((label) => ({
                        kind: 'addLineTable',
                        entity,
                        label,
                        fields: [{ label: 'Description', type: 'text' }],
                    })),
                ],
            }, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const parent = (table) => `${ns}:relation.${table}_parent`;
            const first = (await world.create(header, { name: 'First' }))
                .recordId;
            const second = (await world.create(header, { name: 'Second' }))
                .recordId;
            const rows = new Map();
            for (const table of tables) {
                for (const [record, name] of [
                    [first, 'First'],
                    [second, 'Second'],
                ]) {
                    const row = await world.create(table, { line_number: '1', description: `${name} ${table}` }, { parent: record });
                    rows.set(record + table, row.recordId);
                }
                for (const record of [first, second]) {
                    const list = await world.list(`${ns}:query.${table}_list`, {
                        parentScope: { relationId: parent(table), recordId: record },
                    });
                    strict_1.default.deepEqual(list.map((r) => r.recordId), [rows.get(record + table)]);
                }
            }
            for (const role of ['detail', 'form']) {
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', `${ns}:surface.${header}_${role}`);
                url.searchParams.set('record', first);
                url.searchParams.set(`${ns}:parameter.${header}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                const response = await fetch(url, {
                    headers: { cookie: 'northstar-demo-actor=manager' },
                });
                const html = await response.text();
                strict_1.default.equal(response.status, 200, html.slice(0, 600));
                for (const table of tables) {
                    strict_1.default.ok(html.includes(`First ${table}`), `${role} missing ${table}`);
                    strict_1.default.ok(!html.includes(`Second ${table}`), `${role} crossed headers`);
                }
            }
            const archive = (local, recordId) => world.invoke(`${local}_archive`, { recordId, expectedRevision: 1 });
            // Leave just one restricting table on each header, in opposite orders.
            for (const [index, record] of [first, second].entries()) {
                const remove = tables[index];
                const keep = tables[1 - index];
                strict_1.default.equal((await archive(remove, rows.get(record + remove))).outcome, 'succeeded');
                await strict_1.default.rejects(archive(header, record), {
                    code: 'MODULE_ARCHIVE_RESTRICTED',
                    subjectId: parent(keep),
                });
                strict_1.default.equal((await archive(keep, rows.get(record + keep))).outcome, 'succeeded');
                strict_1.default.equal((await archive(header, record)).outcome, 'succeeded');
            }
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
