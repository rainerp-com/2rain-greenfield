/**
 * FORTY-AGAIN-1: the first ten of the forty everyday tasks (FORTY-TASKS.md), in
 * a row, in one company on one database, by clicking in the real sign-in. Every
 * record, design, approval and posting is a press a person makes. Day 3 of the
 * text is yesterday here, so that nine o'clock of that day is over and nothing
 * is dated ahead. Invented names and amounts only.
 */
import assert from 'node:assert/strict';

import {
  clickFirstLocation,
  companyTask,
  STARTER_CHART,
  stockAccounting,
} from './owner-clicks-journey.js';
import {
  approveOnDecisions,
  openDecisionsFromCustomize,
  waitUntilLive,
} from './owner-clicks-designs.js';
import { installStarterStep, STARTER_STEPS } from './owner-clicks-starter.js';
import { dayOfCompany } from './one-day.js';
import { DESK, ILSE, OMAR, PRIYA } from './forty-again-design.js';
import type { OwnerClicks } from './owner-clicks.js';
import {
  invitePerson,
  issue,
  newParty,
  move,
  newItem,
  trialBalance,
  type Shop,
} from './three-in-one.js';

/** Day `n` of the text's month, as a date. */
export const day = (n: number) => dayOfCompany(n - 4);

/** The accounts that stand on the trial balance, debit less credit. */
export async function balances(shop: Shop) {
  const rows = await trialBalance(shop.o);
  return Object.fromEntries(
    rows
      .map(
        ([code, , debit, credit]) =>
          [code!, (Number(debit) - Number(credit)).toFixed(2)] as const,
      )
      .filter(([, net]) => Number(net) !== 0),
  );
}

const account = (code: string, kind: string, name: string) => ({
  'Account code': code,
  'Kind (a core role name, such as cash)': kind,
  Name: name,
  'Active (yes or no)': 'yes',
});

/** 1. Open the books: 60,000.00 of the owner's money. */
export async function openTheBooks(shop: Shop) {
  const { o } = shop;
  await clickFirstLocation(o);
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  const company = o.record();
  const start = { 'Books start (YYYY-MM-DD)': day(1) };
  await companyTask(o, 'Set books start', start, start);
  await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
  const unused = {
    ...account('1000', 'cash', 'Cash on hand'),
    'Active (yes or no)': 'no',
    'Current name (empty for a new code)': 'Cash on hand',
    'Currently active (yes or no; empty for a new code)': 'yes',
  };
  await companyTask(o, 'Put account', unused, unused);
  for (const added of [
    account('1590', 'accumulated_depreciation', 'Accumulated depreciation'),
    account('6200', 'other_expense', 'Depreciation'),
    account('6050', 'expense', 'Rent'),
  ])
    await companyTask(o, 'Put account', added, added);
  return company;
}

/** A journal typed in full, made ready and posted. */
export async function journal(
  { o }: Shop,
  memo: string,
  lines: readonly (readonly [
    code: string,
    side: 'Debit' | 'Credit',
    amount: string,
  ])[],
) {
  await o.sidebar('Books');
  await o.press('New');
  await o.fill('Currency (CAD, USD, EUR)', 'CAD');
  await o.fill('Date', day(1));
  await o.fill('Memo', memo);
  for (const [index, [code, side, amount]] of lines.entries()) {
    const line = `Line ${String(index + 1)} `;
    if (index) await o.press('Add line');
    await o.fill(line + 'account code', code);
    await o.fill(line + 'side', side);
    await o.fill(line + 'amount', amount);
  }
  await o.press('Save draft');
  await o.press('Mark ready');
  await o.press('Post');
  await o.press('Confirm Post');
  assert.match(await o.text(), /Post complete\./u);
}

/** The owner's 60,000.00 in, taken back by its opposite, and in again. */
export async function ownersMoney(shop: Shop) {
  const put = () =>
    journal(shop, 'The owner puts money in', [
      ['1010', 'Debit', '60000'],
      ['3000', 'Credit', '60000'],
    ]);
  const IN = { '1010': '60000.00', '3000': '-60000.00' };
  await put();
  assert.deepEqual(await balances(shop), IN);
  // A posted journal has no Reverse: its undo is the opposite journal.
  assert.ok(!(await shop.o.offers('Reverse')));
  await journal(shop, 'The same journal the other way round', [
    ['3000', 'Debit', '60000'],
    ['1010', 'Credit', '60000'],
  ]);
  assert.deepEqual(await balances(shop), {});
  await put();
  assert.deepEqual(await balances(shop), IN);
}

/** 2. The place, the four items and the accounts of stock. */
export const ITEMS = [
  ['BAR', 'Steel bar'],
  ['KIT', 'Hinge kit'],
  ['PUMP', 'Fuel pump'],
  ['FILTER', 'Oil filter'],
] as const;
export async function goodsAndAccounts(shop: Shop) {
  const { o } = shop;
  await o.sidebar('Locations');
  await o.press('New');
  await o.fill('Code', 'MAIN');
  await o.fill('Name', 'Main store');
  await o.fill('Type', 'Warehouse');
  await o.press('Save');
  for (const [sku, name] of ITEMS) await newItem(o, { sku, name });
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  for (const [action, cost] of [
    ['Receive stock (Goods receipts)'],
    ['Take from stock (Sales orders order lines slip)', '5000'],
    ['Take from stock (Jobs work lines slip)', '5000'],
  ] as const)
    await companyTask(
      o,
      'Set up stock accounting',
      ...stockAccounting(action, cost),
    );
  // An item that nobody used is archived again.
  await newItem(o, { sku: 'WRONG', name: 'Never used' });
  await o.sidebar('Items');
  await o.open('WRONG');
  await o.press('Archive');
  await o.press('Confirm Archive');
  assert.match(await o.text(), /Archive complete\./u);
}

/** 3. Four people with a role each, all signed in at once. */
export async function fourSignIn(shop: Shop, company: string) {
  const people: Record<string, OwnerClicks> = {};
  for (const [name, role, computer] of [
    ['Ilse Crane', ILSE.name, '127.0.0.3'],
    ['Theo Marsh', DESK.name, '127.0.0.4'],
    ['Omar Pike', OMAR.name, '127.0.0.5'],
    ['Priya Holt', PRIYA.name, '127.0.0.6'],
  ] as const) {
    const person = await invitePerson(shop, { name, role, computer, company });
    await person.home();
    people[name.split(' ')[0]!.toLowerCase()] = person;
  }
  return people as Record<'ilse' | 'theo' | 'omar' | 'priya', OwnerClicks>;
}

/** 4. Twelve rows: row 7 has no name, row 11 is the number of row 3. */
const CUSTOMERS = [
  'Aldo Reyes',
  'Tamsin Howe',
  'Casey Lund',
  'Ruben Oak',
  'Brightwater Farm',
  'Elm Yard',
  '',
  'Maple Farm',
  'Corner Bakery',
  'North Marina',
  'Casey Lund',
  'Delmar Gates',
];
export async function customersFromAFile(shop: Shop, priya: OwnerClicks) {
  const { o, page } = shop;
  await o.sidebar('Customers and suppliers');
  // TODAY MISSING: the office, whose task it is, has the right to customers and
  // is offered neither the file nor "New": its role holds in one company.
  await priya.home();
  await priya.sidebar('Customers and suppliers');
  assert.ok(!(await priya.offers('Import from a file')));
  assert.ok(!(await priya.offers('New')));
  const bring = async () => {
    await o.sidebar('Customers and suppliers');
    await o.press('Import from a file');
    await page.getByLabel('CSV file').setInputFiles({
      name: 'customers.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        [
          'Party number,Party name',
          ...CUSTOMERS.map(
            (name, at) => `C-${String(at === 10 ? 3 : at + 1)},${name}`,
          ),
          '',
        ].join('\r\n'),
      ),
    });
    await o.press('Read the file');
    await o.tick('Customer');
    await o.press('Check the file');
    const read = await o.text();
    assert.match(read, /8 Party name This value is required\./u);
    assert.match(read, /The same in every cell: rows 4, 12\./u);
    await o.press('Written twice: add one of each');
    assert.match(await o.text(), /10 of 11 rows are good/u);
    await o.press('Save the 10 good rows');
    const done = await o.text();
    assert.match(done, /Added 10 records/u);
    assert.match(done, /Left out: row 12, the same as row 4\./u);
  };
  const listed = async () => {
    await o.sidebar('Customers and suppliers');
    const { rows } = await o.table();
    return CUSTOMERS.filter((name) => name && rows.some((r) => r.includes(name)))
      .length;
  };
  const books = await balances(shop);
  await bring();
  // Eleven names stand in the file, Casey Lund twice.
  assert.equal(await listed(), 11);
  await o.press('Import from a file');
  await o.press('Take this import back');
  assert.match(await o.text(), /10 records archived/u);
  assert.equal(await listed(), 0);
  await bring();
  assert.equal(await listed(), 11);
  assert.deepEqual(await balances(shop), books);
}

/** A bill for anything but goods, typed and issued. */
interface BillLine {
  readonly item: string;
  readonly amount: string;
  readonly role?: string;
  readonly account?: string;
  readonly months?: string;
}
export async function officeBill(
  o: OwnerClicks,
  supplier: string,
  name: string,
  on: string,
  lines: readonly BillLine[],
) {
  await o.sidebar('Office bill');
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', on);
  await o.choose('Supplier', supplier.split(' ')[0]!, supplier);
  for (const [index, line] of lines.entries()) {
    const at = `Line ${String(index + 1)} `;
    if (index) await o.press('Add line');
    await o.fill(at + 'item', line.item);
    await o.fill(at + 'amount', line.amount);
    if (line.role) await o.fill(at + 'posting role', line.role);
    if (line.account) await o.fill(at + 'account number', line.account);
    if (line.months) {
      await o.fill(at + 'cost from', day(1));
      await o.fill(at + 'number of months', line.months);
    }
  }
  await o.press('Save draft');
  const address = o.address();
  return { address, ...(await issue(o)) };
}

/** Money out for one or more office bills, issued and used on them. */
export async function pay(
  o: OwnerClicks,
  supplier: string,
  name: string,
  uses: readonly (readonly [document: string, amount: string])[],
) {
  await o.sidebar('Office payment');
  await o.press('New');
  await o.fill('Supplier', supplier);
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', day(2));
  await o.fill(
    'Amount',
    uses.reduce((sum, [, amount]) => sum + Number(amount), 0).toFixed(2),
  );
  await o.press('Save');
  await o.open(name);
  const address = o.address();
  await issue(o);
  for (const [document, amount] of uses) {
    await o.press('Show open balances');
    await o.fill('Document', document);
    await o.fill('Amount to apply (CAD)', amount);
    await o.press('Review payment');
    await o.press('Confirm payment application');
  }
  assert.match(await o.text(), /Balance 0\.00 CAD/u, name + ' is not used up');
  return address;
}

/** A payment taken off its bills and voided, then the bill. */
export async function unpaid(o: OwnerClicks, payment: string, bill: string) {
  await o.visit(payment);
  await o.press('Show applied amounts');
  await o.press('Release');
  await o.press('Confirm release of an applied amount');
  await o.visit(payment);
  await move(o, 'Void');
  await o.visit(bill);
  await move(o, 'Void');
}

const EQUIPMENT = {
  amount: '14400',
  role: 'Fixed asset',
  account: '1500 Equipment (Fixed asset)',
} as const;
const companyPage = async (o: OwnerClicks) => {
  await o.sidebar('Companies');
  await o.open('DEFAULT');
};
/** 5. One bill with both loaders, paid on day 2, both in service from day 1. */
export async function twoLoaders(shop: Shop) {
  const { o } = shop;
  await newParty(o, 'S-1', 'Northern Machines');
  await companyPage(o);
  const accounts = {
    'Accumulated depreciation: account code': '1590',
    'Depreciation expense: account code': '6200',
    'Gain or loss on disposal: account code': '6900',
  };
  await companyTask(o, 'Set fixed asset accounts', accounts, {});
  const bought = async () => {
    const bill = await officeBill(
      o,
      'Northern Machines',
      'Two loaders',
      day(1),
      ['Loader L-1', 'Loader L-2'].map((item) => ({ item, ...EQUIPMENT })),
    );
    assert.deepEqual(
      bill.rows.map((row) => [row[0], row.at(-2), row.at(-1)]),
      [
        ['1500 Equipment', '14400.00', ''],
        ['1500 Equipment', '14400.00', ''],
        ['2000 Accounts payable', '', '28800.00'],
      ],
      'two machines are not two lines in the books',
    );
    const paid = await pay(o, 'Northern Machines', 'Loaders paid', [
      [`Two loaders · ${bill.number} · CAD 28800.00`, '28800.00'],
    ]);
    return { bill: bill.address, paid };
  };
  /** The journal entry a person looks up, and its two lines on Equipment. */
  const linesOnEquipment = async () => {
    await companyPage(o);
    await o.open('General ledger detail');
    const [, lines] = await o.tables();
    const rows = lines!.rows.filter((row) => row.includes('1500'));
    return rows.slice(-2).map((row) => [row[2]!, row[3]!] as const);
  };
  const inService = async () => {
    for (const [at, [entry, line]] of (await linesOnEquipment()).entries()) {
      await companyPage(o);
      await companyTask(
        o,
        'Put asset in service',
        {
          Description: `Loader L-${String(at + 1)}`,
          'Purchase: journal entry number': entry,
          'Purchase: line number of the asset cost': line,
          'In service from (YYYY-MM-DD)': day(1),
          'Useful life in months': '48',
          'Residual value (for example 100.00)': '0',
        },
        {},
      );
    }
  };
  const HAVE = { '1010': '31200.00', '1500': '28800.00', '3000': '-60000.00' };
  const first = await bought();
  assert.deepEqual(await balances(shop), HAVE);
  await inService();
  // Undo: both out of service, the payment and then the bill voided.
  for (const asset of ['1', '2']) {
    await companyPage(o);
    const back = {
      'To take back an asset put in service by mistake instead: asset number (leave the rest empty)':
        asset,
    };
    await companyTask(o, 'Put asset in service', back, {});
  }
  await unpaid(o, first.paid, first.bill);
  assert.deepEqual(await balances(shop), {
    '1010': '60000.00',
    '3000': '-60000.00',
  });
  await bought();
  await inService();
  assert.deepEqual(await balances(shop), HAVE);
}

/** 8. The rent and a year of insurance, by Priya; the month's share too. */
export async function rentAndInsurance(shop: Shop, priya: OwnerClicks) {
  const { o } = shop;
  await newParty(o, 'S-2', 'Yard Lane Rentals');
  await newParty(o, 'S-3', 'Harbour Insurance');
  const before = await balances(shop);
  await priya.home();
  const COST = { role: 'Expense' } as const;
  const both = async () => {
    const rent = await officeBill(priya, 'Yard Lane Rentals', 'Rent', day(2), [
      {
        item: 'Yard rent of the month',
        amount: '850',
        ...COST,
        account: '6050 Rent (Expense)',
      },
    ]);
    const cover = await officeBill(
      priya,
      'Harbour Insurance',
      'Insurance',
      day(2),
      [
        {
          item: 'Insurance of 12 months',
          amount: '1440',
          ...COST,
          account: '6000 Operating expenses (Expense)',
          months: '12',
        },
      ],
    );
    const paid = [
      await pay(priya, 'Yard Lane Rentals', 'Rent paid', [
        [`Rent · ${rent.number} · CAD 850.00`, '850.00'],
      ]),
      await pay(priya, 'Harbour Insurance', 'Insurance paid', [
        [`Insurance · ${cover.number} · CAD 1440.00`, '1440.00'],
      ]),
    ];
    return { bills: [rent.address, cover.address], paid };
  };
  const PAID = {
    ...before,
    '1010': '28910.00',
    '1400': '1440.00',
    '6050': '850.00',
  };
  const first = await both();
  assert.deepEqual(await balances(shop), PAID);
  for (const at of [0, 1])
    await unpaid(priya, first.paid[at]!, first.bills[at]!);
  assert.deepEqual(await balances(shop), before);
  await both();
  assert.deepEqual(await balances(shop), PAID);
}

void [
  assert,
  approveOnDecisions,
  openDecisionsFromCustomize,
  waitUntilLive,
  installStarterStep,
  STARTER_STEPS,
  move,
  newItem,
  stockAccounting,
];
