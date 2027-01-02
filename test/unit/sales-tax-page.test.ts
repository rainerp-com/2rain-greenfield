import { taxSettingsBody } from '../../apps/web/src/component-registry.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  accountInput,
  dayAfter,
  daysWords,
  percent,
  reviewShown,
  stillMissing,
  taxProposal,
  taxRefusal,
  taxSettingsPage,
  versionWords,
} from '../../apps/web/src/tax-settings.js';
import type { TaxSettings } from '../../packages/postgres-provider/src/tax-catalog.js';

// SALES-TAX-T2: every rate, name and number here is invented.
const COMPANY = '11111111-1111-4111-8111-111111111111';
const company = { recordId: COMPANY, label: 'Tax One', revision: 3 };
const TODAY = '2026-03-10';
type Version = TaxSettings['codes'][number]['versions'][number];
const part = (componentId: string, ratePercent: string, back = '0') => ({
  componentId,
  label: componentId === 'tax-a' ? 'Tax A' : 'Tax B',
  ratePercent,
  recoverablePercent: back,
});
const version = (
  number: number,
  effectiveFrom: string,
  components: Version['components'],
  until: string | null = null,
): Version => ({
  version: number,
  effectiveFrom,
  until,
  counts: until === null || until > effectiveFrom,
  enteredAt: '2026-01-01T00:00:00Z',
  enteredBy: COMPANY,
  components,
});
const account = (
  taxId: string,
  taxUse: 'collected' | 'paid',
  active = true,
) => ({
  taxId,
  taxUse,
  currency: null,
  code: `${taxId}-${taxUse}`,
  label: 'Tax account',
  active,
});
const settings = (over: Partial<TaxSettings> = {}): TaxSettings => ({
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
const typed = (values: Record<string, string>, form = 'code' as const) =>
  taxProposal(settings(), form, values);
const line = (at: number, values: Record<string, string>) =>
  Object.fromEntries(
    ['tax', 'name', 'place', 'rate', 'back'].map((name) => [
      `${name}${String(at)}`,
      values[name] ?? '',
    ]),
  );

test('nothing is missing once a bill could be taxed', () => {
  assert.deepEqual(stillMissing(settings(), TODAY), []);
});

test('each thing that stops a taxed bill is named', () => {
  const said = (over: Partial<TaxSettings>, day = TODAY) =>
    stillMissing(settings(over), day);
  const codes = (versions: Version[], active = true) => ({
    codes: [{ codeId: 'c', code: 'X', label: 'Code X', active, versions }],
  });
  const none = ['a tax code that is in use and has a tax in it'];
  assert.deepEqual(said({ codes: [] }), none);
  assert.deepEqual(said(codes([version(1, '2026-01-01', [])])), none);
  assert.deepEqual(
    said(codes([version(1, '2026-01-01', [part('tax-a', '10')])], false)),
    none,
  );
  assert.deepEqual(said({ numbers: [] }), [
    'for tax code X: this company’s tax number for Place 1 on 2026-03-10',
  ]);
  // The stored end is the first day the number no longer counts.
  const ended = (effectiveTo: string) => ({
    numbers: [{ ...settings().numbers[0]!, effectiveTo }],
  });
  assert.equal(said(ended(TODAY)).length, 1);
  assert.equal(said(ended(dayAfter(TODAY, 1))).length, 0);
  assert.deepEqual(said({ accounts: [account('tax-a', 'collected')] }), [
    'for tax code X: an account for Tax A (Place 1), tax you pay and claim back',
    'for tax code X: an account for Tax B (Place 1), tax you collect',
  ]);
  assert.match(
    said({
      accounts: [
        account('tax-a', 'collected', false),
        account('tax-a', 'paid'),
        account('tax-b', 'collected'),
      ],
    }).join(),
    /^for tax code X: an active account for Tax A .*switched off$/u,
  );
  // A tax that only a planned rate brings needs its account too.
  assert.deepEqual(
    said({
      ...codes([
        version(2, '2026-07-01', [part('tax-b', '4')]),
        version(1, '2026-01-01', [part('tax-a', '10')], '2026-07-01'),
      ]),
      accounts: [account('tax-a', 'collected')],
    }),
    ['for tax code X: an account for Tax B (Place 1), tax you collect'],
  );
  // Rates that start later do not tax a bill of today.
  assert.match(
    said(codes([version(1, '2026-07-01', [part('tax-a', '10')])])).join(),
    /days before 2026-07-01/u,
  );
});

test('a code of a place where the company does not work is not asked for', () => {
  const two = (
    numbers: TaxSettings['numbers'],
    accounts = settings().accounts,
  ) =>
    stillMissing(
      settings({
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
      }),
      TODAY,
    );
  const here = settings().numbers;
  const there = { ...here[0]!, registrationId: 'r2', placeId: 'place-2' };
  const onlyA = [account('tax-a', 'collected')];
  // Registered in Place 1 only, and code X is whole: no word about Place 2.
  assert.deepEqual(two(here, onlyA), []);
  // Registered in both: code Y is this company's too.
  assert.deepEqual(two([...here, there], onlyA), [
    'for tax code Y: an account for Tax B (Place 2), tax you collect',
  ]);
  // A number that ended yesterday, or starts later, was not given up unseen.
  for (const days of [{ effectiveTo: TODAY }, { effectiveFrom: '2026-04-01' }])
    assert.deepEqual(
      two(
        [...here, { ...there, ...days }],
        [...onlyA, account('tax-b', 'collected')],
      ),
      ['for tax code Y: this company’s tax number for Place 2 on 2026-03-10'],
    );
  // No code can be used yet: each says what it needs.
  assert.deepEqual(two([], onlyA), [
    'for tax code X: this company’s tax number for Place 1 on 2026-03-10',
    'for tax code Y: this company’s tax number for Place 2 on 2026-03-10',
    'for tax code Y: an account for Tax B (Place 2), tax you collect',
  ]);
});

test('rates planned for a place without a number are said although today is whole', () => {
  assert.deepEqual(
    stillMissing(
      settings({
        numbers: [{ ...settings().numbers[0]!, effectiveTo: '2026-06-01' }],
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
      }),
      TODAY,
    ),
    ['for tax code X: this company’s tax number for Place 1 on 2026-07-01'],
  );
});

test('a code is entered with exactly the figures typed', () => {
  const { action, body } = typed({
    code: 'y1',
    label: 'Code Y',
    from: '2026-02-01',
    ...line(0, { tax: 'tax-a', rate: '10.5', back: '100' }),
    ...line(1, { name: 'Tax C', place: 'place-1', rate: '4', back: '0' }),
    ...line(2, {}),
  });
  assert.equal(action, 'putCode');
  const { components } = body.version as {
    components: Record<string, string>[];
  };
  assert.equal(body.code, 'Y1');
  assert.deepEqual(components[0], {
    componentId: 'tax-a',
    jurisdictionId: 'place-1',
    label: 'Tax A',
    ratePercent: '10.5',
    recoverablePercent: '100',
  });
  assert.match(components[1]!.componentId!, /^tax-[0-9a-f-]{36}$/u);
  assert.equal(components.length, 2);
});

test('a form that is not whole is refused in a sentence', () => {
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
  ] as const)
    assert.throws(
      () => typed(values),
      (error: unknown) => {
        assert.match(taxRefusal(error) ?? '', words);
        return true;
      },
    );
});

test('10.0 and 0.1 are taken as typed and read back without loss', () => {
  for (const [rate, shown] of [
    ['10.0', '10 %'],
    ['0.1', '0.1 %'],
    ['0.123456', '0.123456 %'],
    ['100', '100 %'],
  ] as const) {
    const { body } = typed({
      code: 'Y',
      label: 'Code Y',
      from: '2026-02-01',
      ...line(0, { tax: 'tax-a', rate, back: '0' }),
    });
    const [only] = (body.version as { components: Record<string, string>[] })
      .components;
    assert.equal(only!.ratePercent, rate);
    assert.equal(percent(rate), shown);
  }
});

test('the last day typed still counts', () => {
  const { body } = taxProposal(settings(), 'numberEnd', {
    number: settings().numbers[0]!.registrationId,
    last: '2026-06-30',
  });
  assert.equal(body.effectiveTo, '2026-07-01');
  assert.equal(
    daysWords('2026-01-01', '2026-07-01'),
    'from 2026-01-01 up to and including 2026-06-30',
  );
});

test('a percentage loses no digit that counts', () => {
  for (const [stored, shown] of [
    ['10.000000', '10 %'],
    ['100', '100 %'],
    ['0.000000', '0 %'],
    ['4.250000', '4.25 %'],
  ] as const)
    assert.equal(percent(stored), shown);
});

test('every version that goes out of use is named with its rates', () => {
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
  const shown = reviewShown(planned, {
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
  assert.deepEqual(shown.outOfUse, [
    'The rates entered for 2026-07-01: Tax A (Place 1) 12 %, nothing claimed back on your bills',
  ]);
  assert.deepEqual(shown.rows.at(-1), [
    'Tax A (Place 1)',
    '10 %, nothing claimed back on your bills',
    '11 %, nothing claimed back on your bills',
  ]);
  assert.ok(
    shown.notes.includes(
      'The rates of 2026-01-01 still count up to and including 2026-01-31.',
    ),
  );
  assert.equal(
    versionWords(planned, planned.codes[0]!.versions[0]!),
    'Tax A (Place 1) 12 %, nothing claimed back on your bills',
  );
});

test('an account is chosen with Put account, of the kind of its use', () => {
  const input = accountInput(settings(), company, {
    tax: 'tax-a',
    use: 'paid',
    account: '1310',
    label: 'Tax A paid',
    there: 'no',
    seenAccount: 'tax-a-paid',
  });
  assert.deepEqual(input, {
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
  assert.throws(() =>
    accountInput(settings(), company, { tax: 'tax-a', use: 'other' }),
  );
});

test('the yes for an account comes from a person', async () => {
  const asked: string[] = [];
  const page = (person: boolean) =>
    taxSettingsPage(
      { principalId: COMPANY } as never,
      new URL('http://page.local/?salesTax'),
      {
        companies: [company],
        today: () => Promise.resolve({ day: TODAY, own: true }),
        customers: () => assert.fail('no customer is asked for'),
        customerNames: () => Promise.resolve(new Map()),
        accountReview: () => Promise.resolve('grant'),
        accountConfirm: () => {
          asked.push(person ? 'person' : 'AI employee');
          return Promise.resolve(true);
        },
        screens: {
          standing: () =>
            Promise.resolve({
              allCompanies: true,
              ready: [COMPANY],
              waiting: [],
            }),
          readSettings: () => Promise.resolve(settings()),
          putAccount: () => 'example.app:operation.put_account',
          firstDay: () =>
            Promise.resolve({
              begun: true,
              setsUp: true,
              readsJournal: true,
              daySet: true,
            }),
          requirePerson: () => {
            if (!person)
              throw Object.assign(new Error('tax.personRequired'), {
                reason: 'tax.personRequired',
              });
          },
        } as never,
      },
      {
        company: COMPANY,
        taxForm: 'account',
        taxStep: 'confirm',
        tax: 'tax-a',
        use: 'collected',
        account: '2310',
        label: 'Tax A collected',
        there: 'no',
        grant: 'grant',
      },
    );
  const refused = await page(false);
  assert.ok('alert' in refused);
  assert.match(refused.alert ?? '', /Only a person can say yes/u);
  assert.deepEqual(asked, []);
  assert.equal((await page(true)).kind, 'go');
  assert.deepEqual(asked, ['person']);
});

test('without the button “Put account” the page stands, and says where the account is chosen', async () => {
  const page = await taxSettingsPage(
    { principalId: COMPANY } as never,
    new URL(`http://page.local/?salesTax&form=account&tax=tax-a&use=paid`),
    {
      companies: [company],
      today: () => Promise.resolve({ day: TODAY, own: true }),
      customers: () => assert.fail('no customer is asked for'),
      customerNames: () => Promise.resolve(new Map()),
      accountReview: () => assert.fail('nothing is reviewed'),
      accountConfirm: () => assert.fail('nothing is chosen'),
      screens: {
        standing: () =>
          Promise.resolve({
            allCompanies: true,
            ready: [COMPANY],
            waiting: [],
          }),
        readSettings: () => Promise.resolve(settings()),
        readProofs: () =>
          Promise.resolve({ customerTypes: [], count: 0, proofs: [] }),
        putAccount: () => null,
        firstDay: () =>
          Promise.resolve({
            begun: true,
            setsUp: true,
            readsJournal: true,
            daySet: true,
          }),
      } as never,
    },
    null,
  );
  assert.ok(page.kind === 'main');
  const html = taxSettingsBody(page);
  assert.match(html, /add it in Customize; it comes with “Books”/u);
  assert.doesNotMatch(html, /Choose (?:the|another) account</u);
  assert.match(html, /data-tax-rates/u);
});

test('BOOKS-WORDS-1: without a first day the accounts are for who sets up the books', async () => {
  const opened = async (setsUp: boolean, form: string) => {
    const page = await taxSettingsPage(
      { principalId: COMPANY } as never,
      new URL(`http://page.local/?salesTax${form}`),
      {
        companies: [company],
        today: () => Promise.resolve({ day: TODAY, own: true }),
        customers: () => assert.fail('no customer is asked for'),
        customerNames: () => Promise.resolve(new Map()),
        accountReview: () => assert.fail('nothing is reviewed'),
        accountConfirm: () => assert.fail('nothing is chosen'),
        screens: {
          standing: () =>
            Promise.resolve({
              allCompanies: true,
              ready: [COMPANY],
              waiting: [],
            }),
          readSettings: () => Promise.resolve(settings()),
          readProofs: () =>
            Promise.resolve({ customerTypes: [], count: 0, proofs: [] }),
          putAccount: () => 'example.app:operation.put_account',
          firstDay: () =>
            Promise.resolve({
              begun: false,
              setsUp,
              readsJournal: false,
              daySet: false,
            }),
        } as never,
      },
      null,
    );
    return taxSettingsBody(page as never);
  };
  const form = '&form=account&tax=tax-a&use=paid';
  assert.match(await opened(true, ''), /data-tax-accounts/u);
  assert.match(await opened(true, form), /name="account"/u);
  for (const [at, says] of [
    ['', false],
    [form, true],
  ] as const) {
    const html = await opened(false, at);
    assert.equal(
      html.includes(
        'This cannot be chosen for this company yet. Ask who set it up.',
      ),
      says,
    );
    assert.doesNotMatch(html, /\baccounts?\b|\bbooks\b/iu);
  }
  const no = new Error('ledger.booksNotStarted');
  assert.match(
    taxRefusal(no, {}) ?? '',
    /^The books of this company have not started, so it has no accounts yet\./u,
  );
});

test('the page is composed in the local demo and not in the real sign-in', () => {
  const source = (name: string) => readFileSync(`apps/api/src/${name}`, 'utf8');
  assert.doesNotMatch(source('pilot-composition-root.ts'), /taxSettings/u);
  assert.match(
    source('composition-root.ts'),
    /identityMode === 'LOCAL_DEMO' && \{\s*taxSettings:/u,
  );
});
