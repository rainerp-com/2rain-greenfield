/**
 * BOOKS-GAPS-1: a harbour's own invoices, the way its members pay them, and the
 * credit note that writes off what will never be paid, each made by the function
 * the form in Customize calls. No line of the program knows these types.
 */
import assert from 'node:assert/strict';

import {
  draftSettlement,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import { booksAuthored, NS, type Json } from './monthly-books-designs.js';

export const MOORING = 'custom_mooring_invoice';
export const PAID = 'custom_mooring_payment';
export const LOST = 'custom_never_paid';
const entity = (local: string) => `${NS}:entity.${local}`;

export const mooringInvoice = (): Json => ({
  kind: 'changeSet',
  patches: openDocument(
    entity(MOORING),
    'Mooring invoice',
    `${NS}:entity.party`,
    'MI',
  ),
});
const settled = (
  chain: readonly Json[],
  label: string,
  more: Parameters<typeof draftSettlement>[2] extends infer S
    ? Omit<S, 'target'>
    : never,
): Json => {
  const change = draftSettlement(booksAuthored(chain), label, {
    target: entity(MOORING),
    ...more,
  } as Parameters<typeof draftSettlement>[2]);
  assert.ok(change, `${label} is not offered`);
  return change as unknown as Json;
};
export const mooringPayment = (
  chain: readonly Json[],
  /** Null: it waits to be brought to the bank. */
  goesTo: 'bank' | null = 'bank',
) =>
  settled(chain, 'Mooring payment', {
    applicationLabel: 'Payment use',
    prefix: 'MP',
    ...(goesTo && { goesTo }),
  });
/** Beside one that waits to be banked: a payment that goes straight into a bank account. */
export const mooringTransfer = (chain: readonly Json[]) =>
  settled(chain, 'Mooring transfer', {
    applicationLabel: 'Transfer use',
    prefix: 'MT',
    goesTo: 'bank',
  });
/** What was billed and is taken back: less income. */
export const takenBack = (chain: readonly Json[]) =>
  settled(chain, 'Berth credit', {
    applicationLabel: 'Berth credit use',
    prefix: 'BC',
    creditRole: 'northstar.ledger:role.revenue',
  });
/** “Written off”: every such credit says which account it is. */
export const neverPaid = (
  chain: readonly Json[],
  creditRole = 'northstar.openitem:credit.written_off',
) =>
  settled(chain, 'Never paid', {
    applicationLabel: 'Never paid use',
    prefix: 'NP',
    creditRole,
  });
