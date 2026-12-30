"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CANCELLED = exports.toOrder = exports.ASKING = exports.BUILD = exports.HIRE = void 0;
exports.cancelledAsksDesign = cancelledAsksDesign;
exports.cancelledAsksWorld = cancelledAsksWorld;
/**
 * CANCELLED-ASKS-1: four kinds of record made with the Builder's own forms: a
 * repair, a hire and a frame to be made ask for parts, a purchase brings them.
 * Each can be dropped (the owner marks that action as cancelling) and taken up
 * again. The names are test cases only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const closing_on_failure_js_1 = require("./closing-on-failure.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const part_for_record_world_js_1 = require("./part-for-record-world.js");
exports.HIRE = 'custom_hires';
exports.BUILD = 'custom_builds';
exports.ASKING = [part_for_record_designs_js_1.JOB, exports.HIRE, exports.BUILD];
/** What a page says is still to order, by item. */
const toOrder = (page) => [...page.matchAll(/Sample (\w+): (\d+) EA still to order/gu)].map(([, item, quantity]) => `${quantity} ${item}`);
exports.toOrder = toOrder;
exports.CANCELLED = 'This record is cancelled: nothing more is to be taken for it.';
/** `mark` false: the same design whose owner marks nothing. */
function cancelledAsksDesign(mark = true) {
    let design = (0, part_for_record_designs_js_1.withoutOrderingFor)();
    for (const [label, linesLabel] of [
        ['Hires', 'Goods'],
        ['Builds', 'Materials'],
    ])
        design = (0, part_for_record_designs_js_1.changed)(design, (0, index_js_1.draftLinkedDocument)(design, (0, part_for_record_designs_js_1.entity)('location'), label, 'exactDecimal', {
            linesLabel,
            valueLabel: 'Needed',
            headerReference: { label: 'Customer', target: (0, part_for_record_designs_js_1.entity)('party') },
            reference: { label: 'Product', target: (0, part_for_record_designs_js_1.entity)('item') },
            stock: 'demandAndTakeWithCost',
            recordCost: true,
        }));
    // One change adds the stage and both actions, so it joins the stages whose
    // lines count toward stock by itself: a record can leave it.
    for (const type of [...exports.ASKING, part_for_record_designs_js_1.ORDER])
        design = (0, part_for_record_designs_js_1.changed)(design, {
            kind: 'extendLifecycle',
            entity: (0, part_for_record_designs_js_1.entity)(type),
            states: [{ label: 'Dropped' }],
            transitions: [
                {
                    label: 'Drop',
                    from: 'Open',
                    to: 'Dropped',
                    ...(mark && { cancels: true }),
                },
                { label: 'Take up again', from: 'Dropped', to: 'Open' },
                // An order called back is a draft again, though the owner marks it.
                ...(type === part_for_record_designs_js_1.ORDER && mark
                    ? [{ label: 'Call back', from: 'Open', to: 'Draft', cancels: true }]
                    : []),
            ],
        });
    // The owner names the stages in which a hire's goods are taken, and names
    // the dropped one too: the mark on the action counts for more.
    design = (0, part_for_record_designs_js_1.changed)(design, {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(exports.HIRE),
        states: [],
        transitions: [],
        stock: {
            lines: (0, part_for_record_designs_js_1.relation)(`${exports.HIRE}_lines_parent`),
            takeIn: ['Open', 'Dropped'],
        },
    });
    for (const type of exports.ASKING)
        design = (0, part_for_record_designs_js_1.changed)(design, (0, part_for_record_designs_js_1.orderingChange)(design, type));
    return design;
}
const plain = (html) => html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&#x27;|&#39;/gu, "'")
    .replace(/&amp;/gu, '&')
    .replace(/\s+/gu, ' ');
async function cancelledAsksWorld(slug, connection, pool, design = cancelledAsksDesign()) {
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: slug,
        port: 0,
        compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(design, (0, index_js_1.customPermissionBindings)(design)),
    });
    return (0, closing_on_failure_js_1.closingOnFailure)(() => app.close(), async () => {
        const w = await (0, part_for_record_world_js_1.partForRecordStepsOf)(app.runtime, connection, pool);
        const done = (r) => {
            strict_1.default.equal(r.outcome, 'succeeded', JSON.stringify(r));
            return r.readBack;
        };
        const get = async (path) => {
            const url = new URL('/', app.baseUrl);
            for (const [key, value] of Object.entries(path))
                url.searchParams.set(key, value);
            const answer = await fetch(url, w.manager);
            const html = await answer.text();
            strict_1.default.equal(answer.status, 200, plain(html).slice(0, 800));
            return html;
        };
        /** A record of `type` with its lines (item, quantity), opened. */
        const make = async (type, name, parts, company = agent_world_js_1.COMPANY) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            done(await w.world.invoke(`${type}_create`, {
                recordId,
                legalEntityId: company,
                values: { [(0, part_for_record_designs_js_1.field)(`${type}_name`)]: name },
                relations: {
                    [(0, part_for_record_designs_js_1.relation)(`${type}_customer`)]: w.customer,
                    [(0, part_for_record_designs_js_1.relation)(`${type}_location`)]: w.main,
                },
            }));
            const lines = [];
            for (const [k, [product, needed]] of parts.entries()) {
                const id = (0, node_crypto_1.randomUUID)();
                lines.push(id);
                done(await w.world.invoke(`${type}_lines_create`, {
                    recordId: id,
                    legalEntityId: company,
                    values: {
                        [(0, part_for_record_designs_js_1.field)(`${type}_lines_line_number`)]: String(k + 1),
                        [(0, part_for_record_designs_js_1.field)(`${type}_lines_description`)]: 'Part',
                        [(0, part_for_record_designs_js_1.field)(`${type}_lines_needed`)]: needed,
                    },
                    relations: {
                        [(0, part_for_record_designs_js_1.relation)(`${type}_lines_parent`)]: recordId,
                        [(0, part_for_record_designs_js_1.relation)(`${type}_lines_product`)]: product,
                    },
                }));
            }
            await move(type, recordId, 'open', 1);
            return { recordId, lines };
        };
        const move = async (type, recordId, action, revision) => done(await w.world.invoke(`${type}_action_${action}`, {
            recordId,
            expectedRevision: revision ?? (await w.world.read(type, recordId)).revision,
        }));
        return {
            ...w,
            make,
            moved: move,
            /** Its page as a person reads it. */
            page: async (type, recordId, company = agent_world_js_1.COMPANY) => plain(await get({
                surface: `${part_for_record_designs_js_1.ns}surface.${type}_detail`,
                record: recordId,
                [`${part_for_record_designs_js_1.ns}parameter.${type}_get_legal_entity_scope`]: company,
            })),
            /** Committed and On order of one item on Stock by item. */
            planned: async (itemId, company = agent_world_js_1.COMPANY) => {
                const html = await get({
                    surface: `${part_for_record_designs_js_1.ns}surface.item_stock_list`,
                    [`${part_for_record_designs_js_1.ns}parameter.item_stock_list_legal_entity_scope`]: company,
                });
                const row = new RegExp(`data-record-id="${itemId}">([\\s\\S]*?)</tr>`, 'u').exec(html)?.[1];
                strict_1.default.ok(row, 'the item is not listed');
                return ['Committed', 'On order'].map((label) => plain(new RegExp(`data-column-label="${label}"[^>]*>([\\s\\S]*?)</td>`, 'u').exec(row)?.[1] ?? 'no column').trim());
            },
            secondCompany: async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                done(await w.world.invoke('legal_entity_create', {
                    recordId,
                    relations: {},
                    values: {
                        [(0, part_for_record_designs_js_1.field)('legal_entity_name')]: 'Company B',
                        [(0, part_for_record_designs_js_1.field)('legal_entity_code')]: 'ASKSB',
                        [(0, part_for_record_designs_js_1.field)('legal_entity_is_default')]: false,
                        [(0, part_for_record_designs_js_1.field)('legal_entity_status')]: `${part_for_record_designs_js_1.ns}option.legal_entity_status_active`,
                    },
                }));
                return recordId;
            },
            /** Take, as its button prepares it: 'taken', or the refusal. */
            taking: (type, recordId) => w
                .press((0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${type}_lines`)).takeOperationId, { recordId })
                .then(({ outcome }) => outcome, String),
            close: () => app.close(),
        };
    });
}
