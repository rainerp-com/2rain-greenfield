"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-578 (estimate 200 s)
/**
 * SECTIONS-ONE-BILL-1, round 2, on PostgreSQL: the press for all sections never
 * goes further than the button of a section, a draft is shared only by what
 * belongs together, and a step that bills and issues says whose shares it
 * issues too. The design of PROOF-2 with four choices made another way.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const button_condition_draft_js_1 = require("../../packages/customization/src/button-condition-draft.js");
const sections_tables_js_1 = require("../helpers/sections-tables.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const STEPS = [
    ...proof2_make_contract_js_1.CONTRACT_STEPS.filter(({ name }) => name !== 'What was agreed stays').map((step) => ({
        name: step.name,
        draft: (authored) => {
            const change = step.draft(authored);
            // A section's own button works only while it is part of the job.
            if (step.name ===
                'A press on one section makes its work order with its tasks')
                return {
                    ...change,
                    gate: { states: [`${proof_names_js_1.N}state.${proof2_make_contract_js_1.SECTION}_part_of_the_job`] },
                };
            // Its price can still be corrected while it is in work.
            if (step.name === 'Sections with their price and their tasks')
                return {
                    ...change,
                    patches: change.patches.map((one) => one.kind === 'extendLifecycle'
                        ? {
                            ...one,
                            editableIn: [...one.editableIn, 'In work'],
                        }
                        : one),
                };
            return change;
        },
    })),
    // "Finish" bills the section again and issues the bill.
    {
        name: 'Finish bills',
        draft: () => ({
            kind: 'addLinkedStep',
            entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION),
            action: 'Finish',
            operation: `${proof_names_js_1.N}operation.${proof2_make_contract_js_1.SECTION}_bill_generate`,
        }),
    },
    {
        name: 'Finish issues',
        draft: () => ({
            kind: 'addLinkedStep',
            entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION),
            action: 'Finish',
            operation: `${proof_names_js_1.N}operation.${proof2_make_contract_js_1.BILL}_action_issue`,
            madeBy: `${proof_names_js_1.N}operation.${proof2_make_contract_js_1.SECTION}_bill_generate`,
        }),
    },
];
// FACTS-OF-DATES-1: a section that waits for something has no button.
const WAITS = [
    {
        name: 'What a section waits for',
        draft: () => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION),
            field: { label: 'Waits for', type: 'text' },
        }),
    },
    {
        name: 'Its button is there only while it waits for nothing',
        draft: (authored) => {
            const buttons = (0, button_condition_draft_js_1.conditionButtons)(authored);
            return (0, button_condition_draft_js_1.draftButtonCondition)(buttons, {
                button: buttons.find(({ source, label }) => source === (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION) && label === 'Make work order').button,
                facts: [
                    {
                        kind: 'field',
                        field: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_waits_for`),
                        is: 'empty',
                    },
                ],
            });
        },
    },
];
const TASKS = [{ task: 'Weld', planned: '2' }];
(0, node_test_1.default)('what one press and one draft never do', { timeout: 1_200_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('sections-one-bill-rules', [...STEPS, ...WAITS], async (w) => {
    await w.books();
    const table = await (0, sections_tables_js_1.recordTables)(w.pool);
    const working = async (o, name, sections) => {
        const deal = await o.deal(name, sections);
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        for (const { id } of deal.sections)
            await o.startByHand(deal.id, id);
        return deal;
    };
    const names = async (o, name) => (await o.worksOf(name)).map(({ values }) => String(values[(0, proof_names_js_1.field)(`${proof2_make_contract_js_1.WORK}_name`)]));
    await t.test('a section whose own button would refuse its stage is left out, by name and reason', async () => {
        const o = (0, proof2_make_deal_js_1.office)(w, await w.party('Customer S'));
        const deal = await o.deal('Stage', [
            { name: 'North', agreed: '10', tasks: TASKS },
        ]);
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        const extra = await o.section(deal.id, {
            name: 'Stage Extra',
            agreed: '5',
            tasks: TASKS,
        });
        await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'ask');
        await o.edit(proof2_make_contract_js_1.SECTION, extra.id, { answer: 'By phone' });
        await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'approve');
        const { notes } = (await o.makeWorks(deal.id)).capabilityResult;
        strict_1.default.deepEqual(notes, [
            'Made 1, one for each linked record.',
            'Nothing is made for Stage Extra: “Make work order” is not available in the stage it is in.',
        ]);
        strict_1.default.deepEqual(await names(o, 'Stage '), ['Stage North'], 'a work order was made in a stage where the section’s own button refuses');
    });
    await t.test('a section whose own button is not there is left out, by name and with the owner’s sentence', async () => {
        const o = (0, proof2_make_deal_js_1.office)(w, await w.party('Customer W'));
        const deal = await o.deal('Order', [
            { name: 'A', agreed: '450', tasks: TASKS },
            { name: 'B', agreed: '450', tasks: TASKS },
            { name: 'C', agreed: '1200', tasks: TASKS },
        ]);
        await o.edit(proof2_make_contract_js_1.SECTION, deal.sections[2].id, { waits_for: 'A number' });
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        const { notes } = (await o.makeWorks(deal.id)).capabilityResult;
        strict_1.default.deepEqual((await names(o, 'Order ')).sort(), ['Order A', 'Order B'], 'a work order was made where the section’s own button is not there');
        strict_1.default.deepEqual(notes, [
            'Made 2, one for each linked record.',
            'Nothing is made for Order C: “Make work order” is there only while “Waits for” is empty.',
        ]);
    });
    await t.test('who may not press the button of a section makes none by the press for all', async () => {
        const o = (0, proof2_make_deal_js_1.office)(w, await w.party('Customer R'));
        const deal = await o.deal('Right', [
            { name: 'North', agreed: '10', tasks: TASKS },
        ]);
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        const permission = `${proof_names_js_1.N}permission.${proof2_make_contract_js_1.SECTION}_work_orders_generate`;
        const taken = await w.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [permission]);
        strict_1.default.ok(taken.rowCount, 'nobody held the right');
        try {
            strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.makeWorks(deal.id)), /there is nothing to make\. Nothing is made for Right North: you may not press “Make work order”, which makes it with its lines\./u, 'the press for all went further than the button of a section');
            strict_1.default.deepEqual(await names(o, 'Right '), []);
        }
        finally {
            await w.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [permission]);
        }
        await o.makeWorks(deal.id);
        strict_1.default.deepEqual(await names(o, 'Right '), ['Right North']);
    });
    await t.test('a copy that fails half way makes none', async () => {
        const o = (0, proof2_make_deal_js_1.office)(w, await w.party('Customer H'));
        const deal = await o.deal('Whole', [
            { name: 'A', agreed: '10', tasks: TASKS },
            { name: 'B', agreed: '10', tasks: TASKS },
        ]);
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        const tasks = table(proof2_make_contract_js_1.SECTION_TASK);
        await w.pool.query(`UPDATE ${tasks.name} SET ${tasks.field('task')}='' WHERE ${tasks.link('parent')}=$1`, [deal.sections[1].id]);
        strict_1.default.notEqual(await (0, proof2_make_deal_js_1.refused)(o.makeWorks(deal.id)), 'done');
        strict_1.default.deepEqual(await names(o, 'Whole '), [], 'one work order was made though the other could not be');
    });
    await t.test('a draft with a share of another job is not joined; another currency or customer has its own draft', async () => {
        const o = (0, proof2_make_deal_js_1.office)(w, await w.party('Customer M'));
        const [a, b] = [
            await working(o, 'Job A', [
                { name: '1', agreed: '10' },
                { name: '2', agreed: '20' },
            ]),
            await working(o, 'Job B', [{ name: '1', agreed: '5' }]),
        ];
        const shared = (await o.billUpTo(a.sections[0], '100')).documentId;
        await o.billUpTo(a.sections[1], '100');
        // Section 2 is moved to job B while it stands on the draft of job A.
        const sections = table(proof2_make_contract_js_1.SECTION);
        await w.pool.query(`UPDATE ${sections.name} SET ${sections.link('project')}=$1 WHERE record_id=$2`, [b.id, a.sections[1].id]);
        const own = (await o.billUpTo(b.sections[0], '100')).documentId;
        strict_1.default.notEqual(own, shared, 'two jobs stand on one draft');
        strict_1.default.deepEqual([await o.drafted(shared), await o.drafted(own)], ['30.00', '5.00']);
        // A draft of one job only, and sections of that very job in another
        // currency and of another customer.
        const c = await working(o, 'Job C', [
            { name: '1', agreed: '10' },
            { name: '2', agreed: '40' },
            { name: '3', agreed: '80' },
            { name: '4', agreed: '2' },
        ]);
        const first = (await o.billUpTo(c.sections[0], '100')).documentId;
        await w.pool.query(`UPDATE ${sections.name} SET ${sections.field('currency')}='USD' WHERE record_id=$1`, [c.sections[1].id]);
        await w.pool.query(`UPDATE ${sections.name} SET ${sections.link('customer')}=$1 WHERE record_id=$2`, [await w.party('Customer N'), c.sections[2].id]);
        const dollars = (await o.billUpTo(c.sections[1], '100')).documentId;
        const theirs = (await o.billUpTo(c.sections[2], '100')).documentId;
        strict_1.default.equal(new Set([first, dollars, theirs]).size, 3, 'two currencies or two customers stand on one draft');
        strict_1.default.equal((await o.billUpTo(c.sections[3], '100')).documentId, first);
        strict_1.default.deepEqual([
            await o.drafted(first),
            await o.drafted(dollars),
            await o.drafted(theirs),
        ], ['12.00', '40.00', '80.00']);
    });
    await t.test('a step that bills and issues says before the yes what else it issues, and issues it once', async () => {
        const o = (0, proof2_make_deal_js_1.office)(w, await w.party('Customer L'));
        const deal = await working(o, 'List', [
            { name: 'A', agreed: '2400' },
            { name: 'B', agreed: '1500' },
        ]);
        const [one, two] = deal.sections;
        const draft = (await o.billUpTo(one, '100')).documentId;
        await o.billUpTo(two, '100');
        await o.edit(proof2_make_contract_js_1.BILL, draft, { document_date: (0, proof2_make_deal_js_1.day)() });
        // The price of A is corrected, so its bill line is made again.
        await o.edit(proof2_make_contract_js_1.PRICE, one.line, { agreed: '2600' });
        const operationId = `${proof_names_js_1.N}operation.${proof2_make_contract_js_1.SECTION}_action_finish`;
        const { runtime } = w.app;
        const reviewed = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.prepareMoveReview(view, runtime.operationMediation.issueInvocation(view, 'UI'), operationId, one.id, agent_world_js_1.COMPANY));
        strict_1.default.ok(reviewed.grant, JSON.stringify(reviewed));
        strict_1.default.match(JSON.stringify(reviewed), /CAD 1500\.00 of that bills other records that belong together with List A: whoever issues it issues that too\./u, 'the review does not say that another section is issued too');
        const net = await o.since();
        const done = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.input ?? null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: reviewed.grant ?? null,
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        strict_1.default.deepEqual(await net(), {
            receivable: '4100.00',
            revenue: '-4100.00',
        });
        strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.billUpTo(two, '100')), /Nothing new to bill/u);
    });
}));
