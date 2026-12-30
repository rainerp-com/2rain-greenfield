"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * HOURS-TO-BILL-1 without PostgreSQL: the arithmetic and words of clocked
 * time on an invoice, what the Customize form offers and drafts, that an
 * accepted button compiles with a grant copied from the invoice's create
 * grant, each refusal in its sentence, and the preview an approver reads.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const customer_rate_fixture_js_1 = require("../helpers/customer-rate-fixture.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const NS = 'northstar.app';
const types = (0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS).authored;
const rows = (authored, key) => authored[key];
const apply = (member, on = types) => customization.applyCustomizationPatches(on, [
    customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(member)),
]);
const refusal = (member, on = types) => {
    const outcome = apply(member, on);
    return outcome.status === 'refused' ? outcome.message : outcome.status;
};
/** The job's button with some of its line choices changed. */
const button = (lines, target = {}, rest = {}) => {
    const member = (0, time_billing_fixture_js_1.timeButton)(types, time_billing_fixture_js_1.JOB);
    const was = member.target;
    return {
        ...member,
        ...rest,
        target: { ...was, lines: { ...was.lines, ...lines }, ...target },
    };
};
(0, node_test_1.default)('each entry is rounded once, the line once, and the words say what was billed', () => {
    strict_1.default.equal((0, index_js_1.billedSeconds)(3900, 'exact'), 3900);
    strict_1.default.equal((0, index_js_1.billedSeconds)(3900, 'quarterHourUp'), 4500);
    strict_1.default.equal((0, index_js_1.billedSeconds)(4500, 'quarterHourUp'), 4500);
    strict_1.default.equal((0, index_js_1.billedSeconds)(1, 'quarterHourUp'), 900);
    strict_1.default.equal((0, index_js_1.billedSeconds)(0, 'quarterHourUp'), 0);
    // 1 h 5 min at 80 is 86.666..., 30 min at 100.01 is 50.005 (half to even).
    strict_1.default.equal((0, index_js_1.billableCents)('3900', '80', 3600n), 8667n);
    strict_1.default.equal((0, index_js_1.billableCents)('1800', '100.01', 3600n), 5000n);
    strict_1.default.deepEqual([0, 59, 3600, 8100, 3661].map(index_js_1.durationWords), [
        '0 min',
        '59 s',
        '1 h',
        '2 h 15 min',
        '1 h 1 min 1 s',
    ]);
    strict_1.default.deepEqual(['80', '80.5', '80.1250', '0.0000'].map(index_js_1.rateWords), [
        '80.00',
        '80.50',
        '80.125',
        '0.00',
    ]);
    const line = {
        seconds: 8100,
        rate: '80',
        currency: 'CAD',
        from: '2026-12-20',
        to: '2026-12-22',
    };
    strict_1.default.equal((0, index_js_1.timeLineText)(line, 240), '2 h 15 min at CAD 80.00 an hour, 20 Dec 2026 to 22 Dec 2026');
    const long = (0, index_js_1.timeLineText)({ ...line, person: 'N'.repeat(200) }, 120);
    strict_1.default.equal(long.length, 120);
    strict_1.default.match(long, /…, 2 h 15 min at CAD 80\.00 an hour, 20 Dec 2026/u);
    const key = (0, index_js_1.timeSupplyKey)('t', 'b', 'r', ['e1', 'e2']);
    strict_1.default.ok(key.startsWith((0, index_js_1.timeSupplyKeyPrefix)('t', 'b', 'r')));
    strict_1.default.equal(JSON.parse(key)[3], 'r', 'the record is the fourth part, where "Invoiced from this record" looks');
});
(0, node_test_1.default)('the form offers selling rates kept on records, never a pay rate, and says so', () => {
    const targets = customization.timeBillingTargets(types);
    strict_1.default.deepEqual(targets.map((t) => t.description), [
        'Calls → Customer bill · Customer · Currency',
        'Jobs → Customer bill · Customer · Currency',
        'Visits → Customer bill · Customer · Currency',
    ]);
    const jobs = targets[1];
    const offered = JSON.stringify(targets);
    strict_1.default.doesNotMatch(offered, /pay_rate|set_rate|credit_limit/u);
    strict_1.default.ok(jobs.rates.some((r) => /the person who clocked the time/u.test(r.label)));
    strict_1.default.deepEqual(jobs.states.map((s) => s.label), ['Open', 'Closed', 'Cancelled', 'Time approved'], 'a new job starts in Draft, so Draft approves nothing');
    const html = (0, customize_screen_js_1.timeBillingForms)(targets);
    strict_1.default.match(html, /It is never the pay rate/u);
    strict_1.default.match(html, /read each time the button is pressed and is fixed when the invoice is issued/u);
    strict_1.default.equal(html.match(/<form /gu)?.length, 3);
    const wrong = [
        [{ mapping: 'x' }, /Choose a listed record, customer and invoice\./u],
        [{ rate: '{}' }, /Choose a listed selling rate\./u],
        [{ approvedStates: ['x'] }, /Choose listed states in which time/u],
        [{ describe: 'x' }, /Choose where the invoice line says/u],
    ];
    for (const [choice, sentence] of wrong)
        strict_1.default.throws(() => (0, time_billing_fixture_js_1.timeButton)(types, time_billing_fixture_js_1.JOB, choice), sentence);
});
(0, node_test_1.default)('an accepted button compiles at its reader rung, with no wider grant than creating the invoice', () => {
    const { authored } = (0, time_billing_fixture_js_1.timeBillingAuthored)();
    const operationId = `${NS}:operation.${time_billing_fixture_js_1.JOB}_customer_bill_time_generate`;
    const operation = rows(authored, 'operations').find((o) => o.operationId === operationId);
    strict_1.default.equal(operation?.confirmation, 'humanRequired');
    const grant = rows(authored, 'permissions').find((p) => p.permissionId === `${NS}:permission.${time_billing_fixture_js_1.JOB}_customer_bill_time_generate`);
    const create = rows(authored, 'permissions').find((p) => p.permissionId === `${NS}:permission.${time_billing_fixture_js_1.BILL}_create`);
    strict_1.default.ok(grant && create);
    strict_1.default.deepEqual({ ...grant, permissionId: create.permissionId }, create);
    strict_1.default.equal((0, index_js_1.documentGenerationsOf)((0, index_js_1.normalizeApplicationPackage)(authored))
        .length, 4, 'the job keeps its Bill lines button beside Bill time');
    // INVOICE-WORDS-1: the job's Bill lines button says what each line is, which
    // takes a higher rung of its own; without it the time button's rung is seen.
    const timeOnly = structuredClone(authored);
    for (const generation of rows(timeOnly, 'documentGenerations'))
        delete generation.target.lines.words;
    // BUTTON-ACTS-2: the invoice brings Mark as sent, whose reader is later still.
    for (const surface of rows(timeOnly, 'surfaces'))
        delete surface.popupActions;
    // The shipped Tasks ask for lots and serials, a later reader (154).
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)((0, without_line_numbers_js_1.withoutNumberInputs)(timeOnly), customization.customPermissionBindings(timeOnly));
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled).slice(0, 1500));
    strict_1.default.ok(index_js_1.DOCGEN_TIME_SURFACE_READER > index_js_1.DOCGEN_BILL_SURFACE_READER);
    strict_1.default.match(JSON.stringify(compiled), new RegExp(`"minimumVersion":${String(index_js_1.DOCGEN_TIME_SURFACE_READER)}\\b`, 'u'), 'an older runtime would accept a release it cannot read');
});
(0, node_test_1.default)('each refusal is a plain sentence from the shared binder', () => {
    const at = (local) => `${NS}:${local}`;
    const cases = [
        [
            button({ approved: { states: [at(`state.${time_billing_fixture_js_1.JOB}_draft`)] } }),
            /A new Jobs starts in one of these states, so nobody approved its time/u,
        ],
        [
            button({ rate: { fieldId: at(`field.${time_billing_fixture_js_1.JOB}_name`) } }),
            /Choose a stored number or amount for the rate/u,
        ],
        [
            button({
                rate: {
                    table: at('entity.custom_billing_rates'),
                    value: at('field.custom_billing_rates_rate'),
                    person: at('relation.custom_visits_customer'),
                },
            }),
            /Choose the link of Billing rates to the person whose time it prices\./u,
        ],
        [
            button({ describe: at(`field.${time_billing_fixture_js_1.BILL}_lines_amount`) }),
            /Choose a text field of the Customer bill lines/u,
        ],
        [
            button({}, { earned: { kind: 'pressDay' } }),
            /Clocked time is earned on the day it was worked\./u,
        ],
        [
            button({}, { holdStates: [at(`state.${time_billing_fixture_js_1.JOB}_open`)] }),
            /Only approved time is billed, so a line stays on its invoice only while Jobs is in a state its time is approved in\./u,
        ],
        [
            button({ role: { roleId: 'northstar.ledger:role.revenue' } }),
            /one account for every line/u,
        ],
        [button({ taxCode: { code: 'GST' } }), /is not taxed; leave the tax code/u],
    ];
    for (const [member, sentence] of cases)
        strict_1.default.match(refusal(member), sentence);
    const once = apply((0, time_billing_fixture_js_1.timeButton)(types, time_billing_fixture_js_1.VISIT));
    strict_1.default.ok(once.status === 'applied');
    strict_1.default.match(refusal({
        ...(0, time_billing_fixture_js_1.timeButton)(types, time_billing_fixture_js_1.VISIT),
        ids: {
            stem: 'other',
            operationId: at('operation.custom_other_generate'),
            permissionId: at('permission.custom_other_generate'),
        },
    }, once.authored), /The time of Visits is billed by Bill time already; bill it one way\./u);
});
(0, node_test_1.default)('the preview says whose rate, the rounding, the approval and what a line shows', () => {
    const diff = (source) => {
        const outcome = apply((0, time_billing_fixture_js_1.timeButton)(types, source));
        strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
        return customization.renderReleaseDiff({
            diff: { changes: [] },
            from: (0, index_js_1.normalizeApplicationPackage)(types),
            to: (0, index_js_1.normalizeApplicationPackage)(outcome.authored),
            storage: [],
        }).text;
    };
    const job = diff(time_billing_fixture_js_1.JOB);
    for (const part of [
        /one line per time entry, naming the person/u,
        /the “Rate” of the one “Billing rates” row whose “Person” is the person who clocked the time/u,
        /up to the next quarter of an hour/u,
        /Only approved time is billed/u,
        /pay rates are not read and not shown/u,
    ])
        strict_1.default.match(job, part);
    strict_1.default.match(diff(time_billing_fixture_js_1.VISIT), /no names.*nobody has to approve it first/su);
});
(0, node_test_1.default)('EXT-FIELDS-1: a rate kept as money in one currency is offered in that currency, and bills in no other', () => {
    const authored = (0, customer_rate_fixture_js_1.customerRateAuthored)(false);
    const own = 'Own hourly rate of its Customer';
    const targets = customization
        .timeBillingTargets(authored)
        .filter((t) => t.description.startsWith('Calls → Customer bill'));
    strict_1.default.deepEqual(targets.map((t) => [t.description, t.rates.some((r) => r.label === own)]), [
        ['Calls → Customer bill · Customer · Currency', false],
        ['Calls → Customer bill · Customer · always CAD', true],
    ], 'money in CAD is offered for an invoice in another currency');
    const member = (0, customer_rate_fixture_js_1.customerRateButton)(authored, own);
    const target = member.target;
    strict_1.default.deepEqual(target.currency, { code: 'CAD' });
    strict_1.default.equal(refusal(member, authored), 'applied');
    strict_1.default.match(refusal({
        ...member,
        target: {
            ...target,
            currency: { fieldId: `${NS}:field.custom_calls_currency` },
        },
    }, authored), /Own hourly rate is in CAD; bill it in CAD\./u);
    // Review round 1, N2: a rate a formula works out moves with a save alone.
    const words = (rate) => {
        const outcome = apply((0, customer_rate_fixture_js_1.customerRateButton)(authored, rate), authored);
        strict_1.default.ok(outcome.status === 'applied');
        return customization.renderReleaseDiff({
            diff: { changes: [] },
            from: (0, index_js_1.normalizeApplicationPackage)(authored),
            to: (0, index_js_1.normalizeApplicationPackage)(outcome.authored),
            storage: [],
        }).text;
    };
    const stored = /worked out when a record is saved: a record keeps the amount it shows until somebody saves it, and the press bills the amount it shows/u;
    strict_1.default.match(words('Hour sold at of the Calls'), stored);
    strict_1.default.doesNotMatch(words(own), stored);
});
(0, node_test_1.default)('EXT-FIELDS-1: money whose record names its own currency is not read through a link', () => {
    const party = `${NS}:entity.party`;
    const outcome = customization.applyCustomizationPatches(types, [
        {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addField',
                    entity: party,
                    field: { label: 'Rate currency', type: 'currency' },
                },
                {
                    kind: 'addField',
                    entity: party,
                    field: {
                        label: 'Agreed rate',
                        type: 'money',
                        currency: { kind: 'stored', fieldLabel: 'Rate currency' },
                    },
                },
                {
                    kind: 'addField',
                    entity: `${NS}:entity.custom_calls`,
                    field: {
                        label: 'Customer rate',
                        type: 'money',
                        currency: { kind: 'fixed', code: 'CAD' },
                    },
                },
                {
                    kind: 'addDerivedValue',
                    schemaVersion: 'v6',
                    entity: `${NS}:entity.custom_calls`,
                    value: {
                        kind: 'derived',
                        fieldId: `${NS}:field.custom_calls_customer_rate`,
                        expression: {
                            kind: 'path',
                            relationIds: [`${NS}:relation.custom_calls_customer`],
                            fieldId: `${NS}:field.custom_party_agreed_rate`,
                        },
                    },
                },
            ],
        },
    ].map((member) => customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(member))));
    strict_1.default.match(outcome.status === 'refused' ? outcome.message : outcome.status, /only when it is always in one currency; Agreed rate keeps its currency in another field/u, 'an amount lost its currency on the way through a link');
});
