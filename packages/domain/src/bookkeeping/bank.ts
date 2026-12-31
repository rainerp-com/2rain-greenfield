/**
 * BANK-RECONCILIATION-1: bank deposits and bank reconciliation, reachable from
 * the company page. Eight confirmation-class operations on the company record,
 * each run by its own ledger capability (migration `bank_reconciliation`
 * holds every check and refusal) under one of three permissions: deposit
 * (post and void a deposit), reconcile (start from a statement, match, post a
 * fee or interest from a statement line, complete, discard an unfinished one)
 * and un-reconcile (reopen a completed one). Every input is text: accounts are
 * named by code, journal lines by the entry number the journal shows, amounts
 * as decimals; the ledger resolves and checks them. Nothing here names an
 * owner-built record type: any document that posts to an undeposited-funds
 * account is a receipt a deposit can take.
 */
import {
  BANK_CAPABILITY_IDS,
  BANK_STEPS,
  type BankStep,
} from '../../../canonical-model/src/ledger-bank.js';

export {
  BANK_CAPABILITY_IDS,
  BANK_STEPS,
  bankArgumentsFromPage,
  type BankStep,
} from '../../../canonical-model/src/ledger-bank.js';
/** The local operation name of each step. */
export const BANK_OPERATION_NAMES: Readonly<Record<BankStep, string>> =
  Object.freeze({
    deposit: 'bookkeeping_bank_deposit',
    depositVoid: 'bookkeeping_bank_deposit_void',
    statement: 'bookkeeping_bank_statement',
    match: 'bookkeeping_bank_match',
    linePost: 'bookkeeping_bank_line_post',
    complete: 'bookkeeping_bank_complete',
    reopen: 'bookkeeping_bank_reopen',
    discard: 'bookkeeping_bank_discard',
  });

const PERMISSION_OF: Readonly<
  Record<BankStep, 'deposit' | 'reconcile' | 'unreconcile'>
> = Object.freeze({
  deposit: 'deposit',
  depositVoid: 'deposit',
  statement: 'reconcile',
  match: 'reconcile',
  linePost: 'reconcile',
  complete: 'reconcile',
  discard: 'reconcile',
  reopen: 'unreconcile',
});

const LABELS: Readonly<Record<BankStep, string>> = Object.freeze({
  deposit: 'Deposit receipts',
  depositVoid: 'Void deposit',
  statement: 'Start bank reconciliation',
  match: 'Match statement lines',
  linePost: 'Post bank fee or interest',
  complete: 'Complete bank reconciliation',
  reopen: 'Reopen bank reconciliation',
  discard: 'Discard bank reconciliation',
});

export function bookkeepingBankIds(namespace: string) {
  const operation = (step: BankStep) =>
    `${namespace}:operation.${BANK_OPERATION_NAMES[step]}`;
  return {
    operations: BANK_STEPS.map((step) => ({
      step,
      operationId: operation(step),
      capabilityId: BANK_CAPABILITY_IDS[step],
      permissionId: `${namespace}:permission.bookkeeping_bank_${PERMISSION_OF[step]}`,
      label: LABELS[step],
    })),
    permissions: [
      {
        permissionId: `${namespace}:permission.bookkeeping_bank_deposit`,
        label: 'Deposit receipts and void deposits',
      },
      {
        permissionId: `${namespace}:permission.bookkeeping_bank_reconcile`,
        // Review L6: this permission alone posts fees and interest of any
        // amount between the bank and a fee, other-expense or other-income
        // account, from statement lines the same person types.
        label:
          'Reconcile bank statements, including posting bank fees and interest of any amount from statement lines',
      },
      {
        permissionId: `${namespace}:permission.bookkeeping_bank_unreconcile`,
        label: 'Reopen completed bank reconciliations',
      },
    ],
  } as const;
}
