"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SMART-LIST-1: what a change writes is settled when it is drafted. Applying a
 * stored change copies it and asks the design alone, so every recorded change
 * gives the same design and the same release for good: after an engine changed a
 * label, gained an entry or lost one, and for changes stored before engines were
 * read through the catalogue.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const first_page_fixture_js_1 = require("../helpers/first-page-fixture.js");
const clocks_fixture_js_1 = require("../helpers/clocks-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const money_out_engine_js_1 = require("../helpers/money-out-engine.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const view_condition_fixture_js_1 = require("../helpers/view-condition-fixture.js");
const NS = 'northstar.app';
const plain = (0, view_condition_fixture_js_1.authoredWith)(false);
const LIST = (0, view_condition_fixture_js_1.at)('surface.custom_money_out_list');
const BILLS = (0, view_condition_fixture_js_1.listOf)(view_condition_fixture_js_1.BILL);
const value = (valueId) => ({ kind: 'engine', schemaVersion: 'v6', valueId });
const definition = (authored) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
const parsed = (input) => {
    const result = (0, index_js_2.parseCustomizationPatch)(JSON.parse(JSON.stringify(input)));
    strict_1.default.ok(result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    return result.patch;
};
const design = (chain, base = plain, recorded = true) => {
    const result = (0, apply_js_1.applyCustomizationPatches)(base, chain, undefined, undefined, undefined, undefined, undefined, recorded);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 500));
    return result.authored;
};
/** Each change as it is recorded, on the design of those before it. */
const drafted = (...changes) => changes.reduce((chain, change) => [
    ...chain,
    (0, index_js_2.recordedChange)(parsed(change), definition(design(chain))),
], []);
const rootOf = (authored) => /"releaseRoot":"([^"]+)"/u.exec(JSON.stringify((0, line_totals_fixture_js_1.rentalApplication)(structuredClone(authored), (0, apply_js_1.customPermissionBindings)(authored))))[1];
const madeList = {
    kind: 'saveListView',
    surface: money_out_engine_js_1.MONEY_OUT,
    listLabel: 'Money out',
    label: 'Late',
    columns: [money_out_engine_js_1.OUT.name, money_out_engine_js_1.OUT.due, money_out_engine_js_1.OUT.late, money_out_engine_js_1.OUT.left, money_out_engine_js_1.OUT.currency],
    sort: [{ column: money_out_engine_js_1.OUT.due, direction: 'ascending' }],
    filters: [],
    conditions: (0, view_condition_fixture_js_1.all)((0, view_condition_fixture_js_1.compare)(value(money_out_engine_js_1.OUT.due), 'lessThan', (0, view_condition_fixture_js_1.today)()), (0, view_condition_fixture_js_1.compare)(value(money_out_engine_js_1.OUT.left), 'greaterThan', (0, view_condition_fixture_js_1.number)('0', 'CAD'))),
    totals: [money_out_engine_js_1.OUT.left],
};
const beside = {
    kind: 'saveListView',
    surface: BILLS,
    label: 'Twenty or more',
    columns: [(0, view_condition_fixture_js_1.at)(`list_column.${view_condition_fixture_js_1.BILL}_list_name`), money_out_engine_js_1.BILL_LATE, money_out_engine_js_1.BILL_TWICE],
    sort: [{ column: money_out_engine_js_1.BILL_LATE, direction: 'descending' }],
    filters: [],
    conditions: (0, view_condition_fixture_js_1.compare)(value(money_out_engine_js_1.BILL_TWICE), 'greaterThan', (0, view_condition_fixture_js_1.number)('20', 'CAD')),
    totals: [money_out_engine_js_1.BILL_TWICE],
};
const asked = {
    kind: 'arrangeLayout',
    surface: LIST,
    order: [money_out_engine_js_1.OUT.name, money_out_engine_js_1.OUT.asked, money_out_engine_js_1.OUT.due, money_out_engine_js_1.OUT.late, money_out_engine_js_1.OUT.left, money_out_engine_js_1.OUT.currency],
};
const inWords = {
    kind: 'arrangeLayout',
    surface: BILLS,
    order: [(0, view_condition_fixture_js_1.at)(`field.${view_condition_fixture_js_1.BILL}_name`), money_out_engine_js_1.BILL_SAID],
};
const chain = drafted(madeList, beside, asked, inWords);
/** The engine as a later version of the platform may have it. */
const { figures, sources } = money_out_engine_js_1.moneyOutEngine;
const later = {
    'other labels, another order and smaller pages': {
        figures: (revision) => figures(revision)
            .map((one) => ({
            ...one,
            label: `${one.label} (new)`,
            limits: { ...one.limits, page: 5 },
        }))
            .reverse(),
        sources: (revision) => sources(revision).map((one) => ({
            ...one,
            label: 'Called something else',
            columns: one.columns
                .map((column) => ({ ...column, label: `${column.label} (new)` }))
                .reverse(),
        })),
    },
    'an entry more': {
        figures: (revision) => figures(revision).flatMap((one) => [
            one,
            { ...one, figureId: `${one.figureId}_more`, label: 'One more' },
        ]),
        sources: (revision) => sources(revision).flatMap((one) => [
            {
                ...one,
                columns: [
                    {
                        columnId: 'acme.moneyout:column.added',
                        label: 'Added',
                        value: { kind: 'text' },
                    },
                    ...one.columns,
                ],
            },
            { ...one, sourceId: `${one.sourceId}_more` },
        ]),
    },
    'every entry gone': { figures: () => [], sources: () => [] },
};
const under = (other, act) => {
    Object.assign(money_out_engine_js_1.moneyOutEngine, other);
    try {
        return act();
    }
    finally {
        Object.assign(money_out_engine_js_1.moneyOutEngine, { figures, sources });
    }
};
(0, node_test_1.test)('a drafted change holds what it takes over of an engine, and nothing sent in does', () => {
    const written = chain.map((change) => change.written);
    strict_1.default.equal(written[0].query, (0, view_condition_fixture_js_1.at)(`query.${view_condition_fixture_js_1.BILL}_list`));
    strict_1.default.deepEqual(written[0].columns.map(({ label }) => label), [
        ...['Name', 'Due', 'Days late', 'Left', 'Currency'],
        ...['What it is', 'Asked for', 'In words'],
    ]);
    strict_1.default.deepEqual(written[0].currencies, [
        { of: money_out_engine_js_1.OUT.left, by: money_out_engine_js_1.OUT.currency },
    ]);
    strict_1.default.deepEqual(written[1].currencies, [
        { of: money_out_engine_js_1.BILL_TWICE, by: money_out_engine_js_1.BILL_TWICE_IN },
    ]);
    strict_1.default.deepEqual(written[1].columns.map(({ columnId }) => columnId), [money_out_engine_js_1.BILL_LATE, money_out_engine_js_1.BILL_TWICE]);
    // The list has all its columns already, so arranging them takes over nothing.
    strict_1.default.equal(written[2], undefined);
    strict_1.default.deepEqual(written[3], {
        columns: [{ columnId: money_out_engine_js_1.BILL_SAID, label: 'In words', sortable: false }],
    });
    // Recording it again changes nothing; what somebody sent in is taken off.
    const parent = definition(plain);
    strict_1.default.equal((0, index_js_1.canonicalize)((0, index_js_2.recordedChange)(chain[0], parent)), (0, index_js_1.canonicalize)(chain[0]));
    strict_1.default.equal('written' in (0, index_js_2.withoutWritten)(chain[0]), false);
    strict_1.default.equal((0, index_js_1.canonicalize)((0, index_js_2.recordedChange)((0, index_js_2.withoutWritten)(chain[0]), parent)), (0, index_js_1.canonicalize)(chain[0]));
    // Members of one set stand on each other.
    const set = (0, index_js_2.recordedChange)(parsed({ kind: 'changeSet', patches: [madeList, beside] }), parent);
    strict_1.default.deepEqual(set.kind === 'changeSet' &&
        set.patches.map((member) => member.written), [written[0], written[1]]);
    // A plain view takes over nothing, so it is recorded as ever.
    const own = parsed({
        ...beside,
        label: 'Plain',
        columns: [beside.columns[0]],
        sort: [],
        conditions: undefined,
        totals: undefined,
    });
    strict_1.default.equal((0, index_js_2.recordedChange)(own, parent), own);
});
(0, node_test_1.test)('how far back a list goes is written into the change that says it', () => {
    // The time engine's rows grow for good; a type with a clock declares them.
    const clocked = {
        ...(0, clocks_fixture_js_1.repairAuthored)(),
    };
    const parent = definition(clocked);
    const made = (0, index_js_2.recordedChange)(parsed({
        kind: 'saveListView',
        surface: 'northstar.time:source.clocked',
        listLabel: 'Hours',
        label: 'All',
        columns: ['northstar.time:column.title'],
        sort: [],
        filters: [],
    }), parent);
    strict_1.default.equal(made.written?.days, 92);
    const change = parsed({
        kind: 'saveListView',
        surface: `${NS}:surface.custom_hours_list`,
        listLabel: 'Hours',
        days: 30,
        label: 'More',
        columns: ['northstar.time:column.title'],
        sort: [],
        filters: [],
    });
    const applied = (0, apply_js_1.applyCustomizationPatches)(clocked, [made]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const second = (0, index_js_2.recordedChange)(change, definition(applied.authored));
    strict_1.default.ok(second.written, 'a change of the days alone is not settled when it is drafted');
    const both = (0, apply_js_1.applyCustomizationPatches)(clocked, [made, second]);
    strict_1.default.equal(both.status, 'applied', JSON.stringify(both));
    const list = both.authored.surfaces.find(({ surfaceId }) => surfaceId === `${NS}:surface.custom_hours_list`).list;
    strict_1.default.equal(list.source.days, 30);
    const far = (0, apply_js_1.applyCustomizationPatches)(clocked, [
        made,
        { ...change, days: 3_000 },
    ]);
    strict_1.default.equal(far.status, 'refused');
});
(0, node_test_1.test)('a recorded change that lost what it took over is refused, never filled in from today', () => {
    const result = (0, apply_js_1.applyCustomizationPatches)(plain, [(0, index_js_2.withoutWritten)(chain[0])], undefined, undefined, undefined, undefined, undefined, true);
    strict_1.default.equal(result.status, 'refused');
});
(0, node_test_1.test)('a change is not compiled for keeping without what it took over', () => {
    const compile = (change) => (0, index_js_2.compileCustomizationCandidate)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)('apps/web/release/app.authored.json', 'northstar.app:package.application'),
        base: plain,
        chain: [change],
        parent: (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application,
    });
    const lost = compile((0, index_js_2.withoutWritten)(chain[0]));
    strict_1.default.equal(lost.status, 'refused');
    strict_1.default.match(lost.message, /could not be written down with it\. Nothing was saved/u);
    // With it the compiler is asked, which wants its own process for this.
    strict_1.default.notEqual(compile(chain[0]).status, 'refused');
});
(0, node_test_1.test)('a label, an entry more and an entry gone change no stored design and no release', () => {
    const now = design(chain);
    const root = rootOf(now);
    for (const [what, other] of Object.entries(later))
        under(other, () => {
            strict_1.default.equal((0, index_js_1.canonicalize)(design(chain)), (0, index_js_1.canonicalize)(now), what);
            strict_1.default.equal(rootOf(now), root, what);
            // Nor is the next change of the company stopped by it.
            const next = parsed({
                kind: 'addField',
                entity: (0, view_condition_fixture_js_1.at)(`entity.${view_condition_fixture_js_1.BILL}`),
                field: { label: 'Shelf', required: false, type: 'text' },
            });
            strict_1.default.ok(design([...chain, next], plain, false));
            // Customize still opens.
            strict_1.default.ok((0, index_js_2.customizationTargets)(definition(now)).lists.length);
        });
});
(0, node_test_1.test)('an upgrade goes on where the company renamed or took off what was written', () => {
    const view = (authored, surfaceId, label) => authored.surfaces.find((one) => one.surfaceId === surfaceId)
        .list.views.find((one) => one.label === label).viewId;
    const renamed = drafted(madeList, beside, asked, inWords, {
        ...madeList,
        surface: LIST,
        listLabel: 'Still to come in',
        view: view(design(chain), LIST, 'Late'),
        label: 'Too late',
    });
    const off = [
        ...renamed,
        ...[
            [LIST, 'Too late', madeList.columns],
            [BILLS, 'Twenty or more', beside.columns],
        ].map(([surface, label, columns]) => parsed({
            kind: 'saveListView',
            surface,
            label,
            columns,
            sort: [],
            filters: [],
            off: true,
            view: view(design(renamed), surface, label),
        })),
        parsed({
            kind: 'arrangeLayout',
            surface: BILLS,
            hide: [money_out_engine_js_1.BILL_LATE, money_out_engine_js_1.BILL_TWICE, money_out_engine_js_1.BILL_SAID],
        }),
    ];
    for (const recorded of [chain, renamed, off]) {
        const now = (0, index_js_1.canonicalize)(design(recorded));
        for (const [what, other] of Object.entries(later))
            under(other, () => {
                const result = (0, upgrade_replay_js_1.replayCustomizationPatches)(plain, recorded);
                strict_1.default.equal(result.status, 'applied', `${what}: ${JSON.stringify(result).slice(0, 400)}`);
                strict_1.default.equal((0, index_js_1.canonicalize)(result.authored), now, what);
            });
    }
});
(0, node_test_1.test)('what a page is told of an engine comes from today, beside the design', () => {
    const now = definition(design(chain));
    const said = (surface) => Object.values((0, index_js_1.enginesInUse)(now).conditionWords[surface]);
    strict_1.default.deepEqual(said(LIST), [
        'Due is before today and Left is more than CAD 0',
    ]);
    under(later['other labels, another order and smaller pages'], () => {
        strict_1.default.deepEqual(said(LIST), [
            'Due (new) is before today and Left (new) is more than CAD 0',
        ]);
        strict_1.default.equal((0, index_js_1.enginesInUse)(now).sources[0].label, 'Called something else');
    });
    under(later['every entry gone'], () => {
        const { sources: none, figures: neither } = (0, index_js_1.enginesInUse)(now);
        strict_1.default.deepEqual([none, neither], [[], []]);
    });
    strict_1.default.equal((0, index_js_1.enginesInUse)(definition(plain)), null);
});
(0, node_test_1.test)('RUNNING-CHARGE-2: a stored “charge so far” still writes the column it wrote', () => {
    const { authored } = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ member: true });
    const surfaceId = `${NS}:surface.custom_agreement_list`;
    const list = (of) => of.surfaces.find((one) => one.surfaceId === surfaceId)
        .list;
    const stored = parsed((0, billing_drafts_fixture_js_1.chargeSoFarView)(authored));
    strict_1.default.equal((0, index_js_2.recordedChange)(stored, definition(authored)), stored);
    const made = design([stored], authored);
    const quote = `${NS}:query.custom_agreement_billing_quote`;
    const column = list(made).columns.at(-1);
    strict_1.default.deepEqual(column, {
        columnId: `${NS}:list_column.custom_agreement_list_custom_agreement_billing_quote`,
        label: 'Charge so far (before tax)',
        orderKey: column.orderKey,
        field: `${NS}:metric.custom_agreement_billing_explanation`,
        role: 'value',
        priority: list(made).columns.length - 1,
        sortable: false,
        format: 'money',
        charge: {
            query: {
                kind: 'queryReference',
                schemaVersion: 'v6',
                targetId: quote,
            },
        },
    });
    strict_1.default.equal(list(made).pageSize, 25);
    strict_1.default.equal(list(made).views.at(-1).layout.columns.at(-1), column.columnId);
    // Whoever reads it meets the one figure of the catalogue.
    const figure = (0, index_js_1.chargeFigureId)(`${NS}:entity.custom_agreement`);
    strict_1.default.deepEqual((0, index_js_1.enginesInUse)(definition(made)).figures.map(({ figureId }) => figureId), [figure]);
    strict_1.default.ok((0, index_js_1.engineCatalogue)(made).figures.has(figure));
});
(0, node_test_1.test)('FIRST-PAGE-1: a stored page that shows Late still applies as it did, and is offered to nobody new', () => {
    const { authored, said } = (0, role_reads_fixture_js_1.shop)(...first_page_fixture_js_1.TRADES, first_page_fixture_js_1.byPromise, first_page_fixture_js_1.officeRole, {
        kind: 'declareFirstPage',
        roleKey: first_page_fixture_js_1.officePage.roleKey,
        parts: ['late', `create ${NS}:surface.custom_jobs_form`],
    });
    strict_1.default.equal(said, null);
    strict_1.default.deepEqual(authored.firstPages, [
        {
            schemaVersion: 'v6',
            roleKey: first_page_fixture_js_1.officePage.roleKey,
            parts: [
                { kind: 'late' },
                { kind: 'create', surface: `${NS}:surface.custom_jobs_form` },
            ],
        },
    ]);
    const offers = (0, index_js_2.customizationTargets)(definition(authored))
        .firstPageOffers;
    for (const { roleKey, parts } of offers)
        strict_1.default.equal(parts.some(({ value: part }) => part === 'late'), roleKey === first_page_fixture_js_1.officePage.roleKey, roleKey);
    // It shows the company's own list of what is due, once there is one.
    strict_1.default.equal((0, index_js_1.lateCard)(authored.surfaces), null);
    const made = (0, role_reads_fixture_js_1.shop)(...first_page_fixture_js_1.TRADES, first_page_fixture_js_1.byPromise, first_page_fixture_js_1.lateList).authored;
    const card = (0, index_js_1.lateCard)(made.surfaces);
    strict_1.default.equal(made.surfaces
        .find(({ surfaceId }) => surfaceId === card.surface)
        .list.views.findIndex(({ viewId }) => viewId === card.view), 0);
});
