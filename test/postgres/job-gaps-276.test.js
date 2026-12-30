"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-619 (estimate 120 s)
/**
 * JOB-GAPS-276 on PostgreSQL. A ready-made list brings its prices into a
 * record of the same currency, to the cent; in another currency, or for a
 * person who may not see them, the lines come without a price and it is said.
 * An action that needs a line, a price or a photo is refused in words by every
 * way it is made, and writes nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const engine_press_js_1 = require("../helpers/engine-press.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const job_gaps_276_setup_js_1 = require("../helpers/job-gaps-276-setup.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const published_photo_js_1 = require("../helpers/published-photo.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const PATTERN = 'custom_pattern';
const SHEET = 'custom_sheet';
const FILL = 'custom_sheet_fill_pattern';
const STATE = `northstar.app:derived_state_field.machine.${job_gaps_276_setup_js_1.EXTRA}`;
let made;
const release = () => (made ??= (0, role_reads_fixture_js_1.roleReadsRelease)(...(0, line_fill_fixture_js_1.fillHostPatches)(), ...job_gaps_276_setup_js_1.prices, (0, job_gaps_276_setup_js_1.pricedFill)(), 
// Ben may not see what a line costs, neither on the list nor on the sheet.
(0, role_reads_fixture_js_1.hide)(`${SHEET}_lines`, job_gaps_276_setup_js_1.PRICE_TO), (0, role_reads_fixture_js_1.hide)(`${PATTERN}_lines`, job_gaps_276_setup_js_1.PRICE_FROM), job_gaps_276_setup_js_1.extraTypes, job_gaps_276_setup_js_1.needsTask, job_gaps_276_setup_js_1.needsPrice, job_gaps_276_setup_js_1.needsPhoto));
let shared;
const world = () => (shared ??= shop());
async function shop() {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('job-gaps', release());
    /** A ready-made list that makes one: a frame at 18.50, glass at 4.00 and screws without a price. */
    const kit = async (currency) => {
        const pattern = await w.made(PATTERN, {
            name: 'Door',
            batch: '1',
            ...(currency && { currency }),
        });
        for (const [n, note, amount, price] of [
            ['1', 'Frame', '1', '18.5'],
            ['2', 'Glass', '4', '4'],
            ['3', 'Screws', '8', null],
        ])
            await w.made(`${PATTERN}_lines`, { line_number: n, note, amount, ...(price && { price }) }, { parent: pattern });
        return pattern;
    };
    const sheet = async (pattern, currency) => w.made(SHEET, { name: 'Job', ordered: '2', ...(currency && { currency }) }, { pattern });
    const preview = (who, record) => w.run(who.actor, (view) => w.world.runtime.operationGateway.previewLineFill(view, (0, line_fill_fixture_js_1.id)('operation', 'sheet_fill_pattern'), record));
    /** The lines the fill added, as somebody who sees everything reads them. */
    const lines = async (added) => (await Promise.all(added.map((one) => w.get(w.ana, `${SHEET}_lines`, one))))
        .map((one) => one.values)
        .map((values) => [
        values[(0, line_fill_fixture_js_1.field)('sheet_lines_note')],
        Number(values[(0, line_fill_fixture_js_1.field)('sheet_lines_amount')]),
        values[job_gaps_276_setup_js_1.PRICE_TO] == null ? null : Number(values[job_gaps_276_setup_js_1.PRICE_TO]),
    ])
        .sort();
    const press = async (who, record) => {
        const seen = await preview(who, record);
        const done = await w.invokeAs(who, FILL, seen.input);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        const result = done.capabilityResult;
        return { seen, result, lines: await lines(result.lines) };
    };
    return { ...w, kit, sheet, preview, press };
}
const PRICED = [
    ['Frame', 2, 18.5],
    ['Glass', 8, 4],
    ['Screws', 16, null],
];
const EMPTY = PRICED.map(([note, many]) => [note, many, null]);
(0, node_test_1.default)('the prices of a ready-made list come to the cent where the currency is the same, and are never multiplied', async () => {
    const w = await world();
    const done = await w.press(w.ana, await w.sheet(await w.kit('CAD'), 'CAD'));
    strict_1.default.deepEqual(done.lines, PRICED);
    strict_1.default.equal(done.seen.notes, undefined);
    strict_1.default.equal(done.result.notes, undefined);
});
(0, node_test_1.default)('another currency, or none, leaves the price empty and says so before and after', async () => {
    const w = await world();
    const cad = await w.kit('CAD');
    for (const [pattern, currency, note] of [
        [
            cad,
            'USD',
            '“Price” is left empty on 2 lines: it is in CAD there and in USD here. Nothing is converted.',
        ],
        [
            cad,
            undefined,
            '“Price” is left empty on 2 lines: no currency is chosen here.',
        ],
        [
            await w.kit(),
            undefined,
            '“Price” is left empty on 2 lines: no currency is chosen where it comes from.',
        ],
    ]) {
        const done = await w.press(w.ana, await w.sheet(pattern, currency));
        strict_1.default.deepEqual(done.lines, EMPTY, 'a price came in another currency');
        strict_1.default.deepEqual(done.seen.notes, [note]);
        strict_1.default.deepEqual(done.result.notes, [note]);
    }
});
(0, node_test_1.default)('who may not see the price adds the lines without it, and reads neither the price nor its currency', async () => {
    const w = await world();
    const sheet = await w.sheet(await w.kit('CAD'), 'CAD');
    const done = await w.press(w.ben, sheet);
    strict_1.default.doesNotMatch(JSON.stringify([done.seen, done.result]), /18\.5|CAD/u, 'the price was told to somebody who may not see it');
    strict_1.default.deepEqual(done.lines, EMPTY, 'a hidden price was copied');
    strict_1.default.deepEqual(done.result.notes, [
        '“Price” is left empty: you may not see it, so it is not copied.',
    ]);
});
(0, node_test_1.default)('a price or a currency changed after the review is reviewed again', async () => {
    const w = await world();
    const sheet = await w.sheet(await w.kit('CAD'), 'CAD');
    const seen = await w.preview(w.ana, sheet);
    await w.act(w.ana, SHEET, 'update', sheet, {
        patch: { [(0, line_fill_fixture_js_1.field)('sheet_currency')]: 'USD' },
    });
    await strict_1.default.rejects(w.invokeAs(w.ana, FILL, seen.input), { code: 'lineFill.stalePreview' }, 'prices of the old currency were added');
});
(0, node_test_1.default)('Ask needs a line under Tasks and a price; In order needs a photo; by a request, the assistant and for each its own words', async () => {
    const w = await world();
    const stage = async (recordId) => (await w.get(w.ana, job_gaps_276_setup_js_1.EXTRA, recordId)).values[STATE];
    const extra = async (name, more = {}) => w.made(job_gaps_276_setup_js_1.EXTRA, { name, ...more });
    const press = async (recordId, action, channel) => w.world
        .invoke(`${job_gaps_276_setup_js_1.EXTRA}_action_${action}`, {
        recordId,
        expectedRevision: (await w.get(w.ana, job_gaps_276_setup_js_1.EXTRA, recordId)).revision,
    }, { channel, actor: w.ana.actor })
        .then(({ outcome }) => outcome, (error) => error.message);
    const task = (parent) => w.made(`${job_gaps_276_setup_js_1.EXTRA}_lines`, { line_number: '1', task: 'Fit' }, { parent });
    for (const channel of ['UI', 'AGENT']) {
        const priced = { currency: 'CAD', price: '0' };
        const bare = await extra('E-1', priced);
        strict_1.default.match(await press(bare, 'ask', channel), /^Ask is not possible now\. E-1 has no line under “.*Tasks.*” yet\. Add one first\. Nothing was changed\.$/u, 'an extra without a task was sent');
        // A line that was archived does not count; one that stands does.
        const gone = await task(bare);
        await w.act(w.ana, `${job_gaps_276_setup_js_1.EXTRA}_lines`, 'archive', gone);
        strict_1.default.match(await press(bare, 'ask', channel), /has no line under/u);
        await task(bare);
        strict_1.default.equal(await stage(bare), `northstar.app:state.${job_gaps_276_setup_js_1.EXTRA}_new`);
        // 0 is a price.
        strict_1.default.equal(await press(bare, 'ask', channel), 'succeeded');
        strict_1.default.equal(await stage(bare), `northstar.app:state.${job_gaps_276_setup_js_1.EXTRA}_waiting`);
        const free = await extra('E-2');
        await task(free);
        strict_1.default.equal(await press(free, 'ask', channel), 'Ask is not possible now. “Price” on E-2 is empty. Write it there first. Nothing was changed.', 'an extra without a price was sent');
        strict_1.default.equal(await press(free, 'in_order', channel), '“Photos” is empty. Add a file there first, then press “In order”.', 'it was put in order without a photo');
        await (0, published_photo_js_1.publishedPhoto)({ pool: w.admin }, job_gaps_276_setup_js_1.EXTRA, free);
        strict_1.default.equal(await press(free, 'in_order', channel), 'succeeded');
    }
});
(0, node_test_1.default)('on the pages: the review says why a price is empty, the added lines hold it, and the record page refuses in words', async () => {
    const w = await world();
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: release(),
        port: 0,
    });
    try {
        const page = (local, record) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `northstar.app:surface.${local}_detail`);
            url.searchParams.set('record', record);
            url.searchParams.set(`northstar.app:parameter.${local}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            return url;
        };
        const cookie = `northstar-demo-actor=${w.ana.actor}`;
        const post = async (url, form) => (await fetch(url, {
            method: 'POST',
            redirect: 'manual',
            headers: { cookie, origin: url.origin },
            body: new URLSearchParams(form),
        })).text();
        const hiddenOf = (html, holding) => {
            const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
                .map((m) => m[0])
                .find((f) => f.includes(holding));
            strict_1.default.ok(form, `no form holds ${holding}: ${(0, rate_hires_js_1.words)(html).slice(-600)}`);
            return Object.fromEntries([
                ...form.matchAll(/<(?:input|button)[^>]*name="([^"]+)" value="([^"]*)"/gu),
            ].map((m) => [m[1], m[2].replaceAll('&quot;', '"')]));
        };
        const url = page(SHEET, await w.sheet(await w.kit('CAD'), 'USD'));
        const fillForm = {
            stepButton: (0, engine_press_js_1.placedButton)('fillLines', SHEET, 'detail'),
            stepStage: 'review',
            'ask:from': (0, line_fill_fixture_js_1.id)('operation', 'sheet_fill_pattern'),
        };
        const review = await post(url, fillForm);
        const said = '“Price” is left empty on 2 lines: it is in CAD there and in USD here. Nothing is converted.';
        strict_1.default.ok((0, rate_hires_js_1.words)(review).includes(said), (0, rate_hires_js_1.words)(review).slice(-900));
        const added = await post(url, (0, engine_press_js_1.engineForm)(review, 'review'));
        strict_1.default.match((0, rate_hires_js_1.words)(added), /3 lines were added/u);
        strict_1.default.ok((0, rate_hires_js_1.words)(added).includes(said), (0, rate_hires_js_1.words)(added).slice(-900));
        const same = page(SHEET, await w.sheet(await w.kit('CAD'), 'CAD'));
        const priced = (0, rate_hires_js_1.words)(await post(same, fillForm));
        strict_1.default.match(priced, /Price/u);
        strict_1.default.match(priced, /18\.50?/u);
        strict_1.default.doesNotMatch(priced, /left empty/u);
        const extra = page(job_gaps_276_setup_js_1.EXTRA, await w.made(job_gaps_276_setup_js_1.EXTRA, { name: 'E-9', price: '5' }));
        const html = await (await fetch(extra, { headers: { cookie } })).text();
        const asked = await post(extra, hiddenOf(html, '>Ask<'));
        const refused = asked.includes('confirmationGrant')
            ? await post(extra, hiddenOf(asked, 'confirmationGrant'))
            : asked;
        strict_1.default.match((0, rate_hires_js_1.words)(refused), /E-9 has no line under “.*Tasks.*” yet\./u);
    }
    finally {
        await app.close();
    }
});
