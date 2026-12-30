"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-709 (estimate 230 s)
/**
 * LINK-START-1 on PostgreSQL: a place kept from a role, because the record is
 * not one of its own or because the field is hidden from it, gives that person
 * nothing and says so, without a value or a name.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const text = (of, label) => ({
    kind: 'addField',
    entity: (0, role_reads_fixture_js_1.entity)(of),
    field: { label, type: 'text' },
});
const NOTE = (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_machine_note`);
const FIELDS = {
    kind: 'changeSet',
    patches: [
        text(role_reads_fixture_js_1.JOB, 'Door code'),
        text(role_reads_fixture_js_1.VISIT, 'Door code'),
        text(role_reads_fixture_js_1.JOB, 'Machine note'),
    ],
};
const start = (of, fieldId, from) => ({
    kind: 'declareStartingValue',
    entity: (0, role_reads_fixture_js_1.entity)(of),
    fieldId,
    from,
});
(0, node_test_1.default)('a role kept to its own jobs and a visit that starts from a job do not go together', () => {
    strict_1.default.throws(() => (0, role_reads_fixture_js_1.roleReadsRelease)(FIELDS, start(role_reads_fixture_js_1.VISIT, (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.VISIT}_door_code`), `${(0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.VISIT}_job`)} ${(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_door_code`)}`), role_reads_fixture_js_1.ownJobs), /cannot be kept to its own records of Jobs: a price or value looked up on another record of Visits/u);
});
(0, node_test_1.default)('a field hidden from them gives nothing, in words that tell no value', async () => {
    const w = await (0, role_reads_world_js_1.roleReadsWorld)('link-start-seen', FIELDS, start(role_reads_fixture_js_1.JOB, NOTE, `${(0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_machine`)} ${(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_remark`)}`), (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_remark`)));
    const machine = await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Loader', remark: 'Leaks' });
    const noteOf = async (who) => {
        const id = await w.made(role_reads_fixture_js_1.JOB, { name: 'Made', value: '1' }, { machine, technician: w.ben.worker }, who);
        const { values } = (await w.get(w.ana, role_reads_fixture_js_1.JOB, id));
        return [values[NOTE] ?? null, values[`${NOTE}_comes_from`]];
    };
    strict_1.default.deepEqual(await noteOf(w.ana), ['Leaks', 'Remark of Machine']);
    strict_1.default.deepEqual(await noteOf(w.ben), [
        null,
        'Not filled in: “Remark of Machine” is not shown to you',
    ]);
});
const REPAIR = 'custom_repairs';
/** An action changes the machine of a saved repair; no change kind writes it. */
const setsMachine = (authored) => {
    const operations = authored.operations;
    const update = operations.find((one) => one.operationId === `northstar.app:operation.${REPAIR}_update`);
    return {
        ...authored,
        operations: [
            ...operations,
            {
                ...update,
                operationId: `northstar.app:operation.${REPAIR}_set_machine`,
                label: 'Another machine',
                confirmation: 'humanRequired',
                effect: {
                    ...update.effect,
                    kind: 'setRelationEffect',
                    relationId: (0, role_reads_fixture_js_1.relation)(`${REPAIR}_machine`),
                },
            },
        ],
    };
};
(0, node_test_1.default)('the answer of a save tells nothing of a price that stayed to a person who may see neither price nor cost', async () => {
    const at = (local) => (0, role_reads_fixture_js_1.field)(`${REPAIR}_${local}`);
    const amount = { type: 'decimal', scale: 2 };
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('link-start-untold', (0, role_reads_fixture_js_1.installed)(setsMachine, [
        {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Repairs',
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text', required: true },
                        { label: 'Remark', type: 'text' },
                        { label: 'Cost', ...amount },
                        { label: 'Price', ...amount, required: true },
                    ],
                },
                {
                    kind: 'addLink',
                    entity: (0, role_reads_fixture_js_1.entity)(REPAIR),
                    label: 'Machine',
                    target: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.MACHINE),
                    required: false,
                },
            ],
        },
        {
            ...start(REPAIR, at('price'), `this ${at('cost')}`),
            percent: '25',
            otherwise: `${(0, role_reads_fixture_js_1.relation)(`${REPAIR}_machine`)} ${(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_sell_price`)}`,
        },
        // The role edits repairs, makes none, and sees no amount of them.
        (authored) => {
            const { kind, role } = (0, role_reads_fixture_js_1.technicianRole)(authored);
            return {
                kind,
                role: {
                    ...role,
                    applicationPermissions: role.applicationPermissions.filter((id) => !id.endsWith(`.${REPAIR}_create`)),
                },
            };
        },
        (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_sell_price`)),
        (0, role_reads_fixture_js_1.hide)(REPAIR, at('cost'), at('price')),
    ]));
    const [priced, bare] = [
        await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Loader', sell_price: '85' }),
        await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Pump' }),
    ];
    const repair = await w.made(REPAIR, { name: 'Leak' }, { machine: priced });
    const words = async () => String((await w.get(w.ana, REPAIR, repair)).values[at('price_comes_from')]);
    strict_1.default.equal(await words(), 'Sell price of Machine');
    const input = {
        recordId: repair,
        expectedRevision: (await w.get(w.ana, REPAIR, repair)).revision,
        target: bare,
    };
    await w.run(w.ana.actor, (view) => {
        const { operationMediation, operationGateway } = w.world.runtime;
        const operationId = `northstar.app:operation.${REPAIR}_set_machine`;
        return operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
        }, operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY));
    });
    strict_1.default.match(await words(), /^Stays at 85\.00: /u);
    await w.act(w.ana, REPAIR, 'update', repair, {
        patch: { [at('cost')]: '60' },
    });
    strict_1.default.match(await words(), /^Stays at 85\.00: .*Since then: Cost 60\.00 plus 25 %, which makes 75\.00, 10\.00 less/u);
    const answer = await w.act(w.ben, REPAIR, 'update', repair, {
        patch: { [at('remark')]: 'Called back' },
    });
    strict_1.default.equal(answer.readBack.values[at('remark')], 'Called back');
    strict_1.default.doesNotMatch(JSON.stringify(answer.readBack.values), /Stays|Since then|85|60|75|10\.00|25 %/u, 'the answer of the save tells what is hidden');
    for (const local of ['cost', 'price', 'price_comes_from'])
        strict_1.default.ok(answer.readBack.withheldFieldIds.includes(at(local)), local);
    // Nor does the page, the list or the record as it is read.
    const seen = (await w.get(w.ben, REPAIR, repair));
    strict_1.default.doesNotMatch(JSON.stringify(seen.values), /Stays|85|60|75/u);
});
