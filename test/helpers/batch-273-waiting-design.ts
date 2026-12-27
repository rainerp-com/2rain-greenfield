import assert from 'node:assert/strict';

import {
  deriveLineStockIds,
  draftLinkedDocument,
  draftRecordAdditions,
} from '../../packages/customization/src/index.js';
import { firstPartyAuthored } from './customization-fixture.js';
import {
  changed,
  entity,
  field,
  JOB,
  type Json,
  ns,
  orderingChange,
  relation,
  supplyFirst,
  withOrders,
} from './part-for-record-designs.js';

/**
 * BATCH-273: jobs whose lines wait for stock (WAITING-STOCK-1) and follow
 * their stock when they are saved (TAKEN-LINE-1). Opening holds, the start
 * may wait for an approval, a paused job says nothing about holding, and what a
 * line needs is a fixed number and, for each set of the job, some more or less.
 */
const LINES = `${JOB}_lines`;
export const START = `${ns}operation.${JOB}_action_start`;
export const STOCK = deriveLineStockIds(entity(LINES));

const suppliedFirst = supplyFirst().length > 0;
const application = suppliedFirst
  ? withOrders(firstPartyAuthored)
  : firstPartyAuthored;

/** The jobs as the form drafts them, with a needed quantity that is worked out. */
function jobs(): Json {
  const drafted = draftLinkedDocument(
    application as never,
    entity('location'),
    'Jobs',
    'exactDecimal',
    {
      linesLabel: 'Parts',
      valueLabel: 'Needed',
      headerReference: { label: 'Customer', target: entity('party') },
      reference: { label: 'Product', target: entity('item') },
      stock: 'demandAndTakeWithCost',
      recordCost: true,
    },
  ) as unknown as { readonly patches: readonly Json[] };
  const decimal = (type: string, label: string) => ({
    kind: 'addField',
    entity: entity(type),
    field: { label, type: 'decimal', scale: 2 },
  });
  const workedOut = [
    decimal(JOB, 'Sets'),
    decimal(LINES, 'Fixed'),
    decimal(LINES, 'Each set'),
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(LINES),
      value: {
        kind: 'derived',
        fieldId: field(`${LINES}_needed`),
        expression: {
          kind: 'arithmetic',
          operator: 'add',
          left: { kind: 'field', fieldId: field(`${LINES}_fixed`) },
          right: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: field(`${LINES}_each_set`) },
            right: {
              kind: 'path',
              relationIds: [relation(`${LINES}_parent`)],
              fieldId: field(`${JOB}_sets`),
            },
          },
        },
      },
    },
  ];
  const patches = drafted.patches.flatMap((patch): Json[] => {
    if (patch.kind === 'declareLineStock') return [...workedOut, patch];
    if (patch.kind !== 'addLineTable') return [patch];
    // What is worked out may be missing, so it is not required.
    const fields = (patch.fields as readonly Json[]).map((column) =>
      column.label === 'Needed' ? { ...column, required: false } : column,
    );
    return [{ ...patch, fields }];
  });
  return changed(application, { ...drafted, patches });
}

/** An opened job is never both edited and approved: Customize refuses it. */
export function waitingAndSaved(asks: 'approval' | 'edits'): Json {
  const holding = changed(jobs(), {
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [],
    transitions: [{ label: 'Reopen', from: 'Open', to: 'Draft' }],
    stock: {
      lines: relation(`${LINES}_parent`),
      moves: [
        { action: 'Open', does: 'holds' },
        { action: 'Close', does: 'releases' },
        { action: 'Cancel', does: 'releases' },
      ],
      takeIn: ['Open'],
    },
  });
  const orders = suppliedFirst ? holding : withOrders(holding);
  const ordering = changed(orders, orderingChange(orders));
  const parts = draftRecordAdditions(ordering, entity(JOB), {
    partReturns: true,
  });
  assert.ok(parts, 'putting back a part is not offered');
  return changed(changed(ordering, parts), {
    kind: 'changeSet',
    patches: [
      {
        kind: 'extendLifecycle',
        entity: entity(JOB),
        states: [{ label: 'Working' }, { label: 'Paused' }],
        transitions: [
          { label: 'Start', from: 'Open', to: 'Working' },
          { label: 'Step back', from: 'Working', to: 'Open' },
          { label: 'Drop', from: 'Working', to: 'Cancelled', cancels: true },
          { label: 'Pause', from: 'Open', to: 'Paused' },
          { label: 'Finish', from: 'Paused', to: 'Closed' },
          // Reached past the opening too, so Paused does not say whether a job
          // there holds.
          ...(asks === 'edits'
            ? [{ label: 'Skip ahead', from: 'Draft', to: 'Paused' }]
            : []),
        ],
        ...(asks === 'edits' && { editableIn: ['Open', 'Paused'] }),
        stock: {
          lines: relation(`${LINES}_parent`),
          moves: [{ action: 'Finish', does: 'releases' }],
        },
      },
      ...(asks === 'approval'
        ? [
            {
              kind: 'requireApproval',
              entity: entity(JOB),
              action: 'Start',
              requesterMayDecide: true,
            },
          ]
        : []),
      {
        kind: 'extendLifecycle',
        entity: entity(JOB),
        states: [],
        transitions: [],
        stock: {
          lines: relation(`${LINES}_parent`),
          takeIn: ['Working'],
          ...(asks === 'approval' && {
            beforeApproval: { take: [], hold: ['Open'] },
          }),
          waitsFrom: 'Draft',
        },
      },
    ],
  });
}
