/**
 * BOOKS-MONTH-1: the designs the tests of the monthly books start from: the
 * shipped application, supplier bills and payments made on the Builder's own
 * form, and the change that adds each part. No database is needed here.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  applyCustomizationPatches,
  draftSupplierSettlement,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { tickedButton } from './ticked-buttons.js';

export type Json = Record<string, unknown>;
export const NS = 'northstar.app';
export const DRAFT = `${NS}:entity.bookkeeping_draft`;
export const repeats = (show = true): Json => ({
  kind: 'declareMonthlyBooks',
  part: 'repeatingJournal',
  entity: DRAFT,
  show,
});
export const BILL_TYPE = `${NS}:entity.custom_office_bill`;
export const PAYMENT_TYPE = `${NS}:entity.custom_office_payment`;
/** TICK-ACT-1: a button over the ticked bills, as Customize saves it. */
export const ticksToPay = (): Json =>
  tickedButton(booksAuthored([supplierTypes()]), {
    list: `${NS}:surface.custom_office_bill_list`,
    label: 'Pay the ticked bills',
    action: `${NS}:operation.custom_office_allocation_create`,
    together: 'all',
  });
/** What a design published before TICK-ACT-1 has; it does nothing any more. */
export const paysBills = (show = true): Json => ({
  kind: 'declareMonthlyBooks',
  part: 'paymentRun',
  entity: PAYMENT_TYPE,
  show,
});
/** Supplier bills and their payments, as the Builder's own form makes them. */
export const supplierTypes = (prefix = 'OB'): Json =>
  draftSupplierSettlement(baseAuthored(), 'Office bill', {
    target: `${NS}:entity.party`,
    prefix,
    paymentLabel: 'Office payment',
    paymentPrefix: 'OP',
    applicationLabel: 'Office allocation',
  }) as unknown as Json;
export const baseAuthored = (): Json =>
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Json;
/** TICK-ACT-1: a second type of bill that the same payment is used on. */
export const freightTypes = (): Json => ({
  kind: 'changeSet',
  patches: (supplierTypes().patches as Json[]).flatMap((patch) => {
    const text = JSON.stringify(patch);
    return /office_payment"|"label":"Office payment"/u.test(text) &&
      !text.includes('custom_office_allocation')
      ? []
      : [
          JSON.parse(
            text
              .replaceAll('custom_office_bill', 'custom_freight_bill')
              .replaceAll(
                'custom_office_allocation',
                'custom_freight_allocation',
              )
              .replaceAll('Office bill', 'Freight bill')
              .replaceAll('Office allocation', 'Freight allocation')
              .replaceAll('"OB"', '"FB"'),
          ) as Json,
        ];
  }),
});
export function booksChain(chain: readonly Json[], from = baseAuthored()) {
  return applyCustomizationPatches(
    from,
    chain.map((patch) => {
      const parsed = parseCustomizationPatch(patch);
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      return parsed.patch;
    }),
  );
}
export function booksAuthored(chain: readonly Json[]): Json {
  const applied = booksChain(chain);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return { ...(applied.authored as Json), package: baseAuthored().package };
}
