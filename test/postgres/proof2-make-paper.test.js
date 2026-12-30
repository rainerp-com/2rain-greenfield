"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-427 (estimate 180 s)
/**
 * PROOF-2, SCENARIOS-MAKE.md 10 and 17: the customer's paper of a job, made
 * from the record by the page's own download, on PostgreSQL. A paper prints
 * what is stored on the job and on its own lines, so the sections and both
 * totals are typed again; what it works out by itself cannot be set up (see
 * `proof2-make-contract`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const postgres_js_1 = require("../helpers/postgres.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const STEPS = proof2_make_contract_js_1.CONTRACT_STEPS.filter(({ name }) => ['Projects', 'A quote on paper'].includes(name));
(0, node_test_1.default)('the paper of a job', { timeout: 600_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('proof2-make-paper', async ({ connection: c, pool }) => {
    await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: (0, three_in_one_setup_js_1.initialOf)((0, three_in_one_setup_js_1.composeSteps)(STEPS)).compiled,
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'proof2-make-paper',
        documentDemoScanner: true,
    });
    try {
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
        const create = async (type, values, links = {}) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const done = await world.invoke(`${type}_create`, {
                recordId,
                ...(type !== 'party' && { legalEntityId: agent_world_js_1.COMPANY }),
                values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                    (0, proof_names_js_1.field)(`${type}_${k}`),
                    v,
                ])),
                relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [
                    (0, proof_names_js_1.relation)(`${type}_${k}`),
                    v,
                ])),
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
        };
        const customer = await create('party', {
            number: 'C-1',
            name: 'Customer A',
        });
        const job = async (name, total, rows) => {
            const id = await create(proof2_make_contract_js_1.DEAL, { name, currency: 'CAD', total_on_paper: total }, { customer });
            const add = ([section, price], n) => create(`${proof2_make_contract_js_1.DEAL}_lines`, { line_number: String(n), section, price }, { parent: id });
            for (const [k, row] of rows.entries())
                await add(row, k + 1);
            return { id, add };
        };
        const files = (record, more) => {
            const url = new URL('/documents', app.baseUrl);
            url.search = new URLSearchParams({
                surface: `${proof_names_js_1.N}surface.${proof2_make_contract_js_1.DEAL}_detail`,
                record,
                company: agent_world_js_1.COMPANY,
                ...more,
            }).toString();
            return url;
        };
        const make = async (record) => {
            const made = await fetch(files(record, {
                template: proof2_make_contract_js_1.QUOTE_PAPER,
                mode: 'generate',
                retryKey: (0, node_crypto_1.randomUUID)(),
            }), { method: 'POST', headers: { origin: app.baseUrl } });
            strict_1.default.equal(made.status, 201, await made.clone().text());
            return (await made.json());
        };
        const read = async (record, paper) => {
            const printed = await fetch(files(record, {
                mode: 'download',
                version: paper.versionId,
                link: paper.linkId,
            }));
            strict_1.default.equal(printed.status, 200, await printed.clone().text());
            return (0, document_pdf_text_js_1.documentPdfText)(Buffer.from(await printed.arrayBuffer()));
        };
        const total = async (record, value) => {
            const { revision } = await world.read(proof2_make_contract_js_1.DEAL, record);
            const done = await world.invoke(`${proof2_make_contract_js_1.DEAL}_update`, {
                recordId: record,
                expectedRevision: revision,
                patch: { [(0, proof_names_js_1.field)(`${proof2_make_contract_js_1.DEAL}_total_on_paper`)]: value },
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        await t.test('10 two sections and their total, and a later paper leaves the first as it was', async () => {
            const gate = await job('Gate', '10000', [
                ['North', '8000'],
                ['South', '2000'],
            ]);
            const first = await make(gate.id);
            const text = await read(gate.id, first);
            for (const words of ['North', 'South', '8,000.00', '2,000.00'])
                strict_1.default.ok(text.includes(words), `${words}\n${text}`);
            strict_1.default.match(text, /10,000\.00/u);
            await gate.add(['Extra', '700'], 3);
            await total(gate.id, '10700');
            const second = await read(gate.id, await make(gate.id));
            strict_1.default.match(second, /10,700\.00/u);
            strict_1.default.match(second, /Extra/u);
            strict_1.default.equal(await read(gate.id, first), text);
        });
        await t.test('17 the paper of an extra, its adjustment and the new total', async () => {
            const extra = await job('Extra 2', '11050', [
                ['Agreed', '10000'],
                ['Extra approved before', '700'],
                ['This extra', '380'],
                ['Adjustment', '-30'],
            ]);
            const paper = await make(extra.id);
            const text = await read(extra.id, paper);
            for (const amount of [
                '10,000.00',
                '700.00',
                '380.00',
                '30.00',
                '11,050.00',
            ])
                strict_1.default.ok(text.includes(amount), `${amount}\n${text}`);
            // One approved later does not change this paper.
            await extra.add(['Later', '100'], 5);
            await total(extra.id, '11150');
            strict_1.default.equal(await read(extra.id, paper), text);
        });
    }
    finally {
        await app.close();
    }
}));
