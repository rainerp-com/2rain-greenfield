"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sheet = exports.withFileJobs = exports.jobRelease = exports.voyagePage = exports.lanternPage = exports.jobTypes = exports.of = exports.STOPS = exports.VOYAGE = exports.MAKER = exports.LANTERN = void 0;
exports.jobsOf = jobsOf;
/**
 * EXCEL-IN-1: lanterns with their makers, and voyages with their stops, on the
 * served application, and the pages that bring a workbook of them in. Types a
 * company made this morning; no line of the program names one. Invented names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const change_history_fixture_js_1 = require("./change-history-fixture.js");
const file_import_world_js_1 = require("./file-import-world.js");
const workbook_js_1 = require("./workbook.js");
exports.LANTERN = `${change_history_fixture_js_1.NS}:entity.custom_lantern`;
exports.MAKER = `${change_history_fixture_js_1.NS}:entity.custom_lantern_maker`;
exports.VOYAGE = `${change_history_fixture_js_1.NS}:entity.custom_voyage`;
exports.STOPS = `${change_history_fixture_js_1.NS}:entity.custom_voyage_lines`;
const of = (entity, kind, name) => `${entity.replace(':entity.', `:${kind}.`)}_${name}`;
exports.of = of;
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
const jobTypes = () => [
    {
        kind: 'addRecordType',
        label: 'Lantern maker',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Short code', type: 'text', unique: 'company' },
        ],
    },
    {
        kind: 'addRecordType',
        label: 'Lantern',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Code', type: 'text', unique: 'company' },
            { label: 'Name', type: 'text', required: true },
            { label: 'Lit on', type: 'date' },
            { label: 'Price', ...cad },
            { label: 'Share', type: 'decimal', scale: 4 },
        ],
    },
    {
        kind: 'addLink',
        entity: exports.LANTERN,
        label: 'Maker',
        target: exports.MAKER,
        required: false,
    },
    {
        kind: 'addRecordType',
        label: 'Voyage',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Number', type: 'text', required: true },
            { label: 'Captain', type: 'text' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: exports.VOYAGE,
        label: 'Stops',
        fields: [
            { label: 'Harbour', type: 'text', required: true },
            { label: 'Fee', ...cad },
        ],
    },
];
exports.jobTypes = jobTypes;
const lanternPage = (more = {}) => ({
    kind: 'declareFileImport',
    entity: exports.LANTERN,
    take: true,
    ...more,
});
exports.lanternPage = lanternPage;
const voyagePage = (more = {}) => ({
    kind: 'declareFileImport',
    entity: exports.VOYAGE,
    take: true,
    same: [(0, exports.of)(exports.VOYAGE, 'field', 'number')],
    lineType: exports.STOPS,
    ...more,
});
exports.voyagePage = voyagePage;
const jobRelease = (parts = [(0, exports.lanternPage)(), (0, exports.voyagePage)()]) => (0, file_import_world_js_1.shopRelease)([...(0, exports.jobTypes)(), ...parts]);
exports.jobRelease = jobRelease;
const withFileJobs = (run, release = (0, exports.jobRelease)(), models) => (0, file_import_world_js_1.withShop)((w) => run({ ...w, ...jobsOf(w) }), release, models);
exports.withFileJobs = withFileJobs;
const PRESSES = /name="press" value="([^"]+)"/gu;
function jobsOf(w) {
    const at = (list, company) => w.f.app.baseUrl + w.importPath(list, company);
    const headers = (actor) => ({
        cookie: `northstar-demo-actor=${actor}`,
        'sec-fetch-site': 'same-origin',
    });
    /** A file as a browser sends it, once. */
    const upload = async (list, bytes, name = 'lanterns.xlsx', { actor = 'manager', company } = {}) => {
        const form = new FormData();
        form.set('importAction', 'upload');
        form.set('artifact', new File([new Uint8Array(bytes)], name));
        const answer = await fetch(at(list, company), {
            method: 'POST',
            headers: headers(actor),
            body: form,
        });
        return { status: answer.status, html: await answer.text() };
    };
    /** The form of the columns as the page filled it in. */
    const columnsOf = (html) => {
        const form = [...html.matchAll(/<form[^>]*>([\s\S]*?)<\/form>/gu)]
            .map(([, inner]) => inner)
            .find((inner) => inner.includes('name="importAction" value="check"')) ??
            '';
        strict_1.default.ok(form, (0, file_import_world_js_1.said)(html));
        return {
            ...Object.fromEntries([
                ...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
            ].map(([, name, value]) => [name, value])),
            ...Object.fromEntries([
                ...form.matchAll(/<select (?:id="[^"]*" )?name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gu),
            ].map(([, name, options]) => [
                name,
                /value="([^"]+)" selected/u.exec(options)?.[1] ?? '',
            ])),
        };
    };
    const post = (list, form, how = {}) => w.post(list, form, how.actor, how.company);
    const jobIdOf = (html) => (0, file_import_world_js_1.hidden)(html, 'jobId') ?? /importJob=([0-9a-f-]{36})/u.exec(html)?.[1];
    const look = (list, jobId, { actor, company } = {}) => w.get(`${w.importPath(list, company)}&importJob=${jobId}`, actor);
    /** Looks until it is over, or waits for the person. */
    const settle = async (list, page, how = {}) => {
        // A review without a button has no job to press.
        const jobId = jobIdOf(page.html) ?? '';
        let now = page;
        while (/data-import-checking|data-import-standing="running"/u.test(now.html)) {
            strict_1.default.ok(jobId, (0, file_import_world_js_1.said)(now.html));
            now = await look(list, jobId, how);
        }
        return { ...now, jobId };
    };
    const press = async (list, page, which, how = {}) => {
        const offered = [...page.html.matchAll(PRESSES)].map(([, one]) => one);
        strict_1.default.ok(offered.includes(which), `${which}: ${(0, file_import_world_js_1.said)(page.html)}`);
        return post(list, {
            importAction: 'job',
            jobId: (0, file_import_world_js_1.hidden)(page.html, 'jobId'),
            key: (0, file_import_world_js_1.hidden)(page.html, 'key'),
            press: which,
        }, how);
    };
    return {
        upload,
        columnsOf,
        postForm: post,
        look,
        settle,
        pressJob: press,
        /** The file, its columns as proposed and more, up to the review. */
        review: async (list, file, more = {}, how = {}) => {
            const read = await upload(list, Buffer.isBuffer(file) ? file : (0, workbook_js_1.workbook)(file), how.name, how);
            return settle(list, await post(list, { ...columnsOf(read.html), ...more }, how), how);
        },
    };
}
const sheet = (rows) => [
    { name: 'Lanterns', rows },
];
exports.sheet = sheet;
