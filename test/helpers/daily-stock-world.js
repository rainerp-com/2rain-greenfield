"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.choosePicks = exports.toldOf = exports.ofPlace = exports.sheetRows = exports.toTakeUrl = exports.pickListUrl = exports.PICKS = void 0;
exports.openDailyStock = openDailyStock;
exports.managerIsOwner = managerIsOwner;
exports.takesFromStock = takesFromStock;
exports.takesOf = takesOf;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_open_kinds_js_1 = require("../../apps/api/src/staff-open-kinds.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const stock_sources_js_1 = require("../../packages/canonical-model/src/stock-sources.js");
const to_take_source_js_1 = require("../../packages/postgres-provider/src/to-take-source.js");
const line_stock_world_js_1 = require("./line-stock-world.js");
const source_report_designs_js_1 = require("./source-report-designs.js");
const tracked_stock_world_js_1 = require("./tracked-stock-world.js");
/** Opened or closed by name with a ruling, as the installer's command does it. */
async function openDailyStock(pool, scope, kinds, opened = true) {
    await pool.query("INSERT INTO platform.staff_relying_parties VALUES($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101') ON CONFLICT DO NOTHING", [scope.tenantId, scope.environmentId]);
    await (0, staff_open_kinds_js_1.recordStaffKinds)(pool, scope, opened, {
        kinds,
        ruling: 'test ruling: the owner on daily stock',
    });
}
/** The demo manager also holds the owner seat, under a name of their own. */
async function managerIsOwner(w, pool, scope) {
    const principal = await w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => Promise.resolve(view.principalId));
    const { rows } = await pool.query("SELECT role_id AS role FROM platform.current_policy_roles WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL", [scope.tenantId, scope.environmentId]);
    const role = rows[0]?.role ?? (0, node_crypto_1.randomUUID)();
    if (!rows[0])
        await pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'staff-owner')", [scope.tenantId, scope.environmentId, role]);
    await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)', [scope.tenantId, scope.environmentId, principal, role]);
    await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Kim Specimen','attended handoff','active')`, [scope.tenantId, scope.environmentId, principal, (0, node_crypto_1.randomBytes)(32)]);
    return principal;
}
/** The ready-made pick list as a company adds it: `ship` it, or serve it. */
exports.PICKS = (0, source_report_designs_js_1.pickListReport)();
/** Its address, with what a reader asks: days, one place, records without a
 * day too. */
const pickListUrl = (baseUrl, { company = agent_world_js_1.COMPANY, undated, place, record, ...days } = {}) => (0, source_report_designs_js_1.sourceReportUrl)(baseUrl, exports.PICKS, source_report_designs_js_1.STOCK_LIST, company, {
    ...(days.from && { from: days.from }),
    ...(days.to && { through: days.to }),
    ...(undated && { also: stock_sources_js_1.UNDATED_TOO }),
    ...(place && { only0: place }),
    ...(record && { only1: record }),
});
exports.pickListUrl = pickListUrl;
/** Where the owner says which records take from stock. */
const toTakeUrl = (baseUrl, company = agent_world_js_1.COMPANY) => `${baseUrl}/?${new URLSearchParams({ pickList: '', company }).toString()}`;
exports.toTakeUrl = toTakeUrl;
/** The report's rows, as cells in words, each with its kind. */
const cellsOf = (html) => [
    ...html.matchAll(/<tr[^>]*data-report-line="(group|sum)"[^>]*>([^]*?)<\/tr>/gu),
].map(([, kind, row]) => ({
    kind,
    cells: [...row.matchAll(/<td[^>]*>([^]*?)<\/td>/gu)].map(([, cell]) => {
        const said = (0, tracked_stock_world_js_1.words)(cell).trim();
        return said === 'Not given' ? '' : said;
    }),
}));
const number = (figure) => figure.split(' ')[0];
/** PICK-LIST-1. [place, what, needed, there, short, for] of every item shown;
 * "for" says each record with what it takes and which numbers. */
const sheetRows = (html) => {
    const day = (name) => new RegExp(` name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1];
    const oneDay = day('from') === day('through');
    const items = [];
    let lines = [];
    let last;
    const close = (whole) => {
        const [place, what, there, , , , needed, , short] = whole;
        items.push([
            place,
            what,
            needed,
            there === 'Not known' ? there : number(there),
            short === 'Not known' ? short : number(short),
            lines.join('; '),
        ]);
        lines = [];
        last = undefined;
    };
    for (const { kind, cells } of cellsOf(html)) {
        if (kind === 'sum') {
            close(cells);
            continue;
        }
        if (last && last.slice(0, 3).join('|') !== cells.slice(0, 3).join('|'))
            close(last);
        const [, , , record, on, which, needed, gets] = cells;
        const takes = gets === 'Not known'
            ? `needs ${number(needed)}`
            : `takes ${number(gets)}${gets === needed ? '' : ` of ${number(needed)}`}`;
        // "any": goods without lots or numbers, of which none is named.
        const named = which && which !== 'any' ? ` (${which})` : '';
        lines.push(`${record}${oneDay || !on ? '' : ` ${on}`} ${takes}${named}`);
        last = cells;
    }
    if (last)
        close(last);
    return items;
};
exports.sheetRows = sheetRows;
/** The owner says that the open lines of a type take from stock, in every stage
 * there is. */
async function takesFromStock(w, pool, entityId) {
    const { runtime } = w.app;
    const { tenantId, environmentId } = runtime.identity;
    const scope = { tenantId, environmentId };
    await openDailyStock(pool, scope, ['pickList']);
    await managerIsOwner(w, pool, scope);
    await runtime.entry.run(line_stock_world_js_1.MANAGER, async (view) => {
        const { dailyStock } = runtime;
        const offer = (await dailyStock.sheet.offers(view, agent_world_js_1.COMPANY)).find((one) => one.entityId === entityId);
        for (const refused of [
            await dailyStock.setPart(view, {
                company: agent_world_js_1.COMPANY,
                part: 'pickList',
                itemId: null,
                on: true,
            }),
            await dailyStock.sheet.setSource(view, agent_world_js_1.COMPANY, {
                entityId,
                stages: offer.stages.map(({ id }) => id),
                dayField: null,
                unitPlaces: {},
            }, true),
        ])
            strict_1.default.equal(refused, null);
    });
}
/** [record, needed, to take now, short] of some records, by the source's own
 * rows of today. */
async function takesOf(w, recordIds) {
    const { runtime } = w.app;
    return runtime.entry.run(line_stock_world_js_1.MANAGER, async (view) => {
        const sheet = await runtime.dailyStock.sheet.sheet(view, agent_world_js_1.COMPANY, {
            from: '2000-01-01',
            to: '2100-01-01',
            undated: true,
        });
        strict_1.default.ok(!('withheld' in sheet), JSON.stringify(sheet));
        return (0, to_take_source_js_1.toTakeRows)(sheet)
            .filter(({ values }) => recordIds.includes(values[stock_sources_js_1.STOCK_COLUMNS.forRecord].split(' ').at(-1)))
            .map(({ values }) => [stock_sources_js_1.STOCK_COLUMNS.forName, stock_sources_js_1.STOCK_COLUMNS.needed, stock_sources_js_1.STOCK_COLUMNS.gets, stock_sources_js_1.STOCK_COLUMNS.short].map((id) => values[id]))
            .toSorted((a, b) => (a[0] < b[0] ? -1 : 1));
    });
}
/** The groups of a sheet a reader sees who asked for one place: what has no
 * known place may lie there, so it stays. */
const ofPlace = (sheet, place) => ({
    ...sheet,
    groups: sheet.groups.filter(({ placeId }) => place === null || placeId === null || placeId === place),
});
exports.ofPlace = ofPlace;
/** What a reader of the source is told, in words. */
const toldOf = (sheet) => [
    ...(0, to_take_source_js_1.toTakeSaid)(sheet),
    ...(0, to_take_source_js_1.toTakeRows)(sheet).flatMap(({ values }) => [stock_sources_js_1.STOCK_COLUMNS.place, stock_sources_js_1.STOCK_COLUMNS.itemName, stock_sources_js_1.STOCK_COLUMNS.forName, stock_sources_js_1.STOCK_COLUMNS.which].map((id) => values[id] ?? '')),
].join(' ');
exports.toldOf = toldOf;
/** The owner's choice for one record type, as its form on the page sends it. */
const choosePicks = (baseUrl, type, choice, { cookie = line_stock_world_js_1.MANAGER.headers.cookie, company = agent_world_js_1.COMPANY, } = {}) => fetch((0, exports.toTakeUrl)(baseUrl, company), {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie, origin: baseUrl },
    body: new URLSearchParams({
        act: choice ? 'source' : 'sourceOff',
        type,
        ...(choice && {
            by: choice.by ?? '',
            ...Object.fromEntries(choice.stages.map((stage) => [`stage:${stage}`, 'on'])),
        }),
    }),
});
exports.choosePicks = choosePicks;
