"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUTTON-ACTS-1: the whole catalogue behind a button. Every entry is walked by
 * its place in `STEP_CATALOG` alone, so a new one is in these tests by itself:
 * it can be put behind a button in Customize, it is drawn by the general form
 * and review, and it is refused without its right. An invented entry with every
 * kind of ask, lines and two companies stands on a record type named nowhere in
 * the code.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const made_cost_designs_js_1 = require("../helpers/made-cost-designs.js");
const clocks_fixture_js_1 = require("../helpers/clocks-fixture.js");
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const step_button_js_1 = require("../../apps/web/src/step-button.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const step_catalog_js_1 = require("../../packages/canonical-model/src/step-catalog.js");
const scan_starts_js_1 = require("../../apps/web/src/scan-starts.js");
const tick_actions_js_1 = require("../../packages/canonical-model/src/tick-actions.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const engine_button_words_js_1 = require("../../packages/customization/src/engine-button-words.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const popup_admission_js_1 = require("../../packages/postgres-provider/src/popup-admission.js");
const step_engines_js_1 = require("../../packages/postgres-provider/src/step-engines.js");
const own_company_bills_design_js_1 = require("../helpers/own-company-bills-design.js");
const prepared_design_js_1 = require("../helpers/prepared-design.js");
const reminders_design_js_1 = require("../helpers/reminders-design.js");
const parts_by_section_steps_js_1 = require("../helpers/parts-by-section-steps.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const workflow_flow_text_js_1 = require("../helpers/workflow-flow-text.js");
const workflow_flow_world_js_1 = require("../helpers/workflow-flow-world.js");
const time_corrections_fixture_js_1 = require("../helpers/time-corrections-fixture.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const write_off_designs_js_1 = require("../helpers/write-off-designs.js");
const N = 'northstar.app:';
const KILN = 'custom_kiln_firings';
/** A made-up trade: no line of the program knows of kilns. */
const firings = [
    {
        kind: 'addRecordType',
        label: 'Kiln firings',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Kiln', type: 'text' },
        ],
    },
    {
        kind: 'declareNumbering',
        entity: `${N}entity.${KILN}`,
        label: 'Firing number',
        prefix: 'KF',
        start: '0101',
        earlier: 'inOrder',
    },
];
const design = (steps) => (0, three_in_one_setup_js_1.composeSteps)(steps.map((step, at) => ({
    name: `step ${String(at)}`,
    draft: () => step,
}))).authored;
const kilns = design(firings);
/** A list over what waits for a yes: of requests on a firing. */
const answering = () => {
    const type = `${N}entity.${KILN}`;
    const list = (source, listLabel) => ({
        kind: 'saveListView',
        surface: `northstar.${source}:source.waiting`,
        listLabel,
        label: 'All',
        columns: [`northstar.${source}:column.title`],
        sort: [],
        filters: [],
    });
    return design([
        ...firings,
        {
            kind: 'declareLifecycle',
            entity: type,
            initial: 'Cold',
            states: [{ label: 'Cold' }, { label: 'Hot' }],
            transitions: [{ label: 'Light', from: 'Cold', to: 'Hot' }],
        },
        { kind: 'requireApproval', entity: type, action: 'Light' },
        list('approvals', 'To answer'),
    ]);
};
/** Moulds that belong to a firing, and may go to another one. */
const moulds = design([
    firings[0],
    {
        kind: 'addRecordType',
        label: 'Moulds',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addLink',
        entity: `${N}entity.custom_moulds`,
        label: 'Firing',
        target: `${N}entity.${KILN}`,
    },
    {
        kind: 'declareLinkLater',
        entity: `${N}entity.custom_moulds`,
        links: [`${N}relation.custom_moulds_firing`],
        change: 'yes',
    },
]);
/** A record whose lines are added from another one. */
const fills = (0, line_fill_fixture_js_1.fillFixture)().authored;
/** What a company's design says of the customers a firing is opened to. */
const opened = {
    ...structuredClone(kilns),
    customerLinks: [
        {
            schemaVersion: 'v6',
            definitionId: `${N}link.custom_firing`,
            label: 'See your firing',
            entityId: `${N}entity.${KILN}`,
            contactRelationId: `${N}relation.custom_firing_contact`,
            maximumLifetimeHours: 24,
            purpose: {
                kind: 'view',
                templateId: `${N}template.custom_firing`,
                revisionId: `${N}template_revision.custom_firing`,
                disclosedFieldIds: [`${N}field.${KILN}_name`],
                includeCompanyName: true,
            },
        },
    ],
};
/** BOOKS-GAPS-1: invoices, and the credit note that writes one off. */
const writtenOff = () => {
    const chain = [(0, write_off_designs_js_1.mooringInvoice)()];
    chain.push((0, write_off_designs_js_1.neverPaid)(chain));
    return (0, monthly_books_designs_js_1.booksAuthored)(chain);
};
/** CODE-FLOW-1: two made-up trades with a workflow that proposes and waits. */
const flows = () => {
    const { workflowId, trigger, grants } = (0, workflow_flow_text_js_1.levyOver250)();
    return (0, workflow_flow_world_js_1.flowRelease)([
        {
            kind: 'saveWorkflow',
            workflow: {
                schemaVersion: 'v6',
                workflowId,
                trigger,
                bodyDigest: 'a'.repeat(64),
                grants,
            },
        },
    ]).authored;
};
const DESIGNS = [
    kilns,
    answering(),
    opened,
    moulds,
    fills,
    (0, clocks_fixture_js_1.repairAuthored)(),
    (0, three_in_one_setup_js_1.composeSteps)(parts_by_section_steps_js_1.SECTION_STEPS).authored,
    (0, time_corrections_fixture_js_1.correctionsAuthored)().authored,
    (0, three_in_one_setup_js_1.composeSteps)([
        ...own_company_bills_design_js_1.BEFORE_OWN_BILLS,
        { name: 'Bills between own companies', draft: () => (0, own_company_bills_design_js_1.becomesBill)() },
    ]).authored,
    (0, prepared_design_js_1.preparedAuthored)(),
    (0, reminders_design_js_1.remindersAuthored)(),
    writtenOff(),
    flows(),
    design([
        ...firings,
        {
            kind: 'declareRecordCodes',
            entity: `${N}entity.${KILN}`,
            codes: 'addAndMake',
            camera: 'on',
        },
    ]),
];
(0, node_test_1.default)('a list that comes ready brings its buttons, beside its rows and over the ticked ones', () => {
    for (const [authored, source, wanted] of [
        [
            answering(),
            'northstar.approvals:source.waiting',
            ['row', 'row', 'each', 'each'],
        ],
        [flows(), 'northstar.workflow:source.open', ['row', 'row']],
    ]) {
        const ready = (0, targets_js_1.customizationTargets)(defOf(authored)).lists.find(({ surfaceId }) => surfaceId === source).ofSource.ready[0];
        const after = applied(authored, ...ready.patches);
        const page = after.surfaces.find(({ label, list }) => label === ready.label &&
            list?.source?.sourceId ===
                source);
        const buttons = page.popupActions;
        strict_1.default.deepEqual(buttons.map(({ place, target }) => target.kind === 'tickedRows' ? target.together : place), wanted);
        // Nothing under them is idle, and the design still holds.
        strict_1.default.doesNotThrow(() => (0, index_js_1.normalizeApplicationPackage)({
            ...after,
            package: authored.package,
        }));
        strict_1.default.equal((0, tick_actions_js_1.bindTickActions)(after).length, wanted.filter((one) => one === 'each').length);
    }
});
const defOf = (authored) => authored;
const surfaceOf = (authored, surfaceId) => authored.surfaces.find((one) => one.surfaceId === surfaceId);
const applied = (authored, ...members) => {
    const outcome = (0, index_js_2.applyCustomizationPatches)(authored, members.map((one) => index_js_2.CustomizationPatchSchema.parse(one)));
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome).slice(0, 900));
    return outcome.authored;
};
/** The kilns with a clock that asks, takes a break off and is approved; its
 * buttons are not written, so each has room (TIME-RULES-1). */
const clocked = [
    ...(0, index_js_2.draftTimeEntries)(kilns, { entityId: `${N}entity.${KILN}` }),
    { kind: 'declareTimeCorrections', entity: `${N}entity.${KILN}` },
    {
        kind: 'declareClockAsks',
        entity: `${N}entity.${KILN}`,
        atEnd: [`${N}field.${KILN}_kiln`],
        breakAfter: '5.00',
        breakOff: '0.50',
        approveEvery: 'week',
        approveFrom: '2025-01-06',
    },
];
DESIGNS.push(applied(kilns, ...clocked));
// MADE-COST-1: jobs that gather hours and other costs for what they make.
DESIGNS.push((0, made_cost_designs_js_1.madeCostDesign)());
const entries = Object.values(step_catalog_js_1.STEP_CATALOG).filter((entry) => typeof entry.button !== 'string');
/** Where the designs of this test have an entry; one without any fails here. */
const placeOf = (entry) => {
    for (const authored of DESIGNS) {
        const option = (0, popup_actions_js_1.allPopupOptions)(defOf(authored)).find(({ engine }) => engine?.kind === entry.kind);
        if (option)
            return { authored, option };
    }
    return strict_1.default.fail(`no design of this test has ${entry.kind}: add one`);
};
const command = (option, more = {}) => ({
    option: (0, popup_revision_js_1.popupOptionId)(option),
    label: 'Do it our way',
    inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
    ...more,
});
const COMPANY = (0, node_crypto_1.randomUUID)();
const RECORD = (0, node_crypto_1.randomUUID)();
const viewOf = (authored, releaseId = 'r1') => ({
    release: { releaseId },
    projections: {
        query: {
            payload: {
                queries: authored.queries.map((query) => ({
                    queryId: query.queryId,
                    sourceEntityId: query.sourceEntity?.targetId,
                })),
            },
        },
        surface: {
            payload: {
                surfaces: authored.surfaces.map((surface) => ({
                    surfaceId: surface.surfaceId,
                    dataSourceQueryId: surface.dataSource
                        ?.targetId,
                    ...(surface.popupActions
                        ? { popupActions: (0, popup_actions_js_1.compiledPopups)(defOf(authored), surface) }
                        : {}),
                })),
            },
        },
    },
});
const SAID = 'What follows is said here.';
/** An engine that asks what its entry asks, then reads and runs. */
const engineOf = (entry, did = [], more = {}) => ({
    kind: entry.kind,
    may: () => Promise.resolve(true),
    read: (_view, _thing, answers, { filled }) => {
        did.push('read');
        return Promise.resolve(filled
            ? {
                kind: 'review',
                parts: [
                    {
                        kind: 'changes',
                        rows: [{ label: 'It', now: 'old', becomes: 'new' }],
                    },
                    { kind: 'follows', sentences: [SAID] },
                ],
                agreed: { answers: { ...answers } },
                locks: [],
                run: () => {
                    did.push('run');
                    return Promise.resolve({
                        kind: 'done',
                        says: ['Done.'],
                    });
                },
            }
            : {
                kind: 'ask',
                parts: [
                    { kind: 'facts', rows: [{ label: 'It', value: 'old' }] },
                ],
                starts: {},
                choices: {
                    to: [{ id: 'gate', label: 'Gate' }],
                    place: [
                        { id: 'yard', label: 'Yard' },
                        { id: 'shed', label: 'Shed' },
                    ],
                },
                problem: null,
            });
    },
    ...more,
});
const gatewayOf = (engine, more = {}) => (0, step_engines_js_1.createStepButtonGateway)({
    engines: (0, step_engines_js_1.stepEngines)([engine]),
    receipts: (_view, _operations, key) => Promise.resolve(more.receipts?.(key) ?? false),
    operationGateway: {
        previewTaskEligibility: (_view, operationIds, company) => Promise.resolve((more.eligible?.(operationIds, company) ?? true)
            ? 'eligible'
            : 'denied'),
    },
    queryGateway: {
        invoke: () => Promise.resolve({
            records: [
                {
                    values: more.values ?? {
                        [`${N}field.${KILN}_kiln`]: 'North kiln',
                    },
                },
            ],
        }),
    },
});
const pressOf = (option, revision) => {
    const { place } = revision;
    return {
        surfaceId: option.surface,
        actionId: revision.actionId,
        company: COMPANY,
        recordId: place === 'list' ? null : RECORD,
        rowId: place === 'row' ? RECORD : null,
    };
};
const page = (answer, answers = {}) => (0, step_button_js_1.stepPage)(answer, { rowId: null, answers, search: {} }, { url: '/?page', link: () => null, changes: () => [], requestKey: 'k' });
const GOOD = {
    text: 'Because',
    quantity: '3.5',
    amount: '12.50',
    day: '2026-05-04',
    minute: '2026-05-04T08:00',
    yesNo: 'yes',
    choice: 'gate',
    record: RECORD,
    company: COMPANY,
};
const goodAnswers = ({ button }) => {
    // As many letters as it takes, for a currency or a short name.
    const good = (ask) => ask.type === 'text' && ask.maximumLength
        ? GOOD.text.slice(0, ask.maximumLength)
        : GOOD[ask.type];
    return Object.fromEntries(button.asks.flatMap((ask) => ask.type === 'lines'
        ? ask.asks.map((one) => [`${ask.id}.0.${one.id}`, good(one)])
        : [[ask.id, good(ask)]]));
};
(0, node_test_1.default)('every entry says all a button needs, or in words why it stands behind none', () => {
    for (const [kind, entry] of Object.entries(step_catalog_js_1.STEP_CATALOG)) {
        if (typeof entry.button === 'string') {
            strict_1.default.match(entry.button, /\.$/u, kind);
            strict_1.default.equal((0, step_catalog_js_1.buttonEntry)(kind), null);
            continue;
        }
        const { button } = entry;
        // What pays, posts or sends may run in an import under that same yes.
        strict_1.default.ok(entry.notAStep || entry.onlyByYes, `${kind} says why it is no step of another act`);
        strict_1.default.ok(!entry.proposable, `${kind}: no company rule starts it`);
        for (const words of [button.does, button.again])
            strict_1.default.match(words, /\.$/u, kind);
        strict_1.default.ok(button.reads.length && button.label, kind);
        for (const reason of ['notAllowed', 'notFound', 'changed'])
            strict_1.default.ok(button.refusals[reason], `${kind} has no words for ${reason}`);
        strict_1.default.ok(typeof button.undo === 'string' || (0, step_catalog_js_1.buttonEntry)(button.undo.entry), kind);
        // Money, stock and bookings are compared again under the engine's locks.
        if (entry.posts || entry.onlyByYes)
            strict_1.default.equal(button.compared, 'underLocks', kind);
        strict_1.default.ok(!(entry.onlyByYes && entry.proposable), kind);
    }
});
(0, node_test_1.default)('CODE-FLOW-1: what a workflow may prepare is a closed list, and no answer to a workflow is ever a step, a rule or prepared', () => {
    const all = Object.values(step_catalog_js_1.STEP_CATALOG);
    strict_1.default.deepEqual(all.filter((one) => one.workflowMayPrepare).map(({ kind }) => kind), ['move', 'setField', 'makeRecord']);
    for (const one of all) {
        const answers = typeof one.button !== 'string' && one.button.rightsByRow === true;
        strict_1.default.equal(answers, ['sayYes', 'sayNo', 'stopRun', 'tryAgain'].includes(one.kind), one.kind);
        if (answers)
            strict_1.default.ok(one.onlyByYes &&
                one.notAStep &&
                !one.proposable &&
                !one.workflowMayPrepare, one.kind);
        // Paying, posting and sending wait for a person at the act itself.
        if (one.onlyByYes)
            strict_1.default.ok(!one.workflowMayPrepare, one.kind);
    }
});
for (const entry of entries)
    (0, node_test_1.default)(`${entry.kind}: behind a button in Customize, drawn by the one form and review, refused without its right`, async () => {
        const { authored, option } = placeOf(entry);
        const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
        const after = applied(authored, made);
        strict_1.default.doesNotThrow(() => (0, index_js_1.normalizeApplicationPackage)({
            ...after,
            package: authored.package,
        }));
        const { kind: _kind, ...revision } = made;
        void _kind;
        const said = (0, engine_button_words_js_1.engineButtonSentences)(defOf(after), revision).join(' ');
        strict_1.default.ok(said.includes(entry.button.does));
        // However the company words it: what it really is, and that it posts.
        strict_1.default.ok(said.includes(`Behind it is “${entry.button.label}”.`));
        for (const effect of (0, step_catalog_js_1.stepEffects)(entry))
            strict_1.default.ok(said.includes(effect));
        // The exact right of what was chosen, the engine's own word on who may, or a
        // permission by its name.
        const own = option.target.kind === 'engineAction' &&
            option.target.operationIds.length === 0;
        // One that only opens a window reads nothing here, so no right is named.
        if (entry.button.window)
            strict_1.default.match(said, /The button gives nobody a right\. Whoever may open a page it stands on sees it/u);
        else if (entry.button.ownerOnly)
            strict_1.default.match(said, /The button gives nobody a right\. Only an owner of the business/u);
        else if (entry.button.rightsByRow)
            strict_1.default.match(said, /The button gives nobody a right\. For each row it asks the right of what that row names/u);
        else if (own && entry.button.whoMay)
            strict_1.default.ok(said.includes(`The button gives nobody a right. Only ${entry.button.whoMay}`));
        else
            strict_1.default.match(said, /The button gives nobody a right\. (?:Only who holds “[^”:]+”|Who may do it is asked)/u);
        const press = pressOf(option, revision);
        const view = viewOf(after);
        const did = [];
        // Keys that are not the form's own: its engine says what a form did.
        const engine = engineOf(entry, did, {
            ...(entry.button.keys === 'derived' &&
                !entry.button.inParts && {
                did: () => Promise.resolve(null),
            }),
            ...(entry.button.company && {
                companies: () => Promise.resolve([COMPANY]),
            }),
        });
        const denied = gatewayOf(engine, { eligible: () => false });
        const elsewhere = gatewayOf({
            ...engine,
            may: () => Promise.resolve(false),
        });
        // Where the offer says `any`, the engine's own answer is the whole right.
        const { needs } = option.target;
        if (needs && !entry.button.rightsByRow)
            strict_1.default.match(said, /the exact right of what was chosen is asked again/u);
        // No operation carries the right of an act that only reads, of an owner's
        // own, or of one whose right each row names: its engine alone says no (`may`;
        // `ledger-file-button` and `ai-limits-button` take that right away in the
        // database).
        for (const gateway of own ||
            needs ||
            entry.button.readsOnly ||
            entry.button.ownerOnly ||
            entry.button.rightsByRow
            ? [elsewhere]
            : [denied, elsewhere]) {
            const at = {
                surfaceId: option.surface,
                company: COMPANY,
                recordId: press.recordId,
            };
            strict_1.default.deepEqual(await gateway.offered(view, at), []);
            const answers = goodAnswers(entry);
            for (const answer of [
                await gateway.read(view, press, null),
                await gateway.read(view, press, { answers, search: {} }),
                await gateway.confirm(view, press, answers, {
                    digest: 'a'.repeat(64),
                    proof: null,
                    requestKey: (0, node_crypto_1.randomUUID)(),
                    carry: null,
                }),
            ]) {
                strict_1.default.ok(answer?.kind === 'refused', JSON.stringify(answer));
                strict_1.default.equal(answer.sentence, entry.button.refusals.notAllowed);
                strict_1.default.ok(page(answer).status >= 403);
            }
        }
        strict_1.default.deepEqual(did, [], 'something was read without the right');
        const gateway = gatewayOf(engine);
        const mine = (await gateway.offered(view, {
            surfaceId: option.surface,
            company: COMPANY,
            recordId: press.recordId,
        })).find(({ actionId }) => actionId === revision.actionId);
        strict_1.default.equal(mine?.label, 'Do it our way');
        const answers = goodAnswers(entry);
        const opened = (await gateway.read(view, press, null));
        strict_1.default.equal(opened.kind, entry.button.asks.length ? 'ask' : 'review');
        const form = page(opened).html;
        strict_1.default.match(form, /<h1>Do it our way<\/h1>/u);
        for (const ask of entry.button.asks)
            strict_1.default.ok(form.includes(ask.label), `${ask.label} is not asked`);
        const review = await gateway.read(view, press, { answers, search: {} });
        strict_1.default.ok(review?.kind === 'review', JSON.stringify(review));
        const shown = page(review, answers).html;
        strict_1.default.match(shown, /<td>old<\/td><td>new<\/td>/u);
        strict_1.default.ok(shown.includes(SAID));
        const act = shown.slice(shown.indexOf('data-step-act'));
        strict_1.default.ok(act.includes(`This is “${entry.button.label}”.`));
        strict_1.default.ok(act.includes(entry.button.does));
        for (const effect of (0, step_catalog_js_1.stepEffects)(entry))
            strict_1.default.ok(act.includes(effect));
        strict_1.default.ok(act.includes('data-step-review'), 'it stands under the yes');
        const yes = {
            digest: review.digest,
            proof: null,
            requestKey: (0, node_crypto_1.randomUUID)(),
            carry: null,
        };
        const done = await gateway.confirm(view, press, answers, yes);
        strict_1.default.ok(done?.kind === 'done', JSON.stringify(done));
        strict_1.default.equal(did.filter((one) => one === 'run').length, 1);
        // Another release is another reading.
        const later = await gateway.confirm(viewOf(after, 'r2'), press, answers, yes);
        strict_1.default.ok(later?.kind === 'refused' && later.reason === 'changed');
        strict_1.default.equal(did.filter((one) => one === 'run').length, 1);
    });
/** Every kind of ask, lines, and a right in a second company. */
const SOUTH = (0, node_crypto_1.randomUUID)();
const invented = {
    version: 1,
    on: 'record',
    label: 'Send a firing',
    does: 'It sends a firing to another company.',
    asks: [
        {
            id: 'toCompany',
            label: 'Company',
            type: 'company',
            required: true,
            starts: 'empty',
        },
        {
            id: 'place',
            label: 'Place',
            type: 'choice',
            required: true,
            starts: 'empty',
            after: 'toCompany',
        },
        {
            id: 'lines',
            label: 'What goes',
            type: 'lines',
            most: 3,
            asks: [
                {
                    id: 'item',
                    label: 'Item',
                    type: 'record',
                    required: true,
                    starts: 'empty',
                },
                {
                    id: 'count',
                    label: 'How many',
                    type: 'quantity',
                    required: true,
                    starts: 'empty',
                },
                {
                    id: 'lot',
                    label: 'Lot',
                    type: 'text',
                    required: false,
                    starts: 'empty',
                },
            ],
        },
        {
            id: 'price',
            label: 'Price',
            type: 'amount',
            required: false,
            starts: 'empty',
        },
        {
            id: 'leaves',
            label: 'Leaves on',
            type: 'day',
            required: true,
            starts: 'empty',
        },
        {
            id: 'insured',
            label: 'Insured',
            type: 'yesNo',
            required: true,
            starts: 'empty',
        },
        {
            id: 'note',
            label: 'Note',
            type: 'text',
            required: false,
            starts: 'empty',
            maximumLength: 40,
        },
    ],
    offered: {
        byOperation: ({ operationId }) => operationId === `${N}operation.${KILN}_update`
            ? {
                entityId: `${N}entity.${KILN}`,
                operationIds: [
                    `${N}operation.${KILN}_update`,
                    `${N}operation.${KILN}_create`,
                ],
            }
            : null,
    },
    reads: ['what goes and where'],
    refusals: {
        notAllowed: 'Not yours to send.',
        notFound: 'That firing is not here.',
        changed: 'Something changed.',
        short: 'There is not enough.',
    },
    again: 'A second press finds it sent.',
    undo: 'Send it back.',
    compared: 'underLocks',
    keys: 'derived',
    company: { ask: 'toCompany' },
};
const inventedEntry = (button = invented) => ({
    ...step_catalog_js_1.STEP_CATALOG.moveLine,
    kind: 'sendFiring',
    posts: true,
    onlyByYes: 'posts',
    button,
});
/** The catalogue with one entry more, as an engine of tomorrow adds it. */
async function withEntry(entry, run) {
    const catalog = step_catalog_js_1.STEP_CATALOG;
    catalog.sendFiring = entry;
    try {
        return await run();
    }
    finally {
        delete catalog.sendFiring;
    }
}
(0, node_test_1.default)('an invented act of two companies: every kind of ask, lines, a choice that hangs on another, and a company filled in by its name', () => withEntry(inventedEntry(), async () => {
    const option = (0, popup_actions_js_1.allPopupOptions)(defOf(kilns)).find(({ engine }) => engine?.kind === 'sendFiring');
    const ask = (path) => `${N}ask.${path}`;
    // The company says what goes first, names things its own way, and fills in
    // where it goes and from which kiln.
    const made = (0, popup_revision_js_1.popupCommand)([option], {
        ...command(option),
        label: 'Send to South',
        title: 'Send a firing to South',
        yes: 'Yes, send it',
        inputs: [
            { binding: ask('lines'), source: 'entry', label: 'Pots' },
            { binding: ask('lines.count'), source: 'entry' },
            { binding: ask('lines.item'), source: 'entry', label: 'Pot' },
            { binding: ask('lines.lot'), source: 'entry' },
            { binding: ask('to_company'), source: 'constant', value: 'South' },
            { binding: ask('place'), source: 'entry' },
            { binding: ask('price'), source: 'entry' },
            { binding: ask('leaves'), source: 'entry' },
            {
                binding: ask('insured'),
                source: 'constant',
                value: 'yes',
                asked: true,
            },
            {
                binding: ask('note'),
                source: 'record',
                fieldId: `${N}field.${KILN}_kiln`,
            },
        ],
    });
    const after = applied(kilns, made);
    const { kind: _kind, ...revision } = made;
    void _kind;
    const words = (0, engine_button_words_js_1.engineButtonSentences)(defOf(after), revision).join(' ');
    strict_1.default.match(words, /“Company” is always “South”/u);
    strict_1.default.match(words, /“Insured”, starting with “yes”/u);
    strict_1.default.match(words, /“Note” is always “Kiln” of the record/u);
    const press = pressOf(option, revision);
    const view = viewOf(after);
    const did = [];
    const seen = [];
    const asked = [];
    const engine = engineOf(inventedEntry(), did, {
        companies: () => Promise.resolve([COMPANY]),
        did: () => Promise.resolve(null),
        may: (_view, thing, answers) => {
            asked.push(thing);
            return Promise.resolve(answers.toCompany !== COMPANY);
        },
        read: (_view, _thing, answers, { filled }) => {
            seen.push({ ...answers });
            const places = answers.toCompany === SOUTH ? [{ id: 'yard', label: 'Yard' }] : [];
            if (!filled || answers.place !== 'yard')
                return Promise.resolve({
                    kind: 'ask',
                    parts: [],
                    starts: {},
                    choices: {
                        toCompany: [
                            { id: SOUTH, label: 'South' },
                            { id: COMPANY, label: 'North' },
                        ],
                        place: places,
                        'lines.item': [{ id: RECORD, label: 'Bowl' }],
                    },
                    problem: filled ? 'That place is not theirs.' : null,
                });
            return Promise.resolve({
                kind: 'review',
                parts: [
                    {
                        kind: 'table',
                        title: 'What goes',
                        columns: [
                            { label: 'Item' },
                            { label: 'How many', figures: true },
                        ],
                        rows: [
                            [{ entityId: 'e', recordId: RECORD, label: 'Bowl' }, '3.5'],
                        ],
                    },
                    {
                        kind: 'totals',
                        rows: [
                            { label: 'Value', amount: '12.50', currency: 'CAD' },
                            { label: 'Value', amount: '4.00', currency: 'USD' },
                        ],
                    },
                    {
                        kind: 'withheld',
                        says: 'Their cost is not shown to you.',
                    },
                ],
                agreed: { ...answers },
                locks: [],
                run: () => Promise.resolve({
                    kind: 'done',
                    says: ['Sent.'],
                    made: [{ entityId: 'e', recordId: RECORD, label: 'Transfer 7' }],
                }),
            });
        },
    });
    const gateway = gatewayOf(engine);
    const opened = (await gateway.read(view, press, null));
    strict_1.default.ok(opened.kind === 'ask', JSON.stringify(opened));
    strict_1.default.deepEqual(opened.asks.map(({ label }) => label), ['Pots', 'Place', 'Price', 'Leaves on', 'Insured']);
    const [pots, place] = opened.asks;
    strict_1.default.ok(pots?.type === 'lines' && place?.type === 'choice');
    strict_1.default.deepEqual(pots.lines[0].map(({ id, label }) => [id, label]), [
        ['lines.0.count', 'How many'],
        ['lines.0.item', 'Pot'],
        ['lines.0.lot', 'Lot'],
    ]);
    strict_1.default.equal(pots.lines.length, 3, 'more lines than there may be');
    // South was found by its name, and so its places are offered.
    strict_1.default.deepEqual(place.choices, [{ id: 'yard', label: 'Yard' }]);
    strict_1.default.equal(opened.asks.find(({ label }) => label === 'Insured')?.type, 'yesNo');
    strict_1.default.equal(opened.asks.at(-1).value, 'yes');
    const html = page(opened).html;
    strict_1.default.match(html, /<h1>Send a firing to South<\/h1>/u);
    strict_1.default.match(html, /3 lines at most\./u);
    const good = {
        'lines.0.item': RECORD,
        'lines.0.count': '3.5',
        place: 'yard',
        leaves: '2026-05-04',
        insured: 'no',
        // What nobody asked for, or the company fixed, is not taken from a form.
        toCompany: COMPANY,
        other: 'x',
    };
    const read = (more) => gateway.read(view, press, {
        answers: { ...good, ...more, toCompany: '' },
        search: {},
    });
    for (const [more, problem] of [
        [{ 'lines.0.count': '0' }, /“How many, line 1” is a number above 0/u],
        [{ 'lines.0.count': '1e3' }, /is a number above 0/u],
        [{ 'lines.1.count': '2' }, /Fill in “Pot, line 2”/u],
        [
            Object.fromEntries([1, 2, 3].flatMap((at) => [
                [`lines.${String(at)}.item`, RECORD],
                [`lines.${String(at)}.count`, '1'],
            ])),
            /“Pots” takes 3 lines at most; these are 4\./u,
        ],
        [{ leaves: '2026-02-30' }, /“Leaves on” is a day that exists/u],
        [{ price: '1,50' }, /“Price” is a number above 0/u],
        [{ insured: 'maybe' }, /Say yes or no to “Insured”/u],
        [{ place: 'cellar' }, /That place is not theirs/u],
    ]) {
        const answer = await read(more);
        strict_1.default.ok(answer?.kind === 'ask', JSON.stringify(answer));
        strict_1.default.match(answer.problem, problem);
        strict_1.default.equal(page(answer).status, 422);
    }
    const review = await read({});
    strict_1.default.ok(review?.kind === 'review', JSON.stringify(review));
    const last = seen.at(-1);
    strict_1.default.equal(last.toCompany, SOUTH);
    strict_1.default.equal(last.note, 'North kiln');
    strict_1.default.equal(last.other, undefined);
    const shown = page(review).html;
    strict_1.default.match(shown, /<td>Bowl<\/td><td class="numeric">3\.5<\/td>/u);
    strict_1.default.match(shown, /CAD 12\.50.*USD 4\.00/su);
    strict_1.default.match(shown, /Their cost is not shown to you/u);
    // The act by our name, that it posts, and what the company fixed, also what
    // the form never showed.
    strict_1.default.match(shown, /This is “Send a firing”\. It sends a firing to another company\. <strong data-step-effects>It posts to the books\.<\/strong>/u);
    strict_1.default.match(shown, /<dt>Company<\/dt><dd>South<\/dd>/u);
    strict_1.default.match(shown, /<dt>Insured<\/dt><dd>No<\/dd>/u);
    strict_1.default.match(shown, /<dt>Note[^<]*<\/dt><dd>North kiln<\/dd>/u);
    strict_1.default.match(shown, />Yes, send it<\/button>/u);
    const done = await gateway.confirm(view, press, { ...good, toCompany: '' }, {
        digest: review.digest,
        proof: null,
        requestKey: (0, node_crypto_1.randomUUID)(),
        carry: null,
    });
    strict_1.default.ok(done?.kind === 'done', JSON.stringify(done));
    strict_1.default.match(page(done).html, /Transfer 7/u);
    // The right in the other company is asked with the answers, on this record.
    strict_1.default.ok(asked.every(({ recordId }) => recordId === RECORD));
    const theirs = await gatewayOf({
        ...engine,
        may: (_view, _thing, answers) => Promise.resolve(answers.toCompany !== SOUTH),
    }).read(view, press, { answers: good, search: {} });
    strict_1.default.ok(theirs?.kind === 'refused' && theirs.reason === 'notAllowed');
}));
(0, node_test_1.default)('a yes: the right, then what this form did already, then what was shown, then the engine', async () => {
    const entry = (0, step_catalog_js_1.buttonEntry)('removeTime');
    const { authored, option } = placeOf(entry);
    const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
    const view = viewOf(applied(authored, made));
    const press = pressOf(option, { ...made });
    const answers = { reason: 'Because' };
    let stock = 5;
    let told = [];
    const sent = new Set();
    const engine = engineOf(entry, [], {
        read: () => Promise.resolve({
            kind: 'review',
            parts: [],
            agreed: { stock },
            locks: [],
            run: ({ requestKey, stillAgreed }) => {
                strict_1.default.ok(stillAgreed({ stock }) && !stillAgreed({ stock: stock + 1 }));
                stock -= 1;
                sent.add(requestKey);
                return Promise.resolve({ kind: 'done', says: ['Sent.'] });
            },
        }),
        did: (_view, _thing, key) => Promise.resolve(sent.has(key) ? { kind: 'done', says: told } : null),
    });
    let right = true;
    const gateway = gatewayOf(engine, {
        eligible: () => right,
        receipts: (key) => sent.has(key),
    });
    const review = await gateway.read(view, press, { answers, search: {} });
    strict_1.default.ok(review?.kind === 'review');
    const yes = {
        digest: review.digest,
        proof: null,
        requestKey: (0, node_crypto_1.randomUUID)(),
        carry: null,
    };
    strict_1.default.equal((await gateway.confirm(view, press, answers, yes))?.kind, 'done');
    strict_1.default.equal(stock, 4);
    // The answer was lost; the browser sends the same form. Less is there now, and
    // still it is told what it did, not asked for another yes.
    told = ['4 are left.'];
    const again = await gateway.confirm(view, press, answers, yes);
    strict_1.default.ok(again?.kind === 'done', JSON.stringify(again));
    strict_1.default.match(again.says.join(' '), /done already by this very form.*4 are left/u);
    strict_1.default.equal(stock, 4, 'it was sent twice');
    // Another form with the old yes is not.
    const other = { ...yes, requestKey: (0, node_crypto_1.randomUUID)() };
    const late = await gateway.confirm(view, press, answers, other);
    strict_1.default.ok(late?.kind === 'refused' && late.reason === 'changed');
    strict_1.default.equal(stock, 4);
    // A lost answer is given again also when the right went away since; whoever
    // did nothing is told nothing.
    right = false;
    const since = await gateway.confirm(view, press, answers, yes);
    strict_1.default.ok(since?.kind === 'done', JSON.stringify(since));
    const denied = await gateway.confirm(view, press, answers, other);
    strict_1.default.ok(denied?.kind === 'refused' && denied.reason === 'notFound');
    strict_1.default.doesNotMatch(denied.sentence, /done/u);
    strict_1.default.equal(stock, 4);
    // And when the company took the button off, or the act went.
    right = true;
    const gone = viewOf(applied(authored, made, (0, popup_revision_js_1.popupCommand)([
        (0, popup_actions_js_1.allPopupOptions)(defOf(applied(authored, made))).find(({ existing }) => existing.some(({ actionId }) => actionId === made.actionId)),
    ], {
        ...command(option),
        actionId: made.actionId,
        predecessor: made.revisionId,
        retire: true,
    })));
    strict_1.default.equal((await gateway.confirm(gone, press, answers, yes))?.kind, 'done');
    strict_1.default.equal(await gateway.confirm(gone, press, answers, other), null);
});
(0, node_test_1.default)('a form sent again is not done again, also where nothing it showed has changed', async () => {
    const entry = (0, step_catalog_js_1.buttonEntry)('removeTime');
    const { authored, option } = placeOf(entry);
    const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
    const view = viewOf(applied(authored, made));
    const press = pressOf(option, { ...made });
    const answers = { reason: 'Because' };
    const did = [];
    const gateway = gatewayOf(engineOf(entry, did), {
        receipts: () => did.includes('run'),
    });
    const review = await gateway.read(view, press, { answers, search: {} });
    strict_1.default.ok(review?.kind === 'review');
    const yes = {
        digest: review.digest,
        proof: null,
        requestKey: (0, node_crypto_1.randomUUID)(),
        carry: null,
    };
    for (const again of [false, true]) {
        const said = await gateway.confirm(view, press, answers, yes);
        strict_1.default.ok(said?.kind === 'done');
        strict_1.default.equal(/already by this very form/u.test(said.says.join(' ')), again);
    }
    strict_1.default.equal(did.filter((one) => one === 'run').length, 1, 'the same form did it twice');
});
(0, node_test_1.default)('one form pressed twice at the same moment: the later one says it was done, not that something changed', async () => {
    const entry = (0, step_catalog_js_1.buttonEntry)('removeTime');
    const { authored, option } = placeOf(entry);
    const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
    const view = viewOf(applied(authored, made));
    const press = pressOf(option, { ...made });
    const answers = { reason: 'Because' };
    for (const seenBy of ['the digest', 'the run', 'the reading']) {
        let stock = 5;
        let twin = null;
        const sent = new Set();
        // The other press of the same form finishes after this one has asked.
        const finishes = () => {
            if (twin === null || sent.has(twin))
                return;
            stock -= 1;
            sent.add(twin);
        };
        const engine = engineOf(entry, [], {
            read: () => {
                if (seenBy !== 'the run')
                    finishes();
                return Promise.resolve(seenBy === 'the reading' && twin
                    ? { kind: 'refused', reason: 'notFound' }
                    : {
                        kind: 'review',
                        parts: [],
                        agreed: { stock },
                        locks: [],
                        run: () => {
                            finishes();
                            return Promise.resolve({
                                kind: 'refused',
                                reason: 'changed',
                            });
                        },
                    });
            },
            did: (_view, _thing, key) => Promise.resolve(sent.has(key) ? { kind: 'done', says: ['4 are left.'] } : null),
        });
        const gateway = gatewayOf(engine, { receipts: (key) => sent.has(key) });
        const review = await gateway.read(view, press, { answers, search: {} });
        strict_1.default.ok(review?.kind === 'review');
        twin = (0, node_crypto_1.randomUUID)();
        const later = await gateway.confirm(view, press, answers, {
            digest: review.digest,
            proof: null,
            requestKey: twin,
            carry: null,
        });
        strict_1.default.ok(later?.kind === 'done', `${seenBy}: ${JSON.stringify(later)}`);
        strict_1.default.match(later.says.join(' '), /already by this very form.*4 are/u);
        strict_1.default.equal(stock, 4);
    }
});
(0, node_test_1.default)('a wait that ran out or a broken connection is “not known yet”, with the same yes under the same key; then it is done once', async () => {
    const entry = (0, step_catalog_js_1.buttonEntry)('removeTime');
    const { authored, option } = placeOf(entry);
    const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
    const view = viewOf(applied(authored, made));
    const press = pressOf(option, { ...made });
    const answers = { reason: 'Because' };
    const faults = [
        () => Promise.reject(Object.assign(new Error('x', { cause: { code: '55P03' } }), {})),
        () => Promise.reject(Object.assign(new Error('x'), {
            code: 'INVENTORY_POSTING_LOCK_TIMEOUT',
        })),
        () => Promise.reject(new Error('Connection terminated unexpectedly')),
    ];
    for (const fault of faults)
        for (const at of ['reading', 'run', 'said']) {
            let stock = 5;
            let busy = false;
            const sent = new Set();
            const engine = engineOf(entry, [], {
                read: () => {
                    if (busy && at === 'reading')
                        return fault();
                    return Promise.resolve({
                        kind: 'review',
                        parts: [],
                        agreed: { stock },
                        locks: [],
                        run: ({ requestKey }) => {
                            if (busy && at === 'run')
                                return fault();
                            // An engine that catches the errors of the database itself.
                            if (busy)
                                return Promise.resolve({
                                    kind: 'refused',
                                    reason: 'notKnown',
                                });
                            if (!sent.has(requestKey))
                                stock -= 1;
                            sent.add(requestKey);
                            return Promise.resolve({
                                kind: 'done',
                                says: ['Sent.'],
                            });
                        },
                    });
                },
                did: (_view, _thing, key) => Promise.resolve(sent.has(key) ? { kind: 'done', says: [] } : null),
            });
            const gateway = gatewayOf(engine, { receipts: (key) => sent.has(key) });
            const review = await gateway.read(view, press, { answers, search: {} });
            strict_1.default.ok(review?.kind === 'review');
            const yes = {
                digest: review.digest,
                proof: 'p',
                requestKey: (0, node_crypto_1.randomUUID)(),
                carry: null,
            };
            busy = true;
            const unknown = await gateway.confirm(view, press, answers, yes);
            strict_1.default.ok(unknown?.kind === 'unknown', JSON.stringify(unknown));
            strict_1.default.doesNotMatch(unknown.sentence, /nothing/iu);
            strict_1.default.deepEqual(unknown.yes, yes);
            const shown = (0, step_button_js_1.stepPage)(unknown, { rowId: null, answers, search: {}, yes }, {
                url: '/',
                link: () => null,
                changes: () => [],
                requestKey: (0, node_crypto_1.randomUUID)(),
            });
            strict_1.default.equal(shown.status, 409);
            for (const [name, value] of [
                ['stepDigest', yes.digest],
                ['stepProof', 'p'],
                ['stepKey', yes.requestKey],
                ['ask:reason', 'Because'],
            ])
                strict_1.default.ok(shown.html.includes(`name="${name}" value="${value}"`), `${name} is not the same`);
            // To look only comes first; the yes stands under what it really does.
            strict_1.default.match(shown.html, /value="edit".*Look again.*This is “Remove time”.*data-step-same-yes/su);
            // Looking again while nobody knows is no other answer.
            if (at === 'reading') {
                const looked = await gateway.read(view, press, { answers, search: {} }, true, yes);
                strict_1.default.equal(looked?.kind, 'unknown');
                // And where no yes was given yet, nothing is said of one.
                const first = await gateway.read(view, press, { answers, search: {} });
                strict_1.default.ok(first?.kind === 'refused' && first.reason === 'busy');
                strict_1.default.doesNotMatch(first.sentence, /done/u);
            }
            // The first press ends meanwhile, or never came: the same yes, once.
            busy = false;
            strict_1.default.equal((await gateway.confirm(view, press, answers, yes))?.kind, 'done');
            strict_1.default.equal((await gateway.confirm(view, press, answers, yes))?.kind, 'done');
            strict_1.default.equal(stock, 4);
            const looked = await gateway.read(view, press, null, true, yes);
            strict_1.default.ok(looked?.kind === 'done', 'looking again tells it was done');
        }
    // A fault of ours is no such answer.
    const broken = gatewayOf(engineOf(entry, [], { read: () => Promise.reject(new Error('ours')) }));
    await strict_1.default.rejects(broken.confirm(view, press, answers, {
        digest: 'd',
        proof: null,
        requestKey: (0, node_crypto_1.randomUUID)(),
        carry: null,
    }), /ours/u);
});
(0, node_test_1.default)('a right that went away between the comparison and the write is told as that', async () => {
    const entry = (0, step_catalog_js_1.buttonEntry)('removeTime');
    const { authored, option } = placeOf(entry);
    const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
    const view = viewOf(applied(authored, made));
    const press = pressOf(option, { ...made });
    const answers = { reason: 'Because' };
    const gateway = gatewayOf(engineOf(entry, [], {
        read: () => Promise.resolve({
            kind: 'review',
            parts: [],
            agreed: {},
            locks: [],
            run: () => Promise.reject(Object.assign(new Error('current policy denied operation x'), {
                code: 'SEMANTIC_OPERATION_POLICY_DENIED',
            })),
        }),
    }));
    const seen = await gateway.read(view, press, { answers, search: {} });
    strict_1.default.ok(seen?.kind === 'review', JSON.stringify(seen));
    const late = await gateway.confirm(view, press, answers, {
        digest: seen.digest,
        proof: null,
        requestKey: (0, node_crypto_1.randomUUID)(),
        carry: null,
    });
    strict_1.default.ok(late?.kind === 'refused', JSON.stringify(late));
    // This entry says the same of what is not theirs and of what is not there.
    strict_1.default.equal(late.reason, 'notFound');
    strict_1.default.equal(late.sentence, entry.button.refusals.notAllowed);
});
(0, node_test_1.default)('a fault while asking whether it was done is never a “no”', async () => {
    const { company: _company, ...rest } = invented;
    void _company;
    for (const keys of ['derived', 'form']) {
        const entry = inventedEntry({ ...rest, keys, asks: [invented.asks[6]] });
        await withEntry(entry, async () => {
            const option = (0, popup_actions_js_1.allPopupOptions)(defOf(kilns)).find(({ engine }) => engine?.kind === 'sendFiring');
            const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
            const view = viewOf(applied(kilns, made));
            const press = pressOf(option, { ...made });
            const answers = { note: 'x' };
            const did = [];
            let broken = false;
            const gateway = gatewayOf(engineOf(entry, did, {
                // It was made, and its name in the other company cannot be read.
                did: () => broken
                    ? Promise.reject(new Error('no name for you'))
                    : Promise.resolve(null),
            }), { receipts: () => keys === 'form' && did.includes('run') });
            const review = await gateway.read(view, press, { answers, search: {} });
            strict_1.default.ok(review?.kind === 'review');
            const yes = {
                digest: review.digest,
                proof: null,
                requestKey: (0, node_crypto_1.randomUUID)(),
                carry: null,
            };
            const first = await gateway.confirm(view, press, answers, yes);
            strict_1.default.equal(first?.kind, 'done');
            broken = true;
            const again = await gateway.confirm(view, press, answers, yes);
            // The receipt of the form's own key says it; keys made from it do not.
            strict_1.default.equal(again?.kind, keys === 'form' ? 'done' : 'unknown');
            strict_1.default.doesNotMatch(JSON.stringify(again), /Something changed/u);
            strict_1.default.equal(did.filter((one) => one === 'run').length, 1);
        });
    }
});
(0, node_test_1.default)('a form keeps its key until it has done its work', () => {
    const requestKey = (0, node_crypto_1.randomUUID)();
    const button = {
        actionId: 'a',
        label: 'x',
        title: 'x',
        yes: 'x',
        place: 'row',
    };
    const yes = { digest: 'd', proof: 'p', requestKey, carry: null };
    const html = (answer) => (0, step_button_js_1.stepPage)(answer, { rowId: null, answers: { a: 'b' }, search: {}, yes }, { url: '/', link: () => null, changes: () => [], requestKey }).html;
    const forms = (page) => page
        .split('<form')
        .slice(1)
        .map((one) => one.includes(`name="stepKey" value="${requestKey}"`));
    strict_1.default.deepEqual(forms(html({
        kind: 'review',
        button,
        act: { label: 'x', does: 'x', effects: [], fixed: [] },
        parts: [],
        digest: 'd',
        proof: null,
    })), [true, true]);
    strict_1.default.deepEqual(forms(html({
        kind: 'ask',
        button,
        parts: [],
        asks: [],
        hints: [],
        problem: null,
    })), [true]);
    const refused = html({
        kind: 'refused',
        button,
        reason: 'changed',
        sentence: 'x',
    });
    strict_1.default.deepEqual(forms(refused), [true]);
    strict_1.default.match(refused, /name="stepDigest" value="d"/u);
    // Done: the button on that page starts another form.
    strict_1.default.deepEqual(forms(html({
        kind: 'done',
        button,
        says: [],
        more: 'x',
        goesOn: null,
        digest: 'd',
    })), [false]);
});
(0, node_test_1.default)('an act in parts that ends early says what the parts before did, whatever ended it', async () => {
    const entry = (0, step_catalog_js_1.buttonEntry)('giveNumbers');
    const { authored, option } = placeOf(entry);
    const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
    const view = viewOf(applied(authored, made));
    const press = pressOf(option, { ...made });
    let right = true;
    let none = false;
    const engine = engineOf(entry, [], {
        soFar: ({ given }) => [`${given} got a number.`],
        read: () => Promise.resolve(none
            ? { kind: 'nothing', says: 'None is left.' }
            : {
                kind: 'review',
                parts: [],
                agreed: {},
                locks: null,
                run: () => Promise.resolve({ kind: 'done', says: ['Done.'] }),
            }),
    });
    const gateway = gatewayOf(engine, { eligible: () => right });
    const review = await gateway.read(view, press, { answers: {}, search: {} });
    strict_1.default.ok(review?.kind === 'review');
    const go = () => gateway.confirm(view, press, {}, {
        digest: review.digest,
        proof: null,
        requestKey: (0, node_crypto_1.randomUUID)(),
        carry: JSON.stringify({ given: '25' }),
    });
    strict_1.default.equal((await go())?.kind, 'done');
    none = true;
    const ended = await go();
    strict_1.default.ok(ended?.kind === 'nothing');
    strict_1.default.deepEqual(ended.before, ['25 got a number.']);
    right = false;
    const denied = await go();
    strict_1.default.ok(denied?.kind === 'refused' && denied.reason === 'notAllowed');
    strict_1.default.deepEqual(denied.before, ['25 got a number.']);
});
(0, node_test_1.default)('a button that changed since it was shown is read again; one whose act went or changed is idle and stops nothing', async () => {
    const { company: _company, ...rest } = invented;
    void _company;
    const plain = { ...rest, keys: 'form' };
    const entry = inventedEntry({ ...plain, asks: [invented.asks[6]] });
    await withEntry(entry, async () => {
        const [option] = (0, popup_actions_js_1.allPopupOptions)(defOf(kilns)).filter(({ engine }) => engine?.kind === 'sendFiring');
        const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
        const after = applied(kilns, made);
        const press = pressOf(option, { ...made });
        const gateway = gatewayOf(engineOf(entry));
        const answers = { note: 'x' };
        const at = {
            surfaceId: press.surfaceId,
            company: COMPANY,
            recordId: RECORD,
        };
        const review = await gateway.read(viewOf(after), press, {
            answers,
            search: {},
        });
        strict_1.default.ok(review?.kind === 'review');
        // Retitled between showing and pressing, in a release that says the same.
        const [now] = (0, popup_actions_js_1.allPopupOptions)(defOf(after)).filter(({ engine }) => engine?.kind === 'sendFiring');
        const renamed = applied(after, (0, popup_revision_js_1.popupCommand)([now], {
            ...command(now),
            label: 'Send all of it',
            actionId: made.actionId,
            predecessor: made.revisionId,
        }));
        const late = await gateway.confirm(viewOf(renamed), press, answers, {
            digest: review.digest,
            proof: null,
            requestKey: (0, node_crypto_1.randomUUID)(),
            carry: null,
        });
        strict_1.default.ok(late?.kind === 'refused' && late.reason === 'changed');
        // An ask more in the entry: the stored button is no yes to that.
        const more = inventedEntry({ ...plain, asks: invented.asks.slice(5) });
        strict_1.default.notEqual((0, popup_actions_js_1.buttonContract)(more), (0, popup_actions_js_1.buttonContract)(entry));
        const idleIn = async (authored) => {
            strict_1.default.deepEqual(await gateway.offered(viewOf(authored), at), []);
            strict_1.default.equal(await gateway.read(viewOf(authored), press, null), null);
            // The company's next change, about something else, goes through.
            const next = applied(authored, {
                kind: 'addField',
                entity: `${N}entity.${KILN}`,
                field: { label: 'Glaze', type: 'text' },
            });
            strict_1.default.doesNotThrow(() => (0, index_js_1.normalizeApplicationPackage)({
                ...next,
                package: kilns.package,
            }));
            // Its old changes are played again on the next version of the platform.
            applied(kilns, made);
            return (0, popup_actions_js_1.allPopupOptions)(defOf(authored)).filter(({ existing }) => existing.some(({ actionId }) => actionId === made.actionId));
        };
        const [changed] = await withEntry(more, () => idleIn(after));
        strict_1.default.ok(changed && !changed.idle);
        const catalog = step_catalog_js_1.STEP_CATALOG;
        delete catalog.sendFiring;
        const [gone] = await idleIn(after);
        strict_1.default.match(gone.idle, /not there for these records any more/u);
        strict_1.default.throws(() => (0, popup_revision_js_1.popupCommand)([gone], command(gone)), /not there/u);
        const retired = applied(after, (0, popup_revision_js_1.popupCommand)([gone], {
            ...command(gone),
            actionId: made.actionId,
            predecessor: made.revisionId,
            retire: true,
        }));
        strict_1.default.equal((0, popup_actions_js_1.allPopupOptions)(defOf(retired)).filter(({ idle }) => idle).length, 0);
    });
});
(0, node_test_1.default)('an engine turned on for a page that has three buttons of its own, now and at an upgrade', () => {
    const steps = [
        ...firings.slice(0, 1),
        ...['One', 'Two', 'Three'].map((label) => ({ label })),
    ];
    const [base] = [design(steps.slice(0, 1))];
    const surface = `${N}surface.${KILN}_detail`;
    let authored = base;
    const chain = [];
    for (const { label } of steps.slice(1)) {
        const option = (0, popup_actions_js_1.popupOptions)(defOf(authored), surfaceOf(authored, surface)).find(({ target }) => target.kind === 'update');
        const made = (0, popup_revision_js_1.popupCommand)([option], {
            ...command(option),
            label,
            inputs: [{ binding: option.fields[0].id, source: 'entry' }],
        });
        chain.push(made);
        authored = applied(authored, made);
    }
    // The numbers of its list, and a fourth button of the page, as Save writes them.
    const turnedOn = index_js_2.CustomizationPatchSchema.parse(firings[1]);
    const numbers = (0, index_js_2.withEngineButtons)(turnedOn, authored, applied(authored, turnedOn));
    const numbered = applied(authored, numbers);
    const button = surfaceOf(numbered, `${N}surface.${KILN}_list`)
        .popupActions;
    strict_1.default.deepEqual(button.map(({ label, status }) => [label.text, status]), [['Give numbers', 'active']]);
    // Played again, the same bytes: a later rename still finds what it changed.
    const again = applied(base, ...chain, numbers);
    strict_1.default.deepEqual(surfaceOf(again, `${N}surface.${KILN}_list`).popupActions, button);
    const [option] = (0, popup_actions_js_1.popupOptions)(defOf(numbered), surfaceOf(numbered, `${N}surface.${KILN}_list`));
    const renamed = (0, popup_revision_js_1.popupCommand)([option], {
        ...command(option),
        label: 'Number the old firings',
        actionId: button[0].actionId,
        predecessor: button[0].revisionId,
    });
    const after = applied(base, ...chain, numbers, renamed);
    strict_1.default.equal(surfaceOf(after, `${N}surface.${KILN}_list`)
        .popupActions[0].label.text, 'Number the old firings');
    // Changed or taken off by the company, it stays so when the engine changes.
    const more = applied(after, {
        kind: 'declareNumbering',
        entity: `${N}entity.${KILN}`,
        prefix: 'KF',
        start: '0201',
        earlier: 'inOrder',
    });
    strict_1.default.equal(surfaceOf(more, `${N}surface.${KILN}_list`)
        .popupActions.length, 1);
});
(0, node_test_1.default)('an act whose keys are derived says itself what a form did, and one that asks for a company says which there are', () => withEntry(inventedEntry(), () => {
    const engine = engineOf(inventedEntry());
    strict_1.default.throws(() => (0, step_engines_js_1.stepEngines)([engine]), /does not say what a form did already/u);
    const did = () => Promise.resolve(null);
    strict_1.default.throws(() => (0, step_engines_js_1.stepEngines)([{ ...engine, did }]), /does not say which companies/u);
    const whole = { ...engine, did, companies: () => Promise.resolve([]) };
    strict_1.default.equal((0, step_engines_js_1.stepEngines)([whole]).of('sendFiring'), whole);
    strict_1.default.throws(() => (0, step_engines_js_1.stepEngines)([whole, whole]), /two engines/u);
}));
(0, node_test_1.default)('the rights of an act that asks for a company are asked in the one answered, on a record no company owns too', () => withEntry(inventedEntry(), async () => {
    const option = (0, popup_actions_js_1.allPopupOptions)(defOf(kilns)).find(({ engine }) => engine?.kind === 'sendFiring');
    const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
    const view = viewOf(applied(kilns, made));
    const press = {
        ...pressOf(option, { ...made }),
        company: null,
    };
    const engine = engineOf(inventedEntry(), [], {
        companies: () => Promise.resolve([COMPANY, SOUTH]),
        did: () => Promise.resolve(null),
    });
    const gateway = gatewayOf(engine, {
        eligible: (_operations, company) => company === SOUTH,
    });
    const at = { ...press, actionId: undefined };
    strict_1.default.equal((await gateway.offered(view, at)).length, 1);
    strict_1.default.equal((await gateway.read(view, press, null))?.kind, 'ask');
    const answers = goodAnswers(inventedEntry());
    const there = await gateway.read(view, press, {
        answers: { ...answers, toCompany: SOUTH },
        search: {},
    });
    strict_1.default.equal(there?.kind, 'review');
    const here = await gateway.read(view, press, { answers, search: {} });
    strict_1.default.ok(here?.kind === 'refused' && here.reason === 'notAllowed');
}));
(0, node_test_1.default)('a row is named by its source, and may stand for no record', async () => {
    const entry = (0, step_catalog_js_1.buttonEntry)('removeTime');
    const { authored, option } = placeOf(entry);
    const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
    strict_1.default.equal(made.place, 'row');
    const view = viewOf(applied(authored, made));
    const seen = [];
    const gateway = gatewayOf(engineOf(entry, [], {
        may: (_view, thing) => {
            seen.push(thing);
            return Promise.resolve(true);
        },
    }));
    const press = {
        ...pressOf(option, { ...made }),
        recordId: null,
    };
    const at = (rowId) => gateway.read(view, { ...press, rowId }, null);
    strict_1.default.equal((await at('2026-05:line/7'))?.kind, 'ask');
    strict_1.default.equal(seen[0].rowId, '2026-05:line/7');
    for (const rowId of [null, '', 'a b', 'x'.repeat(201)])
        strict_1.default.equal(await at(rowId), null, String(rowId));
    // RECORD-PARTS-1: the same act on the same row where it stands in a part.
    const inPart = {
        ...made,
        place: 'part',
        part: 'part/11111111-1111-4111-8111-111111111111',
    };
    const partView = viewOf(applied(authored, inPart));
    const pressed = (rowId) => gateway.read(partView, { ...press, rowId }, null);
    strict_1.default.equal((await pressed('2026-05:line/7'))?.kind, 'ask');
    strict_1.default.equal(await pressed(null), null);
});
(0, node_test_1.default)('what a scan starts is said on the button, reads in words and is one button only', () => {
    const { authored, option } = placeOf(entries.find(({ kind }) => kind === 'addCode'));
    const when = {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'equal',
        left: {
            kind: 'field',
            schemaVersion: 'v6',
            fieldId: `${N}field.${KILN}_kiln`,
            select: 'value',
        },
        right: {
            kind: 'literal',
            schemaVersion: 'v6',
            scalar: { kind: 'text', value: 'North' },
        },
    };
    const scan = { on: 'record', at: ['anyPage'], when };
    const make = (more) => (0, popup_revision_js_1.popupCommand)([option], popup_revision_js_1.PopupCommandSchema.parse(command(option, more)));
    const made = make({ scan });
    const after = applied(authored, made);
    const { kind: _kind, ...revision } = made;
    void _kind;
    const said = (0, engine_button_words_js_1.scanStartSentences)(defOf(after), revision).join(' ');
    strict_1.default.match(said, /It starts when a record of this page is scanned/u);
    strict_1.default.match(said, /only where/u);
    strict_1.default.match(said, /still waits for one press/u);
    strict_1.default.equal((0, popup_actions_js_1.sameScanStart)([made, make({ scan })])?.[0], made);
    // Another condition, or a tag alone, is another start.
    for (const other of [
        { on: 'record', at: ['link'], when },
        { on: 'record', at: ['anyPage'] },
    ])
        strict_1.default.equal((0, popup_actions_js_1.sameScanStart)([made, make({ scan: other })]), null);
    // What it asks is no record: nothing scanned can answer it.
    strict_1.default.throws(() => make({ scan: { on: 'page', fills: option.fields[0].id } }), /cannot be answered by a scan/u);
    strict_1.default.ok(!('scan' in make({})));
});
(0, node_test_1.default)('a scan starts every act of a record page, and one that goes on at the sign-in only where there is one', async () => {
    const ofRecord = entries.filter(({ button }) => button.on === 'record');
    for (const kind of ['changeLink', 'markSent', 'dateLot', 'customerAccess'])
        strict_1.default.ok(ofRecord.some((entry) => entry.kind === kind), kind);
    for (const entry of ofRecord) {
        const { authored, option } = placeOf(entry);
        const made = (0, popup_revision_js_1.popupCommand)([option], popup_revision_js_1.PopupCommandSchema.parse(command(option, { scan: { on: 'record', at: ['anyPage'] } })));
        const { kind: _kind, ...revision } = made;
        void _kind;
        const after = applied(authored, made);
        const started = (signIn, may = true) => (0, scan_starts_js_1.startsOfRecord)(viewOf(after), {
            stepButtons: gatewayOf({
                ...engineOf(entry),
                may: () => Promise.resolve(may),
                ...(entry.button.keys === 'derived' &&
                    !entry.button.inParts && { did: () => Promise.resolve(null) }),
                ...(entry.button.company && {
                    companies: () => Promise.resolve([COMPANY]),
                }),
            }),
            signIn,
            read: () => Promise.resolve({ archived: false }),
            tasks: () => Promise.resolve(new Set()),
            holds: () => Promise.resolve(false),
        }, { surfaceId: option.surface, popupActions: [{ revision }] }, COMPANY, {
            entityId: '',
            recordId: RECORD,
            href: `/?record=${RECORD}`,
            label: 'It',
        }, 'anyPage');
        const [one, ...more] = await started(true);
        strict_1.default.deepEqual(more, [], entry.kind);
        // An address that opens what the button opens: the press waits there.
        strict_1.default.equal(new URL(one.href, 'http://x').searchParams.get('start'), revision.actionId, entry.kind);
        strict_1.default.equal((await started(false)).length, entry.button.onward ? 0 : 1, entry.kind);
        strict_1.default.deepEqual(await started(true, false), [], entry.kind);
    }
});
(0, node_test_1.default)('a button of a window stands on a page, on a list or on every page, and once', () => {
    const entry = (0, step_catalog_js_1.buttonEntry)('openCamera');
    // The design as it was before its change brought the button.
    const { authored: brought } = placeOf(entry);
    const authored = {
        ...brought,
        surfaces: brought.surfaces.map(({ popupActions, ...surface }) => {
            const rest = (popupActions ?? []).filter(({ target }) => target.kind !== 'engineAction' || target.action !== entry.kind);
            return { ...surface, ...(rest.length && { popupActions: rest }) };
        }),
    };
    const optionOf = (design, page) => (0, popup_actions_js_1.allPopupOptions)(defOf(design)).find(({ surface, engine }) => surface === page && engine?.kind === entry.kind);
    const [detail, list] = [
        `${N}surface.${KILN}_detail`,
        `${N}surface.${KILN}_list`,
    ];
    /** The pages with their buttons, as a release holds them. */
    const everywhere = (design, camera = true) => (0, popup_actions_js_1.everyPageButtons)({
        recordCodes: [{ entityId: 'any', camera }],
        surfaces: design.surfaces.map((surface) => ({
            ...surface,
            popupActions: (surface.popupActions ?? []).map((revision) => ({ revision })),
        })),
    }).map(({ revision, address }) => [revision.label.text, address]);
    const make = (design, page, more = {}) => {
        const option = optionOf(design, page);
        return (0, popup_revision_js_1.popupCommand)([option], popup_revision_js_1.PopupCommandSchema.parse(command(option, more)));
    };
    strict_1.default.equal(make(authored, detail).place, undefined);
    strict_1.default.equal(make(authored, list).place, 'list');
    const all = make(authored, detail, { everyPage: true, label: 'Read a tag' });
    strict_1.default.equal(all.place, 'everyPage');
    // Not put there it stands on its own page alone.
    strict_1.default.deepEqual(everywhere(applied(authored, make(authored, list))), []);
    const on = applied(authored, all);
    strict_1.default.deepEqual(everywhere(on), [['Read a tag', '/scan-camera']]);
    strict_1.default.deepEqual(everywhere(on, false), []);
    // A second one, kept on another page, is the same window: it shows once.
    // Customize says so and drafts none.
    const second = make(on, list, { everyPage: true });
    const twice = applied(on, second);
    strict_1.default.equal(everywhere(twice).length, 1);
    strict_1.default.match((0, index_js_2.engineButtonsProblem)(second, twice), /“Read a tag” does the same and stands on every page already/u);
    strict_1.default.equal((0, index_js_2.engineButtonsProblem)(all, on), null);
    // Moved to its page, or taken off, it leaves every page.
    const moving = {
        actionId: all.actionId,
        predecessor: all.revisionId,
    };
    strict_1.default.deepEqual(everywhere(applied(on, make(on, detail, moving))), []);
    strict_1.default.deepEqual(everywhere(applied(on, make(on, detail, { ...moving, retire: true }))), []);
    // What acts on a record stands on no other page.
    const { authored: other, option } = placeOf((0, step_catalog_js_1.buttonEntry)('removeTime'));
    strict_1.default.throws(() => (0, popup_revision_js_1.popupCommand)([option], command(option, { everyPage: true })), /does not stand on every page/u);
    const forged = index_js_2.CustomizationPatchSchema.parse({
        ...(0, popup_revision_js_1.popupCommand)([option], command(option)),
        place: 'everyPage',
    });
    strict_1.default.match((0, index_js_2.engineButtonsProblem)(forged, applied(other, forged)), /does not stand in that place/u);
});
(0, node_test_1.default)('the camera brings its button to every page once, and never again', () => {
    const eye = index_js_2.CustomizationPatchSchema.parse({
        kind: 'declareRecordCodes',
        entity: `${N}entity.${KILN}`,
        codes: 'add',
        camera: 'on',
    });
    const brought = (design, change = eye) => ((0, index_js_2.withEngineButtons)(change, design, applied(design, change)).buttons ?? []).filter(({ target }) => target.kind === 'engineAction' && target.action === 'openCamera');
    const [button, ...more] = brought(kilns);
    strict_1.default.deepEqual(more, []);
    strict_1.default.equal(button.place, 'everyPage');
    strict_1.default.equal(button.surface, `${N}surface.${KILN}_detail`);
    // Turned on for another type too, there is one still.
    const on = applied(kilns, (0, index_js_2.withEngineButtons)(eye, kilns, applied(kilns, eye)));
    const item = index_js_2.CustomizationPatchSchema.parse({
        kind: 'declareRecordCodes',
        entity: `${N}entity.item`,
        codes: 'add',
        camera: 'on',
    });
    strict_1.default.deepEqual(brought(on, item), []);
    // Nor when it was moved to its own page, or taken off.
    const { place: _place, ...stands } = button;
    void _place;
    for (const changed of [
        { ...stands, revisionId: (0, node_crypto_1.randomUUID)(), predecessor: button.revisionId },
        {
            ...button,
            revisionId: (0, node_crypto_1.randomUUID)(),
            predecessor: button.revisionId,
            status: 'retired',
        },
    ])
        strict_1.default.deepEqual(brought(applied(on, { kind: 'addPopupActionRevision', ...changed }), item), []);
});
(0, node_test_1.default)('a button stands where its act can, and nowhere else', () => {
    const { authored, option } = placeOf((0, step_catalog_js_1.buttonEntry)('removeTime'));
    const made = (0, popup_revision_js_1.popupCommand)([option], command(option));
    for (const place of ['record', 'line', 'list', 'tickedRows']) {
        const change = index_js_2.CustomizationPatchSchema.parse({ ...made, place });
        strict_1.default.match((0, index_js_2.engineButtonsProblem)(change, applied(authored, change)), /does not stand in that place/u);
    }
    // RECORD-PARTS-1: a part is a place, once it stands on this page and shows
    // what the button acts on; a button cannot be drafted into any other.
    const inPart = index_js_2.CustomizationPatchSchema.parse({
        ...made,
        place: 'part',
        part: 'part/11111111-1111-4111-8111-111111111111',
    });
    strict_1.default.match((0, index_js_2.engineButtonsProblem)(inPart, applied(authored, inPart)) ?? '', /The part this button stands in is not on the page/u);
});
(0, node_test_1.default)('100 record types and 100 buttons: the design is walked once for all entries', () => {
    let walks = 0;
    const types = Array.from({ length: 100 }, (_, at) => `custom_type_${String(at)}`);
    const operations = types.map((type) => ({
        operationId: `${N}operation.${type}_correct`,
        timeClock: { operation: 'correct', entityId: `${N}entity.${type}` },
    }));
    const digest = 'a'.repeat(64);
    const def = {
        fields: [],
        queries: types.map((type) => ({
            queryId: `${N}query.${type}_get`,
            sourceEntity: { targetId: `${N}entity.${type}` },
        })),
        surfaces: types.map((type) => ({
            surfaceId: `${N}surface.${type}_detail`,
            surfaceRole: 'record',
            label: type,
            dataSource: { targetId: `${N}query.${type}_get` },
            slots: [{ slot: 'commandBar', slotId: `${N}slot.${type}` }],
            popupActions: [
                {
                    actionId: `${N}action.custom_${type}`,
                    status: 'active',
                    surface: `${N}surface.${type}_detail`,
                    place: 'row',
                    target: {
                        kind: 'engineAction',
                        action: 'correctTime',
                        operationIds: [`${N}operation.${type}_correct`],
                        contractVersion: digest,
                    },
                    inputs: [],
                },
            ],
        })),
        get operations() {
            walks += 1;
            return operations;
        },
    };
    // What acts on the rows of an engine is there for every design.
    const always = (0, step_catalog_js_1.buttonOffers)({}).size;
    strict_1.default.equal((0, step_catalog_js_1.buttonOffers)(def).size, always + 100);
    strict_1.default.equal(walks, 1);
    // An act that offers itself by the whole design walks nothing more: it looks
    // things up in what the one walk found, and may stand on two types.
    walks = 0;
    void withEntry(inventedEntry({
        ...invented,
        offered: {
            byDesign: ({ operationsOf, fieldsOf, part }) => {
                strict_1.default.equal(operationsOf('x', 'createRecordEffect').length, 0);
                strict_1.default.equal(fieldsOf('x').length, 0);
                strict_1.default.equal(part('surfaces').length, 100);
                return [
                    { entityId: `${N}entity.${types[0]}`, operationIds: ['a'] },
                    { entityId: `${N}entity.${types[1]}`, operationIds: ['a', 'b'] },
                    { sourceId: 'made.up:source.rows', operationIds: ['a'] },
                ];
            },
        },
    }), () => {
        const offers = (0, step_catalog_js_1.buttonOffers)(def);
        strict_1.default.equal(offers.size, always + 101);
        strict_1.default.equal(offers.get(`${N}entity.${types[1]}`).length, 3);
        strict_1.default.equal(offers.get('made.up:source.rows').length, 1);
    });
    strict_1.default.equal(walks, 1);
    walks = 0;
    for (const surface of def.surfaces)
        (0, popup_actions_js_1.compiledPopups)(def, surface);
    strict_1.default.equal(walks, 0, 'a change walks the design for each button');
});
(0, node_test_1.default)('an act says in the platform’s words that it pays, posts, sends, books or moves stock', () => {
    strict_1.default.deepEqual((0, step_catalog_js_1.stepEffects)({}), []);
    strict_1.default.deepEqual((0, step_catalog_js_1.stepEffects)({ posts: true, onlyByYes: 'posts', also: ['movesStock'] }), ['It posts to the books.', 'It moves stock.']);
    strict_1.default.deepEqual((0, step_catalog_js_1.stepEffects)({ onlyByYes: 'pays', also: ['books'] }), [
        'It pays money.',
        'It books, or changes what is booked.',
    ]);
    strict_1.default.deepEqual((0, step_catalog_js_1.stepEffects)({ onlyByYes: 'sends' }), [
        'It sends something out of the company.',
    ]);
});
/** What an engine's own file reaches for, as far as its text tells. */
const REACHES = [
    ['posts', /planJournalEntries|ledger_plan|postingGateway|journal_entr/u],
    [
        'movesStock',
        /inventory[-_]posting|InventoryPosting|stock_transfer|transferStock|stockMovement/u,
    ],
    ['pays', /payment-run|runPayments|card-?charge/iu],
    ['sends', /document-email|outbound-mail|sendMail/iu],
    ['books', /resource_assignments|booking-commitments/u],
    ['givesAccess', /customer_access|staff-identity|role_assignments/u],
];
(0, node_test_1.default)('an act whose engine asks the whole right, and a fourth button in a place, need a reader of their own', () => {
    const withOne = (entry) => {
        const { authored, option } = placeOf(entry);
        const { needs } = option.target;
        const after = applied(authored, (0, popup_revision_js_1.popupCommand)([option], command(option)));
        return { after, needs, option };
    };
    for (const kind of ['removeTime', 'dateLot']) {
        const { after, needs } = withOne((0, step_catalog_js_1.buttonEntry)(kind));
        strict_1.default.equal(needs, kind === 'dateLot' ? 'any' : undefined);
        const reader = (0, popup_actions_js_1.engineButtonsReader)(defOf(after).surfaces);
        strict_1.default.equal(reader, needs ? popup_actions_js_1.OWN_RIGHT_ACTION_SURFACE_READER : popup_actions_js_1.ENGINE_ACTION_SURFACE_READER);
        // An older program is told so; it never shows a button it cannot judge.
        strict_1.default.match((0, popup_admission_js_1.popupDeclarationProblem)(defOf(after), {
            surfaces: defOf(after).surfaces.filter((surface) => 'popupActions' in surface),
        }, reader - 1), /needs a newer reader/u);
    }
    const { after } = withOne((0, step_catalog_js_1.buttonEntry)('removeTime'));
    const [one] = defOf(after).surfaces.flatMap((surface) => surface.popupActions ??
        []);
    const many = (count) => (0, popup_actions_js_1.engineButtonReader)(Array.from({ length: count }, () => one));
    strict_1.default.deepEqual([many(0), many(3), many(4)], [0, popup_actions_js_1.ENGINE_ACTION_SURFACE_READER, popup_actions_js_1.OWN_RIGHT_ACTION_SURFACE_READER]);
});
/** An answer of type `record` is read for its shape only; that this person could
 * have been offered it is the engine's to ask. Where each one is proved: an ask
 * that is not here has no proof yet. */
const FORGED = 'a record answer that could not have been offered is refused';
const FORGED_IN = {
    'changeLink.to': 'change-link-button',
    'mergeDuplicate.other': 'change-link-button',
    'moveToCompany.fromPlace': 'company-moves-step',
    'moveToCompany.toPlace': 'company-moves-step',
    'moveToCompany.goods.item': 'company-moves-step',
    'countLine.what': 'scan-units-clicks',
    'moveCode.to': 'record-codes',
};
(0, node_test_1.default)('every ask for a record has a test that forges its answer', () => {
    const asked = Object.keys(step_catalog_js_1.STEP_CATALOG).flatMap((kind) => ((0, step_catalog_js_1.buttonEntry)(kind)?.button.asks ?? []).flatMap((ask) => 'asks' in ask
        ? ask.asks
            .filter(({ type }) => type === 'record')
            .map(({ id }) => `${kind}.${ask.id}.${id}`)
        : ask.type === 'record'
            ? [`${kind}.${ask.id}`]
            : []));
    strict_1.default.deepEqual(asked.sort(), Object.keys(FORGED_IN).sort());
    for (const file of new Set(Object.values(FORGED_IN)))
        strict_1.default.ok((0, node_fs_1.readFileSync)(`test/postgres/${file}.test.ts`, 'utf8').includes(FORGED), file);
});
(0, node_test_1.default)('every entry says truly what it does, compared with what its operations and its engine reach for', () => {
    const folder = 'packages/postgres-provider/src/';
    const sources = (0, node_fs_1.readdirSync)(folder)
        .filter((name) => !['step-engines.ts', 'serving-gateways.ts'].includes(name))
        .filter((name) => name.endsWith('.ts'))
        .map((name) => (0, node_fs_1.readFileSync)(folder + name, 'utf8'))
        .filter((text) => /\bStepEngine\b/u.test(text));
    const all = Object.values(step_catalog_js_1.STEP_CATALOG);
    for (const entry of all) {
        const said = new Set((0, step_catalog_js_1.stepEffects)(entry));
        const says = (effect) => said.has((0, step_catalog_js_1.stepEffects)({ also: [effect] })[0]);
        if (entry.posts)
            strict_1.default.ok(says('posts'), entry.kind);
        if (entry.family === 'booking')
            strict_1.default.ok(says('books'), entry.kind);
        const button = (0, step_catalog_js_1.buttonEntry)(entry.kind);
        if (!button)
            continue;
        const engines = sources.filter((text) => text.includes(`'${entry.kind}'`));
        strict_1.default.equal(engines.length, 1, `${entry.kind} has one engine file`);
        for (const [effect, reaches] of REACHES)
            if (reaches.test(engines[0]))
                strict_1.default.ok(says(effect), `${entry.kind} does not say: ${effect}`);
        const { authored, option } = placeOf(button);
        const rests = authored.operations.filter(({ operationId }) => option.target.operationIds.includes(String(operationId)));
        if (button.button.ownerOnly) {
            // By an owner's own hand and no other way; its page is a live query.
            strict_1.default.deepEqual([entry.proposable, entry.ticked, entry.onRow, entry.family], [undefined, undefined, undefined, 'engine'], entry.kind);
            strict_1.default.match(engines[0], /mayChange\(\)/u, entry.kind);
            strict_1.default.equal(rests.length, 0, entry.kind);
            continue;
        }
        if (button.button.readsOnly) {
            // It writes nothing: it rests on a live query, whose right it takes, and
            // its engine reaches for nothing that writes.
            const { operationIds } = option.target;
            strict_1.default.deepEqual(operationIds.map((id) => authored.queries.some(({ queryId, lifecycle }) => queryId === id && lifecycle !== 'retired')), [true], entry.kind);
            strict_1.default.deepEqual((0, step_catalog_js_1.stepEffects)(entry), [], entry.kind);
            strict_1.default.doesNotMatch(engines[0], /operationGateway|mediation|INSERT|UPDATE|DELETE/u, `${entry.kind} writes`);
            continue;
        }
        // Its receipts are found by those operations. One that rests on none has
        // to say itself what a form did already, or a lost answer is done twice.
        if (!rests.length && !button.button.onward)
            strict_1.default.match(engines[0], /\bdid\b/u, `${entry.kind} says what it did`);
        if (button.button.rightsByRow) {
            // Each row names the act and with it the right: the button rests on no
            // operation, and says the most that any of those acts may do.
            strict_1.default.deepEqual(rests, [], entry.kind);
            strict_1.default.ok(says('posts'), entry.kind);
            continue;
        }
        // One without any says so: its own right is asked, and `any` or `whoMay`
        // marks it.
        strict_1.default.ok(rests.length ||
            button.button.whoMay ||
            option.target.needs === 'any', entry.kind);
        for (const operation of rests) {
            if (operation.documentPosting || operation.openItem)
                strict_1.default.ok(says('posts'), entry.kind);
            if (operation.lineStock)
                strict_1.default.ok(says('movesStock'), entry.kind);
        }
    }
});
(0, node_test_1.default)('a value of the record that is not there is asked where the act needs it; a reworded question keeps its own name for whoever approves', async () => {
    const { company: _company, ...rest } = invented;
    void _company;
    const note = { ...invented.asks[6], required: true };
    const entry = inventedEntry({ ...rest, keys: 'form', asks: [note] });
    await withEntry(entry, async () => {
        const option = (0, popup_actions_js_1.allPopupOptions)(defOf(kilns)).find(({ engine }) => engine?.kind === 'sendFiring');
        const from = option.sources.find(({ label }) => label === 'Kiln');
        const made = (0, popup_revision_js_1.popupCommand)([option], {
            ...command(option),
            label: 'Cancel',
            yes: 'Back',
            inputs: [
                {
                    binding: option.fields[0].id,
                    source: 'record',
                    fieldId: from.id,
                    label: 'Customer name',
                },
            ],
        });
        const after = applied(kilns, made);
        const { kind: _kind, ...revision } = made;
        void _kind;
        const said = (0, engine_button_words_js_1.engineButtonSentences)(defOf(after), revision).join(' ');
        strict_1.default.match(said, /“Customer name” \(Note\) is always “Kiln” of the record/u);
        strict_1.default.match(said, /Behind it is “Send a firing”.*It posts to the books\./u);
        const press = pressOf(option, revision);
        const view = viewOf(after);
        // There: nothing is asked, and the review names it.
        const there = await gatewayOf(engineOf(entry)).read(view, press, null);
        strict_1.default.ok(there?.kind === 'review', JSON.stringify(there));
        strict_1.default.deepEqual(there.act.fixed, [
            { label: 'Note (“Customer name”)', value: 'North kiln' },
        ]);
        strict_1.default.match(page(there).html, /It posts to the books\..*>Back<\/button>/su);
        // Empty, or not for this person to read: asked, and then it goes on.
        const gateway = gatewayOf(engineOf(entry), { values: {} });
        const asked = await gateway.read(view, press, null);
        strict_1.default.ok(asked?.kind === 'ask', JSON.stringify(asked));
        strict_1.default.deepEqual(asked.asks.map(({ label }) => label), ['Customer name']);
        const answers = { note: 'South kiln' };
        const review = await gateway.read(view, press, { answers, search: {} });
        strict_1.default.ok(review?.kind === 'review', JSON.stringify(review));
        const done = await gateway.confirm(view, press, answers, {
            digest: review.digest,
            proof: null,
            requestKey: (0, node_crypto_1.randomUUID)(),
            carry: null,
        });
        strict_1.default.equal(done?.kind, 'done');
    });
});
(0, node_test_1.default)('a name a browser sent never comes back as part of the page', () => {
    const entry = (0, step_catalog_js_1.buttonEntry)('removeTime');
    const button = {
        actionId: 'a',
        label: 'x',
        title: 'x',
        yes: 'x',
        place: 'row',
    };
    const { html } = (0, step_button_js_1.stepPage)({
        kind: 'review',
        button,
        act: { label: entry.button.label, does: 'x', effects: [], fixed: [] },
        parts: [],
        digest: 'd',
        proof: null,
    }, { rowId: null, answers: { '"><b id="own">': 'v' }, search: {} }, { url: '/', link: () => null, changes: () => [], requestKey: 'k' });
    strict_1.default.doesNotMatch(html, /<b id=/u);
    strict_1.default.match(html, /name="ask:&quot;&gt;&lt;b/u);
});
(0, node_test_1.default)('a form is read by its own names, and nothing else is one', () => {
    strict_1.default.equal((0, step_button_js_1.readStepSubmission)({}), null);
    strict_1.default.equal((0, step_button_js_1.readStepSubmission)({ stepButton: 'a', stepStage: 'confirm' }), null);
    strict_1.default.deepEqual((0, step_button_js_1.readStepSubmission)({
        stepButton: 'a',
        stepStage: 'review',
        'ask:lines.0.item': 'x',
        'find:lines.0.item': 'bow',
    }), {
        actionId: 'a',
        rowId: null,
        step: 'review',
        answers: { 'lines.0.item': 'x' },
        search: { 'lines.0.item': 'bow' },
        yes: { digest: '', proof: null, requestKey: '', carry: null },
    });
});
