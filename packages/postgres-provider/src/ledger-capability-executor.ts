import {
  buttonNamed,
  whereButton,
} from '../../canonical-model/src/button-words.js';
import {
  currencySentence,
  worthWords,
  type CurrencyWorth,
} from '../../canonical-model/src/currency-words.js';
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import { storageOf } from './charge-so-far.js';
import { noBillYetPostProblem } from './no-bill-yet-post.js';
import { randomUUID } from 'node:crypto';
import {
  resultKinds,
  resultMarkNames,
  type ResultMark,
} from './result-marks.js';
import {
  PRIOR_REFUSED,
  priorSentence,
  type StandsNow,
} from '../../canonical-model/src/prior-words.js';
import { assetSourceRefusal } from '../../canonical-model/src/reversal-words.js';
import { costSpreadSentence } from '../../canonical-model/src/recognition.js';
import { readRecordLabels } from './record-labels.js';
import { LEDGER_MAP_PUT_CAPABILITY } from '../../canonical-model/src/open-item.js';
import {
  BANK_CAPABILITY_IDS,
  bankArgumentsFromPage,
  type BankStep,
} from '../../canonical-model/src/ledger-bank.js';
import { parseBankStatementCsvText } from '../../canonical-model/src/bank-statement.js';
import {
  FIXED_ASSET_ARGUMENTS,
  FIXED_ASSET_CAPABILITY_IDS,
} from '../../canonical-model/src/fixed-asset-capabilities.js';
import {
  CURRENCY_ARGUMENTS,
  CURRENCY_CAPABILITY_IDS,
} from '../../canonical-model/src/currency-capabilities.js';
import {
  STOCK_COST_ACTS,
  STOCK_COST_ARGUMENTS,
  STOCK_COST_CAPABILITIES,
  stockCostSentence,
} from '../../canonical-model/src/stock-cost.js';
import {
  GATHERED_COST_ACTS,
  GATHERED_COST_ARGUMENTS,
  GATHERED_COST_CAPABILITIES,
} from '../../canonical-model/src/gathered-cost.js';

import {
  SEMANTIC_OPERATION_RESULT_VERSION,
  SpreadEndChoiceNeeded,
  type IssueReviewRequest,
  type OperationReview,
  type RegisteredCapabilityOperationAuthorization as Authorization,
  type RegisteredCapabilityOperationAuthorizationRequest as Preparation,
  type RegisteredCapabilityOperationExecutionRequest as Execution,
  type RegisteredCapabilityOperationExecutor,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import type { CurrentPolicyPermissionBinding } from './current-policy.js';
import {
  recordWriterAttempt,
  withRecordWrite,
} from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type { PoolClient } from 'pg';
import {
  APPLY_REVERSAL,
  APPLY_TURN_BACK,
  REVERSAL_DIGEST,
  reversalPressRefused,
  reversalReview,
  reversesByItself,
  reviewedReversal,
  TURNED_BACK_ON,
} from './journal-reversals.js';
import { ledgerOwnerType } from './ledger-owner-type.js';
import { APPLY_TAX_RETURN, TAX_RETURN } from './tax-return-apply.js';
import { authorisedStockBooksSource } from './published-stock-books-choices.js';
import {
  parseConfirmedAccount,
  reviewStockSetupChoice,
  STOCK_SETUP_SLOTS,
  type ConfirmedAccount,
  type StockSetupSlot,
} from './stock-setup-review.js';
import {
  TAX_CATALOG_READ_BINDING,
  TAX_CATALOG_WRITE_BINDING,
  TAX_REGISTRATION_READ_BINDING,
  TAX_REGISTRATION_WRITE_BINDING,
} from './tax-catalog.js';
import { whoAnswers } from './who-answers.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';

/**
 * The ledger engine's confirmation-class operations (ADR-0093, ACCOUNTING-1
 * slice 1a-ii, ruling A). A person confirms through the gateway; this executor
 * verifies the gateway's grant, attests it through the approval-issuer pool,
 * and calls the ledger's apply definer, which consumes that exact grant once
 * and mints the trust invocation ID the general trust writer records in the
 * same transaction. The ledger's SQL holds every refusal; nothing here names a
 * declared application's record type or field.
 */
export const LEDGER_BOOKS_START_CAPABILITY =
  'northstar.ledger:capability.ledger_books_start';
export const LEDGER_ACCOUNT_PUT_CAPABILITY =
  'northstar.ledger:capability.ledger_account_put';
export const LEDGER_CHART_SETUP_CAPABILITY =
  'northstar.ledger:capability.ledger_chart_setup';
/** Close and reopen the books (CLOSE-1), each under its own permission. */
export const LEDGER_BOOKS_CLOSE_CAPABILITY =
  'northstar.ledger:capability.ledger_books_close';
export const LEDGER_BOOKS_REOPEN_CAPABILITY =
  'northstar.ledger:capability.ledger_books_reopen';
/** Choose the stock accounts and enable a stock action (STOCK-ACCOUNT-SETUP-1). */
export const LEDGER_STOCK_SETUP_CAPABILITY =
  'northstar.ledger:capability.ledger_stock_setup';
/**
 * DEFERRED-REVENUE-1: the period recognition run and its reversal, both
 * under the recognition_run permission.
 */
export const LEDGER_RECOGNITION_RUN_CAPABILITY =
  'northstar.ledger:capability.ledger_recognition_run';
export const LEDGER_RECOGNITION_REVERSE_CAPABILITY =
  'northstar.ledger:capability.ledger_recognition_reverse';
/** The post of a staged document (DOCUMENT-POSTING slice 1). */
export const LEDGER_GENERAL_LEDGER_CAPABILITY =
  'northstar.ledger:capability.general_ledger';
/** The intercompany step (INTERCOMPANY-2), each under its own permission. */
export const LEDGER_INTERCOMPANY_DESIGNATE_CAPABILITY =
  'northstar.ledger:capability.ledger_intercompany_designate';
export const LEDGER_INTERCOMPANY_POST_CAPABILITY =
  'northstar.ledger:capability.ledger_intercompany_post';
export const LEDGER_INTERCOMPANY_REVERSE_CAPABILITY =
  'northstar.ledger:capability.ledger_intercompany_reverse';

/**
 * The ledger's own permissions, checked in its SQL (`ledger_may`), as policy
 * bindings. A role granted an operation that reaches a ledger capability
 * receives that capability's grants in the same pass (`engineGrants`).
 * books_configure: books start, account put and chart setup (0074
 * `ledger_operation_access`).
 * journal_read: the journal reads (0071), reached by no operation until the
 * read queries of slice 1a-iv. journal_post: the document post (0079
 * `ledger_apply_document_post`), never books_configure.
 */
export const LEDGER_BOOKS_CONFIGURE_GRANT = Object.freeze({
  action: 'configure',
  permissionId: 'northstar.ledger:permission.books_configure',
  resourceId: 'northstar.ledger:capability.books',
} as const satisfies CurrentPolicyPermissionBinding);

/** books_close: Close (and Close year); books_reopen: Reopen (CLOSE-1). */
export const LEDGER_BOOKS_CLOSE_GRANT = Object.freeze({
  action: 'close',
  permissionId: 'northstar.ledger:permission.books_close',
  resourceId: 'northstar.ledger:capability.books',
} as const satisfies CurrentPolicyPermissionBinding);

export const LEDGER_BOOKS_REOPEN_GRANT = Object.freeze({
  action: 'reopen',
  permissionId: 'northstar.ledger:permission.books_reopen',
  resourceId: 'northstar.ledger:capability.books',
} as const satisfies CurrentPolicyPermissionBinding);

/**
 * stock_setup: choose the company's inventory, clearing and cost-of-sales
 * accounts (write-once) and enable each released stock action. Its own
 * permission, never books_configure (STOCK-ACCOUNT-SETUP-1, 0193).
 */
export const LEDGER_STOCK_SETUP_GRANT = Object.freeze({
  action: 'setupStock',
  permissionId: 'northstar.ledger:permission.stock_setup',
  resourceId: 'northstar.ledger:capability.books',
} as const satisfies CurrentPolicyPermissionBinding);

/**
 * recognition_run: run a period's revenue recognition and reverse a run
 * (DEFERRED-REVENUE-1). Never implied by books_close or journal_post.
 */
export const LEDGER_RECOGNITION_RUN_GRANT = Object.freeze({
  action: 'recognize',
  permissionId: 'northstar.ledger:permission.recognition_run',
  resourceId: 'northstar.ledger:capability.books',
} as const satisfies CurrentPolicyPermissionBinding);

export const LEDGER_JOURNAL_READ_GRANT = Object.freeze({
  action: 'read',
  permissionId: 'northstar.ledger:permission.journal_read',
  resourceId: 'northstar.ledger:capability.journal',
} as const satisfies CurrentPolicyPermissionBinding);

export const LEDGER_JOURNAL_POST_GRANT = Object.freeze({
  action: 'post',
  permissionId: 'northstar.ledger:permission.journal_post',
  resourceId: 'northstar.ledger:capability.journal',
} as const satisfies CurrentPolicyPermissionBinding);

/**
 * intercompany_post: posting and reversing an intercompany step, checked in
 * BOTH companies by the ledger's SQL. Its own permission: no other ledger
 * grant implies it, and the local demo's full role is not granted it.
 */
export const LEDGER_INTERCOMPANY_POST_GRANT = Object.freeze({
  action: 'post',
  permissionId: 'northstar.ledger:permission.intercompany_post',
  resourceId: 'northstar.ledger:capability.journal',
} as const satisfies CurrentPolicyPermissionBinding);

/**
 * Bank deposits and reconciliation (BANK-RECONCILIATION-1), checked by the
 * ledger on `northstar.ledger:capability.bank`: bank_deposit (deposit and its
 * void), bank_reconcile (statement, match, fee or interest post, complete,
 * discard) and bank_unreconcile (reopen).
 */
export const LEDGER_BANK_DEPOSIT_GRANT = Object.freeze({
  action: 'deposit',
  permissionId: 'northstar.ledger:permission.bank_deposit',
  resourceId: 'northstar.ledger:capability.bank',
} as const satisfies CurrentPolicyPermissionBinding);

export const LEDGER_BANK_RECONCILE_GRANT = Object.freeze({
  action: 'reconcile',
  permissionId: 'northstar.ledger:permission.bank_reconcile',
  resourceId: 'northstar.ledger:capability.bank',
} as const satisfies CurrentPolicyPermissionBinding);

export const LEDGER_BANK_UNRECONCILE_GRANT = Object.freeze({
  action: 'unreconcile',
  permissionId: 'northstar.ledger:permission.bank_unreconcile',
  resourceId: 'northstar.ledger:capability.bank',
} as const satisfies CurrentPolicyPermissionBinding);

/**
 * The fixed-asset register (FIXED-ASSETS-1, FIXED-ASSETS-WIRING-1), checked by
 * the ledger on `northstar.ledger:capability.fixed_assets`: assets_configure
 * (the company's accounts; put an asset in service), assets_depreciate (a
 * month's run; reverse one asset's month) and assets_dispose.
 */
export const LEDGER_ASSETS_CONFIGURE_GRANT = Object.freeze({
  action: 'configure',
  permissionId: 'northstar.ledger:permission.assets_configure',
  resourceId: 'northstar.ledger:capability.fixed_assets',
} as const satisfies CurrentPolicyPermissionBinding);

export const LEDGER_ASSETS_DEPRECIATE_GRANT = Object.freeze({
  action: 'depreciate',
  permissionId: 'northstar.ledger:permission.assets_depreciate',
  resourceId: 'northstar.ledger:capability.fixed_assets',
} as const satisfies CurrentPolicyPermissionBinding);

export const LEDGER_ASSETS_DISPOSE_GRANT = Object.freeze({
  action: 'dispose',
  permissionId: 'northstar.ledger:permission.assets_dispose',
  resourceId: 'northstar.ledger:capability.fixed_assets',
} as const satisfies CurrentPolicyPermissionBinding);

/**
 * CURRENCY-1: typing an exchange rate. Its own permission, given to nobody
 * until a company names it on a role; no other ledger grant implies it.
 */
export const LEDGER_CURRENCY_RATES_GRANT = Object.freeze({
  action: 'type',
  permissionId: 'northstar.ledger:permission.currency_rates_write',
  resourceId: 'northstar.ledger:capability.currency',
} as const satisfies CurrentPolicyPermissionBinding);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const object = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

interface LedgerAction {
  readonly capabilityId: string;
  readonly apply: string;
  readonly argumentKeys: readonly string[];
  readonly engineGrants: readonly CurrentPolicyPermissionBinding[];
  /**
   * What the operation targets: the company record itself, or a staged
   * document whose stored company the ledger reads (the post).
   */
  readonly target: 'company' | 'document';
  /** The ledger's read of a document's company, when not a staged post's. */
  readonly companyOf?: string;
  /** Where that read answers more than the company: under which name it is. */
  readonly companyIn?: string;
  /** A role must name this operation's permission itself. */
  readonly explicitRoleOnly?: boolean;
  /**
   * The local demo's manager (the owner's stand-in) is not given it either;
   * only the owner seat is (FIXED-ASSETS-WIRING-1, owner ruling F, for one).
   */
  readonly localDemoOwnerWithheld?: boolean;
  /** Checked inside the write transaction, before the apply. */
  readonly review?: (
    client: PoolClient,
    request: Execution,
    company: string,
    service: PostgresCapabilityOperationExecutorContext,
  ) => Promise<void>;
  /** The page's text arguments made into the apply's (bank steps only). */
  readonly bankStep?: BankStep;
  /**
   * A confirmed depreciation run: after the confirmation commits, each of its
   * lines is posted in a transaction of its own (the writer's one entry per
   * transaction), by the person who confirmed it, at the confirmed amount.
   */
  readonly fixedAssetRun?: boolean;
}

const bankAction = (
  step: BankStep,
  apply: string,
  argumentKeys: readonly string[],
  grant: CurrentPolicyPermissionBinding,
): LedgerAction =>
  Object.freeze({
    capabilityId: BANK_CAPABILITY_IDS[step],
    apply,
    argumentKeys: Object.freeze([...argumentKeys]),
    engineGrants: Object.freeze([grant]),
    // BANK-RECONCILIATION-1: the owner's until the owner names it on a role
    // (ENGINE-GRANTS-EXPLICIT-1, migration 0201).
    explicitRoleOnly: true,
    target: 'company',
    bankStep: step,
  });

const BANK_ACTIONS: readonly LedgerAction[] = Object.freeze([
  bankAction(
    'deposit',
    'platform.bank_apply_deposit',
    [
      'depositId',
      'date',
      'bankAccountId',
      'receipts',
      'expectedTotal',
      // PAY-ONLINE-1: a payout of a payment service, whose parts the database reads.
      'payout',
    ],
    LEDGER_BANK_DEPOSIT_GRANT,
  ),
  bankAction(
    'depositVoid',
    'platform.bank_apply_deposit_void',
    ['depositId', 'date', 'reason'],
    LEDGER_BANK_DEPOSIT_GRANT,
  ),
  bankAction(
    'statement',
    'platform.bank_apply_statement',
    [
      'reconciliationId',
      'bankAccountId',
      'currency',
      'periodStart',
      'periodEnd',
      'openingBalance',
      'closingBalance',
      'lines',
      'statementCsv',
      // BANK-LINES-1: the same operation, with a word that says which act.
      'late',
      'act',
      'way',
      'fileName',
      'fileSha256',
      'closingDay',
      'says',
      'layout',
      'expectedPlan',
      'importId',
      'answer',
      'rows',
      'reason',
      'takes',
      // CARD-1: whose the account is.
      'entityId',
      'recordId',
      'relationId',
      'fromDay',
      'personId',
      'holderId',
      'noBalances',
    ],
    LEDGER_BANK_RECONCILE_GRANT,
  ),
  bankAction(
    'match',
    'platform.bank_apply_match',
    [
      'reconciliationId',
      'reconciliationRevision',
      'bankAccountId',
      'currency',
      'match',
      'unmatch',
      'pairs',
      // BANK-MATCH-1: one match of parts, and its undo.
      'act',
      'parts',
      'proof',
      'matchSet',
    ],
    LEDGER_BANK_RECONCILE_GRANT,
  ),
  bankAction(
    'linePost',
    'platform.bank_apply_line_post',
    [
      'reconciliationId',
      'reconciliationRevision',
      'bankAccountId',
      'currency',
      'statementLine',
      'accountId',
    ],
    LEDGER_BANK_RECONCILE_GRANT,
  ),
  bankAction(
    'complete',
    'platform.bank_apply_complete',
    [
      'reconciliationId',
      'reconciliationRevision',
      'bankAccountId',
      'currency',
      'outstanding',
      // ACCOUNTING-WIRING-1 (F2): the count and total the person confirmed.
      'expectedOutstandingCount',
      'expectedOutstandingTotal',
      // ACCOUNTING-WIRING-2: the review reference (bound by the ledger) and the
      // review's page (read by the review only; dropped before the ledger).
      'expectedReview',
      'reviewPage',
    ],
    LEDGER_BANK_RECONCILE_GRANT,
  ),
  bankAction(
    'reopen',
    'platform.bank_apply_reopen',
    [
      'reconciliationId',
      'reconciliationRevision',
      'bankAccountId',
      'currency',
      'reason',
    ],
    LEDGER_BANK_UNRECONCILE_GRANT,
  ),
  bankAction(
    'discard',
    'platform.bank_apply_discard',
    [
      'reconciliationId',
      'reconciliationRevision',
      'bankAccountId',
      'currency',
      'reason',
    ],
    LEDGER_BANK_RECONCILE_GRANT,
  ),
]);

/**
 * FIXED-ASSETS-WIRING-1: the four fixed-asset acts (the run also reverses
 * one asset's month). A role must name each
 * permission itself (explicit-only, migration 0206): no "all" holds them.
 */
const fixedAssetAction = (
  step: keyof typeof FIXED_ASSET_CAPABILITY_IDS,
  grant: CurrentPolicyPermissionBinding,
): LedgerAction =>
  Object.freeze({
    capabilityId: FIXED_ASSET_CAPABILITY_IDS[step],
    apply: `platform.ledger_apply_fixed_asset_${step}`,
    argumentKeys: Object.freeze([...FIXED_ASSET_ARGUMENTS[step]]),
    engineGrants: Object.freeze([grant]),
    explicitRoleOnly: true,
    localDemoOwnerWithheld: true,
    target: 'company',
    ...(step === 'run' ? { fixedAssetRun: true } : {}),
  });

/**
 * FREIGHT-COST-1: a bill's cost added to stock, and its undo. The right is
 * the operation's own permission on the bill's record type, given by name
 * only; the ledger checks it (`stock_cost_target`), so no engine grant rides
 * along.
 */
const STOCK_COST_ACTIONS: readonly LedgerAction[] = Object.freeze(
  STOCK_COST_ACTS.map((act) =>
    Object.freeze({
      capabilityId: STOCK_COST_CAPABILITIES[act],
      apply: `platform.ledger_apply_stock_cost_${act}`,
      argumentKeys: STOCK_COST_ARGUMENTS[act],
      engineGrants: Object.freeze([]),
      target: 'document' as const,
      companyOf: 'platform.stock_cost_company',
    }),
  ),
);

/**
 * MADE-COST-1: which costs go into what a record type makes, and what waits
 * meanwhile. The ledger asks every right itself (`cost_target`), so no engine
 * grant rides along; whoever has none reads that it is not here.
 */
const GATHERED_COST_ACTIONS: readonly LedgerAction[] = Object.freeze(
  GATHERED_COST_ACTS.map((act) =>
    Object.freeze({
      capabilityId: GATHERED_COST_CAPABILITIES[act],
      apply:
        act === 'choose'
          ? 'platform.cost_ways_apply'
          : 'platform.cost_wait_apply',
      argumentKeys: GATHERED_COST_ARGUMENTS[act],
      engineGrants: Object.freeze([]),
      target: 'document' as const,
      companyOf: 'platform.cost_ways_read',
      companyIn: 'company',
    }),
  ),
);

const FIXED_ASSET_ACTIONS: readonly LedgerAction[] = Object.freeze([
  fixedAssetAction('accounts', LEDGER_ASSETS_CONFIGURE_GRANT),
  fixedAssetAction('register', LEDGER_ASSETS_CONFIGURE_GRANT),
  fixedAssetAction('run', LEDGER_ASSETS_DEPRECIATE_GRANT),
  fixedAssetAction('dispose', LEDGER_ASSETS_DISPOSE_GRANT),
]);

/**
 * Post every line of a confirmed run not yet posted, each in its own
 * transaction as the person who confirmed it (`fixed_asset_run_post`: only
 * the run's own principal, only its lines, at the confirmed amount and as the
 * generation the line names; a line already posted is returned, never posted
 * twice, and a line whose month was reversed since is spent). Every line is
 * attempted: a refusal or an unexpected error on one line is recorded and the
 * loop goes on to the next (owner ruling D). Afterwards a refused line is
 * named (`fixedAsset.runIncomplete`); an unexpected error is rethrown with
 * every line's outcome attached. A line left unposted stays visible on the
 * run review and stops Close of the month until a replay or a new run posts it.
 */
async function postFixedAssetRun(
  service: PostgresCapabilityOperationExecutorContext,
  context: Execution['context'],
  company: string,
  run: string,
): Promise<void> {
  const pending = await withTrustedRequestTransaction(
    service.pool,
    context,
    async (client) =>
      (
        await client.query<{ r: string[] }>(
          'SELECT platform.fixed_asset_run_pending($1,$2) AS r',
          [company, run],
        )
      ).rows[0]!.r,
    'read committed',
  );
  const refusedLines: string[] = [];
  let unexpected: unknown = null;
  for (const asset of pending) {
    try {
      await withTrustedRequestTransaction(
        service.pool,
        context,
        (client) =>
          client.query('SELECT platform.fixed_asset_run_post($1,$2,$3)', [
            company,
            run,
            asset,
          ]),
        'read committed',
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      if (!/^(fixedAsset|ledger)\./u.test(reason)) unexpected ??= error;
      refusedLines.push(reason);
    }
  }
  if (refusedLines.length === 0) return;
  const message = `fixedAsset.runIncomplete: ${String(refusedLines.length)} of ${String(pending.length)} not posted (${refusedLines.join('; ')}); review again`;
  if (unexpected !== null) throw new Error(message, { cause: unexpected });
  refused(message);
}

/** CURRENCY-1: other currencies set up, and one rate typed. */
const CURRENCY_ACTIONS: readonly LedgerAction[] = Object.freeze([
  Object.freeze({
    capabilityId: CURRENCY_CAPABILITY_IDS.setup,
    apply: 'platform.currency_apply_setup',
    argumentKeys: CURRENCY_ARGUMENTS.setup,
    engineGrants: Object.freeze([LEDGER_BOOKS_CONFIGURE_GRANT]),
    target: 'company' as const,
  }),
  Object.freeze({
    capabilityId: CURRENCY_CAPABILITY_IDS.rate,
    apply: 'platform.currency_apply_rate',
    argumentKeys: CURRENCY_ARGUMENTS.rate,
    engineGrants: Object.freeze([LEDGER_CURRENCY_RATES_GRANT]),
    explicitRoleOnly: true,
    target: 'company' as const,
  }),
  Object.freeze({
    capabilityId: CURRENCY_CAPABILITY_IDS.account,
    apply: 'platform.currency_apply_account',
    argumentKeys: CURRENCY_ARGUMENTS.account,
    engineGrants: Object.freeze([LEDGER_BOOKS_CONFIGURE_GRANT]),
    target: 'company' as const,
  }),
  Object.freeze({
    capabilityId: CURRENCY_CAPABILITY_IDS.exchange,
    apply: 'platform.currency_apply_exchange',
    argumentKeys: CURRENCY_ARGUMENTS.exchange,
    engineGrants: Object.freeze([LEDGER_JOURNAL_POST_GRANT]),
    target: 'company' as const,
  }),
  Object.freeze({
    capabilityId: CURRENCY_CAPABILITY_IDS.exchange_void,
    apply: 'platform.currency_apply_exchange_void',
    argumentKeys: CURRENCY_ARGUMENTS.exchange_void,
    engineGrants: Object.freeze([LEDGER_JOURNAL_POST_GRANT]),
    target: 'company' as const,
  }),
  Object.freeze({
    capabilityId: CURRENCY_CAPABILITY_IDS.month_end,
    apply: 'platform.currency_apply_month_end',
    argumentKeys: CURRENCY_ARGUMENTS.month_end,
    engineGrants: Object.freeze([LEDGER_JOURNAL_POST_GRANT]),
    target: 'company' as const,
  }),
]);

const BOOKS_START: LedgerAction = Object.freeze({
  capabilityId: LEDGER_BOOKS_START_CAPABILITY,
  apply: 'platform.ledger_apply_books_start',
  argumentKeys: Object.freeze(['date', 'expectedPrior']),
  engineGrants: Object.freeze([LEDGER_BOOKS_CONFIGURE_GRANT]),
  target: 'company',
});

const ACCOUNT_PUT: LedgerAction = Object.freeze({
  capabilityId: LEDGER_ACCOUNT_PUT_CAPABILITY,
  apply: 'platform.ledger_apply_account_put',
  argumentKeys: Object.freeze([
    'code',
    'kind',
    'label',
    'active',
    'expectedLabel',
    'expectedActive',
    // SALES-TAX-T1: the account is also the one for this tax (0296).
    'taxId',
    'taxUse',
    'expectedTaxAccount',
  ]),
  // Owner, 2026-12-24: whoever may set up the accounts may enter tax rates and
  // the company's tax numbers.
  engineGrants: Object.freeze([
    LEDGER_BOOKS_CONFIGURE_GRANT,
    TAX_CATALOG_READ_BINDING,
    TAX_CATALOG_WRITE_BINDING,
    TAX_REGISTRATION_READ_BINDING,
    TAX_REGISTRATION_WRITE_BINDING,
  ]),
  target: 'company',
});

const MAP_PUT: LedgerAction = Object.freeze({
  capabilityId: LEDGER_MAP_PUT_CAPABILITY,
  apply: 'platform.ledger_apply_map_put',
  argumentKeys: Object.freeze([
    'roleId',
    'qualifier',
    'currency',
    'accountId',
    'expectedVersion',
  ]),
  engineGrants: Object.freeze([LEDGER_BOOKS_CONFIGURE_GRANT]),
  target: 'company',
});

const CHART_SETUP: LedgerAction = Object.freeze({
  capabilityId: LEDGER_CHART_SETUP_CAPABILITY,
  apply: 'platform.ledger_apply_chart_setup',
  argumentKeys: Object.freeze(['starter', 'version', 'jurisdiction']),
  engineGrants: Object.freeze([LEDGER_BOOKS_CONFIGURE_GRANT]),
  target: 'company',
});

/**
 * Close reads the posting coverage under the journal read grant, so a role
 * granted Close receives both; Reopen checks nothing it must read.
 */
const BOOKS_CLOSE: LedgerAction = Object.freeze({
  capabilityId: LEDGER_BOOKS_CLOSE_CAPABILITY,
  apply: 'platform.ledger_apply_books_close',
  argumentKeys: Object.freeze([
    'date',
    'expectedPrior',
    'span',
    'acknowledged',
  ]),
  engineGrants: Object.freeze([
    LEDGER_BOOKS_CLOSE_GRANT,
    LEDGER_JOURNAL_READ_GRANT,
  ]),
  target: 'company',
});

const BOOKS_REOPEN: LedgerAction = Object.freeze({
  capabilityId: LEDGER_BOOKS_REOPEN_CAPABILITY,
  apply: 'platform.ledger_apply_books_reopen',
  argumentKeys: Object.freeze(['date', 'expectedPrior', 'reason']),
  engineGrants: Object.freeze([LEDGER_BOOKS_REOPEN_GRANT]),
  target: 'company',
});

/**
 * BUILDER-STOCK-SELECTION-1's read-only review, run again in the write
 * transaction through the authorised read (0193), over exactly the accounts
 * the person confirmed (id, code and name; `stock-setup-review.ts`). Every
 * account named is reviewed, and a slot the action does not use refuses its
 * account. Values are taken as sent: the review step normalised them and the
 * apply refuses any that are not. Nothing here defaults an account.
 */
async function reviewStockSetup(
  client: PoolClient,
  request: Execution,
  company: string,
): Promise<void> {
  const args = object(request.input) ? request.input.arguments : undefined;
  if (!object(args) || typeof args.operationId !== 'string') return refused();
  const accounts: Partial<Record<StockSetupSlot, ConfirmedAccount>> = {};
  for (const { slot, argument } of STOCK_SETUP_SLOTS) {
    const token = args[argument];
    if (token === undefined || token === null || token === '') continue;
    const account = parseConfirmedAccount(token);
    if (!account) return refused('stockSetup.notConfirmed');
    accounts[slot] = account;
  }
  const companyId = company.toLowerCase();
  const releaseId = request.view.release.releaseId.toLowerCase();
  const review = await reviewStockSetupChoice(
    client,
    authorisedStockBooksSource(
      client,
      request.view.pointer.fence,
      companyId,
      releaseId,
    ),
    { companyId, releaseId, operationId: args.operationId, accounts },
  );
  if (review.kind === 'refused') return refused(review.message);
}

const STOCK_SETUP: LedgerAction = Object.freeze({
  capabilityId: LEDGER_STOCK_SETUP_CAPABILITY,
  apply: 'platform.ledger_apply_stock_setup',
  argumentKeys: Object.freeze([
    'operationId',
    'inventoryAccount',
    'clearingAccount',
    'costOfSalesAccount',
    'permanent',
  ]),
  engineGrants: Object.freeze([LEDGER_STOCK_SETUP_GRANT]),
  // A permanent choice: a role must include the permission by name.
  explicitRoleOnly: true,
  localDemoOwnerWithheld: true,
  target: 'company',
  review: reviewStockSetup,
});

/**
 * The person confirms the reviewed due rows of one company, currency and
 * day by their digest (platform.ledger_recognition_review).
 */
const RECOGNITION_RUN: LedgerAction = Object.freeze({
  capabilityId: LEDGER_RECOGNITION_RUN_CAPABILITY,
  apply: 'platform.ledger_apply_recognition_run',
  argumentKeys: Object.freeze(['date', 'currency', 'digest', 'ends']),
  engineGrants: Object.freeze([LEDGER_RECOGNITION_RUN_GRANT]),
  target: 'company',
});

const RECOGNITION_REVERSE: LedgerAction = Object.freeze({
  capabilityId: LEDGER_RECOGNITION_REVERSE_CAPABILITY,
  apply: 'platform.ledger_apply_recognition_reverse',
  argumentKeys: Object.freeze(['runId']),
  engineGrants: Object.freeze([LEDGER_RECOGNITION_RUN_GRANT]),
  target: 'company',
});

/**
 * The post of a staged document through the general document-posting binding
 * (DOCUMENT-POSTING slice 1): the target is the draft, the ledger resolves its
 * company, tables and columns from the released binding and storage plan.
 */
/** ACCRUE-1: a draft made for something missing is asked again at its Post; a
 * way back, which the same operation posts, never is. */
async function reviewNoBillYetDraft(
  client: PoolClient,
  request: Execution,
  company: string,
  service: PostgresCapabilityOperationExecutorContext,
): Promise<void> {
  const { recordId, arguments: given } = request.input as {
    readonly recordId: string;
    readonly arguments?: unknown;
  };
  if (object(given) && (REVERSAL_DIGEST in given || TURNED_BACK_ON in given))
    return;
  const { view } = request;
  const problem = await noBillYetPostProblem(client, {
    view,
    company,
    recordId,
    storage: () => storageOf(service.pool, view),
    queryGateway: service.queryGateway,
    policy: service.policy,
  });
  if (problem) refused(`noBillYet.notNow: ${problem}`);
}

const DOCUMENT_POST: LedgerAction = Object.freeze({
  capabilityId: LEDGER_GENERAL_LEDGER_CAPABILITY,
  apply: 'platform.ledger_apply_document_post',
  argumentKeys: Object.freeze([]),
  engineGrants: Object.freeze([LEDGER_JOURNAL_POST_GRANT]),
  target: 'document',
  review: reviewNoBillYetDraft,
});

/**
 * INTERCOMPANY-2. Designation configures this company's books and reads the
 * partner's journal. Post previews under journal read (the preview code the
 * person confirms) and posts under intercompany_post; reverse under
 * intercompany_post alone.
 */
const INTERCOMPANY_DESIGNATE: LedgerAction = Object.freeze({
  capabilityId: LEDGER_INTERCOMPANY_DESIGNATE_CAPABILITY,
  apply: 'platform.ledger_apply_intercompany_designate',
  argumentKeys: Object.freeze(['counterpartyCode', 'dueFromCode', 'dueToCode']),
  engineGrants: Object.freeze([
    LEDGER_BOOKS_CONFIGURE_GRANT,
    LEDGER_JOURNAL_READ_GRANT,
  ]),
  target: 'company',
});

const INTERCOMPANY_POST: LedgerAction = Object.freeze({
  capabilityId: LEDGER_INTERCOMPANY_POST_CAPABILITY,
  apply: 'platform.ledger_apply_intercompany_post',
  argumentKeys: Object.freeze([
    'counterpartyCode',
    'currency',
    'amount',
    'date',
    'fromAccountCode',
    'toAccountCode',
    'previewDigest',
  ]),
  engineGrants: Object.freeze([
    LEDGER_INTERCOMPANY_POST_GRANT,
    LEDGER_JOURNAL_READ_GRANT,
  ]),
  // INTERCOMPANY-2 ruling 5: the owner's until the owner names it on a role
  // (ENGINE-GRANTS-EXPLICIT-1, migration 0201).
  explicitRoleOnly: true,
  target: 'company',
});

const INTERCOMPANY_REVERSE: LedgerAction = Object.freeze({
  capabilityId: LEDGER_INTERCOMPANY_REVERSE_CAPABILITY,
  apply: 'platform.ledger_apply_intercompany_reverse',
  argumentKeys: Object.freeze(['transactionId', 'date']),
  engineGrants: Object.freeze([LEDGER_INTERCOMPANY_POST_GRANT]),
  explicitRoleOnly: true,
  target: 'company',
});

/**
 * REVERSE-1: the person confirms the reversal with the original, so the review
 * names its date (D9 has no second confirm). SIGNIN-CARE-1: it says
 * "automatically" only while the staff worker is seen to do so.
 */
export function manualJournalSummary(
  plan: {
    readonly date: string;
    readonly reverseOn?: string | null;
    /** CURRENCY-1: only of a journal in another currency than the books. */
    readonly currency?: string;
    readonly worth?: CurrencyWorth;
  },
  byItself = false,
): string {
  return (
    'Post manual journal dated ' +
    plan.date +
    (plan.reverseOn
      ? (byItself
          ? ', reversing automatically on '
          : ', to be reversed by hand on ') + plan.reverseOn
      : '') +
    (plan.worth ? `. ${worthWords(plan.currency!, plan.worth)}` : '')
  );
}

function refused(reason = 'ledger.invalidOperation'): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

/** PREPAID-SPREAD-1: what the ledger tells of a cost spread over months. */
interface SpreadMonth {
  readonly number: string | null;
  readonly month: string;
  readonly period: number;
  readonly of: number;
  readonly amount: string;
}
interface SpreadBill {
  readonly recordId: string;
  readonly number: string | null;
  readonly currency: string;
  readonly minorUnit: number;
  readonly amount: string;
  readonly months: number;
  readonly last: string;
}

/** Minor units as a person reads them: 10000 with two decimals is 100.00. */
function minorUnits(amount: string, scale: number): string {
  if (scale === 0) return amount;
  const digits = amount.padStart(scale + 1, '0');
  return `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}

/** Every share the entry books, by bill and month, before the person's yes. */
function spreadSummary(run: {
  readonly date: string;
  readonly currency: string;
  readonly minorUnit: number;
  readonly costs: readonly SpreadMonth[];
  readonly ends?: string;
  readonly left: boolean;
  readonly others: number;
}): string {
  const shown = run.costs.slice(0, 24);
  const list = shown
    .map(
      (share) =>
        `${share.number ?? 'a bill'}, ${share.month} (${String(share.period)} of ${String(share.of)}): ${minorUnits(share.amount, run.minorUnit)}`,
    )
    .join('; ');
  const more = run.costs.length - shown.length;
  const all = `${list}${more ? `; and ${String(more)} more` : ''}.`;
  // The rest of one bill: its months, sorted, and what they come to.
  const rest = run.costs.map((share) => share.month).sort();
  const total = run.costs.reduce((sum, { amount }) => sum + BigInt(amount), 0n);
  return run.ends !== undefined
    ? `End this cost early: every month left is booked now, once, in one entry of ${run.date}. ${run.costs[0]?.number ?? 'This bill'}: ${rest[0]!} to ${rest.at(-1)!}, ${run.currency} ${minorUnits(String(total), run.minorUnit)} in all. No month of this bill comes after it.`
    : `Book the months that are due through ${run.date} in ${run.currency}. Costs: ${all}${run.others ? ` Revenue recognized over time is in the same entry: ${String(run.others)} ${run.others === 1 ? 'move' : 'moves'}.` : ''}${run.left ? ' To end a cost early, book what is due first, then open this again.' : ''}`;
}

/** ME-3a: one review column per bound kind, in the binding's order. */
function dimensionColumns(
  definition: object,
  kinds: ReadonlyMap<string, string>,
): string[] {
  const binding =
    'documentPosting' in definition ? definition.documentPosting : undefined;
  if (
    typeof binding !== 'object' ||
    binding === null ||
    !('dimensions' in binding) ||
    !Array.isArray(binding.dimensions)
  )
    return ['Cost object'];
  return binding.dimensions.map((d: { dimensionId: string }) =>
    dimensionColumn(d.dimensionId, kinds),
  );
}

function dimensionColumn(
  id: string,
  kinds: ReadonlyMap<string, string>,
): string {
  // SHOP-RESULT-1A: a kind the company named itself reads as it named it.
  const named = kinds.get(id);
  if (named !== undefined && named !== id) return named;
  return id === 'costObject'
    ? 'Cost object'
    : id.charAt(0).toUpperCase() +
        id.slice(1).replace(/[A-Z]/gu, (c) => ' ' + c.toLowerCase());
}

/** The same columns for a page that has the kinds of the lines it read. */
export const ledgerDimensionColumns = (
  view: Parameters<typeof resultKinds>[0],
  kinds: readonly string[],
): string[] => kinds.map((id) => dimensionColumn(id, resultKinds(view)));

/** SIGNIN-CARE-1: a confirmed review of the reversal, not of the journal. */
function confirmsReversal(definition: object, args: unknown): boolean {
  return (
    declaresJournalCostObject(definition as never) &&
    object(args) &&
    REVERSAL_DIGEST in args
  );
}
/** BOOKS-GAPS-1: the same on a day the person named, for any journal. */
const turnsBack = (action: LedgerAction, args: unknown): boolean =>
  action === DOCUMENT_POST && object(args) && TURNED_BACK_ON in args;
/** TAX-BOXES-1: a tax return filed, or taken back, by the same Post: its right,
 * its confirmation and its receipt. The record it is about is the company. */
const filesReturn = (action: LedgerAction, args: unknown): boolean =>
  action === DOCUMENT_POST && object(args) && TAX_RETURN in args;

interface ManualPlan {
  readonly revision: number;
  readonly date: string;
  readonly currency: string;
  readonly rows: string[][];
  readonly postingDigest: string;
  readonly reverseOn?: string;
  readonly worth?: CurrencyWorth;
}
/** BOOKS-IN-1: balances that are brought in as a journal of the kind Opening, or
 * taken back; its own function posts it, and no other does. */
const OPENING_DIGESTS = ['openingDigest', 'openingBackDigest'] as const;
const opensBooks = (action: LedgerAction, args: unknown): string | undefined =>
  action === DOCUMENT_POST && object(args)
    ? OPENING_DIGESTS.find((name) => name in args)
    : undefined;
const APPLY_OPENING = 'platform.ledger_apply_opening';

class LedgerCapabilityExecutor implements RegisteredCapabilityOperationExecutor {
  readonly capabilityId: string;
  readonly #prepared = new WeakMap<Authorization, Preparation>();
  /** The company each prepared authorization is scoped to. */
  readonly #companies = new WeakMap<Authorization, string>();
  constructor(
    private readonly service: PostgresCapabilityOperationExecutorContext,
    private readonly action: LedgerAction,
  ) {
    this.capabilityId = action.capabilityId;
  }

  async prepareIssueReview(
    request: IssueReviewRequest,
  ): Promise<OperationReview> {
    if (this.action === RECOGNITION_RUN || this.action === RECOGNITION_REVERSE)
      return this.#recognitionReview(request);
    if (
      !declaresJournalCostObject(request.definition) ||
      !UUID.test(request.recordId) ||
      !UUID.test(request.company)
    )
      return refused();
    let notReady: unknown;
    const plan = await this.#manualPlan(request).catch((error: unknown) => {
      if ((error as Error).message !== 'ledger.notReady') throw error;
      notReady = error;
      return null;
    });
    // SIGNIN-CARE-1: a journal that is posted already has one thing left that
    // its Post can do: put the reversal it named in the books, by hand.
    if (!plan) {
      const mirror = await reversalReview(this.service.pool, request.context, {
        releaseId: request.view.release.releaseId,
        operationId: request.definition.operationId,
        company: request.company,
        recordId: request.recordId,
      });
      if (!mirror) throw notReady;
      if (mirror.state === 'posted') return refused('ledger.reversalPosted');
      if (!mirror.due) return refused('ledger.reversalNotDue');
      return reviewedReversal(
        request.recordId,
        mirror,
        mirror.kinds.map((id) =>
          dimensionColumn(id, resultKinds(request.view)),
        ),
      );
    }
    return {
      input: {
        recordId: request.recordId,
        expectedRevision: plan.revision,
        arguments: { postingDigest: plan.postingDigest },
      },
      ...(plan.worth && { worth: worthWords(plan.currency, plan.worth) }),
      summary: manualJournalSummary(
        plan,
        plan.reverseOn !== undefined &&
          (await withRecordWrite(
            this.service.pool,
            request.context,
            reversesByItself,
          )),
      ),
      columns: [
        'Account',
        'Debit ' + plan.currency,
        'Credit ' + plan.currency,
        ...dimensionColumns(request.definition, resultKinds(request.view)),
      ],
      rows: plan.rows,
    };
  }

  /**
   * CURRENCY-1: a journal whose lines carry no marks has no review of its own.
   * One in another currency says its rate and what it is worth at home, and the
   * yes binds them; null for every other journal, whose page stays as it was.
   * What stands in the way of the post is said by the post itself.
   */
  async reviewWorth(
    request: Omit<IssueReviewRequest, 'readBackDefinition'>,
  ): Promise<OperationReview | null> {
    if (
      this.action !== DOCUMENT_POST ||
      declaresJournalCostObject(request.definition) ||
      !UUID.test(request.recordId) ||
      !UUID.test(request.company)
    )
      return null;
    const plan = await this.#manualPlan(request).catch((error: unknown) => {
      if (error instanceof Error && currencySentence(error.message))
        throw error;
      return null;
    });
    return plan?.worth
      ? {
          input: {
            recordId: request.recordId,
            expectedRevision: plan.revision,
            arguments: { postingDigest: plan.postingDigest },
          },
          summary: manualJournalSummary(plan),
          worth: worthWords(plan.currency, plan.worth),
          columns: [],
          rows: [],
        }
      : null;
  }

  async #manualPlan(
    request: Omit<IssueReviewRequest, 'readBackDefinition'>,
  ): Promise<ManualPlan> {
    // BOOKS-IN-1: beside the record it is about, where one is being made.
    return withRecordWrite(
      this.service.pool,
      request.context,
      async (client) =>
        (
          await client.query<{ plan: ManualPlan }>(
            'SELECT platform.ledger_manual_review($1,$2,$3,$4) AS plan',
            [
              request.view.release.releaseId,
              request.definition.operationId,
              request.company,
              request.recordId,
            ],
          )
        ).rows[0]!.plan,
    );
  }

  /**
   * DEFERRED-REVENUE-1: the ledger proposes the run (the earliest open month
   * with recognition due, else today) or the reversal of the latest run, and
   * the person confirms exactly the reviewed input: the run's digest binds
   * every due move, the reversal names its run.
   */
  async #recognitionReview(
    request: IssueReviewRequest,
  ): Promise<OperationReview> {
    if (
      request.definition.effect.capability.targetId !== this.capabilityId ||
      !UUID.test(request.recordId) ||
      request.recordId !== request.company
    )
      return refused();
    interface Leg {
      readonly code: string;
      readonly label: string;
      readonly side: string;
      readonly amount: string;
      /** JOB-MARK-1: the record a month's cost or income belongs to. */
      readonly costObject?: { entityId: string; recordId: string };
      /** SHOP-RESULT-1A: and its shop, department or place. */
      readonly dimensions?: readonly ResultMark[];
    }
    const review = await withTrustedRequestTransaction(
      this.service.pool,
      request.context,
      async (client) =>
        (
          await client.query<{
            review: {
              revision: number;
              date: string;
              currency: string;
              digest: string;
              earlierOpen: string | null;
              closedThrough: string | null;
              rows: readonly { kind: string }[];
              legs: readonly Leg[];
              /** PREPAID-SPREAD-1: these four only where costs are spread. */
              minorUnit?: number;
              costs?: readonly SpreadMonth[];
              spreads?: readonly SpreadBill[];
              ends?: string;
              latestRun: {
                ended: string | null;
                runId: string;
                date: string;
                currency: string;
                legs: readonly Leg[];
              } | null;
            };
          }>(
            'SELECT platform.ledger_recognition_review($1,$2,$3,NULL,NULL,$4) AS review',
            [
              request.company,
              request.view.release.releaseId,
              request.view.pointer.fence,
              request.endsRecord ?? null,
            ],
          )
        ).rows[0]!.review,
    );
    // PREPAID-SPREAD-1: a company with spread costs reads amounts as money;
    // every other keeps the figures and words it had.
    const { minorUnit } = review;
    const money = (amount: string) =>
      minorUnit === undefined ? amount : minorUnits(amount, minorUnit);
    // JOB-MARK-1: each record is named as this person may read it; an entry
    // without one keeps the columns it had.
    const named = new Map<string, string>();
    // The undo shows the latest run, not these months, so it reads no name.
    for (const { costObject } of this.action === RECOGNITION_REVERSE
      ? []
      : review.legs)
      if (costObject && !named.has(costObject.recordId))
        for (const [id, label] of await readRecordLabels(
          this.service.queryGateway,
          request.view,
          costObject.entityId,
          [costObject.recordId],
          request.company,
          true,
        ))
          named.set(id, label);
    const markOf = await resultMarkNames(
      this.service.queryGateway,
      request.view,
      request.company,
      this.action === RECOGNITION_REVERSE ? [] : review.legs,
    );
    const columns = ['Account', 'Debit', 'Credit'];
    const rows = (legs: readonly Leg[]) =>
      legs.map((leg) => [
        leg.code +
          ' ' +
          leg.label +
          (leg.costObject
            ? `, for ${named.get(leg.costObject.recordId)!}`
            : '') +
          (leg.dimensions ?? [])
            .map((mark) => `, for ${markOf(mark)}`)
            .join(''),
        leg.side === 'D' ? money(leg.amount) : '',
        leg.side === 'C' ? money(leg.amount) : '',
      ]);
    if (this.action === RECOGNITION_REVERSE) {
      const run = review.latestRun;
      if (!run) return refused('recognition.runUnavailable');
      // A reversal is dated the run's own day; a closed day is refused before
      // anyone confirms (the engine refuses it again by the same name).
      if (review.closedThrough !== null && run.date <= review.closedThrough)
        return refused(
          `recognition.reversalPeriodClosed: ${review.closedThrough}; reopen the books to reverse this run`,
        );
      return {
        input: {
          recordId: request.recordId,
          expectedRevision: review.revision,
          arguments: { runId: run.runId },
        },
        summary:
          minorUnit === undefined
            ? `Reverse the recognition run of ${run.date} in ${run.currency} (minor units)`
            : `Take back what was booked for ${run.date} in ${run.currency}, dated that same day. ${run.ended === null ? 'Its months can be booked again.' : `It ended ${run.ended} early: the months of that bill come back on their own days.`}`,
        columns,
        rows: rows(run.legs).map(([account, debit, credit]) => [
          account!,
          credit!,
          debit!,
        ]),
      };
    }
    const { spreads = [], costs = [] } = review;
    if (review.rows.length === 0) {
      if (review.ends !== undefined)
        return refused(costSpreadSentence('recognition.costEndUnavailable')!);
      if (spreads.length > 0)
        throw new SpreadEndChoiceNeeded(
          'recognition.nothingDue',
          spreads.map((bill) => ({
            recordId: bill.recordId,
            words: `${bill.number ?? 'A bill'}: ${bill.currency} ${minorUnits(bill.amount, bill.minorUnit)} left, ${String(bill.months)} ${bill.months === 1 ? 'month' : 'months'}, the last ${bill.last}`,
          })),
        );
      return refused('recognition.nothingDue');
    }
    if (costs.length > 0) {
      // A closed day is refused before anyone confirms (the writer refuses it
      // again), and so is the rest of a bill whose earlier month is not booked.
      if (review.closedThrough !== null && review.date <= review.closedThrough)
        return refused(
          `The books are closed through ${review.closedThrough}, so nothing can be booked on ${review.date}. Reopen that month with ${buttonNamed('reopenBooks')} first. Nothing was changed. ${whereButton('reopenBooks')}`,
        );
      if (review.ends !== undefined && review.earlierOpen !== null)
        return refused(
          `The month of ${review.earlierOpen} is not booked yet. Book the months that are due first, then end the rest. Nothing was changed.`,
        );
    }
    const count = (kind: string) =>
      review.rows.filter((row) => row.kind === kind).length;
    return {
      input: {
        recordId: request.recordId,
        expectedRevision: review.revision,
        arguments: {
          date: review.date,
          currency: review.currency,
          digest: review.digest,
          ...(review.ends !== undefined && { ends: review.ends }),
        },
      },
      summary: costs.length
        ? spreadSummary({
            ...review,
            costs,
            minorUnit: minorUnit!,
            left: spreads.length > 0,
            others: review.rows.length - costs.length,
          })
        : `Recognize revenue in ${review.currency} through ${review.date} (minor units): ` +
          `${count('recognize')} month shares, ${count('reduce')} credit reductions, ` +
          `${count('undo') + count('restore')} undone after a void`,
      columns,
      rows: rows(review.legs),
    };
  }

  async prepareAuthorization(request: Preparation): Promise<Authorization> {
    const input = request.input;
    const args = object(input) ? input.arguments : undefined;
    const files = filesReturn(this.action, args);
    const opening = opensBooks(this.action, args);
    const argumentKeys = files
      ? [TAX_RETURN]
      : opening
        ? [opening, ...(opening === 'openingDigest' ? ['stood', 'held'] : [])]
        : turnsBack(this.action, args)
          ? [REVERSAL_DIGEST, TURNED_BACK_ON]
          : declaresJournalCostObject(request.definition)
            ? [
                confirmsReversal(request.definition, args)
                  ? REVERSAL_DIGEST
                  : 'postingDigest',
              ]
            : this.action.argumentKeys;
    if (
      request.definition.effect.capability.targetId !== this.capabilityId ||
      request.readBackDefinition.queryType !== 'get' ||
      !object(input) ||
      Object.keys(input).some(
        (key) => !['recordId', 'expectedRevision', 'arguments'].includes(key),
      ) ||
      typeof input.recordId !== 'string' ||
      !UUID.test(input.recordId) ||
      typeof input.expectedRevision !== 'number' ||
      !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 1 ||
      (argumentKeys.length === 0
        ? args !== undefined &&
          !(
            object(args) &&
            Object.keys(args).every(
              // CURRENCY-1: the yes to a journal in another currency.
              (key) => this.action === DOCUMENT_POST && key === 'postingDigest',
            )
          )
        : !object(args) ||
          Object.keys(args).some((key) => !argumentKeys.includes(key)))
    )
      return refused();
    const record = input.recordId;
    // A company operation targets the company: policy scopes by it and the
    // ledger's SQL refuses it unless it is a live legal-entity record. A
    // document's company is its stored one, read through the ledger's
    // binding (missing, archived and foreign drafts are one refusal); the
    // apply re-derives it under the header lock.
    const company =
      this.action.target === 'company' || files
        ? record
        : await this.#documentCompany(request, record);
    const scope = request.readBackDefinition.legalEntityScope;
    if (
      this.action.target === 'document' &&
      (!scope || scope.cardinality !== 'exactlyOne')
    )
      return refused();
    const authorization: Authorization = Object.freeze({
      decisionInput: Object.freeze({ legalEntityId: company }),
      legalEntityReadScopeIds: Object.freeze([company]),
      readBackArguments: Object.freeze({
        recordId: record,
        ...(scope
          ? {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }
          : {}),
      }),
    });
    this.#prepared.set(authorization, request);
    this.#companies.set(authorization, company);
    return authorization;
  }

  async #documentCompany(
    request: Preparation,
    record: string,
  ): Promise<string> {
    const company = await withRecordWrite(
      this.service.pool,
      request.context,
      async (client) =>
        (
          await client.query<{ company: string | null }>(
            `SELECT (${this.action.companyOf ?? 'platform.ledger_document_company'}($1,$2,$3)${this.action.companyIn ? `->>'${this.action.companyIn}'` : ''})::text AS company`,
            [
              request.view.release.releaseId,
              request.definition.operationId,
              record,
            ],
          )
        ).rows[0]?.company ?? null,
    );
    return company && UUID.test(company)
      ? company
      : refused('ledger.unavailable');
  }

  /** SMALL-CURES-1: a value the person wrote as it stands, and does not. The
   * day is told to who may read the books of this company. */
  async #priorRefused(
    error: unknown,
    request: Execution,
    company: string,
  ): Promise<never> {
    const args = object(request.input) ? request.input.arguments : undefined;
    if (
      !(error instanceof Error) ||
      !PRIOR_REFUSED.test(error.message) ||
      !object(args)
    )
      throw error;
    const access = [
      company,
      request.view.release.releaseId,
      request.view.pointer.fence,
      request.policyVersion,
    ];
    // Both ask the right to read the books themselves, and are null without it.
    const [sql, values, told]: [
      string,
      unknown[],
      (now: Record<string, unknown>) => Parameters<typeof priorSentence>[1],
    ] =
      'expectedPrior' in args
        ? [
            // A day before all books: nothing is checked through it.
            "SELECT platform.ledger_close_review($1,$2,$3,$4,'1900-01-01') AS now",
            access,
            (now) => now as unknown as StandsNow,
          ]
        : [
            // The first of all accounts from this code on; of any currency,
            // for only whether it is there is read of it.
            "SELECT platform.ledger_report_page($1,$2,$3,$4,false,NULL,NULL,NULL,'CAD',true,'ordinary',$5,1) AS now",
            [...access, JSON.stringify(['CAD', false, args.code, ''])],
            ({ kind, rows }) =>
              kind === 'page' && Array.isArray(rows)
                ? {
                    account: rows.some(
                      (row) => object(row) && row.code === args.code,
                    )
                      ? 'there'
                      : 'none',
                  }
                : null,
          ];
    const now = await withTrustedRequestTransaction(
      this.service.pool,
      request.context,
      async (client) =>
        (
          await client.query<{ now: Record<string, unknown> | null }>(
            sql,
            values,
          )
        ).rows[0]?.now ?? null,
    ).catch(() => null);
    const sentence = priorSentence(args, now && told(now));
    if (!sentence) throw error;
    // The books' own refusal stays the cause: a page that has words of its own
    // for it (the Sales tax page) still knows it by its name.
    throw Object.assign(new Error(sentence, { cause: error }), {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    });
  }

  async execute(request: Execution): Promise<SemanticOperationResultEnvelope> {
    const prepared = this.#prepared.get(request.authorization);
    const scopedCompany = this.#companies.get(request.authorization);
    this.#prepared.delete(request.authorization);
    this.#companies.delete(request.authorization);
    if (
      !prepared ||
      prepared.context !== request.context ||
      prepared.definition !== request.definition ||
      prepared.input !== request.input ||
      prepared.inputDigest !== request.inputDigest ||
      prepared.readBackDefinition !== request.readBackDefinition ||
      prepared.view !== request.view ||
      !object(request.input) ||
      !scopedCompany
    )
      return refused();
    // The record the change document is of: the company, or the document.
    const record = String(request.input.recordId);
    const company = scopedCompany;
    // The person's confirmation: the gateway grant, verified here and attested
    // for the ledger, which consumes it inside the apply.
    const grant = this.service.verifyConfirmation?.(
      request.view,
      request.definition,
      request.input,
      request.confirmationGrant ?? null,
    );
    const actor = await this.service.actorIssuer.issue(request.context);
    const answers = whoAnswers(request.context, actor);
    if (!this.service.approvalPool || !grant || !answers)
      return refused('ledger.approvalRequired');
    const { ask, human } = answers;
    // A bank step's page arguments, made into the apply's; the ledger attests
    // and consumes exactly this input, and checks every value again.
    let ledgerInput = request.input;
    if (this.action.bankStep) {
      const page = bankArgumentsFromPage(
        this.action.bankStep,
        object(request.input.arguments) ? request.input.arguments : {},
        parseBankStatementCsvText,
      );
      if ('refusal' in page) return refused(page.refusal);
      ledgerInput = {
        ...request.input,
        arguments: page.arguments as unknown as typeof ledgerInput,
      };
    }
    const files = filesReturn(this.action, request.input.arguments);
    const apply = files
      ? APPLY_TAX_RETURN
      : opensBooks(this.action, request.input.arguments)
        ? APPLY_OPENING
        : turnsBack(this.action, request.input.arguments)
          ? APPLY_TURN_BACK
          : confirmsReversal(request.definition, request.input.arguments)
            ? APPLY_REVERSAL
            : this.action.apply;
    // BOOKS-GAPS-1: as one of several steps it holds for that transaction alone.
    const attempt = recordWriterAttempt(this.service.pool, request.context);
    // A use of a standing yes is taken in the transaction that posts, or not at all.
    if (ask && !attempt) return refused('ledger.approvalRequired');
    await this.service.approvalPool.query(
      `SELECT platform.ledger_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12${attempt ? ',$13,$14' : ''}${ask ? ',$15' : ''})`,
      [
        grant,
        this.capabilityId,
        request.context.tenantId,
        request.context.environmentId,
        request.context.principalId,
        human,
        request.view.release.releaseId,
        request.view.pointer.fence,
        request.definition.operationId,
        request.idempotencyKey,
        JSON.stringify(ledgerInput),
        request.channel,
        ...(attempt ? [attempt.mode, attempt.attemptId] : []),
        ...(ask ? [ask] : []),
      ],
    );
    const trust = await new PostgresTrustService(this.service.pool)
      .executeIdempotentAcceptedMutation<{
        readonly recordId: string;
        readonly applied: AppliedFacts;
      }>(
        request.context,
        actor,
        {
          actionId: request.definition.operationId,
          idempotencyKey: request.idempotencyKey,
          inputDigest: request.inputDigest,
          releaseContentHash: request.view.release.contentHash,
          releaseId: request.view.release.releaseId,
          pointerId: request.view.pointer.pointerId,
          fence: request.view.pointer.fence,
        },
        async (client) => {
          if (!files)
            await this.action.review?.(client, request, company, this.service);
          const applied = appliedFacts(
            (
              await client
                .query<{ result: unknown }>(
                  `SELECT ${apply}($1,$2,$3,$4,$5,$6,$7,$8) AS result`,
                  [
                    grant,
                    request.view.release.releaseId,
                    request.view.pointer.fence,
                    request.definition.operationId,
                    request.idempotencyKey,
                    request.channel,
                    request.policyVersion,
                    JSON.stringify(ledgerInput),
                  ],
                )
                .catch((error: unknown) =>
                  apply === APPLY_REVERSAL
                    ? reversalPressRefused(error)
                    : bankedTwice(error),
                )
                .catch(stockCostRefused)
                .catch((error: unknown) => {
                  const asset = assetSourceRefusal(error);
                  if (asset) refused(asset);
                  throw error;
                })
            ).rows[0]?.result,
          );
          const invocationId = applied.invocationId;
          const metadata = {
            legalEntityId: {
              classification: 'INTERNAL' as const,
              value: company,
            },
            operationId: {
              classification: 'INTERNAL' as const,
              value: request.definition.operationId,
            },
          };
          return {
            mutationResult: { recordId: record, applied },
            command: {
              actionId: request.definition.operationId,
              causationId: null,
              channel: request.channel,
              correlationId: randomUUID(),
              // Minted by the ledger's apply, which verifies it at commit.
              invocationId,
              metadata,
              releaseContentHash: request.view.release.contentHash,
              releaseId: request.view.release.releaseId,
              policy: {
                decision: 'ALLOW' as const,
                evaluatorVersion: request.policyEvaluatorVersion,
                // The epoch the apply held locked; it refused unless the
                // gateway decided under the same one.
                policyVersion: applied.policyVersion,
                relevantInputs: metadata,
                schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
              },
              change: {
                changeDocumentId: randomUUID(),
                // The receipt check binds this to the grant's input.recordId.
                recordId: record,
                recordType: files
                  ? (ledgerOwnerType(request.view) ??
                    request.readBackDefinition.sourceEntityId)
                  : request.readBackDefinition.sourceEntityId,
                // A company operation: the company record's revision as the
                // apply read it under its lock, equal to the one confirmed. A
                // document post: the draft's revision after its state flip.
                revision: applied.revision,
                changes: applied.changes.map((change) => ({
                  classification: 'INTERNAL' as const,
                  fieldId: `northstar.ledger.fact.${change.fact}`,
                  oldState: factState(change.old),
                  newState: factState(change.new),
                })),
              },
              event: {
                eventId: randomUUID(),
                eventSchemaVersion: 'northstar.ledger.operation/v1',
                eventType: request.definition.operationId.replace(
                  ':operation.',
                  ':event.',
                ),
                payload: metadata,
              },
              outbox: {
                outboxId: randomUUID(),
                deduplicationKey: `${request.definition.operationId}:${request.context.principalId}:${request.idempotencyKey}`,
              },
            },
          };
        },
      )
      .catch((error: unknown) => this.#priorRefused(error, request, company));
    // A confirmed run (not a reversal) posts its lines now, one per
    // transaction; on a replay only what is still unposted.
    const change = trust.mutationResult.applied.changes[0];
    if (this.action.fixedAssetRun && change?.fact === 'fixedAssetRun') {
      if (!change.new || !UUID.test(change.new)) return refused();
      await postFixedAssetRun(
        this.service,
        request.context,
        company,
        change.new,
      );
    }
    let readBack: SemanticOperationResultEnvelope['readBack'] = null;
    try {
      const result = await this.service.queryGateway.invoke(request.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: request.readBackDefinition.queryId,
        arguments: request.authorization.readBackArguments,
      });
      readBack = result.records.find((row) => row.recordId === record) ?? null;
    } catch (error) {
      if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
    }
    return {
      kind: 'semanticOperationResult',
      schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
      operationId: request.definition.operationId,
      outcome: 'succeeded',
      readBack,
      trust: {
        changeDocumentId: trust.changeDocumentId,
        domainEventId: trust.domainEventId,
        invocationId: trust.invocationId,
        outboxId: trust.outboxId,
      },
      unsupportedReason: null,
    };
  }
}

interface AppliedFacts {
  readonly invocationId: string;
  readonly policyVersion: string;
  readonly revision: number;
  readonly changes: readonly {
    readonly fact: string;
    readonly old: string | null;
    readonly new: string | null;
  }[];
}

/** The apply's result, refused unless it has exactly the evidence shape. */
function appliedFacts(value: unknown): AppliedFacts {
  const fact = (change: unknown) =>
    object(change) &&
    typeof change.fact === 'string' &&
    /^[a-z][A-Za-z0-9]*$/u.test(change.fact) &&
    (change.old === null || typeof change.old === 'string') &&
    (change.new === null || typeof change.new === 'string');
  if (
    !object(value) ||
    typeof value.invocationId !== 'string' ||
    !UUID.test(value.invocationId) ||
    typeof value.policyVersion !== 'string' ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1 ||
    !Array.isArray(value.changes) ||
    value.changes.length === 0 ||
    !value.changes.every(fact)
  )
    throw new Error('ledger apply returned an unexpected result');
  return value as unknown as AppliedFacts;
}

/**
 * MONEY-TO-BANK-1: two deposits of one payment at the same moment both pass
 * the apply's check, and the once-only index refuses the second. That is the
 * apply's own refusal, a moment later, so it goes out under the same name.
 */
function bankedTwice(error: unknown): never {
  if (
    error instanceof Error &&
    'code' in error &&
    error.code === '23505' &&
    'constraint' in error &&
    error.constraint === 'bank_deposit_items_once'
  )
    refused('bank.receiptAlreadyDeposited');
  throw error;
}

/**
 * FREIGHT-COST-1: the ledger's named refusal in its own sentence. A changed
 * review keeps its name: the page sends the person back to review again.
 */
function stockCostRefused(error: unknown): never {
  const message = error instanceof Error ? error.message : '';
  if (/\bstockCost\.reviewChanged\b/u.test(message))
    refused('stockCost.reviewChanged');
  const words = stockCostSentence(message);
  if (words) refused(words);
  throw error;
}

const factState = (value: string | null) =>
  value === null
    ? { state: 'ABSENT' as const }
    : { state: 'VALUE' as const, value };

const ledgerFactory = (
  action: LedgerAction,
): PostgresCapabilityOperationExecutorFactory =>
  Object.freeze({
    capabilityId: action.capabilityId,
    engineGrants: action.engineGrants,
    ...(action.explicitRoleOnly ? { explicitRoleOnly: true } : {}),
    ...(action.localDemoOwnerWithheld ? { localDemoOwnerWithheld: true } : {}),
    singleUseConfirmation: true,
    verificationRefusal: {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      reason: 'ledger.invalidOperation',
    },
    create: (service: PostgresCapabilityOperationExecutorContext) =>
      new LedgerCapabilityExecutor(service, action),
  });

export const LEDGER_CAPABILITY_EXECUTOR_FACTORIES: readonly PostgresCapabilityOperationExecutorFactory[] =
  Object.freeze([
    ledgerFactory(BOOKS_START),
    ledgerFactory(ACCOUNT_PUT),
    ledgerFactory(MAP_PUT),
    ledgerFactory(CHART_SETUP),
    ledgerFactory(BOOKS_CLOSE),
    ledgerFactory(BOOKS_REOPEN),
    ledgerFactory(STOCK_SETUP),
    ledgerFactory(RECOGNITION_RUN),
    ledgerFactory(RECOGNITION_REVERSE),
    ...BANK_ACTIONS.map(ledgerFactory),
    ledgerFactory(DOCUMENT_POST),
    ledgerFactory(INTERCOMPANY_DESIGNATE),
    ledgerFactory(INTERCOMPANY_POST),
    ledgerFactory(INTERCOMPANY_REVERSE),
    ...FIXED_ASSET_ACTIONS.map(ledgerFactory),
    ...CURRENCY_ACTIONS.map(ledgerFactory),
    ...STOCK_COST_ACTIONS.map(ledgerFactory),
    ...GATHERED_COST_ACTIONS.map(ledgerFactory),
  ]);
