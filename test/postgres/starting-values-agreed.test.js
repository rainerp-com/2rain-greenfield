"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-221 (estimate 415 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL (design read D1, review B3): what was agreed is
 * not filled in. A priced call, and a part of an agreed job, are edited only
 * with an approval, a closed job not at all, and a visit stays as it is while
 * its enquiry is accepted. Their prices are empty and their customer has one.
 * What the approver approves is what is written.
 *
 * Jobs, calls, visits and parts are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const approval_cards_js_1 = require("../helpers/approval-cards.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const starting_values_world_js_1 = require("../helpers/starting-values-world.js");
const N = 'northstar.app:';
const step = (name, ...patches) => ({
    name,
    draft: () => patches.length === 1 ? patches[0] : { kind: 'changeSet', patches },
});
const STAGES = step('Stages of a job', {
    kind: 'declareLifecycle',
    entity: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.JOBS),
    initial: 'Open',
    states: [
        { label: 'Open' },
        { label: 'Agreed', role: 'inProgress' },
        { label: 'Closed', role: 'success', locked: true },
    ],
    transitions: [
        { label: 'Agree', from: 'Open', to: 'Agreed' },
        { label: 'Close', from: 'Open', to: 'Closed' },
    ],
});
const APPROVALS = step('Edits of a priced call and of an agreed part need approval', ...[
    [starting_values_fixture_js_1.CALLS, 'Priced'],
    [starting_values_fixture_js_1.PARTS, 'Agreed'],
].map(([one, stage]) => ({
    kind: 'requireApproval',
    entity: (0, starting_values_fixture_js_1.entity)(one),
    changes: true,
    whileIn: [stage],
    requesterMayDecide: true,
})));
const cad = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
});
const CALL_LABOUR = [
    step('Hours of a call', ...[{ label: 'Hours', type: 'decimal', scale: 2 }, cad('Labour')].map((one) => ({ kind: 'addField', entity: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.CALLS), field: one }))),
    step('What a call comes to', JSON.parse(JSON.stringify(starting_values_fixture_js_1.LABOUR).replaceAll(starting_values_fixture_js_1.JOBS, starting_values_fixture_js_1.CALLS))),
];
/** What is agreed of an enquiry: kept while the enquiry is accepted. */
const VISITS = 'custom_visits';
const VISIT_STEPS = [
    step('Visits', {
        kind: 'addRecordType',
        label: 'Visits',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }, cad('Price')],
    }, ...['party', starting_values_fixture_js_1.ENQUIRIES].map((to) => ({
        kind: 'addLink',
        entity: (0, starting_values_fixture_js_1.entity)(VISITS),
        target: (0, starting_values_fixture_js_1.entity)(to),
        label: to === 'party' ? 'Customer' : 'Enquiry',
        required: false,
    })), {
        kind: 'declareLifecycle',
        entity: (0, starting_values_fixture_js_1.entity)(VISITS),
        initial: 'Open',
        states: [
            { label: 'Open' },
            { label: 'Fixed', role: 'inProgress' },
            { label: 'Repriced', role: 'success' },
        ],
        transitions: [
            { label: 'Fix', from: 'Open', to: 'Fixed' },
            { label: 'Reprice', from: 'Fixed', to: 'Repriced' },
        ],
    }, {
        kind: 'requireApproval',
        entity: (0, starting_values_fixture_js_1.entity)(VISITS),
        action: 'Reprice',
        argumentFields: [(0, starting_values_fixture_js_1.field)(`${VISITS}_price`)],
        requesterMayDecide: true,
    }),
    step('A fixed visit stays as it is', {
        kind: 'declareKeptWhile',
        entity: (0, starting_values_fixture_js_1.entity)(VISITS),
        link: (0, starting_values_fixture_js_1.relation)(`${VISITS}_enquiry`),
        linkedStates: [`${N}state.${starting_values_fixture_js_1.ENQUIRIES}_accepted`],
        states: [`${N}state.${VISITS}_fixed`],
        actions: [],
    }),
];
const VISIT_RULE = step('A visit starts at the price of its customer', {
    kind: 'declareStartingValue',
    entity: (0, starting_values_fixture_js_1.entity)(VISITS),
    fieldId: (0, starting_values_fixture_js_1.field)(`${VISITS}_price`),
    from: `${(0, starting_values_fixture_js_1.relation)(`${VISITS}_customer`)} ${starting_values_fixture_js_1.OWN_PRICE}`,
});
const CALL_RULE = starting_values_fixture_js_1.DOOR_STEPS.find((s) => /starts at the price/u.test(s.name));
(0, node_test_1.default)('what was agreed is not filled in', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('starting-agreed', [
    ...starting_values_fixture_js_1.STARTING_SETUP,
    starting_values_fixture_js_1.DOOR_STEPS[0],
    ...CALL_LABOUR,
    STAGES,
    APPROVALS,
    ...VISIT_STEPS,
], async (w) => {
    const s = (0, starting_values_world_js_1.startingWorld)(w);
    const customer = await s.customer('Agreed', '85.00');
    const material = await s.material('20.00');
    await s.band('60');
    const made = async (stage) => {
        const job = await s.job({ hours: '3' }, customer);
        const part = await s.part(job, material);
        if (stage)
            await w.move(starting_values_fixture_js_1.JOBS, job, stage);
        return { job, part };
    };
    const [open, agreed, closed] = [
        await made(),
        await made('agree'),
        await made('close'),
    ];
    const enquiry = await w.create(starting_values_fixture_js_1.ENQUIRIES, { name: 'Pump' }, { customer });
    const visits = {
        kept: await w.create(VISITS, { name: 'Kept' }, { customer, enquiry }),
        free: await w.create(VISITS, { name: 'Free' }, { customer }),
    };
    for (const visit of Object.values(visits))
        await w.move(VISITS, visit, 'fix');
    const call = await w.create(starting_values_fixture_js_1.CALLS, { name: 'Pump', hours: '3' }, { customer });
    await w.move(starting_values_fixture_js_1.CALLS, call, 'set_price', {
        [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_hourly_price`)]: null,
    });
    await w.move(starting_values_fixture_js_1.ENQUIRIES, enquiry, 'accept');
    await w.ship([step('The rules', starting_values_fixture_js_1.hourlyRule, starting_values_fixture_js_1.sellingRule)]);
    await w.ship([CALL_RULE, VISIT_RULE]);
    const number = (value) => value === null || value === undefined ? null : Number(value);
    const amounts = async ({ job, part }) => {
        const [j, p] = [
            await w.world.read(starting_values_fixture_js_1.JOBS, job),
            await w.world.read(starting_values_fixture_js_1.PARTS, part),
        ];
        return [
            number(j.values[starting_values_fixture_js_1.HOURLY]),
            number(j.values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_labour`)]),
            number(p.values[starting_values_fixture_js_1.SELLING]),
            number(p.values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_amount`)]),
        ];
    };
    const as = (actor, body) => w.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body);
    const manager = (body) => as('manager', body);
    const approvals = w.app.runtime.recordApprovals;
    const propose = async (type, id, patch) => {
        const input = { ...(await w.onRecord(type, id)), patch };
        return manager((view) => approvals.submit(view, `${N}operation.${type}_update`, input, agent_world_js_1.COMPANY));
    };
    const decide = (approvalId, actor, decision) => as(actor, (view) => approvals.decide(view, approvalId, decision, 'As we said'));
    const approve = (approvalId, actor = 'manager') => decide(approvalId, actor, 'APPROVED');
    const approved = async (...change) => strict_1.default.equal(await approve(await propose(...change)), 'decided');
    await t.test('an open job and its part are filled in', async () => {
        await w.edit(starting_values_fixture_js_1.JOBS, open.job, { note: 'Called back' });
        await w.edit(starting_values_fixture_js_1.PARTS, open.part, { task: 'Fit it' });
        strict_1.default.deepEqual(await amounts(open), [85, 255, 32, 32]);
    });
    await t.test('an approved change writes what was approved and nothing else', async () => {
        const priced = async () => {
            const { values } = await w.world.read(starting_values_fixture_js_1.CALLS, call);
            return [
                values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_name`)],
                number(values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_hourly_price`)]),
                number(values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_labour`)]),
                values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_hourly_price_comes_from`)] ?? null,
            ];
        };
        strict_1.default.match(await w.tried(`${starting_values_fixture_js_1.CALLS}_update`, {
            ...(await w.onRecord(starting_values_fixture_js_1.CALLS, call)),
            patch: { [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_name`)]: 'Called back' },
        }), /APPROVAL/u);
        await approved(starting_values_fixture_js_1.CALLS, call, {
            [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_name`)]: 'Called back',
        });
        strict_1.default.deepEqual(await priced(), ['Called back', null, null, null]);
        await approved(starting_values_fixture_js_1.PARTS, agreed.part, {
            [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_task`)]: 'Fit it',
        });
        strict_1.default.equal((await w.world.read(starting_values_fixture_js_1.PARTS, agreed.part)).values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_task`)], 'Fit it');
        strict_1.default.deepEqual(await amounts(agreed), [null, null, null, null]);
        // An amount the approver reads and approves is written, as typed.
        await approved(starting_values_fixture_js_1.CALLS, call, {
            [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_hourly_price`)]: '80',
        });
        strict_1.default.deepEqual((await priced()).slice(1, 3), [80, 240]);
    });
    await t.test('nobody approves that a price goes which they may not see', async () => {
        const at = await as('buyer', async (view) => {
            const { tenantId, environmentId, principalId } = view;
            return { tenantId, environmentId, principalId };
        });
        const give = await (0, item_cost_people_js_1.rolesOf)(w.pool, at, at.principalId);
        await give({ company: null, without: ['price_list_read'] });
        const price = async (id = call) => number((await w.world.read(starting_values_fixture_js_1.CALLS, id)).values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_hourly_price`)]);
        const asked = await propose(starting_values_fixture_js_1.CALLS, call, {
            [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_hourly_price`)]: null,
            [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_name`)]: 'Without a price',
        });
        // Nor does the request tell a price that is proposed.
        const PRICE = (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_hourly_price`);
        const cards = async (actor) => (0, proof_world_js_1.words)(await as(actor, (view) => (0, approval_cards_js_1.answerCards)(w.app.runtime, view)));
        const other = await w.create(starting_values_fixture_js_1.CALLS, { name: 'Other' }, { customer });
        await w.move(starting_values_fixture_js_1.CALLS, other, 'set_price', { [PRICE]: '61' });
        const shown = await propose(starting_values_fixture_js_1.CALLS, other, {
            [PRICE]: '63',
            [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_name`)]: 'Dearer',
        });
        strict_1.default.match(await cards('manager'), /Hourly price 63\b/u);
        const clerks = await cards('buyer');
        strict_1.default.match(clerks, /Name Dearer/u);
        strict_1.default.match(clerks, /Hourly price not shown to you/u);
        strict_1.default.doesNotMatch(clerks, /\b63\b/u);
        const history = await as('buyer', (view) => approvals.history(view, {
            entityId: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.CALLS),
            recordId: other,
            companyId: agent_world_js_1.COMPANY,
        }));
        const card = history.find((one) => one.approvalId === shown);
        strict_1.default.deepEqual(card.withheldFieldIds, [PRICE]);
        strict_1.default.doesNotMatch(JSON.stringify(card), /"63(?:\.0+)?"/u);
        // Approving what is not shown defeats the approval: 80.00 stays,
        // the request waits, and the clerk is offered Decline alone.
        const formOf = (actor, approvalId) => as(actor, (view) => (0, approval_cards_js_1.answerCard)(w.app.runtime, view, approvalId, agent_world_js_1.COMPANY));
        const clerksForm = await formOf('buyer', shown);
        strict_1.default.deepEqual([clerksForm.approve, clerksForm.sendBack], [false, true]);
        strict_1.default.match(clerksForm.html, /Somebody who may see that value approves/u);
        strict_1.default.equal((await formOf('manager', shown)).approve, true);
        strict_1.default.equal(await approve(shown, 'buyer'), 'valueHidden');
        strict_1.default.equal(await price(other), 61);
        strict_1.default.equal(await decide(shown, 'buyer', 'DECLINED'), 'decided');
        strict_1.default.equal(await price(other), 61);
        const dearer = await propose(starting_values_fixture_js_1.CALLS, other, { [PRICE]: '8' });
        strict_1.default.equal(await approve(dearer, 'buyer'), 'valueHidden');
        strict_1.default.equal(await approve(dearer), 'decided');
        strict_1.default.equal(await price(other), 8);
        // An action that asks for the price is a request like it.
        const VISIT = (0, starting_values_fixture_js_1.field)(`${VISITS}_price`);
        const reprice = await manager(async (view) => approvals.submit(view, `${N}operation.${VISITS}_action_reprice`, {
            ...(await w.onRecord(VISITS, visits.free)),
            arguments: { [VISIT]: '8' },
        }, agent_world_js_1.COMPANY));
        strict_1.default.equal(await approve(reprice, 'buyer'), 'valueHidden');
        strict_1.default.equal(await approve(reprice), 'decided');
        strict_1.default.equal(await approve(asked, 'buyer'), 'valueHidden');
        strict_1.default.equal(await price(), 80);
        // It still waits, and somebody who sees the price decides it.
        strict_1.default.equal(await approve(asked), 'decided');
        strict_1.default.equal(await price(), null);
    });
    await t.test('a job in a locked stage is not touched', async () => {
        for (const [type, id, label] of [
            [starting_values_fixture_js_1.JOBS, closed.job, 'note'],
            [starting_values_fixture_js_1.PARTS, closed.part, 'task'],
        ])
            await strict_1.default.rejects(w.edit(type, id, { [label]: 'Late' }));
        strict_1.default.deepEqual(await amounts(closed), [null, null, null, null]);
    });
    await t.test('nor what is kept as it was agreed', async () => {
        await strict_1.default.rejects(w.edit(VISITS, visits.kept, { name: 'Changed' }));
        strict_1.default.deepEqual(await s.shown(VISITS, visits.kept, 'price'), [
            null,
            null,
            null,
        ]);
        await w.edit(VISITS, visits.free, { name: 'Changed' });
        strict_1.default.deepEqual(await s.shown(VISITS, visits.free, 'price'), [
            '85.00',
            '85.00',
            'Hourly price of Customer',
        ]);
    });
    await t.test('the rule is off: where a value came from is told to who may read that', async () => {
        await w.ship([
            step('No rule', {
                kind: 'declareStartingValue',
                entity: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.PARTS),
                fieldId: starting_values_fixture_js_1.SELLING,
                remove: 'yes',
            }),
        ]);
        const at = await as('buyer', async (view) => {
            const { tenantId, environmentId, principalId } = view;
            return { tenantId, environmentId, principalId };
        });
        const give = await (0, item_cost_people_js_1.rolesOf)(w.pool, at, at.principalId);
        const reads = async () => {
            const { records } = await as('buyer', (view) => w.app.runtime.queryGateway.invoke(view, {
                schemaVersion: 'northstar.semantic-query-request/v1',
                queryId: `${N}query.${starting_values_fixture_js_1.PARTS}_get`,
                arguments: {
                    recordId: open.part,
                    [`${N}parameter.${starting_values_fixture_js_1.PARTS}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                },
            }));
            const { values, withheldFieldIds = [] } = records[0];
            return [
                number(values[starting_values_fixture_js_1.SELLING]),
                values[`${starting_values_fixture_js_1.SELLING}_comes_from`] ?? null,
                withheldFieldIds.includes(`${starting_values_fixture_js_1.SELLING}_comes_from`),
                withheldFieldIds.includes(`${starting_values_fixture_js_1.SELLING}_looked_up`),
            ];
        };
        await give({ company: null });
        strict_1.default.deepEqual(await reads(), [
            32,
            'Cost of Material 20.00 plus 60 %',
            false,
            false,
        ]);
        await give({ company: null, without: [`${starting_values_fixture_js_1.MATERIALS}_read`] });
        strict_1.default.deepEqual(await reads(), [32, null, true, true]);
    });
}));
