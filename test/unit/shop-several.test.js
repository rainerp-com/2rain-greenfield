"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SHOP-PLAN-2: the change `addWorkPlan` with several machines and people at
 * once, for two trades: what it adds, what it refuses, and that the form, the
 * assistant's draft and the approver's text say the same.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const work_plan_form_js_1 = require("../../apps/web/src/work-plan-form.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const timeline_admission_js_1 = require("../../packages/postgres-provider/src/timeline-admission.js");
const work_plan_js_1 = require("../../apps/web/src/work-plan.js");
const several_shop_js_1 = require("../helpers/several-shop.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const work_plan_shop_js_1 = require("../helpers/work-plan-shop.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const rows = (d, key) => d[key];
const trades = [several_shop_js_1.FABRICATION, several_shop_js_1.BAYS].map((trade) => {
    const chain = (0, several_shop_js_1.severalChain)(base, trade, { clock: trade === several_shop_js_1.FABRICATION });
    const before = (0, work_plan_shop_js_1.applied)(base, chain);
    const revision = (0, several_shop_js_1.severalPlan)(base, chain, trade);
    const after = (0, work_plan_shop_js_1.applied)(base, [
        ...chain,
        revision,
    ]);
    return { trade, chain, before, revision, after };
});
const [fab, bays] = trades;
(0, node_test_1.default)('two trades name several places in one change; it adds no right and no action', () => {
    for (const { before, after, revision } of trades) {
        for (const key of [
            'entities',
            'fields',
            'relations',
            'permissions',
            'operations',
        ])
            strict_1.default.deepEqual(rows(after, key), rows(before, key), key);
        strict_1.default.equal((0, index_js_1.timelineReader)(revision.body), index_js_1.WORK_PLAN_PLACES_READER);
        const manifest = {
            surfaces: rows(after, 'surfaces')
                .filter((s) => s.surfaceId === revision.surfaceId)
                .map((s) => ({
                ...s,
                lifecycle: 'retired',
                dataSourceQueryId: revision.body.listQuery.queryId,
            })),
        };
        strict_1.default.equal((0, timeline_admission_js_1.timelineBindingsProblem)(manifest, index_js_1.WORK_PLAN_PLACES_READER, {}), null);
        strict_1.default.match(String((0, timeline_admission_js_1.timelineBindingsProblem)(manifest, index_js_1.WORK_PLAN_PLACES_READER - 1, {})), /reader floor/u);
    }
    // Without the new parts nothing of them is stored, at the reader it had.
    const plain = (0, index_js_2.draftWorkPlan)((0, index_js_2.workPlanOffers)(fab.before), (0, work_plan_shop_js_1.planInput)(several_shop_js_1.FABRICATION.shop));
    strict_1.default.equal((0, index_js_1.timelineReader)(plain.body), index_js_1.WORK_PLAN_READER);
    strict_1.default.doesNotMatch(JSON.stringify(plain), /also|anyOf|whole|clockedBy|startField/u);
});
(0, node_test_1.default)('each refusal names what to choose', () => {
    const offers = (0, index_js_2.workPlanOffers)(fab.before);
    const { also, ...choices } = several_shop_js_1.FABRICATION.choices;
    const refused = (more, words) => strict_1.default.throws(() => (0, index_js_2.draftWorkPlan)(offers, {
        ...(0, work_plan_shop_js_1.planInput)(several_shop_js_1.FABRICATION.shop),
        ...choices,
        also,
        ...more,
    }), words);
    refused({ also: [also[0], also[0]] }, /Choose each link once: one for the first machine or person/u);
    refused({ withRelationId: (0, work_plan_shop_js_1.id)('relation', 'job_waits_for') }, /Choose two different links/u);
    refused({ also: [{ ...also[0], hoursFieldId: '' }] }, /Choose the hours for “Welder one”: where the plan chooses who does it, the hours say on each Job/u);
    refused({ also: [{ ...also[0], anyOf: (0, work_plan_shop_js_1.id)('option', 'bay_kind_lift') }] }, /Choose a listed field for who can do it/u);
    refused({ whole: 'nothing' }, /Choose a listed field for what is not cut/u);
    for (const own of ['due', 'not_before', 'fixed_date', 'ordered_on'])
        refused({ startFieldId: (0, work_plan_shop_js_1.id)('field', `job_${own}`) }, /The planned start and end need two dates of their own/u);
    refused({ endFieldId: (0, work_plan_shop_js_1.id)('field', 'job_planned_start') }, /The planned start and end need two dates of their own/u);
    // A date by which this record follows another is that rule's to write.
    const followed = (0, work_plan_shop_js_1.applied)(base, [
        ...bays.chain,
        ...(0, several_shop_js_1.handovers)().map((one) => (0, line_host_fixture_js_1.patch)(one)),
    ]);
    const handover = structuredClone(followed);
    rows(handover, 'recordFollowers')[0].date.to = (0, work_plan_shop_js_1.id)('field', 'repair_planned_start');
    const written = (d) => (0, index_js_2.workPlanOffers)(d)
        .find((o) => o.entityId === (0, work_plan_shop_js_1.id)('entity', 'repair'))
        .written.map((x) => x.id);
    strict_1.default.ok(written(followed).includes((0, work_plan_shop_js_1.id)('field', 'repair_planned_start')));
    strict_1.default.ok(!written(handover).includes((0, work_plan_shop_js_1.id)('field', 'repair_planned_start')));
});
(0, node_test_1.default)('a date by which money, a booking or another rule goes is held; one that is only shown is not', () => {
    const start = (0, work_plan_shop_js_1.id)('field', 'job_planned_start');
    const end = (0, work_plan_shop_js_1.id)('field', 'job_planned_end');
    const [entity] = [(0, work_plan_shop_js_1.id)('entity', 'job')];
    const path = { kind: 'field', fieldId: end };
    // Each rule names the date where the schema of its kind has it.
    const rules = {
        'an invoice that collects what was earned by it': {
            documentGenerations: [
                { target: { sources: [{ entityId: entity, earnedFieldId: end }] } },
            ],
        },
        'a stored amount': {
            derivedDecimals: [
                {
                    expression: { kind: 'duration', from: { fieldId: start }, to: path },
                },
            ],
        },
        'the same amount as it is served': {
            operations: [
                { inputContract: { derivedFields: [{ expression: { to: path } }] } },
            ],
        },
        'a price list chosen by it': {
            catalogPricing: { lists: [{ headerDateFieldId: end }] },
        },
        'a billing rule': {
            billingPlans: [{ bindings: { agreedInterval: { endFieldId: end } } }],
        },
        'a booking that starts from it': {
            surfaces: [
                { composition: { actions: [{ inputs: [{ periodFrom: { end } }] }] } },
            ],
        },
        'a posting dated by it': {
            operations: [{ documentPosting: { roles: { effectiveAt: end } } }],
        },
        'an automation': { workflows: [{ trigger: { fieldId: end } }] },
        'a follow rule that writes it': {
            recordFollowers: [{ date: { from: 'x', to: end } }],
        },
        'a kind of rule nobody has built yet': { newKind: [{ [end]: 'by' }] },
    };
    for (const [what, rule] of Object.entries(rules))
        strict_1.default.ok((0, index_js_1.datesHeldElsewhere)(rule).has(end), what);
    const shown = {
        fields: [{ fieldId: end }],
        queries: [{ selections: [{ field: { targetId: end } }] }],
        // As it is served: beside the queries, not in one of them.
        groupedReports: [{ revision: { columns: [{ fieldId: end }] } }],
        surfaces: [
            {
                form: { fields: [{ fieldId: end }] },
                list: { columns: [{ field: end }], filters: [{ field: end }] },
                composition: { fields: [{ field: end }] },
                report: { groupBy: [{ fieldId: end }] },
                recordImport: { fields: [{ fieldId: end }] },
                presentation: { fields: [{ fieldId: end }] },
            },
        ],
        recordFollowers: [{ date: { from: end } }],
        documentGenerations: [{ target: { header: [{ from: end }] } }],
    };
    strict_1.default.equal((0, index_js_1.datesHeldElsewhere)(shown).has(end), false);
    strict_1.default.equal((0, index_js_1.datesHeldElsewhere)(fab.after).has(end), false);
    // Handed on by a rule, as far as three followers: held where the last one
    // decides something, and by nothing else.
    const [one, two, three] = [1, 2, 3].map((n) => (0, work_plan_shop_js_1.id)('field', `later_${n}`));
    const chain = {
        recordFollowers: [
            { operationId: 'b', date: { from: one, to: two } },
            { operationId: 'c' },
            { operationId: 'a', date: { from: end, to: one } },
        ],
        documentGenerations: [
            { operationId: 'c', target: { header: [{ from: two, to: three }] } },
            { operationId: 'z', target: { header: [{ from: start, to: three }] } },
        ],
    };
    strict_1.default.deepEqual([end, start].map((date) => (0, index_js_1.datesHeldElsewhere)(chain).has(date)), [false, false]);
    const fee = { derivedDecimals: [{ expression: { fieldId: three } }] };
    strict_1.default.equal((0, index_js_1.datesHeldElsewhere)(chain, fee).has(end), true);
    // A button somebody presses shows them the new record before anything goes.
    strict_1.default.equal((0, index_js_1.datesHeldElsewhere)(chain, fee).has(start), false);
    // The two shops, whole: the handover's day decides nothing, the pickup's a fee.
    const shop = (0, several_shop_js_1.severalChain)(base, several_shop_js_1.BAYS_WITH_END);
    const both = (0, index_js_1.datesHeldElsewhere)((0, work_plan_shop_js_1.applied)(base, [
        ...shop,
        ...[...(0, several_shop_js_1.handovers)(), ...(0, several_shop_js_1.pickups)()].map((change) => (0, line_host_fixture_js_1.patch)(change)),
    ]));
    strict_1.default.deepEqual(['planned_start', 'planned_end'].map((name) => both.has((0, work_plan_shop_js_1.id)('field', 'repair_' + name))), [false, true]);
    // In Customize such a date is not offered, and a draft that names it anyway
    // is refused by its name.
    const billed = structuredClone(fab.before);
    billed.derivedDecimals ??= [];
    billed.derivedDecimals.push({ expression: path });
    const offers = (0, index_js_2.workPlanOffers)(billed);
    strict_1.default.deepEqual(offers[0].written.map((d) => d.id), (0, index_js_2.workPlanOffers)(fab.before)[0]
        .written.map((d) => d.id)
        .filter((d) => d !== end));
    strict_1.default.throws(() => (0, index_js_2.draftWorkPlan)(offers, {
        ...(0, work_plan_shop_js_1.planInput)(several_shop_js_1.FABRICATION.shop),
        ...several_shop_js_1.FABRICATION.choices,
    }), new RegExp(`not one by which an amount, an invoice, a booking or another rule goes\\. \\(${end.replaceAll('.', '\\.')}\\)`, 'u'));
});
(0, node_test_1.default)('the form, the draft and a plan opened again say the same', () => {
    for (const { trade, before, after, revision } of trades) {
        const entity = (0, work_plan_shop_js_1.id)('entity', trade.shop.work.toLowerCase());
        const offers = (0, index_js_2.workPlanOffers)(before);
        const offer = offers.find((o) => o.entityId === entity);
        const html = (0, work_plan_form_js_1.workPlanForm)(offer);
        // Nothing is chosen for the owner.
        strict_1.default.doesNotMatch(html, / selected>/u);
        const names = [...html.matchAll(/<select name="([^"]+)"/gu)].map((m) => m[1]);
        const { stages, also, ...choices } = {
            ...(0, work_plan_shop_js_1.planInput)(trade.shop),
            ...trade.choices,
        };
        const form = {
            entity,
            source: /name="source" value="([^"]+)"/u.exec(html)[1],
            lifecycle: 'active',
            ...choices,
        };
        for (const [phase, ids] of Object.entries(stages))
            for (const one of ids)
                form['stage:' + one] = phase;
        also.forEach((one, n) => {
            for (const [key, value] of Object.entries(one))
                form[`also${String(n)}:${key}`] = value;
        });
        for (const key of Object.keys(form))
            if (/^also|Id$|^whole$/u.test(key))
                strict_1.default.ok(names.includes(key), key + ' is asked');
        const built = (0, index_js_2.draftWorkPlan)(offers, (0, work_plan_form_js_1.workPlanSubmission)(offers, form));
        strict_1.default.deepEqual(built.body, revision.body);
        strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(built).status, 'parsed');
        // Opened again, every choice stands, and saving changes nothing of it.
        const now = (0, index_js_2.workPlanOffers)(after).find((o) => o.entityId === entity);
        const again = (0, work_plan_form_js_1.workPlanForm)(now);
        for (const one of [
            ...also.flatMap((x) => Object.values(x)),
            trade.choices.startFieldId,
            trade.choices.whole,
        ])
            strict_1.default.match(again, new RegExp(`value="${one}" selected`, 'u'));
        const kept = (0, index_js_2.workPlanChoices)(revision.body);
        const renamed = (0, index_js_2.draftWorkPlan)((0, index_js_2.workPlanOffers)(after), {
            kind: 'addWorkPlan',
            label: 'Another name',
            surface: revision.surfaceId,
            ...kept,
        });
        strict_1.default.equal(renamed.resultDigest, (0, index_js_1.timelineDigest)(revision.body));
    }
});
(0, node_test_1.default)('the approver reads who is needed, who is chosen, what waits and what is written', () => {
    const said = ({ before, after }) => (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(before),
        to: (0, index_js_1.normalizeApplicationPackage)(after),
        storage: [],
    }).text;
    for (const part of [
        /Beside it, the Person in “Welder one” for the first hours of the work, as many as “Welder hours” says/u,
        /the plan chooses a Person whose “Can weld” is yes/u,
        /the Person in “Helper”.*Nobody chosen: none is needed/u,
        /starts only when all it needs are free at the same time.*none of them is planned elsewhere meanwhile/u,
        /Hours clocked on it are counted one after the other/u,
        /A Job whose “In one go” is yes is not cut.*Any other goes on over the end of the shift/u,
        /“Use these dates”.*the planned start into “Planned start” and the planned end into “Planned end”.*a date typed or set by anything else stays/u,
    ])
        strict_1.default.match(said(fab), part);
    strict_1.default.match(said(bays), /a Bay whose “Kind” is “Lift”/u);
    strict_1.default.match(said(bays), /A Repair is not cut.*one that fits into no shift is not planned\./u);
    // A plan without them says nothing of them.
    const plain = (0, several_shop_js_1.severalPlan)(base, fab.chain, several_shop_js_1.FABRICATION, {
        also: [],
        whole: '',
        startFieldId: '',
        endFieldId: '',
    });
    strict_1.default.doesNotMatch((0, index_js_2.workPlanSentences)(fab.before, plain.body).join(' '), /Beside it|not cut|Use these dates|elsewhere/u);
});
(0, node_test_1.default)('the page names who does it, for whom it waited and which written dates no longer fit', () => {
    const line = {
        recordId: 'w1',
        label: 'Weld',
        phase: 'agreed',
        resourceId: 'booth',
        start: '2026-11-03',
        end: '2026-11-03',
        remaining: 7200,
        due: '2026-11-02',
        spare: -1,
        marks: ['nobodyChosen'],
        notPlanned: null,
        after: null,
        places: {
            startsAt: '12:00',
            endsAt: '14:00',
            chosen: false,
            also: [{ resourceId: 'ann', chosen: true, seconds: 3600 }],
            waited: true,
            heldBy: ['ann'],
            missing: [],
            short: 0,
        },
        written: { start: '2026-11-02', end: null, revision: 3, fits: false },
    };
    const page = {
        today: '2026-11-02',
        days: [],
        rows: ['booth', 'ann'].map((recordId) => ({
            recordId,
            label: recordId === 'ann' ? 'Ann <1>' : 'Booth',
            down: false,
            days: [],
        })),
        lines: [
            line,
            {
                ...line,
                recordId: 'w2',
                label: 'Sick',
                start: null,
                end: null,
                notPlanned: 'resourceDown',
                places: undefined,
            },
        ],
        quotedLeftOut: false,
        fullHours: false,
        clocked: false,
        noPlan: null,
        unlisted: 0,
        outside: { count: 0, more: false },
        someBookingsHidden: false,
    };
    const html = (0, work_plan_js_1.workPlanBody)(page, { resource: 'Station' }, (x) => '/' + x, true);
    for (const part of [
        /with Ann &lt;1&gt;, 1 h \(chosen by the plan\)/u,
        /It waits until Ann &lt;1&gt; is free/u,
        /2026-11-03 12:00/u,
        /Due Mon 2026-11-02, planned Tue 2026-11-03/u,
        /Mon 2026-11-02 is written, the plan says Tue 2026-11-03/u,
        /Sick<\/a>: Mon 2026-11-02 is written, and it cannot be planned now/u,
        /name="planPick:w1"/u,
        /nobody is chosen, so it is planned without/u,
    ])
        strict_1.default.match(html, part);
    strict_1.default.doesNotMatch(html, /planPick:w2|<script/u);
    // Who may not write reads the same, without ticks.
    const reader = (0, work_plan_js_1.workPlanBody)(page, { resource: 'Station' }, (x) => '/' + x);
    strict_1.default.doesNotMatch(reader, /planPick|<form/u);
    strict_1.default.match(reader, /Nothing here is saved\./u);
});
