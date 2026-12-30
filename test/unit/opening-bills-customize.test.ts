/**
 * MOVE-IN-1: the change in Customize that lets old bills come in: where it is
 * offered, its refusals, its sentences, and that the form and the assistant
 * propose the same. How rows are read: `pasted-rows.test.ts` and, with amounts,
 * `test/postgres/opening-bills.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { openingBillSentence } from '../../packages/postgres-provider/src/opening-bill-words.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  openingBillsOffers,
  openingBillsSentences,
} from '../../packages/customization/src/apply/opening-bills.js';
import { openingBillsKind } from '../../packages/customization/src/change-kinds/index.js';
import { STAFF_KINDS_AFTER_OWN_REVIEW } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { asDrafted } from '../helpers/as-drafted.js';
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
    [
      'Customer invoices',
      // BOOKS-IN-1: what was paid too much is open that day as well.
      'Customer payments',
      'Supplier bills',
      'Supplier payments',
    ],
  );
  const once = applied(plain, added(INVOICE));
  assert.deepEqual(
    openingBillsOffers(once).map((o) => o.label),
    ['Customer payments', 'Supplier bills', 'Supplier payments'],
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

test('it writes its page as saved design, which the company then changes', () => {
  const once = applied(plain, asDrafted(plain, recorded(BILL)));
  const [page, ...more] = once.fileImports as Row[];
  assert.deepEqual(more, []);
  assert.deepEqual(page, {
    entityId: entity(BILL),
    title: 'Open bills at the start day',
    button: 'Bring in',
    columns: [
      { column: `northstar.app:relation.${BILL}_supplier` },
      { column: 'asked.number', label: 'Number' },
      { column: field(`${BILL}_document_date`), label: 'Date' },
      { column: field(`${BILL}_due_date`) },
      { column: 'asked.outstanding', label: 'Amount left' },
    ],
    totals: [{ column: 'asked.outstanding' }],
    same: {
      columns: ['asked.number', `northstar.app:relation.${BILL}_supplier`],
      then: 'refuse',
    },
    step: {
      operationId: `northstar.app:operation.${BILL}_action_carry_in`,
    },
  });
  const off = applied(once, {
    kind: 'declareFileImport',
    entity: entity(BILL),
    take: false,
  });
  assert.equal(off.fileImports, undefined);
  assert.ok(itemOf(off, BILL).carryIn, 'the engine went with the page');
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
    [asDrafted(plain, recorded(INVOICE))],
  );
});
