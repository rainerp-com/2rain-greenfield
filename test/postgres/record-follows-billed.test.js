"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-397 (estimate 170 s)
/**
 * RECORD-FOLLOWS-1 with money: a follower that is billed is left alone, and
 * named, while its bill stands; once the bill is void it follows again. The
 * bill is a real one, issued by its own button.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billed_stands_fixture_js_1 = require("../helpers/billed-stands-fixture.js");
const record_follows_invoice_js_1 = require("../helpers/record-follows-invoice.js");
const billed_stands_world_js_1 = require("../helpers/billed-stands-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const VISIT = 'custom_visits';
const step = (name, patch) => ({
    name,
    draft: () => patch,
});
const STEPS = [
    ...billed_stands_fixture_js_1.STANDS_STEPS,
    step('Visits', (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Visits', [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Wanted on', type: 'date' },
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(VISIT), 'Customer', (0, proof_names_js_1.entity)('party')),
    ])),
    step('The day of a repair', {
        kind: 'addField',
        entity: (0, proof_names_js_1.entity)(billed_stands_fixture_js_1.REPAIR),
        field: { label: 'Day', type: 'date' },
    }),
    step('Its visit', (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(billed_stands_fixture_js_1.REPAIR), 'Visit', (0, proof_names_js_1.entity)(VISIT), false)),
    step('The button', {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Plan repair',
        source: (0, proof_names_js_1.entity)(VISIT),
        target: {
            kind: 'create',
            entity: (0, proof_names_js_1.entity)(billed_stands_fixture_js_1.REPAIR),
            backLink: (0, proof_names_js_1.relation)(`${billed_stands_fixture_js_1.REPAIR}_visit`),
            header: [
                ...['name', 'currency'].map((one) => ({
                    from: (0, proof_names_js_1.field)(`${VISIT}_${one}`),
                    to: (0, proof_names_js_1.field)(`${billed_stands_fixture_js_1.REPAIR}_${one}`),
                })),
                { from: (0, proof_names_js_1.field)(`${VISIT}_wanted_on`), to: (0, proof_names_js_1.field)(`${billed_stands_fixture_js_1.REPAIR}_day`) },
                {
                    from: (0, proof_names_js_1.relation)(`${VISIT}_customer`),
                    to: (0, proof_names_js_1.relation)(`${billed_stands_fixture_js_1.REPAIR}_customer`),
                },
            ],
            repeat: 'once',
        },
    }),
    // It still follows while it is open, unless it is billed.
    step('It follows', {
        kind: 'declareFollower',
        entity: (0, proof_names_js_1.entity)(VISIT),
        madeBy: `${proof_names_js_1.N}operation.custom_visits_repairs_generate`,
        dateFrom: (0, proof_names_js_1.field)(`${VISIT}_wanted_on`),
        dateTo: (0, proof_names_js_1.field)(`${billed_stands_fixture_js_1.REPAIR}_day`),
        follows: ['draft', 'open'].map((one) => `${proof_names_js_1.N}state.${billed_stands_fixture_js_1.REPAIR}_${one}`),
        callOff: [`${proof_names_js_1.N}operation.${billed_stands_fixture_js_1.REPAIR}_action_cancel`],
    }),
    ...record_follows_invoice_js_1.REMINDERS,
];
(0, node_test_1.default)('a billed record no longer follows, until its bill is void', () => (0, proof2_make_open_js_1.withMakeWorld)('record-follows-billed', STEPS, async (w) => {
    const o = await (0, billed_stands_world_js_1.standsWorld)(w);
    const customer = await w.party('Customer F');
    /** Reviewed and confirmed as the page does; what it then says. */
    const notesOf = (operation, record) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const { operationGateway, operationMediation } = w.app.runtime;
        const operationId = `${proof_names_js_1.N}operation.${operation}`;
        const { review, grant } = await operationGateway.prepareIssueConfirmation(view, operationId, record, agent_world_js_1.COMPANY);
        const done = await operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: review.input,
            confirmationGrant: grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, operationMediation.issueInvocation(view, 'UI'));
        return done.capabilityResult.notes ?? [];
    });
    /** Read what follows, then say yes to it. */
    const save = async (visit, day) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const { operationGateway, operationMediation } = w.app.runtime;
        const request = {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: `${proof_names_js_1.N}operation.${VISIT}_update`,
            input: {
                ...(await w.onRecord(VISIT, visit)),
                patch: { [(0, proof_names_js_1.field)(`${VISIT}_wanted_on`)]: day },
            },
            confirmationGrant: null,
        };
        const ui = (read) => operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY, undefined, read);
        const asked = await operationGateway.previewFollows(view, { ...request, idempotencyKey: (0, node_crypto_1.randomUUID)() }, ui());
        await operationGateway.invoke(view, { ...request, idempotencyKey: (0, node_crypto_1.randomUUID)() }, ui(asked?.digest));
        return asked?.sentences ?? [];
    });
    const visit = await w.create(VISIT, { name: 'V1', currency: 'CAD' }, { customer });
    strict_1.default.deepEqual(await save(visit, '2031-06-12'), [
        'Repairs for 12 June 2031 is planned (Visits “V1”).',
    ]);
    const { rows } = await w.pool.query('SELECT target_record_id::text AS id FROM platform.docgen_raised_records WHERE source_record_id=$1', [visit]);
    const repair = rows[0].id;
    await w.create(`${billed_stands_fixture_js_1.REPAIR}_lines`, { line_number: '1', work: 'Pump', sold_at: '120' }, { parent: repair });
    await w.move(billed_stands_fixture_js_1.REPAIR, repair, 'open');
    strict_1.default.deepEqual(await save(visit, '2031-06-13'), [
        'Repairs “V1” moves from 12 June 2031 to 13 June 2031 (Visits “V1”).',
    ]);
    const bill = (await o.billCosts(repair)).documentId;
    await w.edit(proof2_make_contract_js_1.BILL, bill, { document_date: (0, proof2_make_deal_js_1.day)() });
    // Issuing posts: what follows the invoice is told, not done with it.
    strict_1.default.match((await notesOf(`${proof2_make_contract_js_1.BILL}_action_issue`, bill)).join(' '), /^A Reminder is needed now \(.+\), and is not made by this\. Press “Plan reminder” on the page of the .+\.$/u);
    await w.press(`${proof2_make_contract_js_1.BILL}_reminder_generate`, await w.onRecord(proof2_make_contract_js_1.BILL, bill));
    strict_1.default.deepEqual(await save(visit, '2031-06-15'), [
        'Repairs “V1” is billed already, so it stays as it is, on 13 June 2031 (Visits “V1”).',
    ]);
    strict_1.default.equal(String(await w.value(billed_stands_fixture_js_1.REPAIR, repair, 'day')), '2031-06-13', 'a billed repair kept its day');
    await save(visit, null);
    strict_1.default.equal(await o.state(billed_stands_fixture_js_1.REPAIR, repair), 'open', 'it was not cancelled');
    const voided = await w.press(`${proof2_make_contract_js_1.BILL}_action_void`, await w.onRecord(proof2_make_contract_js_1.BILL, bill, {}));
    strict_1.default.match((voided.capabilityResult.notes ?? []).join(' '), /^Reminder “.+” has no action that calls it off, so it stays as it is \(.+\)\.$/u);
    strict_1.default.equal(await o.state(proof2_make_contract_js_1.BILL, bill), 'void');
    strict_1.default.deepEqual(await save(visit, '2031-06-20'), [
        'Repairs “V1” moves from 13 June 2031 to 20 June 2031 (Visits “V1”).',
    ]);
    await save(visit, null);
    strict_1.default.equal(await o.state(billed_stands_fixture_js_1.REPAIR, repair), 'cancelled');
}));
