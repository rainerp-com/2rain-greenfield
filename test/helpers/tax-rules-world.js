"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PLACE = exports.lineField = exports.RULES_ON = exports.PLACE_FIELD = exports.RULED_HIRES = exports.HANDED_OVER = exports.HIRE_TYPE = void 0;
exports.taxRules = taxRules;
/**
 * SALES-TAX-T4A: tax rules on the invoices of the hires in rate-hires.ts. A
 * hire says where it is handed over; its time is "Rent" and the percentage
 * beside it is "Fee". Every rate, place, kind and rule is invented.
 */
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const sales_tax_world_js_1 = require("./sales-tax-world.js");
const NS = 'northstar.app:';
exports.HIRE_TYPE = 'custom_hires';
exports.HANDED_OVER = `${NS}field.${exports.HIRE_TYPE}_handed_over_at`;
/** 28 days for 1,000.00 and a percentage of it, in one rule. */
exports.RULED_HIRES = {
    local: exports.HIRE_TYPE,
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28Reached',
    rule: 'Time rates',
    units: ['day', 'week', 'fourWeek'],
    prices: ['100', '400', '1000', '10'],
    percentages: ['Cover'],
};
exports.PLACE_FIELD = {
    kind: 'addField',
    entity: `${NS}entity.${exports.HIRE_TYPE}`,
    field: { label: 'Handed over at', type: 'text' },
};
const maker = (component) => JSON.stringify(['Time rates', '1', component]);
/** Rules on: the place from the hire, and what each charge drafts. */
exports.RULES_ON = {
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: `${NS}entity.${sales_tax_world_js_1.INVOICE}`,
    rules: {
        places: [{ entity: `${NS}entity.${exports.HIRE_TYPE}`, field: exports.HANDED_OVER }],
    },
    lineCodes: [
        { maker: maker('time_rates'), kind: 'Rent' },
        { maker: maker('cover'), kind: 'Fee' },
        // The rule of the unit orders keeps a fixed code beside them.
        {
            maker: JSON.stringify(['Unit rates', '1', 'unit_rates']),
            code: 'NONE',
        },
    ],
};
const lineField = (name) => `${NS}field.${sales_tax_world_js_1.INVOICE}_lines_${name}`;
exports.lineField = lineField;
exports.PLACE = `${NS}field.${sales_tax_world_js_1.INVOICE}_place`;
function taxRules({ app, pool, world }) {
    const headers = { cookie: 'northstar-demo-actor=manager' };
    const { taxSettings, taxReasons } = app.runtime;
    /** One rule, looked at and confirmed as the Sales tax page does it. */
    const enter = (kind, code, { from = '2020-01-01', place = 'place-1', company = agent_world_js_1.COMPANY, } = {}) => app.runtime.entry.run({ headers }, async (view) => {
        const reviewed = await taxSettings.review(view, 'putRule', { companyId: company, kind, placeId: place, effectiveFrom: from, code }, company);
        return taxSettings.confirm(view, reviewed, company);
    });
    const change = async (type, recordId, patch) => {
        const done = await world.invoke(`${type}_update`, {
            recordId,
            expectedRevision: (await world.read(type, recordId)).revision,
            patch,
        });
        if (done.outcome !== 'succeeded')
            throw new Error(JSON.stringify(done));
    };
    /** The live lines a button put on an invoice: [id, kind], by kind. */
    const drafted = async (invoice) => {
        const { rows } = await pool.query('SELECT line_id::text AS id FROM platform.open_item_supplied_lines WHERE item_id=$1 AND released_at IS NULL', [invoice]);
        const lines = await Promise.all(rows.map(async ({ id }) => ({
            id,
            kind: String((await world.read(`${sales_tax_world_js_1.INVOICE}_lines`, id)).values[(0, exports.lineField)('kind_of_line')]),
        })));
        return lines.sort((a, b) => a.kind.localeCompare(b.kind));
    };
    /** Each line's code and why, as the invoice's page asks for it. */
    const reasons = (invoice) => app.runtime.entry.run({ headers }, (view) => taxReasons(view, { entityId: `${NS}entity.${sales_tax_world_js_1.INVOICE}`, recordId: invoice }, `${NS}query.${sales_tax_world_js_1.INVOICE}_get`));
    const place = async (label) => {
        const id = `place-${(0, node_crypto_1.randomUUID)()}`;
        const { tenantId, environmentId } = app.runtime.identity;
        await pool.query('INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,$3,$4)', [tenantId, environmentId, id, label]);
        return id;
    };
    return { enter, change, drafted, reasons, place };
}
