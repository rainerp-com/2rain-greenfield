"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-703 (estimate 120 s)
/**
 * BATCH-277: LINK-START-1 and PAPER-NAMES-1. A slip that names only its request
 * gets the client of that request by itself, and the paper prints that name; a
 * person without the right to clients gets neither the link nor a name, before
 * the paper is made and on it. The words are test data only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const paper_names_design_js_1 = require("../helpers/paper-names-design.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const parsed = (patch) => {
    const result = (0, index_js_1.parseCustomizationPatch)(patch);
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result));
    return result.patch;
};
const TYPES = [
    parsed({ kind: 'changeSet', patches: paper_names_design_js_1.SLIP_TYPES }),
    parsed({
        kind: 'declareStartingValue',
        entity: (0, paper_names_design_js_1.entity)('slip'),
        fieldId: (0, paper_names_design_js_1.relation)('slip_client'),
        from: `${(0, paper_names_design_js_1.relation)('slip_request')} ${(0, paper_names_design_js_1.relation)('request_client')}`,
    }),
];
const applied = (0, index_js_1.applyCustomizationPatches)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), TYPES, undefined, true);
strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
const slipPaper = (0, paper_names_design_js_1.paper)(applied.authored, 'slip', {
    ...paper_names_design_js_1.SLIP_EDIT,
    fields: [
        (0, paper_names_design_js_1.field)('slip_name'),
        (0, paper_names_design_js_1.via)((0, paper_names_design_js_1.relation)('slip_client'), (0, paper_names_design_js_1.field)('client_name')),
    ],
});
(0, node_test_1.default)('BATCH-277: a paper names the record behind a link that filled itself in', { timeout: 900_000 }, async () => (0, postgres_js_1.withEphemeralPostgres)('batch-277-paper-link', async ({ connection: c, pool }) => {
    await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: (0, combined_business_js_1.installableRelease)([
            ...TYPES,
            parsed(slipPaper),
        ]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'batch-277-paper-link',
        documentDemoScanner: true,
    });
    try {
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
        const add = async (local, values, links = {}) => (await world.create(`custom_${local}`, values, links)).recordId;
        const request = (record, more) => {
            const url = new URL('/documents', app.baseUrl);
            url.search = new URLSearchParams({
                surface: `${NS}surface.custom_slip_detail`,
                record,
                company: agent_world_js_1.COMPANY,
                template: slipPaper.templateId,
                ...more,
            }).toString();
            return fetch(url, {
                method: more.mode === 'generate' ? 'POST' : 'GET',
                headers: {
                    origin: app.baseUrl,
                    cookie: 'northstar-demo-actor=manager',
                },
            });
        };
        const press = (record, without) => request(record, {
            mode: 'generate',
            retryKey: (0, node_crypto_1.randomUUID)(),
            ...(without && { without }),
        });
        const open = async (record, made) => {
            strict_1.default.equal(made.status, 201, await made.clone().text());
            const kept = (await made.json());
            return () => request(record, {
                mode: 'download',
                version: kept.versionId,
                link: kept.linkId,
            });
        };
        const printed = async (answer) => {
            strict_1.default.equal(answer.status, 200, await answer.clone().text());
            return (0, document_pdf_text_js_1.documentPdfText)(Buffer.from(await answer.arrayBuffer()));
        };
        const said = async (slip) => (await world.read('custom_slip', slip)).values[(0, paper_names_design_js_1.field)('slip_client_comes_from')];
        const farm = await add('client', { name: 'Maple Farm' });
        const asked = await add('request', { name: 'Order 7' }, { client: farm });
        const slip = await add('slip', { name: 'Slip 1' }, { request: asked });
        strict_1.default.equal(await said(slip), 'Client of Request');
        const first = await open(slip, await press(slip));
        strict_1.default.match(await printed(await first()), /Client · Name: Maple Farm/u);
        // Without the right to clients.
        const taken = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL', [`${NS}permission.custom_client_read`]);
        strict_1.default.ok(taken.rowCount);
        strict_1.default.equal((await first()).status, 404, 'the paper made before');
        const question = await press(slip);
        strict_1.default.equal(question.status, 409);
        const { message, without } = (await question.json());
        strict_1.default.match(message, /may not see: “Client · Name”\./u);
        strict_1.default.ok(!message.includes('Maple'), message);
        const bare = await printed(await (await open(slip, await press(slip, without)))());
        strict_1.default.match(bare, /Client · Name: -/u);
        strict_1.default.ok(!bare.includes('Maple'), bare);
        // A slip they make themselves: nothing is filled in, and no name told.
        const own = await add('slip', { name: 'Slip 2' }, { request: asked });
        const words = String(await said(own));
        strict_1.default.ok(!words.includes('Maple'), words);
        const { rows } = await pool.query(`SELECT count(*)::text AS n FROM platform.document_versions`);
        strict_1.default.equal(rows[0].n, '2');
        await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [`${NS}permission.custom_client_read`]);
        strict_1.default.match(await printed(await (await open(own, await press(own)))()), /Client · Name: -/u, 'the link was filled in behind their back');
    }
    finally {
        await app.close();
    }
}));
