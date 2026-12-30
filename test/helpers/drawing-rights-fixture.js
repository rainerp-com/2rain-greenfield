"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.KILN = exports.OWED_DRAWN = exports.KILNS_DRAWN = exports.FARE = exports.VISIT = exports.PRICE = exports.ownJobs = exports.MACHINE = exports.JOB = exports.hide = void 0;
exports.releaseWithDrawings = releaseWithDrawings;
exports.releaseWithDrawnQuery = releaseWithDrawnQuery;
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const first_page_js_1 = require("../../packages/canonical-model/src/first-page.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_query_fixture_js_1 = require("./company-query-fixture.js");
Object.defineProperty(exports, "KILN", { enumerable: true, get: function () { return company_query_fixture_js_1.KILN; } });
const drawing_start_js_1 = require("./drawing-start.js");
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
Object.defineProperty(exports, "hide", { enumerable: true, get: function () { return role_reads_fixture_js_1.hide; } });
Object.defineProperty(exports, "JOB", { enumerable: true, get: function () { return role_reads_fixture_js_1.JOB; } });
Object.defineProperty(exports, "MACHINE", { enumerable: true, get: function () { return role_reads_fixture_js_1.MACHINE; } });
Object.defineProperty(exports, "ownJobs", { enumerable: true, get: function () { return role_reads_fixture_js_1.ownJobs; } });
Object.defineProperty(exports, "PRICE", { enumerable: true, get: function () { return role_reads_fixture_js_1.PRICE; } });
Object.defineProperty(exports, "VISIT", { enumerable: true, get: function () { return role_reads_fixture_js_1.VISIT; } });
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
const who_owes_fixture_js_1 = require("./who-owes-fixture.js");
const listOf = (type) => `${agent_world_js_1.NS}:surface.${type}_list`;
const viewOf = (type, label) => (authored) => ({
    kind: 'saveListView',
    surface: listOf(type),
    label,
    columns: authored.surfaces
        .find((one) => one.surfaceId === listOf(type))
        .list.columns.map(({ columnId }) => columnId),
    sort: [],
    filters: [],
});
/** A drawing that cannot do without the price: no word for "not shown". */
const needsThePrice = (block) => {
    const { hidden } = block.draws.columns.find(({ columnId }) => columnId.endsWith('purchase_price'));
    return JSON.parse(JSON.stringify(block, (key, value) => Array.isArray(value)
        ? value.filter((one) => one?.key !== hidden)
        : key === hidden || (key === 'hidden' && value === hidden)
            ? undefined
            : value).replaceAll(`row.${hidden} ? 'not shown' : `, ''));
};
/** A fare, and the currency it is paid in: the one is hidden with the other. */
exports.FARE = 'custom_fare';
const fares = {
    kind: 'addRecordType',
    label: 'Fare',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Paid in', type: 'currency' },
        {
            label: 'Fee',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Paid in' },
        },
    ],
};
async function releaseWithDrawings() {
    const views = [
        fares,
        viewOf(exports.FARE, 'Till'),
        viewOf(role_reads_fixture_js_1.MACHINE, 'Yard'),
        viewOf(role_reads_fixture_js_1.MACHINE, 'Prices'),
        viewOf(role_reads_fixture_js_1.MACHINE, 'Wall'),
        viewOf(role_reads_fixture_js_1.JOB, 'Board'),
        viewOf(role_reads_fixture_js_1.VISIT, 'Round'),
    ];
    const { authored, said } = (0, role_reads_fixture_js_1.shop)(...views);
    if (said)
        throw new Error(said);
    const drawings = [
        await (0, drawing_start_js_1.startedDrawing)(authored, listOf(exports.FARE), 'Till'),
        await (0, drawing_start_js_1.startedDrawing)(authored, listOf(role_reads_fixture_js_1.MACHINE), 'Yard'),
        await (0, drawing_start_js_1.startedDrawing)(authored, listOf(role_reads_fixture_js_1.MACHINE), 'Prices', needsThePrice),
        await (0, drawing_start_js_1.startedDrawing)(authored, listOf(role_reads_fixture_js_1.MACHINE), 'Wall'),
        await (0, drawing_start_js_1.startedDrawing)(authored, listOf(role_reads_fixture_js_1.JOB), 'Board'),
        await (0, drawing_start_js_1.startedDrawing)(authored, listOf(role_reads_fixture_js_1.VISIT), 'Round'),
    ];
    // FIRST-PAGE-1: the technician meets all four views, in the company's order.
    const firstPage = (now) => ({
        kind: 'declareFirstPage',
        roleKey: role_reads_fixture_js_1.TECHNICIAN,
        parts: ['Yard', 'Prices', 'Board', 'Wall'].map((view) => (0, first_page_js_1.firstPageChoices)(now).find(({ value }) => value.startsWith('list ') &&
            value.endsWith(`_list_${view.toLowerCase()}`)).value),
    });
    return (0, role_reads_fixture_js_1.roleReadsRelease)(...views, ...drawings, (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE), (0, role_reads_fixture_js_1.hide)(exports.FARE, `${agent_world_js_1.NS}:field.${exports.FARE}_paid_in`), role_reads_fixture_js_1.ownJobs, firstPage);
}
/** CODE-READ-1 joined: a pottery's own query, a list of its rows, and a drawing
 * of that list. The rows say which kiln each stands for. */
exports.KILNS_DRAWN = `${agent_world_js_1.NS}:surface.cold_kilns_list`;
/** BATCH-284: and who owes them, over an engine that names customers. */
exports.OWED_DRAWN = `${agent_world_js_1.NS}:surface.who_owes_list`;
async function releaseWithDrawnQuery() {
    const changes = [
        ...company_query_fixture_js_1.TRADES,
        (0, monthly_books_designs_js_1.supplierTypes)(),
        { kind: 'saveLogicBlock', block: (0, company_query_fixture_js_1.coldKilns)() },
        { kind: 'saveLogicBlock', block: (0, who_owes_fixture_js_1.whoOwes)() },
    ];
    const { authored, said } = (0, role_reads_fixture_js_1.shop)(...changes);
    if (said)
        throw new Error(said);
    const listed = (now) => {
        const surface = (0, company_query_fixture_js_1.listOverQuery)(now, 'cold-kilns', 'kiln', 'days');
        const list = surface.list;
        const [first] = list.columns;
        list.columns.push({
            ...first,
            columnId: (0, index_js_1.companyQueryColumnId)('cold-kilns', 'kiln'),
            field: (0, index_js_1.companyQueryColumnId)('cold-kilns', 'kiln'),
            label: 'Kiln',
            orderKey: 30,
            priority: 2,
            role: 'value',
            sortable: false,
        });
        // The other query stands for no record: its own column is the first one.
        const owed = JSON.parse(JSON.stringify((0, company_query_fixture_js_1.listOverQuery)(now, who_owes_fixture_js_1.WHO_OWES, 'bill', 'who')).replaceAll((0, index_js_1.companyQueryTitleId)(who_owes_fixture_js_1.WHO_OWES, 'bill'), (0, index_js_1.companyQueryColumnId)(who_owes_fixture_js_1.WHO_OWES, 'bill')));
        return { ...now, surfaces: [...now.surfaces, surface, owed] };
    };
    const blocks = await Promise.all([exports.KILNS_DRAWN, exports.OWED_DRAWN].map(async (surface) => (await (0, drawing_start_js_1.startedDrawing)(listed(authored), surface, 'All')).block));
    return (0, role_reads_fixture_js_1.installed)((now) => {
        const next = listed(now);
        return {
            ...next,
            logicBlocks: [...next.logicBlocks, ...blocks],
        };
    }, changes);
}
