"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SEVERAL-UNITS-1: the same thing is billed one way only, whichever of the two
 * ways is added last; and what one press says and adds up for several lines.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const billing_family_js_1 = require("../../packages/canonical-model/src/billing-family.js");
const billing_evidence_js_1 = require("../../packages/canonical-model/src/billing-evidence.js");
const billing_together_js_1 = require("../../packages/canonical-model/src/billing-together.js");
const step_catalog_js_1 = require("../../packages/canonical-model/src/step-catalog.js");
const billing_generate_js_1 = require("../../packages/postgres-provider/src/billing-generate.js");
const billing_members_js_1 = require("../../packages/postgres-provider/src/billing-members.js");
const service_use_fence_js_1 = require("../../packages/postgres-provider/src/service-use-fence.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
const line_follower_steps_js_1 = require("../helpers/line-follower-steps.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const compose = (steps) => (0, three_in_one_setup_js_1.tryStepsOn)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), steps);
const said = (steps) => JSON.stringify(compose(steps).failed.at(-1) ?? null);
const amount = {
    name: 'Each line has an amount',
    draft: () => ({
        kind: 'addField',
        entity: (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT),
        field: {
            label: 'Amount',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
            required: false,
        },
    }),
};
const billLines = {
    name: 'Bill lines',
    draft: () => ({
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Bill lines',
        source: (0, proof_names_js_1.entity)(several_units_steps_js_1.ORDER),
        target: {
            kind: 'bill',
            document: (0, proof_names_js_1.entity)(several_units_steps_js_1.INVOICE),
            counterparty: (0, proof_names_js_1.relation)(`${several_units_steps_js_1.ORDER}_customer`),
            currency: { code: 'CAD' },
            lines: {
                kind: 'relation',
                relation: (0, proof_names_js_1.relation)(`${several_units_steps_js_1.UNIT}_parent`),
                amount: (0, proof_names_js_1.field)(`${several_units_steps_js_1.UNIT}_amount`),
            },
            earned: { kind: 'pressDay' },
        },
    }),
};
/** The invoice comes with a price of the order itself, so either way is first. */
const fee = {
    name: 'A fee of the order',
    draft: (authored) => (0, index_js_1.draftPriceRule)(authored, {
        ...(0, several_units_steps_js_1.priceOf)(),
        slot: undefined,
        record: (0, proof_names_js_1.entity)(several_units_steps_js_1.ORDER),
        name: 'Fee',
        unit: 'atStart',
        also: [],
        start: (0, proof_names_js_1.field)(`${several_units_steps_js_1.ORDER}_from`),
        end: (0, proof_names_js_1.field)(`${several_units_steps_js_1.ORDER}_until`),
    }),
};
const orderDates = several_units_steps_js_1.AHEAD_STEPS.find((s) => /order has dates/u.test(s.name));
(0, node_test_1.default)('lines with a time price are not billed by “Bill lines” too', () => {
    strict_1.default.match(said([...several_units_steps_js_1.UNIT_STEPS, amount, several_units_steps_js_1.price, billLines]), /“Bill lines” bills the same lines; bill them one way/u);
    const onto = {
        name: 'price on that invoice',
        draft: (authored) => (0, index_js_1.draftPriceRule)(authored, (0, several_units_steps_js_1.priceOf)({ invoice: { target: (0, proof_names_js_1.entity)(several_units_steps_js_1.INVOICE) } })),
    };
    strict_1.default.match(said([...several_units_steps_js_1.UNIT_STEPS, orderDates, amount, fee, billLines, onto]), /“Bill lines” bills the same lines; bill them one way/u);
});
(0, node_test_1.default)('a line that books a person is not billed beside the clocked hours', () => {
    const { authored, failed } = compose([...several_units_steps_js_1.UNIT_STEPS, several_units_steps_js_1.price]);
    strict_1.default.deepEqual(failed, []);
    const clocked = {
        ...authored,
        languageVersion: 'v6',
        documentGenerations: [
            {
                label: 'Bill time',
                sourceEntityId: (0, proof_names_js_1.entity)(several_units_steps_js_1.ORDER),
                target: { kind: 'bill', lines: { kind: 'time' } },
            },
        ],
    };
    // A pump is no person: its time and the hours clocked are two things.
    strict_1.default.equal((0, billing_family_js_1.chargedTwiceProblem)(clocked), null);
    const people = {
        ...clocked,
        entities: authored.entities.map((e) => e.entityId === (0, proof_names_js_1.entity)(several_units_steps_js_1.PUMP) ? { ...e, accountLinkTarget: true } : e),
    };
    strict_1.default.match(String((0, billing_family_js_1.chargedTwiceProblem)(people)), /each books a person, and “Bill time” bills the hours people clock there/u);
});
(0, node_test_1.default)('time billed ahead on a line comes with the button that gives it back', () => {
    const { authored, failed } = compose(several_units_steps_js_1.AHEAD_STEPS);
    strict_1.default.deepEqual(failed, []);
    strict_1.default.deepEqual(authored.documentGenerations
        .filter((g) => g.target.kind === 'unusedTime')
        .map((g) => g.sourceEntityId), [(0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT)]);
    (0, three_in_one_setup_js_1.threeInOneInitial)(several_units_steps_js_1.AHEAD_STEPS);
});
// BATCH-274: RECORD-FOLLOWS-1 lets a line carry one button more, no other.
(0, node_test_1.default)('a unit has the button that gives its unused time back and the one that makes its one collection, whichever is first', () => {
    for (const steps of [
        [...several_units_steps_js_1.AHEAD_STEPS, ...line_follower_steps_js_1.collectionSteps],
        // The unit is there from the third step on.
        [...several_units_steps_js_1.AHEAD_STEPS.slice(0, 4), ...line_follower_steps_js_1.collectionSteps, ...several_units_steps_js_1.AHEAD_STEPS.slice(4)],
    ]) {
        const { authored, failed } = compose(steps);
        strict_1.default.deepEqual(failed, []);
        strict_1.default.deepEqual(authored.documentGenerations
            .filter((g) => g.sourceEntityId === (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT))
            .map((g) => g.target.kind)
            .sort(), ['create', 'unusedTime']);
        (0, three_in_one_setup_js_1.threeInOneInitial)(steps);
    }
});
(0, node_test_1.default)('what may be left out is a short, closed list', () => {
    const begun = new Error('Billing requires one identifiable actual engagement in its subject: none has use');
    strict_1.default.equal((0, billing_members_js_1.leftOutWhy)(begun, null, false), 'It is not handed over yet.');
    strict_1.default.equal((0, billing_members_js_1.leftOutWhy)(begun, null, true), null, 'billed, so it stops');
    strict_1.default.equal((0, billing_members_js_1.leftOutWhy)(new Error('x'), 'It is a draft.', true), 'It is a draft.');
    for (const code of ['billing.neverHandedOver', 'billing.returnedBeforeStart'])
        strict_1.default.equal((0, billing_members_js_1.leftOutWhy)(new billing_evidence_js_1.BillingReviewRefusal(code, 'm', 'Said.'), null, true), 'Said.');
    for (const other of [
        new Error('No published rate table'),
        new Error('billing.negativeDifference'),
        new billing_evidence_js_1.BillingReviewRefusal('billing.sourceChanged', 'm', 's'),
    ])
        strict_1.default.equal((0, billing_members_js_1.leftOutWhy)(other, null, false), null, other.message);
});
(0, node_test_1.default)('an invoice line says which unit and when, then why, in whole sentences', () => {
    const zone = 'America/Edmonton';
    const period = (periodStart, periodEnd) => (0, billing_members_js_1.periodInWords)(zone, { periodStart, periodEnd });
    strict_1.default.deepEqual([
        period('2027-06-01T15:00:00Z', '2027-06-04T15:00:00Z'),
        period('2027-06-28T15:00:00Z', '2027-07-04T15:00:00Z'),
        period('2027-12-28T15:00:00Z', '2028-01-04T15:00:00Z'),
        period('2027-06-01T15:00:00Z', '2027-06-01T17:00:00Z'),
    ], [
        '1 to 4 June 2027',
        '28 June to 4 July 2027',
        '28 December 2027 to 4 January 2028',
        '1 June 2027',
    ]);
    strict_1.default.equal((0, billing_members_js_1.unitWords)('Unit 1, P-1', '1 to 4 June 2027', '3 x daily rate 90.00. Said.'), 'Unit 1, P-1, 1 to 4 June 2027. 3 x daily rate 90.00. Said.');
    const long = (0, billing_members_js_1.unitWords)('Unit 1', '1 June 2027', `One. ${'x'.repeat(240)}.`);
    strict_1.default.equal(long, 'Unit 1, 1 June 2027. One.');
    strict_1.default.ok((0, billing_members_js_1.unitWords)('n'.repeat(400), '1 June 2027', 'Why.').length <= 240);
});
const charge = (billed, unbilled, more = {}) => ({
    status: 'charge',
    total: '0.00',
    billed,
    unbilled,
    currency: 'CAD',
    asOf: '2027-06-04T00:00:00.000Z',
    nothingDueYet: false,
    atEnd: null,
    ...more,
});
(0, node_test_1.default)('an order’s figure is the sum of its lines, and names what is left out', () => {
    const nothing = { currency: 'CAD', asOf: '2027-06-05T00:00:00.000Z' };
    const sum = (0, billing_together_js_1.chargeTogether)([
        { name: 'Unit 1', charge: charge('270.00', '0.00') },
        {
            name: 'Unit 2',
            charge: charge('0.10', '449.90', { waits: ['Later.'] }),
        },
    ], [
        {
            name: 'Unit 3',
            recordId: 'c',
            why: 'It is not handed over yet.',
            issued: 1n,
            drafted: 0n,
            drafts: [],
        },
    ], nothing);
    strict_1.default.ok(sum.status === 'charge');
    strict_1.default.deepEqual([sum.total, sum.billed, sum.unbilled, sum.waits], [
        '720.01',
        '270.11',
        '449.90',
        ['Unit 2: Later.', 'Left out: Unit 3. It is not handed over yet.'],
    ]);
    // Read by name, whatever order they were charged in.
    const named = (0, billing_together_js_1.chargeTogether)(['Unit 10', 'Unit 2', 'Unit 1', null].map((name) => ({
        name,
        charge: charge('0.00', name === 'Unit 1' ? '0.00' : '1.00', {
            waits: ['Later.'],
        }),
    })), [], nothing);
    strict_1.default.ok(named.status === 'charge');
    strict_1.default.deepEqual(named.waits, [
        'Later.',
        'Unit 1: Later.',
        'Unit 2: Later.',
        'Unit 10: Later.',
    ]);
    strict_1.default.deepEqual(named.unbilledOn, ['Unit 2', 'Unit 10']);
    const usd = { ...charge('1.00', '0.00'), currency: 'USD' };
    strict_1.default.equal((0, billing_together_js_1.chargeTogether)([
        { name: null, charge: charge('1.00', '0.00') },
        { name: 'x', charge: usd },
    ], [], nothing).status, 'refused');
    const none = (0, billing_together_js_1.chargeTogether)([], [], nothing);
    strict_1.default.ok(none.status === 'charge' && none.unbilled === '0.00');
});
(0, node_test_1.default)('the run: one invoice for each day, and the charge of each unit by itself', () => {
    const of = (recordId, end, withdraw = []) => ({
        m: { recordId },
        due: { cycle: { end } },
        set: { withdraw },
        storedLines: withdraw.map((lineId) => ({
            lineId,
            documentId: `draft of ${lineId}`,
            componentId: 'time',
            periodEnd: end,
        })),
        lines: [{ componentId: 'time', periodEnd: end }],
    });
    const days = {
        of: (end) => new Date(end).toISOString().slice(0, 10),
        standing: new Map([['2027-07-02', 'standing']]),
    };
    const a = of('a', '2027-07-01T09:00:00.000Z');
    const b = of('b', '2027-07-01T09:10:00.000Z');
    const c = of('c', '2027-07-02T09:00:00.000Z');
    strict_1.default.deepEqual((0, billing_generate_js_1.invoicePerPeriod)([a, b, c], new Set(['standing']), days).map(({ supplies, documentIds }) => [
        supplies.map((s) => s.m.recordId),
        documentIds,
    ]), [
        [['a', 'b'], []],
        [['c'], ['standing']],
    ]);
    // A renewed charge goes with its own unit, not with another of the same period.
    const old = of('b', '2027-07-01T09:00:00.000Z', ['old b']);
    const [first, second] = (0, billing_generate_js_1.invoicePerPeriod)([a, { ...old, lines: [] }, c], new Set(['draft of old b']), days);
    strict_1.default.deepEqual([first.documentIds, second.documentIds], [[], ['standing']]);
});
(0, node_test_1.default)('a renewed charge goes on from the line of its own unit', () => {
    const line = (lineId, from, to) => ({
        lineId,
        componentId: 'time',
        periodStart: `2027-06-${from}T09:00:00.000Z`,
        periodEnd: `2027-06-${to}T09:00:00.000Z`,
    });
    const a = line('a', '01', '04');
    const b = line('b', '01', '06');
    const now = line('new', '01', '05');
    // Asked with the lines of one unit it is that unit's; of both, nobody's.
    strict_1.default.equal((0, billing_generate_js_1.chargeGoesOnFrom)(now, ['a', 'b'], [a]), 'a');
    strict_1.default.equal((0, billing_generate_js_1.chargeGoesOnFrom)(now, ['a', 'b'], [b]), 'b');
    strict_1.default.equal((0, billing_generate_js_1.chargeGoesOnFrom)(now, ['a', 'b'], [a, b]), undefined);
});
(0, node_test_1.default)('no step of another press agrees a price; the one that generates charges takes their coverage with the keys', () => {
    // Such a step would hold records before it takes the coverage rows, which
    // Generate takes first: `billTime` has them taken in `lockStepKeys`, and in
    // `lockFollows` (LOST-UNIT-2; `lost-of-several-locks` on PostgreSQL).
    // Of BILL-FIRST-1's three one writes a day, one moves a record that the same
    // press made and one moves its goods: no price is agreed, nothing covered.
    // The acts of engines behind a button of their own are never a step.
    const steps = Object.values(step_catalog_js_1.STEP_CATALOG).filter(({ family }) => family !== 'engine');
    strict_1.default.deepEqual(steps.map(({ kind }) => kind).sort(), [
        'addLine',
        'billLines',
        'billTime',
        'clockIn',
        'clockOut',
        'collect',
        'copyDay',
        'endLost',
        'handOver',
        'issueBill',
        'makeRecord',
        'makeSlip',
        'move',
        'moveBooked',
        'moveGoods',
        'moveMade',
        'return',
        'setField',
        'takeBack',
        'takeStock',
    ]);
});
(0, node_test_1.default)('one call for each provider, the price locks last', () => {
    const use = (binding, recordId, cursor = '1') => ({
        binding,
        queryId: 'q',
        entityId: 'e',
        recordId,
        cursor,
    });
    strict_1.default.deepEqual((0, service_use_fence_js_1.useFencesTogether)([
        use('a-price', 'b'),
        use('booking', 'b'),
        use('a-price', 'a'),
        use('booking', 'a'),
        use('booking', 'a'),
    ], ['a-price']).map(([binding, owners]) => [binding, owners.map((o) => o.recordId)]), [
        ['booking', ['a', 'b']],
        ['a-price', ['a', 'b']],
    ]);
    strict_1.default.equal((0, service_use_fence_js_1.useFencesTogether)([use('booking', 'a'), use('booking', 'a', '2')]), null);
});
