"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withShop = exports.hidden = exports.said = exports.shopTypes = exports.takesFile = exports.SUPPLIER = exports.pumpField = exports.PARTY = exports.PART = exports.PUMP = void 0;
exports.shopRelease = shopRelease;
/**
 * IMPORT-FILE-1: a shop's own parts and pumps, and jobs that use them, over
 * HTTP on the served application. The list of pumps and of customers and
 * suppliers takes a file; the list of jobs does not. Invented names only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const change_history_world_js_1 = require("./change-history-world.js");
const change_history_fixture_js_1 = require("./change-history-fixture.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const visible_text_js_1 = require("./visible-text.js");
exports.PUMP = `${change_history_fixture_js_1.NS}:entity.custom_pump`;
exports.PART = `${change_history_fixture_js_1.NS}:entity.custom_part`;
exports.PARTY = `${change_history_fixture_js_1.NS}:entity.party`;
const pumpField = (name) => `${change_history_fixture_js_1.NS}:field.custom_pump_${name}`;
exports.pumpField = pumpField;
exports.SUPPLIER = `${change_history_fixture_js_1.NS}:relation.custom_pump_supplier`;
const type = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields,
});
const takesFile = (entity) => ({
    kind: 'declareFileImport',
    entity,
    take: true,
});
exports.takesFile = takesFile;
const shopTypes = () => [
    type('Pump', [
        { label: 'Code', type: 'text', unique: 'company' },
        { label: 'Name', type: 'text', required: true },
        { label: 'Bought on', type: 'date' },
        { label: 'Price', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
    ]),
    {
        kind: 'addLink',
        entity: exports.PUMP,
        label: 'Supplier',
        target: exports.PARTY,
        required: false,
    },
    type('Job', [{ label: 'Name', type: 'text', required: true }]),
    // A part's price starts from the standard price of its maker.
    type('Maker', [
        { label: 'Name', type: 'text', required: true },
        {
            label: 'Standard price',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
    ]),
    type('Part', [
        { label: 'Name', type: 'text', required: true },
        { label: 'Price', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
    ]),
    {
        kind: 'addLink',
        entity: exports.PART,
        label: 'Maker',
        target: `${change_history_fixture_js_1.NS}:entity.custom_maker`,
        required: false,
    },
    {
        kind: 'declareStartingValue',
        entity: exports.PART,
        fieldId: `${change_history_fixture_js_1.NS}:field.custom_part_price`,
        from: `${change_history_fixture_js_1.NS}:relation.custom_part_maker ${change_history_fixture_js_1.NS}:field.custom_maker_standard_price`,
    },
    {
        kind: 'addLink',
        entity: `${change_history_fixture_js_1.NS}:entity.custom_job`,
        label: 'Pump',
        target: exports.PUMP,
        required: false,
    },
];
exports.shopTypes = shopTypes;
function shopRelease(parts = [
    (0, exports.takesFile)(exports.PUMP),
    (0, exports.takesFile)(exports.PARTY),
    (0, exports.takesFile)(exports.PART),
    (0, exports.takesFile)(`${change_history_fixture_js_1.NS}:entity.item`),
    (0, exports.takesFile)(`${change_history_fixture_js_1.NS}:entity.location`),
]) {
    const authored = (0, change_history_fixture_js_1.authoredWith)([...(0, exports.shopTypes)(), ...parts]);
    authored.package = (0, change_history_fixture_js_1.baseAuthored)().package;
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
}
/** The page's own words, one space between what separate elements say. */
const said = (html) => (0, visible_text_js_1.visibleText)((/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html).replaceAll('<', ' <'))
    .replace(/\s+/gu, ' ')
    .trim();
exports.said = said;
const hidden = (html, name) => new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1];
exports.hidden = hidden;
const withShop = (run, release = shopRelease(), models) => (0, change_history_world_js_1.withHistoryWorld)((w) => run({ ...w, ...pagesOf(w) }), release, models);
exports.withShop = withShop;
function pagesOf(w) {
    const base = w.f.app.baseUrl;
    const headers = (actor) => ({
        cookie: `northstar-demo-actor=${actor}`,
        'sec-fetch-site': 'same-origin',
    });
    const get = async (path, actor = 'manager') => {
        const answer = await fetch(base + path, { headers: headers(actor) });
        return { status: answer.status, html: await answer.text() };
    };
    const importPath = (list, company = w.f.scope) => '/?' +
        new URLSearchParams({
            importFile: `${change_history_fixture_js_1.NS}:surface.${list}_list`,
            importCompany: company,
        }).toString();
    const post = async (list, form, actor = 'manager', company) => {
        const answer = await fetch(base + importPath(list, company), {
            method: 'POST',
            headers: {
                ...headers(actor),
                'content-type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams(form).toString(),
        });
        return { status: answer.status, html: await answer.text() };
    };
    /** One press on a file: its columns as the page matched them, changed by
     * `more`. */
    const press = async (list, action, text, more = {}, at = {}) => {
        const file = {
            artifact: Buffer.from(text).toString('base64'),
            fileName: at.name ?? 'pumps.csv',
        };
        const read = await post(list, { ...file, importAction: 'match' }, at.actor, at.company);
        const matched = Object.fromEntries([
            ...read.html.matchAll(/<select id="(column-\d+)"[^>]*>([\s\S]*?)<\/select>/gu),
        ].map(([, name, options]) => [
            name,
            /value="([^"]+)" selected/u.exec(options)?.[1] ?? 'ignore',
        ]));
        return post(list, { ...file, ...matched, ...more, importAction: action }, at.actor, at.company);
    };
    return {
        listPath: (list, company = w.f.scope) => '/?' +
            new URLSearchParams({
                surface: `${change_history_fixture_js_1.NS}:surface.${list}_list`,
                [`${change_history_fixture_js_1.NS}:parameter.${list}_list_legal_entity_scope`]: company,
            }).toString(),
        /** A second company of the same business. */
        secondCompany: async () => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const made = await w.f.invoke('legal_entity_create', {
                recordId,
                relations: {},
                values: {
                    [`${change_history_fixture_js_1.NS}:field.legal_entity_name`]: 'Second company',
                    [`${change_history_fixture_js_1.NS}:field.legal_entity_code`]: 'SECOND',
                    [`${change_history_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                    [`${change_history_fixture_js_1.NS}:field.legal_entity_status`]: `${change_history_fixture_js_1.NS}:option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(made.outcome, 'succeeded');
            return recordId;
        },
        get,
        post,
        press,
        importPath,
        /** Check, then press the button the check offers. */
        bring: async (list, text, more = {}, at = {}) => {
            const check = await press(list, 'check', text, more, at);
            const token = (0, exports.hidden)(check.html, 'confirmToken');
            strict_1.default.ok(token, (0, exports.said)(check.html));
            const done = await press(list, 'confirm', text, { ...more, confirmToken: token }, at);
            return { ...done, importId: (0, exports.hidden)(done.html, 'importId') };
        },
        /** The file of wrong rows as the page gives it. */
        givenBack: (html) => {
            const link = /download="([^"]+)" href="data:text\/csv;charset=utf-8;base64,([^"]+)"/u.exec(html);
            strict_1.default.ok(link, (0, exports.said)(html));
            return {
                name: link[1],
                text: Buffer.from(link[2], 'base64').toString('utf8'),
            };
        },
        /** What the table of a type holds that is not archived. */
        live: async (entityId) => {
            const { tenantId, environmentId } = w.f.app.runtime.identity;
            const { rows } = await w.f.pool.query(`SELECT * FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', entityId)}
          WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`, [tenantId, environmentId]);
            return rows;
        },
    };
}
