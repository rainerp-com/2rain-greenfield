/**
 * IMPORT-BOOKS-1: a harbour, whose record types carry names no code knows. The
 * same forms made them that make an order with its invoice and its payment;
 * only the words are others.
 */
import assert from 'node:assert/strict';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  builderStarter,
  draftLinkedDocument,
  draftSettlement,
  starterChoices,
  starterNames,
} from '../../packages/customization/src/index.js';
import { createdRecordTypes } from '../../packages/customization/src/index.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { composeSteps, entity } from './three-in-one-setup.js';

const APP = 'northstar.app';
export const HARBOUR = {
  due: 'custom_harbour_dues',
  receipt: 'custom_dock_receipts',
  receiptTable: physicalNameFor('table', `${APP}:entity.custom_dock_receipts`),
  receiptName: physicalNameFor(
    'column',
    `${APP}:field.custom_dock_receipts_name`,
  ),
  feeTable: physicalNameFor('table', `${APP}:entity.custom_berth_fee`),
  berthColumn: physicalNameFor('column', `${APP}:field.custom_berth_fee_berth`),
  feeColumn: physicalNameFor('column', `${APP}:field.custom_berth_fee_fee`),
} as const;
const WORDS: Readonly<
  Record<string, { name: string; second: string; prefix: string }>
> = {
  // What is taken from stock at a cost must have come in at one.
  'purchase-orders': {
    name: 'Chandlery orders',
    second: 'Chandlery lines',
    prefix: 'CO',
  },
  'goods-receipts': {
    name: 'Chandlery arrivals',
    second: 'Arrived lines',
    prefix: 'CA',
  },
  'sales-orders': {
    name: 'Berth stays',
    second: 'Harbour dues',
    prefix: 'DUE',
  },
  'customer-payments': {
    name: 'Dock receipts',
    second: 'Dock receipt uses',
    prefix: 'DR',
  },
};

export function harbourDesign() {
  const live = new Map<string, readonly string[]>();
  return composeSteps(
    builderStarter(DISTRIBUTION_STARTER)
      .steps.filter(({ id }) => id in WORDS)
      .map((step) => ({
        name: WORDS[step.id]!.name,
        draft(authored: Record<string, unknown>) {
          const choice = starterChoices(
            APP,
            step,
            { ...starterNames(step), ...WORDS[step.id] },
            live,
          );
          assert.ok(choice, step.id);
          const change = choice.receipt
            ? draftSettlement(authored, choice.label, choice.receipt)
            : draftLinkedDocument(
                authored,
                entity('location'),
                choice.label,
                choice.fieldType,
                choice.document!,
              );
          live.set(
            step.id,
            createdRecordTypes(APP, change).map((one) => one.entityId),
          );
          return change;
        },
      })),
  );
}
