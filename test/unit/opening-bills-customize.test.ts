/**
 * MOVE-IN-1: what a person may type or paste as open bills, how it is read, and
 * the change in Customize that offers it: where, its refusals, its sentences,
 * and that the form and the assistant propose the same.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedBills,
  moneyWords,
  openingCents,
  openingDay,
  pastedBills,
  tooLongForOnePress,
  typedBills,
  type OpeningBillsRead,
} from '../../apps/web/src/opening-bills.js';
import { openingBillSentence } from '../../packages/postgres-provider/src/opening-bill-words.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  openingBillsOffers,
  openingBillsSentences,
} from '../../packages/customization/src/apply/opening-bills.js';
import { openingBillsKind } from '../../packages/customization/src/change-kinds/index.js';
import { STAFF_KINDS_AFTER_OWN_REVIEW } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { BILL, INVOICE, MOVE_IN_STEPS } from '../helpers/move-in-design.js';
import {
  composeSteps,
  entity,
  field,
  normalized,
} from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const { authored: plain } = composeSteps(MOVE_IN_STEPS.slice(0, -2));
const apply = (base: Row, ...patches: Row[]) =>
  customization.applyCustomizationPatches(
    base,
    patches.map((p) => customization.CustomizationPatchSchema.parse(p)),
    undefined,
    true,
  );
const applied = (base: Row, ...patches: Row[]): Row => {
  const result = apply(base, ...patches);
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
  return result.authored as Row;
};
const refused = (base: Row, ...patches: Row[]): string => {
  const result = apply(base, ...patches) as unknown as Row;
  assert.equal(result.status, 'refused');
  assert.equal(result.code, 'CUSTOMIZE_OPEN_BILLS_INVALID');
  return String(result.message);
};
/** As a company may have recorded it before a due date could be said. */
const recorded = (local: string) => ({
  kind: 'declareOpenItemCarryIn',
  entity: entity(local),
});
const added = (local: string) => ({ ...recorded(local), dueDateField: 'new' });
const itemOf = (def: Row, local: string) =>
  (def.openItems as Row[]).find((i) => i.entityId === entity(local))!;

test('money is read exactly, and what can be read two ways is not guessed at', () => {
  for (const [typed, cents] of [
    ['1,200.00', 120000n],
    ['1200', 120000n],
    ['$ 0.5', 50n],
    ['12,345,678.90', 1234567890n],
    ['9007199254740993.01', null],
    ['900719925474099.31', 90071992547409931n],
    ['1.200', null],
    ['1.200,00', null],
    ['1,20', null],
    ['12,00', null],
    ['-5', null],
    ['USD 5', null],
    ['', null],
  ] as const)
    assert.equal(openingCents(typed), cents, typed);
  assert.equal(moneyWords(123456789n), '1,234,567.89');
  assert.equal(moneyWords(5n), '0.05');
});

test('a day is year-month-day and a real one', () => {
  assert.equal(openingDay(' 2024-02-29 '), '2024-02-29');
  for (const typed of ['2025-02-29', '03/04/2026', '2026-1-5', '4 Mar 2026'])
    assert.equal(openingDay(typed), null, typed);
});

test('pasted rows: the heading is left out, other shapes are named', () => {
  const { rows, problems } = pastedBills(
    'Who\tNo\tDate\tDue\tLeft\r\nA\t1\t2026-01-01\t\t5\r\n\r\nB\t2\t2026-01-01\r\n',
  );
  assert.deepEqual(rows, [
    { who: 'A', number: '1', date: '2026-01-01', due: '', amount: '5' },
  ]);
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /^Pasted line 4 has 3 columns, not five/u);
  // A first row with an amount is a bill, not a heading.
  assert.equal(pastedBills('A\t1\t2026-01-01\t\t5').rows.length, 1);
  // Nor is one whose amount was forgotten: it is named, never dropped.
  assert.match(
    checkedBills(
      typedBills({ billsCurrency: 'CAD', billsPasted: 'A\t1\t2026-01-01\t\t' }),
      { direction: 'payable', hasDue: true },
      { start: '2026-01-15', day: '2026-01-14', open: true, bills: [] },
      new Map([['a', ['a']]]),
    ).problems.join(),
    /Row 1, 1: its amount “” cannot be read/u,
  );
});

test('one number is one, whatever spaces it was typed with', () => {
  const numbers = (...typed: string[]) =>
    typedBills({
      billsCurrency: 'CAD',
      billsPasted: typed
        .map((number) => `A\t${number}\t2026-01-01\t\t5`)
        .join('\n'),
      bill_0_who: 'A',
      bill_0_number: '\u00a0INV\u3000 9 ',
    }).rows.map((row) => row.number);
  assert.deepEqual(
    numbers('INV  71', 'INV\u00a071', ' INV\u202f\u200971', 'IN\u200bV-71'),
    ['INV 9', 'INV 71', 'INV 71', 'INV 71', 'INV-71'],
  );
  // Only spaces and capitals: a hyphen is part of the number.
  const check = (left: string, right: string) =>
    checkedBills(
      typedBills({
        billsCurrency: 'CAD',
        billsPasted: [left, right]
          .map((number) => `A\t${number}\t2026-01-01\t\t5`)
          .join('\n'),
      }),
      { direction: 'receivable', hasDue: true },
      { start: '2026-01-15', day: '2026-01-14', open: true, bills: [] },
      new Map([['a', ['a']]]),
    ).problems.length;
  assert.equal(check('INV 71', 'inv\u00a0 71'), 1);
  assert.equal(check('INV-71', 'INV71'), 0);
});

test('rows too long for one press are said, not lost', () => {
  const rows = (who: string) =>
    typedBills({
      billsPasted: Array.from(
        { length: 50 },
        (_, at) => `${who}\t${String(at)}\t2026-01-01\t\t5`,
      ).join('\n'),
    });
  const grants = Array.from({ length: 50 }, () => 'g'.repeat(800));
  assert.equal(tooLongForOnePress(rows('Ann'), grants), null);
  assert.match(
    tooLongForOnePress(rows('\u6797'.repeat(80)), grants)!,
    /These 50 rows are too long .* half/u,
  );
});

test('a credit of the old system, and a list nobody read to its end', () => {
  const said = (amount: string, found: string[] | 'withheld' | 'unread') =>
    checkedBills(
      typedBills({
        billsCurrency: 'CAD',
        billsPasted: `A\t1\t2026-01-01\t\t${amount}`,
      }),
      { direction: 'receivable', hasDue: true },
      { start: '2026-01-15', day: '2026-01-14', open: true, bills: [] },
      new Map([['a', found]]),
    ).problems.join();
  for (const amount of ['-300.00', '(300.00)', '−300'])
    assert.match(said(amount, ['a']), /less than nothing. A credit/u);
  assert.match(said('300', 'unread'), /not read to its end/u);
  assert.match(
    said('300', 'withheld'),
    /may not see the names of customers.*Ask someone/u,
  );
});

test('a number twice, a total that differs, too many rows', () => {
  const read: OpeningBillsRead = {
    start: '2026-01-15',
    day: '2026-01-14',
    open: true,
    bills: [
      {
        recordId: 'r',
        number: 'Inv-1',
        partyId: 'a',
        date: '2026-01-01',
        currency: 'CAD',
        amount: '5.00',
      },
    ],
  };
  const named = new Map([
    ['a', ['a']],
    ['b', ['b']],
    ['c', ['c1', 'c2']],
  ]);
  const check = (
    direction: 'receivable' | 'payable',
    rows: readonly string[],
    billsTotal = '',
  ) =>
    checkedBills(
      typedBills({
        billsCurrency: 'cad',
        billsTotal,
        billsPasted: rows.join('\n'),
      }),
      { direction, hasDue: true },
      read,
      named,
    );
  const row = (who: string, number: string, amount = '5') =>
    [who, number, '2026-01-02', '', amount].join('\t');
  // A customer's number is one for the company; a supplier's his own.
  assert.match(
    check('receivable', [row('B', 'INV-1')]).problems.join(),
    /is there already/u,
  );
  assert.deepEqual(check('payable', [row('B', 'INV-1')]).problems, []);
  assert.match(
    check('payable', [row('A', 'inv-1 ')]).problems.join(),
    /is there already/u,
  );
  assert.match(
    check('receivable', [row('C', '9')]).problems.join(),
    /more than one customer is called “C”/u,
  );
  const good = check(
    'receivable',
    [row('A', '7', '0.10'), row('B', '8', '0.20')],
    '0.30',
  );
  assert.deepEqual(good.problems, []);
  assert.equal(good.cents, 30n);
  assert.match(
    check('receivable', [row('A', '7', '0.10')], '0.30').problems.join(),
    /0\.20 is missing/u,
  );
  assert.match(
    check('receivable', [row('A', '7', '0.40')], '0.30').problems.join(),
    /0\.10 is too much/u,
  );
  const many = Array.from({ length: 51 }, (_, i) => row('A', `N${String(i)}`));
  assert.match(
    check('receivable', many).problems.join(),
    /These are 51 bills\. Enter at most 50/u,
  );
});

test('what the database refuses is said in words', () => {
  assert.match(
    openingBillSentence('openItemCarryIn.numberInSeriesRange: 12')!,
    /the next is 12/u,
  );
  assert.match(
    openingBillSentence(
      'ledger.unmappedRole: northstar.ledger:role.opening_balance ',
    )!,
    /no active account for opening balances/u,
  );
  assert.equal(openingBillSentence('something else'), null);
});

test('it is offered on what an owner built to be paid, once', () => {
  assert.deepEqual(
    openingBillsOffers(plain).map((o) => o.label),
    ['Customer invoices', 'Supplier bills'],
  );
  const once = applied(plain, added(INVOICE));
  assert.deepEqual(
    openingBillsOffers(once).map((o) => o.label),
    ['Supplier bills'],
  );
  assert.match(refused(once, added(INVOICE)), /already has its carry-in/u);
  assert.match(
    refused(plain, added('custom_sales_orders')),
    /Declare this record type an open item first/u,
  );
});

test('its due date is the date the owner names, or a new one, never a guess', () => {
  assert.equal(itemOf(plain, INVOICE).dueDateFieldId, undefined);
  const due = itemOf(applied(plain, added(INVOICE)), INVOICE).dueDateFieldId;
  assert.equal(due, field(`${INVOICE}_due_date`));
  const own = applied(plain, {
    kind: 'addField',
    entity: entity(BILL),
    field: { label: 'Due date', type: 'date' },
  });
  // One of that name is there: it is not taken for it, and not made twice.
  const result = apply(own, added(BILL)) as unknown as Row;
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
  assert.deepEqual(
    openingBillsOffers(own).find((o) => o.entityId === entity(BILL))!.dates,
    [{ value: field(`${BILL}_due_date`), label: 'Due date' }],
  );
  const named = { ...added(BILL), dueDateField: field(`${BILL}_due_date`) };
  assert.equal(
    itemOf(applied(own, named), BILL).dueDateFieldId,
    named.dueDateField,
  );
  for (const wrong of ['document_date', 'total'])
    assert.match(
      refused(own, { ...named, dueDateField: field(`${BILL}_${wrong}`) }),
      /Choose a date of Supplier bills for when it is due/u,
    );
});

test('a recorded change that says nothing of a due date is applied as before', () => {
  // With a field of that name, and one that must be filled in: both were
  // accepted when it was recorded, and refuse the change of today.
  const own = applied(
    plain,
    {
      kind: 'addField',
      entity: entity(BILL),
      field: { label: 'Due date', type: 'date' },
    },
    {
      kind: 'addField',
      entity: entity(BILL),
      field: { label: 'Cost centre', type: 'text' },
    },
  );
  (own.fields as Row[]).find((f) => f.label === 'Cost centre')!.presence =
    'required';
  for (const base of [plain, own]) {
    const result = apply(base, recorded(BILL)) as unknown as Row;
    assert.equal(
      result.status,
      'applied',
      `a recorded change is refused now: ${JSON.stringify(result).slice(0, 300)}`,
    );
    const after = result.authored as Row;
    assert.deepEqual(after.fields, base.fields, 'a field was added to it');
    const { carryIn, ...rest } = itemOf(after, BILL);
    assert.ok(carryIn);
    assert.deepEqual(rest, itemOf(base, BILL));
  }
  assert.match(refused(own, added(BILL)), /“Cost centre” must be filled in/u);
});

test('a field that must be filled in and no old bill says refuses it by name', () => {
  const base = structuredClone(plain);
  const required = {
    kind: 'addField',
    entity: entity(INVOICE),
    field: { label: 'Cost centre', type: 'text' },
  };
  const def = applied(base, required);
  (def.fields as Row[]).find((f) => f.label === 'Cost centre')!.presence =
    'required';
  assert.match(
    refused(def, added(INVOICE)),
    /“Cost centre” must be filled in/u,
  );
  assert.ok(
    !openingBillsOffers(def).some((o) => o.entityId === entity(INVOICE)),
  );
});

test('the approver reads what it does; no permission is added', () => {
  const after = applied(plain, added(BILL));
  const said = openingBillsSentences(plain, after);
  assert.equal(said.length, 4);
  assert.match(said[0]!, /between the payable account and opening balances/u);
  assert.match(said[0]!, /tax inside an old bill is not worked out/u);
  assert.match(said[1]!, /ages from its “Due date” from now on/u);
  assert.match(said[2]!, /to become Open does not start for these/u);
  assert.match(said[3]!, /No permission is added/u);
  assert.deepEqual(openingBillsSentences(after, after), []);
  assert.deepEqual(after.permissions, plain.permissions);
  // Closed for a signed-in owner until its own review.
  assert.ok(STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareOpenItemCarryIn'));
});

test('the form and the drafter propose the same change', () => {
  const targets = customization.customizationTargets(
    normalized(plain) as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(openingBillsKind, targets);
  const input = customization.changeKindFormInput(
    openingBillsKind,
    offers[0],
    {},
  );
  assert.deepEqual(input, recorded(INVOICE));
  assert.deepEqual(
    customization.changeKindMembers(openingBillsKind, input, targets),
    [added(INVOICE)],
  );
});
