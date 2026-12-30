"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** CODE-READ-1: a query in Customize: written, tried with the person's own
 * rows, opened again, copied and taken off, all by the form. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const surface_launcher_js_1 = require("../../apps/web/src/surface-launcher.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const company_query_fixture_js_1 = require("../helpers/company-query-fixture.js");
const { compiled, ...QUERY } = (0, company_query_fixture_js_1.coldKilns)();
const FORM = {
    action: 'draft',
    kind: 'saveLogicBlock',
    ...(0, index_js_2.logicBlockForm)(QUERY),
};
const answer = (rows, title = 'Tall kiln') => ({
    outcome: 'done',
    kind: 'rows',
    complete: true,
    columns: [
        {
            key: 'kiln',
            label: 'Kiln',
            value: { kind: 'record', typeId: 'northstar.app:entity.custom_kilns' },
        },
        { key: 'days', label: 'Days cold', value: { kind: 'count', unit: 'days' } },
    ],
    rows: Array.from({ length: rows }, (_, at) => ({
        rowId: String(at),
        values: { kiln: `record-${String(at)}`, days: String(40 - at) },
        titles: { kiln: title },
    })),
    about: {
        programId: 'cold-kilns',
        label: 'Cold kilns',
        digest: '',
        asAt: '2026-06-30T10:42:00.000Z',
        company: { companyId: 'a', day: '2026-06-30' },
        reader: 'person',
        restsOn: { queryIds: [], fieldIds: [], operationIds: [], companyIds: [] },
        onlyOwn: false,
    },
});
function screen(tried = answer(2), idlePrograms = []) {
    const drafts = [];
    const asked = [];
    const targets = (0, index_js_2.customizationTargets)((0, company_query_fixture_js_1.trades)(...(0, company_query_fixture_js_1.QUERIES)()).authored);
    const service = {
        targets: () => Promise.resolve({ ...targets, idlePrograms }),
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [
                {
                    patchId: '00000000-0000-4000-8000-000000000001',
                    kind: 'saveLogicBlock',
                    state: 'drafted',
                    label: null,
                    createdAt: '2026-06-30T10:00:00.000Z',
                },
            ],
        }),
        checkLogicBlock: () => Promise.resolve({
            status: 'passed',
            examples: [],
            executable: compiled.executable,
        }),
        recordedQuery: (patchId) => Promise.resolve(patchId.endsWith('1') ? (0, company_query_fixture_js_1.coldKilns)() : null),
        draft: (member) => {
            drafts.push(member);
            return Promise.resolve({
                status: 'refused',
                code: 'TEST',
                message: 'Drafted in the test.',
            });
        },
    };
    const show = async (search, submission = null) => (await (0, customize_screen_js_1.renderCustomizeScreen)(service, `/?customize${search}`, submission, '', undefined, (block) => {
        asked.push(block);
        return Promise.resolve({ company: 'Shop A', answer: tried });
    })).html;
    return { show, drafts, asked };
}
(0, node_test_1.default)('a query is tried with the first ten rows of the person who looks, and nothing is drafted', async () => {
    const s = screen(answer(12));
    const page = await s.show('', { ...FORM, intent: 'try' });
    strict_1.default.match(page, /The first 10 of 12 rows, as you may see them in Shop A, as at 10:42 UTC/u);
    strict_1.default.equal(page.match(/<td>Tall kiln<\/td>/gu)?.length, 10);
    strict_1.default.match(page, /<td>40 days<\/td>/u);
    strict_1.default.match(page, /kept nowhere/u);
    strict_1.default.equal(s.asked[0].compiled.executable, compiled.executable);
    strict_1.default.deepEqual(s.drafts, []);
    // What was typed stands in the form again.
    strict_1.default.match(page, /name="looksUp"[^>]*>\{/u);
});
(0, node_test_1.default)('what is not shown is said in one sentence, and a name cannot break out of the page', async () => {
    const kept = await screen((0, index_js_1.companyCodeRefused)('notShown')).show('', {
        ...FORM,
        intent: 'try',
    });
    strict_1.default.match(kept, /This rests on something that is not shown to you\./u);
    const planted = await screen(answer(1, '<script>alert(1)</script>')).show('', { ...FORM, intent: 'try' });
    strict_1.default.doesNotMatch(planted, /<script>alert/u);
    strict_1.default.match(planted, /&lt;script&gt;alert/u);
});
(0, node_test_1.default)('whoever reviews a recorded query sees their own first rows of it', async () => {
    const s = screen();
    strict_1.default.match(await s.show('&queryRows=00000000-0000-4000-8000-000000000001'), /2 rows, as you may see them/u);
    strict_1.default.match(await s.show('&queryRows=00000000-0000-4000-8000-000000000002'), /holds no query/u);
    strict_1.default.match(await s.show(''), /queryRows=00000000-0000-4000-8000-000000000001/u);
});
(0, node_test_1.default)('a query is opened, copied under a new name, drafted, and taken off by clicking', async () => {
    const s = screen();
    const overview = await s.show('');
    strict_1.default.match(overview, /data-program="cold-kilns"/u);
    strict_1.default.doesNotMatch(overview, /data-program-idle/u);
    strict_1.default.match(await screen(answer(2), ['cold-kilns']).show(''), /data-program="cold-kilns">[^<]*<strong data-program-idle>Idle: This rests on a part of the design that is no longer there\./u);
    strict_1.default.match(await s.show('&logicBlock=cold-kilns'), /value="cold-kilns"/u);
    const copy = await s.show('&logicBlock=cold-kilns&copy');
    strict_1.default.match(copy, /firing \(copy\)/u);
    strict_1.default.doesNotMatch(copy, /value="cold-kilns"/u);
    await s.show('', { ...FORM, intent: 'draft' });
    await s.show('', {
        action: 'draft',
        kind: 'removeCompanyRule',
        logicBlockId: 'cold-kilns',
    });
    strict_1.default.deepEqual(s.drafts, [
        { kind: 'saveLogicBlock', block: QUERY },
        { kind: 'removeCompanyRule', logicBlockId: 'cold-kilns' },
    ]);
});
(0, node_test_1.default)('rows a program gave from a part never read as the whole: page, tile, first rows, card and file say it', () => {
    const list = {
        pageSize: 25,
        columns: [{ columnId: 'name', field: 'name', label: 'Skiff', orderKey: 1 }],
        defaultSort: [],
        filters: [],
        views: [],
    };
    const mark = {
        by: 'Skiffs over <their> estimate',
        asAt: '2026-06-30T10:42:00.000Z',
    };
    const page = (workedOut) => (0, component_registry_js_1.renderDeclaredList)({
        base: new URLSearchParams(),
        coverage: {
            schemaVersion: 'v1',
            totalCount: 1,
            returnedCount: 1,
            effectivePageSize: 25,
            pageOffset: 0,
            ...(workedOut && { workedOut }),
        },
        detailHref: () => null,
        exportLimit: null,
        list,
        now: new Date('2026-06-30T12:00:00Z'),
        present: () => 'Tern',
        progressWithheld: null,
        supplyWithheld: null,
        recordLabel: 'Skiff',
        records: [],
        rowActionHref: () => null,
        selectionCell: null,
        state: (0, list_declaration_js_1.readDeclaredListState)(list, new URL('https://example.test/')),
    });
    const OWN = /Only from the records that are your own\./u;
    const BY = /Worked out by “Skiffs over &lt;their&gt; estimate”, a program of your company, as at 2026-06-30 10:42 UTC\./u;
    strict_1.default.doesNotMatch(page(), /Worked out|your own/u);
    strict_1.default.match(page(mark), BY);
    strict_1.default.doesNotMatch(page(mark), OWN);
    const own = { ...mark, onlyOwn: true };
    strict_1.default.match(page(own), BY);
    strict_1.default.match(page(own), OWN);
    const note = (0, index_js_1.workedOutWords)(own);
    const tile = {
        tileId: 'dear',
        label: 'Dear skiffs',
        description: '',
        href: '/',
        count: 1,
        viewLabel: null,
        note,
    };
    const tiles = (0, surface_launcher_js_1.renderLauncherTiles)({ label: 'Today', launcher: { tiles: [] } }, {
        tiles: [tile],
        metrics: [
            {
                metricId: 'over',
                label: 'Over in all',
                href: '/',
                value: '20',
                note,
            },
        ],
        scope: null,
    });
    strict_1.default.equal(tiles.match(new RegExp(OWN.source, 'gu'))?.length, 2, tiles);
    strict_1.default.match((0, surface_launcher_js_1.renderQueuePreview)({
        ...tile,
        preview: {
            list,
            viewId: null,
            rows: [],
            withoutLabels: new Set(),
        },
    }), OWN);
    const [heading, row] = (0, list_declaration_js_1.declaredListCsv)(list, [{ recordId: 'one', values: { name: 'Tern' } }], (_record, _field, value) => String(value), null, new Set(), new Set(), { workedOut: own })
        .trim()
        .split('\r\n');
    strict_1.default.match(heading, OWN);
    strict_1.default.equal(row, 'Tern,');
});
