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
        label: 'Reconcile bank statements',
      },
      {
        permissionId: `${namespace}:permission.bookkeeping_bank_unreconcile`,
        label: 'Reopen completed bank reconciliations',
      },
    ],
  } as const;
}

type Id = (kind: string, name: string) => string;

const bound = (path: readonly string[], value: Record<string, unknown>) => ({
  path,
  value,
});

interface Field {
  readonly name: string;
  readonly argument: string;
  readonly label: string;
  readonly required: boolean;
}

const TASKS: readonly {
  readonly step: BankStep;
  readonly description: string;
  readonly fields: readonly Field[];
}[] = [
  {
    step: 'deposit',
    description:
      'Move received payments waiting in undeposited funds to a bank account as one deposit. Each receipt can be in one deposit only. The deposit is dated on or after its latest receipt, in open books.',
    fields: [
      {
        name: 'date',
        argument: 'date',
        label: 'Deposit date (YYYY-MM-DD)',
        required: true,
      },
      {
        name: 'bank',
        argument: 'bankAccountId',
        label: 'Bank account code',
        required: true,
      },
      {
        name: 'receipts',
        argument: 'receipts',
        label:
          'Receipts: journal entry numbers, comma-separated (entry:line when not line 1)',
        required: true,
      },
      {
        name: 'total',
        argument: 'expectedTotal',
        label: 'Deposit total you expect',
        required: true,
      },
    ],
  },
  {
    step: 'depositVoid',
    description:
      'Reverse a deposit with a new journal entry; its receipts can be deposited again. Refused while the deposit is matched in a bank reconciliation. A reason is required and kept.',
    fields: [
      {
        name: 'deposit',
        argument: 'depositId',
        label: 'Deposit journal entry number',
        required: true,
      },
      {
        name: 'date',
        argument: 'date',
        label: 'Void date (YYYY-MM-DD, on or after the deposit)',
        required: true,
      },
      { name: 'reason', argument: 'reason', label: 'Reason', required: true },
    ],
  },
  {
    step: 'statement',
    description:
      'Start a bank reconciliation from a statement (CSV with Date, Amount and Description columns). Opening balance plus the lines must equal the closing balance.',
    fields: [
      {
        name: 'bank',
        argument: 'bankAccountId',
        label: 'Bank account code',
        required: true,
      },
      {
        name: 'currency',
        argument: 'currency',
        label: 'Currency (e.g. CAD)',
        required: true,
      },
      {
        name: 'start',
        argument: 'periodStart',
        label: 'Statement from (YYYY-MM-DD)',
        required: true,
      },
      {
        name: 'end',
        argument: 'periodEnd',
        label: 'Statement to (YYYY-MM-DD)',
        required: true,
      },
      {
        name: 'opening',
        argument: 'openingBalance',
        label: 'Opening balance',
        required: true,
      },
      {
        name: 'closing',
        argument: 'closingBalance',
        label: 'Closing balance',
        required: true,
      },
      {
        name: 'csv',
        argument: 'statementCsv',
        label: 'Statement lines (CSV)',
        required: true,
      },
    ],
  },
  {
    step: 'match',
    description:
      'Match statement lines to journal lines on the bank account (same amount, dated on or before the statement end), or undo matches.',
    fields: [
      {
        name: 'bank',
        argument: 'bankAccountId',
        label: 'Bank account code',
        required: true,
      },
      {
        name: 'pairs',
        argument: 'pairs',
        label:
          'Matches: statement line = journal entry number (entry:line when not line 1), comma-separated',
        required: false,
      },
      {
        name: 'unmatch',
        argument: 'unmatch',
        label: 'Undo matches: statement line numbers',
        required: false,
      },
    ],
  },
  {
    step: 'linePost',
    description:
      'Post a statement line the books do not have yet: money out as a bank fee (to a bank fees or other expense account), money in as interest (to an other income account). A journal entry is written and matched to the line.',
    fields: [
      {
        name: 'bank',
        argument: 'bankAccountId',
        label: 'Bank account code',
        required: true,
      },
      {
        name: 'line',
        argument: 'statementLine',
        label: 'Statement line number',
        required: true,
      },
      {
        name: 'account',
        argument: 'accountId',
        label: 'Fee or interest account code',
        required: true,
      },
    ],
  },
  {
    step: 'complete',
    description:
      'Complete the open bank reconciliation: every statement line matched and the closing balance equal to the bank account balance in the books at the statement end. The matches are then locked.',
    fields: [
      {
        name: 'bank',
        argument: 'bankAccountId',
        label: 'Bank account code',
        required: true,
      },
    ],
  },
  {
    step: 'reopen',
    description:
      'Reopen the latest completed bank reconciliation of an account so its matches can change. A reason is required and kept.',
    fields: [
      {
        name: 'bank',
        argument: 'bankAccountId',
        label: 'Bank account code',
        required: true,
      },
      { name: 'reason', argument: 'reason', label: 'Reason', required: true },
    ],
  },
  {
    step: 'discard',
    description:
      'Discard the unfinished bank reconciliation of an account (for a statement typed or imported wrongly). Its matches are released, its statement is kept as history. A reason is required and kept.',
    fields: [
      {
        name: 'bank',
        argument: 'bankAccountId',
        label: 'Bank account code',
        required: true,
      },
      { name: 'reason', argument: 'reason', label: 'Reason', required: true },
    ],
  },
];

/** The company page's bank Tasks, after the books-lock Tasks. */
export function bookkeepingBankActions(id: Id): Record<string, unknown>[] {
  return TASKS.map((task, index) => {
    const name = BANK_OPERATION_NAMES[task.step];
    const inputId = (field: Field) => id('input', `${name}_${field.name}`);
    return {
      actionId: id('action', name),
      label: LABELS[task.step],
      description: task.description,
      orderKey: 70 + index * 10,
      conditions: [],
      inputs: task.fields.map((field, at) => ({
        inputId: inputId(field),
        label: field.label,
        orderKey: (at + 1) * 10,
        type: 'text',
        required: field.required,
      })),
      steps: [
        {
          stepId: id('step', name),
          operation: {
            kind: 'operationReference',
            schemaVersion: 'v6',
            targetId: id('operation', name),
          },
          bindings: [
            bound(['recordId'], { source: 'record', field: 'recordId' }),
            bound(['expectedRevision'], {
              source: 'record',
              field: 'revision',
            }),
            ...task.fields.map((field) =>
              bound(['arguments', field.argument], {
                source: 'input',
                inputId: inputId(field),
              }),
            ),
          ],
        },
      ],
    };
  });
}
