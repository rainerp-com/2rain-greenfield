import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  draftLinkedDocument,
  CustomizationPatchSchema,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { baseApp } from '../fixtures/progress-customize.js';
import {
  type ChainSuite,
  field,
  relation,
  errorBody,
} from './progress-chain-suite.js';

const ns = 'northstar.app:';
const plans = [
  {
    direction: 'supply',
    label: 'Incoming request',
    source: 'custom_incoming_request',
    action: 'Delivery',
    target: 'custom_delivery',
  },
  {
    direction: 'demand',
    label: 'Outgoing request',
    source: 'custom_outgoing_request',
    action: 'Dispatch',
    target: 'custom_dispatch',
  },
] as const;

// The signed-in form supplies the plan. A Customize lifecycle on another
// document counts its confirmed quantities against that exact line.
export function plannedChanges() {
  const base = baseApp();
  return plans.flatMap(({ direction, label, source, action, target }) => {
    const draft = draftLinkedDocument(
      base,
      ns + 'entity.location',
      label,
      'exactDecimal',
      {
        valueLabel: 'Requested',
        linesLabel: 'Items',
        columns: [{ label: 'Unit', format: 'shortCode' }],
        headerReference: { target: ns + 'entity.party', label: 'Account' },
        reference: { target: ns + 'entity.item', label: 'Product' },
        stock: direction,
      },
    );
    const entity = ns + 'entity.' + target;
    return [
      preparePatchForRecording(CustomizationPatchSchema.parse(draft)),
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: action,
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
          },
          {
            kind: 'addLineTable',
            entity,
            label: 'Entries',
            fields: [
              {
                label: 'Quantity',
                type: 'exactDecimal',
                precision: 29,
                scale: 9,
                required: true,
              },
              { label: 'Unit', type: 'text', required: true },
            ],
          },
          {
            kind: 'addLink',
            entity: entity + '_lines',
            target: ns + 'entity.' + source + '_lines',
            label: 'Origin',
            required: true,
          },
          {
            kind: 'declareLifecycle',
            entity,
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Confirmed' }],
            transitions: [
              { label: 'Confirm', from: 'Draft', to: 'Confirmed' },
              { label: 'Reopen', from: 'Confirmed', to: 'Draft' },
            ],
            progress: {
              sourceLink: relation(target + '_lines_origin'),
              quantity: field(target + '_lines_quantity'),
              unit: field(target + '_lines_unit'),
              apply: 'Confirm',
              undo: 'Reopen',
              cap: {
                kind: 'stored',
                quantity: field(source + '_lines_requested'),
                unit: field(source + '_lines_unit'),
              },
            },
          },
        ],
      },
    ];
  });
}

export async function plannedProgress({ world, remaining, nets }: ChainSuite) {
  const location = randomUUID(),
    account = randomUUID(),
    product = randomUUID();
  const master = async (
    name: string,
    recordId: string,
    values: Record<string, string>,
  ) => {
    const result = await world.invoke(name + '_create', {
      recordId,
      values,
      ...(name !== 'party' && { relations: {} }),
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  };
  await master('location', location, {
    [field('location_code')]: 'DEST',
    [field('location_name')]: 'Destination',
    [field('location_type')]: ns + 'option.warehouse',
  });
  await master('party', account, {
    [field('party_number')]: 'A-01',
    [field('party_name')]: 'Partner',
    [field('party_contact_summary')]: 'Agreed terms',
  });
  await master('item', product, {
    [field('item_sku')]: 'WIRE',
    [field('item_name')]: 'Wire',
    [field('item_base_unit')]: 'm',
  });
  for (const { direction, source, target } of plans) {
    const header = await world.create(
      source,
      { name: direction },
      { location, account },
    );
    const cap = direction === 'supply' ? '10.750000001' : '6.125000001';
    const left = direction === 'supply' ? '8.500000001' : '3.875000001';
    const line = await world.create(
      source + '_lines',
      { line_number: '1', description: 'Wire', requested: cap, unit: 'm' },
      { parent: header.recordId, product },
    );
    const act = (op: string, recordId: string, expectedRevision: number) =>
      world.invoke(
        op,
        { recordId, expectedRevision },
        { channel: 'UI', idempotencyKey: randomUUID() },
      );
    assert.equal(
      (await act(source + '_action_open', header.recordId, 1)).outcome,
      'succeeded',
    );
    const draft = async (quantity: string, unit = 'm') => {
      const doc = await world.create(target, { name: randomUUID() });
      await world.create(
        target + '_lines',
        { line_number: '1', quantity, unit },
        { parent: doc.recordId, origin: line.recordId },
      );
      return doc.recordId;
    };
    const read = () => remaining(target + '_remaining', line.recordId);
    const start = { cap, consumed: '0', remaining: cap };
    const first = await draft('2.25');
    assert.deepEqual(
      await read(),
      start,
      'draft changed the original plan cap',
    );
    const confirm = (id: string) => act(target + '_action_confirm', id, 1);
    assert.match(
      (await errorBody(confirm(await draft('1', 'kg')))) ?? '',
      /PROGRESS_UNIT_MISMATCH/u,
    );
    assert.equal((await confirm(first)).outcome, 'succeeded');
    const partly = { cap, consumed: '2.25', remaining: left };
    assert.deepEqual(
      await read(),
      partly,
      'incorrect fractional remainder after confirmation',
    );
    assert.deepEqual(await nets(line.recordId), { [target]: '2.25' });
    const rest = await draft(left);
    assert.equal((await confirm(rest)).outcome, 'succeeded');
    assert.deepEqual(await read(), { cap, consumed: cap, remaining: '0' });
    assert.match(
      (await errorBody(confirm(await draft('0.000000001')))) ?? '',
      /PROGRESS_QUANTITY_EXCEEDED/u,
    );
    assert.deepEqual(await nets(line.recordId), { [target]: cap });
    assert.equal(
      (await act(target + '_action_reopen', rest, 2)).outcome,
      'succeeded',
    );
    assert.deepEqual(
      await read(),
      partly,
      'reopening failed to restore just the last quantity',
    );
    assert.equal(
      (await act(target + '_action_reopen', first, 2)).outcome,
      'succeeded',
    );
    assert.deepEqual(
      await read(),
      start,
      'reopening failed to restore the full plan cap',
    );
  }
}
