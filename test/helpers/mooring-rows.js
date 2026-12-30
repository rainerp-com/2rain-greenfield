"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.rowsOf = exports.harbour = exports.CLERK = exports.locker = exports.LOCKER = exports.haul = exports.HAUL = exports.LIST = exports.field = exports.MOORING = void 0;
/**
 * IMPORT-BOOKS-1: the moorings of a harbour, a record type no code knows: one
 * fee for each berth and month. A row of the same berth and month replaces.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const as_drafted_js_1 = require("./as-drafted.js");
const change_history_fixture_js_1 = require("./change-history-fixture.js");
const file_import_world_js_1 = require("./file-import-world.js");
exports.MOORING = `${change_history_fixture_js_1.NS}:entity.custom_mooring`;
const field = (name) => `${change_history_fixture_js_1.NS}:field.custom_mooring_${name}`;
exports.field = field;
exports.LIST = 'custom_mooring';
const design = {
    kind: 'declareFileImport',
    entity: exports.MOORING,
    take: true,
    title: 'Paste the moorings',
    buttonText: 'Keep these moorings',
    columns: [(0, exports.field)('berth'), (0, exports.field)('month'), (0, exports.field)('fee')],
    names: 'Berth = Place',
    months: [(0, exports.field)('month')],
    across: (0, exports.field)('month'),
    totals: [(0, exports.field)('fee')],
    same: [(0, exports.field)('berth'), (0, exports.field)('month')],
    ifSame: 'replace',
};
const mooringType = {
    kind: 'addRecordType',
    label: 'Mooring',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Berth', type: 'text', required: true },
        { label: 'Month', type: 'date', required: true },
        {
            label: 'Fee',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
            required: true,
        },
        { label: 'Remark', type: 'text' },
    ],
};
/** A type with a stage: each row makes one and moves it on. Two pages, one
 * that knows a row again by its name and one that does not; the second also has
 * a total that has to be typed, over a column that may be left out. */
exports.HAUL = `${change_history_fixture_js_1.NS}:entity.custom_haul`;
const haul = (name) => `${change_history_fixture_js_1.NS}:field.custom_haul_${name}`;
exports.haul = haul;
const RELEASE = `${change_history_fixture_js_1.NS}:operation.custom_haul_action_release`;
const haulType = [
    {
        kind: 'addRecordType',
        label: 'Haul',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Fee', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: exports.HAUL,
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Released' }],
        transitions: [{ label: 'Release', from: 'Planned', to: 'Released' }],
    },
];
const haulPages = [
    {
        kind: 'declareFileImport',
        entity: exports.HAUL,
        take: true,
        title: 'Hauls of the week',
        step: RELEASE,
    },
    {
        kind: 'declareFileImport',
        entity: exports.HAUL,
        take: true,
        title: 'Hauls with their fees',
        columns: [(0, exports.haul)('name'), (0, exports.haul)('fee')],
        totals: [(0, exports.haul)('fee')],
        mustTotal: 'yes',
        same: [(0, exports.haul)('name')],
        ifSame: 'refuse',
        step: RELEASE,
    },
];
/** A type with a fee that one role does not see. */
exports.LOCKER = `${change_history_fixture_js_1.NS}:entity.custom_locker`;
const locker = (name) => `${change_history_fixture_js_1.NS}:field.custom_locker_${name}`;
exports.locker = locker;
exports.CLERK = 'dock-clerk';
const lockerType = {
    kind: 'addRecordType',
    label: 'Locker',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Key', type: 'text' },
        { label: 'Fee', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
    ],
};
const lockerPage = {
    kind: 'declareFileImport',
    entity: exports.LOCKER,
    take: true,
    same: [(0, exports.locker)('name')],
    ifSame: 'replace',
};
const harbour = () => {
    const types = [mooringType, ...haulType, lockerType];
    const all = [...types];
    for (const page of [design, ...haulPages, lockerPage])
        all.push((0, as_drafted_js_1.asDrafted)((0, change_history_fixture_js_1.authoredWith)([...(0, file_import_world_js_1.shopTypes)(), ...all]), page));
    const { permissions } = (0, change_history_fixture_js_1.authoredWith)([...(0, file_import_world_js_1.shopTypes)(), ...all]);
    return (0, file_import_world_js_1.shopRelease)([
        ...all,
        {
            kind: 'saveStaffRole',
            role: {
                roleKey: exports.CLERK,
                label: 'Dock clerk',
                applicationPermissions: permissions
                    .map(({ permissionId }) => permissionId)
                    .filter((id) => id.includes(':permission.custom_')),
            },
        },
        {
            kind: 'declareRoleReads',
            roleKey: exports.CLERK,
            entity: exports.LOCKER,
            hiddenFields: [(0, exports.locker)('fee')],
        },
    ]);
};
exports.harbour = harbour;
const CAD = { [`currency:${(0, exports.field)('fee')}`]: 'CAD' };
const rowsOf = (w) => {
    const column = (name) => (0, storage_js_1.physicalNameFor)('column', (0, exports.field)(name));
    /** Everything the check carries, sent as its button sends it. */
    const yes = (html) => {
        const form = /<form method="post">(?:(?!<\/form>)[\s\S])*name="confirmToken"[\s\S]*?<\/form>/u
            .exec(html)?.[0]
            .split('<form method="post">')
            .at(-1);
        strict_1.default.ok(form, (0, file_import_world_js_1.said)(html));
        return Object.fromEntries([...form.matchAll(/name="([^"]+)" value="([^"]*)"/gu)].map((m) => [
            m[1],
            m[2].replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
        ]));
    };
    const rows = async () => (await w.live(exports.MOORING))
        .map((row) => {
        const month = row[column('month')];
        return {
            berth: String(row[column('berth')]),
            month: (month instanceof Date ? month.toISOString() : month).slice(0, 7),
            fee: Number(row[column('fee')]),
        };
    })
        .sort((a, b) => (a.month < b.month ? -1 : 1));
    /** One page of a list by its name, over its own forms; `upload` sends the
     * first form as a browser does, every field of it and a real file. */
    const pageOf = async (list, title, actor) => {
        const { html } = await w.get(w.listPath(list), actor);
        const href = [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]*)</gu)]
            .find(([, , words]) => words.trim() === title)?.[1]
            ?.replaceAll('&amp;', '&');
        strict_1.default.ok(href, `${title} is not on ${(0, file_import_world_js_1.said)(html)}`);
        const send = async (body) => {
            const answer = await fetch(new URL(href, w.f.app.baseUrl), {
                method: 'POST',
                headers: {
                    cookie: `northstar-demo-actor=${actor ?? 'manager'}`,
                    'sec-fetch-site': 'same-origin',
                },
                body,
            });
            return { status: answer.status, html: await answer.text() };
        };
        const post = (form) => send(new URLSearchParams(form));
        return {
            post,
            keep: (html) => post(yes(html)),
            upload: async (text, filled = {}) => {
                const { html } = await w.get(href, actor);
                const form = /<form[^>]*multipart[\s\S]*?<\/form>/u.exec(html)?.[0];
                strict_1.default.ok(form, (0, file_import_world_js_1.said)(html));
                const body = new FormData();
                const names = [...form.matchAll(/<(?:input|select)[^>]*>/gu)].map(([tag]) => ({
                    name: /name="([^"]+)"/u.exec(tag)[1],
                    value: /value="([^"]*)"/u.exec(tag)?.[1] ?? '',
                }));
                for (const name of Object.keys(filled))
                    strict_1.default.ok(names.some((one) => one.name === name), `the form does not ask for ${name}`);
                for (const { name, value } of names)
                    if (name === 'artifact')
                        body.append(name, new File([text], 'rows.csv', { type: 'text/csv' }));
                    else
                        body.append(name, filled[name] ?? value);
                return send(body);
            },
        };
    };
    return {
        rows,
        pageOf,
        sum: async () => (await rows()).reduce((all, { fee }) => all + fee, 0),
        paste: (pasted, more = {}, at = {}) => w.post(exports.LIST, { importAction: 'paste', pasted, ...CAD, ...more }, at.actor, at.company),
        keep: (html, at = {}) => w.post(exports.LIST, yes(html), at.actor, at.company),
    };
};
exports.rowsOf = rowsOf;
