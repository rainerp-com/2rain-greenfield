"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const tax_settings_js_1 = require("../../apps/web/src/tax-settings.js");
// SALES-TAX-T2: every rate, name and number here is invented.
const COMPANY = '11111111-1111-4111-8111-111111111111';
const company = { recordId: COMPANY, label: 'Tax One', revision: 3 };
const TODAY = '2026-03-10';
const part = (componentId, ratePercent, back = '0') => ({
    componentId,
    label: componentId === 'tax-a' ? 'Tax A' : 'Tax B',
    ratePercent,
    recoverablePercent: back,
});
const version = (number, effectiveFrom, components, until = null) => ({
    version: number,
    effectiveFrom,
    until,
    counts: until === null || until > effectiveFrom,
    enteredAt: '2026-01-01T00:00:00Z',
    enteredBy: COMPANY,
    components,
});
const account = (taxId, taxUse, active = true) => ({
    taxId,
    taxUse,
    currency: null,
    code: `${taxId}-${taxUse}`,
    label: 'Tax account',
    active,
});
const settings = (over = {}) => ({
    companyId: COMPANY,
    places: [{ placeId: 'place-1', label: 'Place 1' }],
    taxes: [
        { componentId: 'tax-a', label: 'Tax A', placeId: 'place-1' },
        { componentId: 'tax-b', label: 'Tax B', placeId: 'place-1' },
    ],
    rules: [],
    codes: [
        {
            codeId: 'c',
            code: 'X',
            label: 'Code X',
            active: true,
            versions: [
                version(1, '2026-01-01', [
                    part('tax-a', '10.000000', '100.000000'),
                    part('tax-b', '4.000000'),
                ]),
            ],
        },
    ],
    numbers: [
        {
            registrationId: '22222222-2222-4222-8222-222222222222',
            placeId: 'place-1',
            registrationNumber: 'ONE-1',
            effectiveFrom: '2026-01-01',
            effectiveTo: null,
        },
    ],
    history: [],
    accounts: [
        account('tax-a', 'collected'),
        account('tax-a', 'paid'),
        account('tax-b', 'collected'),
    ],
    ...over,
});
const typed = (values, form = 'code') => (0, tax_settings_js_1.taxProposal)(settings(), form, values);
const line = (at, values) => Object.fromEntries(['tax', 'name', 'place', 'rate', 'back'].map((name) => [
    `${name}${String(at)}`,
    values[name] ?? '',
]));
(0, node_test_1.default)('nothing is missing once a bill could be taxed', () => {
    strict_1.default.deepEqual((0, tax_settings_js_1.stillMissing)(settings(), TODAY), []);
});
(0, node_test_1.default)('each thing that stops a taxed bill is named', () => {
    const said = (over, day = TODAY) => (0, tax_settings_js_1.stillMissing)(settings(over), day);
    const codes = (versions, active = true) => ({
        codes: [{ codeId: 'c', code: 'X', label: 'Code X', active, versions }],
    });
    const none = ['a tax code that is in use and has a tax in it'];
    strict_1.default.deepEqual(said({ codes: [] }), none);
    strict_1.default.deepEqual(said(codes([version(1, '2026-01-01', [])])), none);
    strict_1.default.deepEqual(said(codes([version(1, '2026-01-01', [part('tax-a', '10')])], false)), none);
    strict_1.default.deepEqual(said({ numbers: [] }), [
        'for tax code X: this company’s tax number for Place 1 on 2026-03-10',
    ]);
    // The stored end is the first day the number no longer counts.
    const ended = (effectiveTo) => ({
        numbers: [{ ...settings().numbers[0], effectiveTo }],
    });
    strict_1.default.equal(said(ended(TODAY)).length, 1);
    strict_1.default.equal(said(ended((0, tax_settings_js_1.dayAfter)(TODAY, 1))).length, 0);
    strict_1.default.deepEqual(said({ accounts: [account('tax-a', 'collected')] }), [
        'for tax code X: an account for Tax A (Place 1), tax you pay and claim back',
        'for tax code X: an account for Tax B (Place 1), tax you collect',
    ]);
    strict_1.default.match(said({
        accounts: [
            account('tax-a', 'collected', false),
            account('tax-a', 'paid'),
            account('tax-b', 'collected'),
        ],
    }).join(), /^for tax code X: an active account for Tax A .*switched off$/u);
    // A tax that only a planned rate brings needs its account too.
    strict_1.default.deepEqual(said({
        ...codes([
            version(2, '2026-07-01', [part('tax-b', '4')]),
            version(1, '2026-01-01', [part('tax-a', '10')], '2026-07-01'),
        ]),
        accounts: [account('tax-a', 'collected')],
    }), ['for tax code X: an account for Tax B (Place 1), tax you collect']);
    // Rates that start later do not tax a bill of today.
    strict_1.default.match(said(codes([version(1, '2026-07-01', [part('tax-a', '10')])])).join(), /days before 2026-07-01/u);
});
(0, node_test_1.default)('a code of a place where the company does not work is not asked for', () => {
    const two = (numbers, accounts = settings().accounts) => (0, tax_settings_js_1.stillMissing)(settings({
        places: [
            { placeId: 'place-1', label: 'Place 1' },
            { placeId: 'place-2', label: 'Place 2' },
        ],
        taxes: [
            { componentId: 'tax-a', label: 'Tax A', placeId: 'place-1' },
            { componentId: 'tax-b', label: 'Tax B', placeId: 'place-2' },
        ],
        codes: [
            {
                codeId: 'x',
                code: 'X',
                label: 'Code X',
                active: true,
                versions: [version(1, '2026-01-01', [part('tax-a', '10')])],
            },
            {
                codeId: 'y',
                code: 'Y',
                label: 'Code Y',
                active: true,
                versions: [version(1, '2026-01-01', [part('tax-b', '4')])],
            },
        ],
        numbers,
        accounts,
    }), TODAY);
    const here = settings().numbers;
    const there = { ...here[0], registrationId: 'r2', placeId: 'place-2' };
    const onlyA = [account('tax-a', 'collected')];
    // Registered in Place 1 only, and code X is whole: no word about Place 2.
    strict_1.default.deepEqual(two(here, onlyA), []);
    // Registered in both: code Y is this company's too.
    strict_1.default.deepEqual(two([...here, there], onlyA), [
        'for tax code Y: an account for Tax B (Place 2), tax you collect',
    ]);
    // A number that ended yesterday, or starts later, was not given up unseen.
    for (const days of [{ effectiveTo: TODAY }, { effectiveFrom: '2026-04-01' }])
        strict_1.default.deepEqual(two([...here, { ...there, ...days }], [...onlyA, account('tax-b', 'collected')]), ['for tax code Y: this company’s tax number for Place 2 on 2026-03-10']);
    // No code can be used yet: each says what it needs.
    strict_1.default.deepEqual(two([], onlyA), [
        'for tax code X: this company’s tax number for Place 1 on 2026-03-10',
        'for tax code Y: this company’s tax number for Place 2 on 2026-03-10',
        'for tax code Y: an account for Tax B (Place 2), tax you collect',
    ]);
});
(0, node_test_1.default)('rates planned for a place without a number are said although today is whole', () => {
    strict_1.default.deepEqual((0, tax_settings_js_1.stillMissing)(settings({
        numbers: [{ ...settings().numbers[0], effectiveTo: '2026-06-01' }],
        codes: [
            {
                codeId: 'x',
                code: 'X',
                label: 'Code X',
                active: true,
                versions: [
                    version(2, '2026-07-01', [part('tax-b', '4')]),
                    version(1, '2026-01-01', [part('tax-b', '4')], '2026-07-01'),
                ],
            },
        ],
    }), TODAY), ['for tax code X: this company’s tax number for Place 1 on 2026-07-01']);
});
(0, node_test_1.default)('a code is entered with exactly the figures typed', () => {
    const { action, body } = typed({
        code: 'y1',
        label: 'Code Y',
        from: '2026-02-01',
        ...line(0, { tax: 'tax-a', rate: '10.5', back: '100' }),
        ...line(1, { name: 'Tax C', place: 'place-1', rate: '4', back: '0' }),
        ...line(2, {}),
    });
    strict_1.default.equal(action, 'putCode');
    const { components } = body.version;
    strict_1.default.equal(body.code, 'Y1');
    strict_1.default.deepEqual(components[0], {
        componentId: 'tax-a',
        jurisdictionId: 'place-1',
        label: 'Tax A',
        ratePercent: '10.5',
        recoverablePercent: '100',
    });
    strict_1.default.match(components[1].componentId, /^tax-[0-9a-f-]{36}$/u);
    strict_1.default.equal(components.length, 2);
});
(0, node_test_1.default)('a form that is not whole is refused in a sentence', () => {
    const base = { code: 'Y', label: 'Code Y', from: '2026-02-01' };
    const tax = { tax: 'tax-a', rate: '10', back: '0' };
    for (const [values, words] of [
        [{ ...base, ...line(0, {}) }, /at least one tax/u],
        [{ ...base, untaxed: 'yes', ...line(0, tax) }, /ticked “no tax”/u],
        [{ ...base, ...line(0, { ...tax, rate: '110' }) }, /rate in percent/u],
        [{ ...base, ...line(0, { ...tax, rate: '4,5' }) }, /with a point/u],
        [{ ...base, ...line(0, { ...tax, rate: '-1' }) }, /from 0 to 100/u],
        [{ ...base, ...line(0, { ...tax, rate: '10,5' }) }, /with a point/u],
        [{ ...base, ...line(0, { ...tax, rate: '0.1234567' }) }, /6 decimals/u],
        [
            { ...base, ...line(0, { ...tax, back: '99,5' }) },
            /from 0 to 100, with a point and 6 decimals at most\. Enter 0/u,
        ],
        [{ ...base, ...line(0, { ...tax, back: '' }) }, /claim back/u],
        [{ ...base, from: '2026-02-30', ...line(0, tax) }, /full date/u],
        [{ ...base, code: 'X', ...line(0, tax) }, /already a tax code X/u],
        [{ ...base, ...line(0, tax), ...line(1, tax) }, /twice/u],
        // One tax under two entries would be charged twice: 20 of 100.
        [
            {
                ...base,
                ...line(0, { name: 'TAX A', place: 'place-1', rate: '10', back: '0' }),
            },
            /already a tax of Place 1/u,
        ],
        [
            {
                ...base,
                ...line(0, tax),
                ...line(1, { name: 'tax a', place: 'place-1', rate: '10', back: '0' }),
            },
            /already a tax of Place 1/u,
        ],
        [
            {
                ...base,
                ...line(0, { name: 'New', place: 'place-1', rate: '1', back: '0' }),
                ...line(1, { name: 'NEW', place: 'place-1', rate: '1', back: '0' }),
            },
            /twice/u,
        ],
    ])
        strict_1.default.throws(() => typed(values), (error) => {
            strict_1.default.match((0, tax_settings_js_1.taxRefusal)(error) ?? '', words);
            return true;
        });
});
(0, node_test_1.default)('10.0 and 0.1 are taken as typed and read back without loss', () => {
    for (const [rate, shown] of [
        ['10.0', '10 %'],
        ['0.1', '0.1 %'],
        ['0.123456', '0.123456 %'],
        ['100', '100 %'],
    ]) {
        const { body } = typed({
            code: 'Y',
            label: 'Code Y',
            from: '2026-02-01',
            ...line(0, { tax: 'tax-a', rate, back: '0' }),
        });
        const [only] = body.version
            .components;
        strict_1.default.equal(only.ratePercent, rate);
        strict_1.default.equal((0, tax_settings_js_1.percent)(rate), shown);
    }
});
(0, node_test_1.default)('the last day typed still counts', () => {
    const { body } = (0, tax_settings_js_1.taxProposal)(settings(), 'numberEnd', {
        number: settings().numbers[0].registrationId,
        last: '2026-06-30',
    });
    strict_1.default.equal(body.effectiveTo, '2026-07-01');
    strict_1.default.equal((0, tax_settings_js_1.daysWords)('2026-01-01', '2026-07-01'), 'from 2026-01-01 up to and including 2026-06-30');
});
(0, node_test_1.default)('a percentage loses no digit that counts', () => {
    for (const [stored, shown] of [
        ['10.000000', '10 %'],
        ['100', '100 %'],
        ['0.000000', '0 %'],
        ['4.250000', '4.25 %'],
    ])
        strict_1.default.equal((0, tax_settings_js_1.percent)(stored), shown);
});
(0, node_test_1.default)('every version that goes out of use is named with its rates', () => {
    const planned = settings({
        codes: [
            {
                codeId: 'c',
                code: 'X',
                label: 'Code X',
                active: true,
                versions: [
                    version(2, '2026-07-01', [part('tax-a', '12.000000')]),
                    version(1, '2026-01-01', [part('tax-a', '10.000000')], '2026-07-01'),
                ],
            },
        ],
    });
    const shown = (0, tax_settings_js_1.reviewShown)(planned, {
        reviewId: COMPANY,
        digest: 'd',
        action: 'putCode',
        proposal: {
            code: 'X',
            label: 'Code X',
            active: true,
            version: {
                effectiveFrom: '2026-02-01',
                components: [
                    {
                        componentId: 'tax-a',
                        jurisdictionId: 'place-1',
                        label: 'Tax A',
                        ratePercent: '11',
                        recoverablePercent: '0',
                    },
                ],
            },
        },
        replaces: [{ version: 2, effectiveFrom: '2026-07-01' }],
    });
    strict_1.default.deepEqual(shown.outOfUse, [
        'The rates entered for 2026-07-01: Tax A (Place 1) 12 %, nothing claimed back on your bills',
    ]);
    strict_1.default.deepEqual(shown.rows.at(-1), [
        'Tax A (Place 1)',
        '10 %, nothing claimed back on your bills',
        '11 %, nothing claimed back on your bills',
    ]);
    strict_1.default.ok(shown.notes.includes('The rates of 2026-01-01 still count up to and including 2026-01-31.'));
    strict_1.default.equal((0, tax_settings_js_1.versionWords)(planned, planned.codes[0].versions[0]), 'Tax A (Place 1) 12 %, nothing claimed back on your bills');
});
(0, node_test_1.default)('an account is chosen with Put account, of the kind of its use', () => {
    const input = (0, tax_settings_js_1.accountInput)(settings(), company, {
        tax: 'tax-a',
        use: 'paid',
        account: '1310',
        label: 'Tax A paid',
        there: 'no',
        seenAccount: 'tax-a-paid',
    });
    strict_1.default.deepEqual(input, {
        recordId: COMPANY,
        expectedRevision: 3,
        arguments: {
            code: '1310',
            kind: 'tax_recoverable',
            label: 'Tax A paid',
            active: 'yes',
            expectedLabel: '',
            expectedActive: '',
            taxId: 'tax-a',
            taxUse: 'paid',
            expectedTaxAccount: 'tax-a-paid',
        },
    });
    strict_1.default.throws(() => (0, tax_settings_js_1.accountInput)(settings(), company, { tax: 'tax-a', use: 'other' }));
});
(0, node_test_1.default)('the yes for an account comes from a person', async () => {
    const asked = [];
    const page = (person) => (0, tax_settings_js_1.taxSettingsPage)({ principalId: COMPANY }, new URL('http://page.local/?salesTax'), {
        companies: [company],
        today: () => Promise.resolve({ day: TODAY, own: true }),
        customers: () => strict_1.default.fail('no customer is asked for'),
        customerNames: () => Promise.resolve(new Map()),
        accountReview: () => Promise.resolve('grant'),
        accountConfirm: () => {
            asked.push(person ? 'person' : 'AI employee');
            return Promise.resolve(true);
        },
        screens: {
            standing: () => Promise.resolve({
                allCompanies: true,
                ready: [COMPANY],
                waiting: [],
            }),
            readSettings: () => Promise.resolve(settings()),
            putAccount: () => 'example.app:operation.put_account',
            requirePerson: () => {
                if (!person)
                    throw Object.assign(new Error('tax.personRequired'), {
                        reason: 'tax.personRequired',
                    });
            },
        },
    }, {
        company: COMPANY,
        taxForm: 'account',
        taxStep: 'confirm',
        tax: 'tax-a',
        use: 'collected',
        account: '2310',
        label: 'Tax A collected',
        there: 'no',
        grant: 'grant',
    });
    const refused = await page(false);
    strict_1.default.ok('alert' in refused);
    strict_1.default.match(refused.alert ?? '', /Only a person can say yes/u);
    strict_1.default.deepEqual(asked, []);
    strict_1.default.equal((await page(true)).kind, 'go');
    strict_1.default.deepEqual(asked, ['person']);
});
(0, node_test_1.default)('the page is composed in the local demo and not in the real sign-in', () => {
    const source = (name) => (0, node_fs_1.readFileSync)(`apps/api/src/${name}`, 'utf8');
    strict_1.default.doesNotMatch(source('pilot-composition-root.ts'), /taxSettings/u);
    strict_1.default.match(source('composition-root.ts'), /identityMode === 'LOCAL_DEMO' && \{\s*taxSettings:/u);
});
