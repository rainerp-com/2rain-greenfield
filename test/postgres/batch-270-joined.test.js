"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-468 (estimate 200 s)
/**
 * BATCH-270 on PostgreSQL: where two of its pieces meet. A tick, a hidden
 * field and "own records only" hold in the list of changes, in the figures of
 * a credit limit and when old records get their numbers. Machines, jobs,
 * visits and deals are a test case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const step_button_js_1 = require("../../apps/web/src/step-button.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const credit_limit_js_1 = require("../../packages/canonical-model/src/credit-limit.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const batch_270_fixture_js_1 = require("../helpers/batch-270-fixture.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const N = 'northstar.app:';
let shared;
const world = () => (shared ??= open());
async function open() {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('batch-270-joined', (0, batch_270_fixture_js_1.joinedRelease)());
    const live = (await w.admin.query('SELECT platform.document_app($1,$2) AS app', [w.tenant, w.environment])).rows[0].app;
    /** One more role with nothing but these ticks and `reads`. */
    const ticked = async (who, choices, reads = [], key = 'clerk') => {
        const role = (0, node_crypto_1.randomUUID)();
        const named = reads.map((type) => `${N}permission.${type}_read`);
        await w.admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       VALUES ($1, $2, $3::uuid, 'staff-business:' || $4 || ':' || $3::text)`, [w.tenant, w.environment, role, key]);
        for (const [permission, resource] of [
            ...['query', 'operation'].map((one) => [
                `northstar.runtime:permission.semantic-${one}-boundary`,
                `northstar.runtime:gateway.semantic-${one}`,
            ]),
            [
                'northstar.runtime:permission.legal-entity-read-scope',
                'northstar.runtime:scope.legal-entity',
            ],
            ...live.permissions
                .filter((one) => named.includes(one.permissionId))
                .map((one) => [one.permissionId, one.resource.targetId]),
            ...(0, index_js_1.roleChoiceGrants)(live, { applicationPermissions: named, choices }),
        ])
            await w.admin.query('INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1,$2,$3,$4,$5)', [w.tenant, w.environment, role, permission, resource]);
        await w.admin.query(`INSERT INTO platform.current_policy_memberships
         (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1, $2, gen_random_uuid(), $3, $4, NULL)`, [w.tenant, w.environment, who.principal, role]);
    };
    /** Ben as every test here starts: a technician who may do all else. */
    const technician = () => w.holdsOnly(w.ben, { key: role_reads_fixture_js_1.TECHNICIAN, may: () => true });
    const changes = async (who, type, recordId) => {
        const found = await w.run(who.actor, (view) => w.world.runtime.recordChanges(view, role_reads_world_js_1.COMPANY, {
            entityId: (0, role_reads_fixture_js_1.entity)(type),
            recordId,
        }));
        strict_1.default.ok(found && found !== 'withheld', `${type}: ${String(found)}`);
        return found;
    };
    const customer = async (values = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const done = await w.world.invoke('party_create', {
            recordId,
            values: {
                [(0, role_reads_fixture_js_1.field)('party_name')]: 'Zinnia Trading',
                [(0, role_reads_fixture_js_1.field)('party_number')]: `C-${recordId.slice(0, 8)}`,
                [(0, role_reads_fixture_js_1.field)('party_contact_summary')]: 'By phone',
                ...values,
            },
            relations: {},
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return recordId;
    };
    const revision = async (type, recordId) => (await w.world.read(type, recordId)).revision;
    /** An action of the design that a person confirms, as its page presses it. */
    const setRule = async (recordId, target) => {
        const operationId = `${N}operation.party_set_supply_rule`;
        const input = {
            recordId,
            expectedRevision: await revision('party', recordId),
            target,
        };
        const { operationGateway, operationMediation } = w.world.runtime;
        const done = await w.run(w.ana.actor, (view) => operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
        }, operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    /** As the records were before their type was numbered. */
    const unnumber = async (type, fieldId, ids) => w.admin.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', (0, role_reads_fixture_js_1.entity)(type))}
          SET ${(0, storage_js_1.physicalNameFor)('column', fieldId)} = NULL WHERE record_id = ANY($1::uuid[])`, [ids]);
    const offer = (who, type) => w.run(who.actor, (view) => (0, engine_press_js_1.numbersOf)(w.world.runtime, type, role_reads_world_js_1.COMPANY).offer(view));
    const give = (who, type) => w.run(who.actor, (view) => (0, engine_press_js_1.numbersOf)(w.world.runtime, type, role_reads_world_js_1.COMPANY).give(view));
    return {
        ...w,
        ticked,
        technician,
        changes,
        customer,
        revision,
        setRule,
        unnumber,
        offer,
        give,
    };
}
const texts = (found) => found.changes.flatMap(({ what }) => what.kind === 'value'
    ? [
        [
            what.label,
            ...[what.from, what.to].map((one) => one === null
                ? null
                : 'text' in one
                    ? one.text
                    : /^\d+\.\d+$/u.test(String(one.value))
                        ? String(Number(one.value))
                        : String(one.value)),
        ],
    ]
    : []);
(0, node_test_1.default)('"Changes" of a customer read by a tick alone tells nothing of a link the company added', async () => {
    const w = await world();
    const rule = async (name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const done = await w.world.invoke(`${batch_270_fixture_js_1.RULE}_create`, {
            recordId,
            values: { [(0, role_reads_fixture_js_1.field)(`${batch_270_fixture_js_1.RULE}_name`)]: name },
            relations: {},
        });
        strict_1.default.equal(done.outcome, 'succeeded');
        return recordId;
    };
    const [normal, stop] = [await rule('Normal'), await rule('Do not supply')];
    const zinnia = await w.customer();
    await w.setRule(zinnia, normal);
    await w.setRule(zinnia, stop);
    await w.world.invoke('party_update', {
        recordId: zinnia,
        expectedRevision: await w.revision('party', zinnia),
        patch: { [(0, role_reads_fixture_js_1.field)('party_contact_summary')]: 'By letter' },
    });
    const whole = await w.changes(w.ana, 'party', zinnia);
    strict_1.default.deepEqual(texts(whole).slice(0, 2), [
        ['Contact summary', 'By phone', 'By letter'],
        ['Supply rule', 'Normal', 'Do not supply'],
    ]);
    // Ben may read every supply rule, and the customers only by the tick.
    await w.holdsOnly(w.ben);
    await w.ticked(w.ben, ['customers'], [batch_270_fixture_js_1.RULE]);
    const told = await w.changes(w.ben, 'party', zinnia);
    strict_1.default.deepEqual(texts(told), [['Contact summary', 'By phone', 'By letter']]);
    strict_1.default.equal(told.leftOut, true);
    const said = JSON.stringify(told);
    for (const hidden of ['Do not supply', 'Supply rule', batch_270_fixture_js_1.SUPPLY, normal, stop])
        strict_1.default.ok(!said.includes(hidden), hidden);
});
(0, node_test_1.default)('"Changes" shows neither the old nor the new value of a hidden field', async () => {
    const w = await world();
    await w.technician();
    const machine = await w.made(role_reads_fixture_js_1.MACHINE, {
        name: 'Loader',
        purchase_price: '85.25',
        sell_price: '300',
    });
    for (const patch of [
        { [role_reads_fixture_js_1.PRICE]: '90.75' },
        { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_sell_price`)]: '310' },
    ])
        await w.act(w.ana, role_reads_fixture_js_1.MACHINE, 'update', machine, { patch });
    const seen = JSON.stringify(texts(await w.changes(w.ana, role_reads_fixture_js_1.MACHINE, machine)));
    strict_1.default.match(seen, /"Purchase price","85\.25","90\.75"/u);
    const told = await w.changes(w.ben, role_reads_fixture_js_1.MACHINE, machine);
    strict_1.default.deepEqual(texts(told), [['Sell price', '300', '310']]);
    strict_1.default.equal(told.leftOut, true);
    strict_1.default.doesNotMatch(JSON.stringify(told), /85\.25|90\.75|214\.75|209\.25|219\.25|purchase_price/iu);
});
(0, node_test_1.default)('a role that only ticks a list lifts nothing another role is kept from', async () => {
    const w = await world();
    const zinnia = await w.customer({ [batch_270_fixture_js_1.RATING]: 'Pays late' });
    const rating = async () => (await w.ask(w.ben, 'party_get', { recordId: zinnia })).records[0].values;
    await w.technician();
    strict_1.default.ok(!(batch_270_fixture_js_1.RATING in (await rating())));
    await w.ticked(w.ben, ['customers', 'openFiles', 'reportFigures']);
    const both = await rating();
    strict_1.default.equal(both[(0, role_reads_fixture_js_1.field)('party_name')], 'Zinnia Trading');
    strict_1.default.ok(!(batch_270_fixture_js_1.RATING in both), 'the tick of a second role shows the field');
    // The same second role with the right itself lifts it: rights add up.
    await w.ticked(w.ben, [], ['party'], 'buyer');
    strict_1.default.equal((await rating())[batch_270_fixture_js_1.RATING], 'Pays late');
});
(0, node_test_1.default)('who sees only their own jobs gives no numbers and is told of nobody else’s', async (t) => {
    const w = await world();
    await w.technician();
    const job = (technician) => w.made(role_reads_fixture_js_1.JOB, { name: 'Old job', value: '1' }, { technician });
    const ids = [
        await job(w.ana.worker),
        await job(w.ana.worker),
        await job(w.ben.worker),
    ];
    await w.unnumber(role_reads_fixture_js_1.JOB, batch_270_fixture_js_1.JOB_NUMBER, ids);
    const seen = await w.offer(w.ana, role_reads_fixture_js_1.JOB);
    strict_1.default.ok(seen && seen !== 'notAllowed');
    strict_1.default.equal(seen.count, 3);
    strict_1.default.match(String(seen.first), /^J-\d+$/u);
    strict_1.default.equal(await w.offer(w.ben, role_reads_fixture_js_1.JOB), 'notAllowed');
    strict_1.default.equal(await w.give(w.ben, role_reads_fixture_js_1.JOB), 'notAllowed');
    const numbers = async () => Promise.all(ids.map(async (id) => (await w.get(w.ana, role_reads_fixture_js_1.JOB, id)).values[batch_270_fixture_js_1.JOB_NUMBER]));
    strict_1.default.deepEqual(await numbers(), [null, null, null]);
    // One record that is refused is left out; the press goes on past it.
    const gateway = w.world.runtime.operationGateway;
    const invoke = gateway.invoke.bind(gateway);
    const denied = t.mock.method(gateway, 'invoke', (...asked) => {
        const [view, request] = asked;
        const { input, operationId } = request;
        if (input.recordId === ids[0])
            return Promise.reject(new semantic_operation_gateway_js_1.SemanticOperationPolicyDeniedError(operationId, view));
        return invoke(...asked);
    });
    const first = await w.give(w.ana, role_reads_fixture_js_1.JOB);
    denied.mock.restore();
    strict_1.default.ok(first && typeof first === 'object');
    strict_1.default.deepEqual([first.given, first.leftOut, first.stopped], [2, { refused: 1 }, undefined]);
    const rest = await w.give(w.ana, role_reads_fixture_js_1.JOB);
    strict_1.default.ok(rest && typeof rest === 'object');
    strict_1.default.equal(rest.given, 1);
    strict_1.default.equal(new Set(await numbers()).size, 3);
    strict_1.default.ok((await numbers()).every((one) => /^J-\d+$/u.test(String(one))));
});
(0, node_test_1.default)('a number hidden from the role: two old records get two numbers, and neither is told', async () => {
    const w = await world();
    await w.technician();
    const ids = [
        await w.made(role_reads_fixture_js_1.VISIT, { name: 'Old one' }),
        await w.made(role_reads_fixture_js_1.VISIT, { name: 'Old two' }),
    ];
    await w.unnumber(role_reads_fixture_js_1.VISIT, batch_270_fixture_js_1.VISIT_NUMBER, ids);
    const shown = await w.offer(w.ana, role_reads_fixture_js_1.VISIT);
    strict_1.default.match(JSON.stringify(shown), /"first":"VI-\d+","last":"VI-\d+"/u);
    const offered = await w.offer(w.ben, role_reads_fixture_js_1.VISIT);
    strict_1.default.ok(offered && offered !== 'notAllowed');
    strict_1.default.deepEqual([offered.count, offered.first, offered.last], [2, null, null], 'the offer tells a hidden number');
    const { press } = (0, engine_press_js_1.numbersOf)(w.world.runtime, role_reads_fixture_js_1.VISIT, role_reads_world_js_1.COMPANY);
    const page = (who) => w.run(who.actor, async (view) => (0, proof_world_js_1.words)((0, step_button_js_1.stepPage)((await w.world.runtime.stepButtons.read(view, press, null)), { rowId: null, answers: {}, search: {} }, {
        url: '/',
        link: () => null,
        changes: () => [],
        requestKey: (0, node_crypto_1.randomUUID)(),
    }).html));
    strict_1.default.match(await page(w.ana), /Number none VI-\d+ to VI-\d+, the oldest record first/u);
    const told = await page(w.ben);
    strict_1.default.match(told, /2 records of “Visits”.*Number none the next ones, the oldest record first/u);
    strict_1.default.doesNotMatch(told, /VI-\d/u);
    const done = await w.give(w.ben, role_reads_fixture_js_1.VISIT);
    strict_1.default.ok(done && typeof done === 'object');
    strict_1.default.deepEqual([done.given, done.first, done.last, done.leftOut, done.stopped], [2, null, null, {}, undefined]);
    const given = await Promise.all(ids.map(async (id) => (await w.get(w.ana, role_reads_fixture_js_1.VISIT, id)).values[batch_270_fixture_js_1.VISIT_NUMBER]));
    strict_1.default.ok(given.every((one) => /^VI-\d+$/u.test(String(one))));
    strict_1.default.notEqual(given[0], given[1]);
});
const HIDDEN = /goes over the credit limit of its customer\. You cannot see the figures\. Ask somebody who may\./u;
(0, node_test_1.default)('a credit limit counts everybody’s deals and tells who sees only their own no amount and no name', async () => {
    const w = await world();
    await w.technician();
    const zinnia = await w.customer({
        [(0, role_reads_fixture_js_1.field)('party_default_currency')]: `${N}option.party_default_currency_cad`,
        [(0, role_reads_fixture_js_1.field)('party_credit_limit')]: '5000',
    });
    const deal = async (name, seller, price) => {
        const id = await w.made(batch_270_fixture_js_1.DEAL, { name, why: 'Agreed by phone' }, { seller, customer: zinnia });
        const line = await w.made(batch_270_fixture_js_1.PHASE, { line_number: '1', phase: 'All', price }, { parent: id });
        return { id, line };
    };
    const press = async (who, id, action = 'agree', more = {}) => w.said(w.act(who, batch_270_fixture_js_1.DEAL, `action_${action}`, id, more));
    const ana = await deal('Hush deal', w.ana.worker, '4800');
    strict_1.default.equal(await press(w.ana, ana.id), 'succeeded');
    const over = await deal('Mine', w.ben.worker, '600');
    const asked = (action) => [`${N}operation.${batch_270_fixture_js_1.DEAL}_action_${action}`, over.id, role_reads_world_js_1.COMPANY];
    const { operationGateway } = w.world.runtime;
    const stop = (who) => w.run(who.actor, (view) => operationGateway.previewMoveStop(view, ...asked('agree')));
    const figures = async (who) => (await w.run(who.actor, (view) => operationGateway.previewCreditFigures(view, ...asked('agree_anyway'))));
    strict_1.default.match(String(await stop(w.ana)), /agreed and not billed CAD 4,800/u);
    strict_1.default.match(String((await figures(w.ana)).sentence), /CAD 5,400\.00/u);
    // Ben's own small deal passes; making it larger does not.
    const small = await deal('Small', w.ben.worker, '100');
    strict_1.default.equal(await press(w.ben, small.id), 'succeeded');
    const looked = await figures(w.ben);
    const refusals = {
        review: String(await stop(w.ben)),
        refusal: await press(w.ben, over.id),
        warning: String(looked.sentence),
        line: await w.said(w.act(w.ben, batch_270_fixture_js_1.PHASE, 'update', small.line, {
            patch: { [(0, role_reads_fixture_js_1.field)(`${batch_270_fixture_js_1.PHASE}_price`)]: '700' },
        })),
    };
    for (const [where, said] of Object.entries(refusals)) {
        strict_1.default.match(said, HIDDEN, where);
        strict_1.default.doesNotMatch(said, /CAD|\d,\d|Hush|Zinnia/u, where);
    }
    const through = await press(w.ben, over.id, 'agree_anyway', {
        [credit_limit_js_1.FIGURES_SEEN]: looked.seen,
    });
    strict_1.default.match(through, /you cannot see the figures\. Somebody who may/u);
    strict_1.default.doesNotMatch(through, /CAD|\d,\d|Hush|Zinnia/u);
    // The built-in order counts the same deals; how much is over tells them.
    const { recordId: order } = await w.world.create('sales_order', {
        customer_party_id: zinnia,
        order_date: new Date().toISOString(),
        currency: 'CAD',
        ship_to_street: '1 Main Street',
        ship_to_city: 'Halifax',
        ship_to_postal_code: 'B3H 1A1',
        ship_to_country: 'Canada',
    });
    const item = (0, node_crypto_1.randomUUID)();
    const stocked = await w.world.invoke('item_create', {
        recordId: item,
        values: {
            [(0, role_reads_fixture_js_1.field)('item_sku')]: 'JOINED-1',
            [(0, role_reads_fixture_js_1.field)('item_name')]: 'Rope',
            [(0, role_reads_fixture_js_1.field)('item_base_unit')]: 'EA',
            [(0, role_reads_fixture_js_1.field)('item_inventory_policy')]: `${N}option.item_inventory_policy_stocked`,
        },
        relations: {},
    });
    strict_1.default.equal(stocked.outcome, 'succeeded', JSON.stringify(stocked));
    await w.world.create('sales_order_line', {
        item_id: item,
        unit_id: 'EA',
        line_number: '1',
        ordered_quantity: '1',
        unit_price: '600',
        list_price: '600',
        tax_code_id: 'NONE',
        tax_rate_percent: '0',
    }, { order });
    const confirm = async (who) => w.said(w.invokeAs(who, 'sales_order_release', {
        recordId: order,
        expectedRevision: await w.revision('sales_order', order),
    }));
    // 4,800.00 of Ana's and 100.00 of Ben's are agreed.
    strict_1.default.match(await confirm(w.ana), /credit limit by 500\.00 CAD/u);
    const built = await confirm(w.ben);
    strict_1.default.match(built, /would exceed the customer's credit limit\. You cannot see by how much\./u, 'the built-in order');
    strict_1.default.doesNotMatch(built, /\d|CAD/u);
    // A colleague's deal without a price is not named either.
    await w.admin.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', (0, role_reads_fixture_js_1.entity)(batch_270_fixture_js_1.PHASE))}
        SET ${(0, storage_js_1.physicalNameFor)('column', (0, role_reads_fixture_js_1.field)(`${batch_270_fixture_js_1.PHASE}_price`))} = NULL WHERE record_id = $1`, [ana.line]);
    strict_1.default.match(String(await stop(w.ana)), /Hush deal/u);
    const unknown = [String(await stop(w.ben)), await press(w.ben, over.id)];
    for (const said of unknown) {
        strict_1.default.match(said, /cannot be worked out/u);
        strict_1.default.doesNotMatch(said, /Hush|CAD|\d,\d/u);
    }
});
