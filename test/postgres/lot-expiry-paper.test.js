"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-638 (estimate 290 s)
/**
 * LOT-EXPIRY-1 on PostgreSQL: a paper prints the day a lot is good to beside
 * the lot, on the lines of the record itself and on the lines of a record that
 * links to it. An item without days, and a company that did not turn them on,
 * print what they did.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const linked_paper_design_js_1 = require("../helpers/linked-paper-design.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const SLIP = 'repair_order_lines_stock_slip';
const applied = (0, line_stock_fixture_js_1.applyChain)([
    (0, line_stock_fixture_js_1.hostChange)(),
    (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {}),
]);
strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
const { authored } = applied;
const lot = (0, line_stock_fixture_js_1.fld)(`${SLIP}_lines_lot_or_serial`);
const quantity = (0, line_stock_fixture_js_1.fld)(`${SLIP}_lines_quantity`);
/** What goes to the customer with the goods. */
const delivery = (0, document_template_draft_js_1.draftDocumentTemplate)((0, linked_paper_design_js_1.paperTargets)(authored), {
    kind: 'addDocumentTemplateRevision',
    entity: (0, line_stock_fixture_js_1.ent)(SLIP),
    templateEdit: {
        label: 'Delivery note',
        documentKind: 'workOrder',
        identityField: (0, line_stock_fixture_js_1.fld)(`${SLIP}_name`),
        fields: [(0, line_stock_fixture_js_1.fld)(`${SLIP}_name`)],
        table: {
            relation: (0, line_stock_fixture_js_1.rel)(`${SLIP}_lines_parent`),
            label: 'Goods',
            columns: [lot, quantity],
        },
        format: { currency: 'CAD' },
    },
});
/** The order, with every slip that was taken for it and its goods. */
const order = (0, document_template_draft_js_1.draftDocumentTemplate)((0, linked_paper_design_js_1.paperTargets)(authored), {
    kind: 'addDocumentTemplateRevision',
    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
    templateEdit: {
        label: 'Order sheet',
        documentKind: 'workOrder',
        identityField: (0, line_stock_fixture_js_1.fld)('repair_order_name'),
        fields: [(0, line_stock_fixture_js_1.fld)('repair_order_name')],
        linked: {
            relation: (0, line_stock_fixture_js_1.rel)(`${SLIP}_repair_order`),
            label: 'Taken',
            columns: [(0, line_stock_fixture_js_1.fld)(`${SLIP}_name`)],
            leaveOutStages: [],
            lines: {
                relation: (0, line_stock_fixture_js_1.rel)(`${SLIP}_lines_parent`),
                columns: [lot, quantity],
            },
        },
        format: { currency: 'CAD' },
    },
});
(0, node_test_1.default)('LOT-EXPIRY-1 paper', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('lot-expiry-paper', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'lot-paper', {
            documents: true,
        });
        try {
            await w.ship({ kind: 'changeSet', patches: [delivery, order] });
            const scope = {
                tenantId: w.app.runtime.identity.tenantId,
                environmentId: w.app.runtime.identity.environmentId,
            };
            const owner = await (0, daily_stock_world_js_1.managerIsOwner)(w, pool, scope);
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, owner, agent_world_js_1.COMPANY);
            const make = (0, tracked_documents_js_1.itemsOf)(w);
            const oil = await make('batch', 'OIL');
            const grease = await make('batch', 'GREASE');
            await (0, tracked_documents_js_1.comesIn)(w.world, oil, w.van, [
                ['O-1', '5'],
                ['O-2', '5'],
            ]);
            await (0, tracked_documents_js_1.comesIn)(w.world, grease, w.van, [['G-1', '5']]);
            const { dailyStock } = w.app.runtime;
            const asOwner = (run) => w.app.runtime.entry
                .run(line_stock_world_js_1.MANAGER, (view) => run(view))
                .then((said) => strict_1.default.equal(said, null));
            const job = await w.order('RP-PAPER', [
                { description: 'Oil', qty: '3', item: oil },
                { description: 'Grease', qty: '1', item: grease },
            ]);
            w.succeeded(await w.take(job.recordId, {
                recordId: job.recordId,
                quantities: [
                    [0, 'O-1', '2'],
                    [0, 'O-2', '1'],
                    [1, 'G-1', '1'],
                ].map(([line, trackingNumber, taken]) => ({
                    lineId: job.lineIds[Number(line)],
                    quantity: taken,
                    trackingNumber,
                })),
            }));
            const [slip] = await w.slips(job.recordId);
            await w.post(await w.review(slip.id));
            const paper = async (surface, record, { templateId }) => {
                const url = (more) => `${w.app.baseUrl}/documents?${new URLSearchParams({ surface: `${line_stock_world_js_1.NS}surface.custom_${surface}_detail`, record, company: agent_world_js_1.COMPANY, template: templateId, ...more }).toString()}`;
                const headers = { ...line_stock_world_js_1.MANAGER.headers, origin: w.app.baseUrl };
                const made = await fetch(url({ mode: 'generate', retryKey: (0, node_crypto_1.randomUUID)() }), { method: 'POST', headers });
                strict_1.default.equal(made.status, 201, await made.clone().text());
                const { versionId, linkId } = (await made.json());
                const read = await fetch(url({ mode: 'download', version: versionId, link: linkId }), { headers });
                strict_1.default.equal(read.status, 200);
                return (0, document_pdf_text_js_1.documentPdfText)(Buffer.from(await read.arrayBuffer()));
            };
            const both = async () => [
                await paper(SLIP, slip.id, delivery),
                await paper('repair_order', job.recordId, order),
            ];
            await t.test('closed: a lot is printed as it was', async () => {
                for (const text of await both()) {
                    for (const one of ['O-1', 'O-2', 'G-1'])
                        strict_1.default.ok(text.includes(one), text);
                    strict_1.default.doesNotMatch(text, /use by/u);
                }
            });
            await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['lotExpiry']);
            await asOwner((view) => dailyStock.setPart(view, {
                company: agent_world_js_1.COMPANY,
                part: 'lotExpiry',
                itemId: oil,
                on: true,
            }));
            await asOwner((view) => dailyStock.setDates(view, agent_world_js_1.COMPANY, [
                { itemId: oil, lot: 'O-1', expires: '2048-01-31' },
            ]));
            await t.test('the day stands beside the lot that has one, on both papers', async () => {
                for (const text of await both()) {
                    strict_1.default.match(text.replace(/\s+/gu, ' '), /O-1 \(use by Jan(?:uary|\.)? 31, 2048\)/u);
                    strict_1.default.equal(text.match(/use by/gu)?.length, 1, text);
                }
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
