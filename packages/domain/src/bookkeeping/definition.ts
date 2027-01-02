import { journalInquiryAccess } from './reports.js';
import { bookkeepingDraftDeclarations } from './draft.js';
import {
  LEDGER_BOOKS_CLOSE_CAPABILITY_ID,
  LEDGER_BOOKS_REOPEN_CAPABILITY_ID,
  bookkeepingCloseIds,
} from './close.js';
import {
  LEDGER_INTERCOMPANY_DESIGNATE_CAPABILITY_ID,
  LEDGER_INTERCOMPANY_POST_CAPABILITY_ID,
  LEDGER_INTERCOMPANY_REVERSE_CAPABILITY_ID,
  bookkeepingIntercompanyIds,
} from './intercompany.js';
import {
  LEDGER_RECOGNITION_REVERSE_CAPABILITY_ID,
  LEDGER_RECOGNITION_RUN_CAPABILITY_ID,
  bookkeepingRecognitionIds,
} from './recognition.js';
import { BANK_CAPABILITY_IDS, bookkeepingBankIds } from './bank.js';
import { FIXED_ASSET_CAPABILITY_IDS } from '../../../canonical-model/src/fixed-asset-capabilities.js';
import { bookkeepingFixedAssetIds } from './fixed-assets.js';
import { LEDGER_MAP_PUT_CAPABILITY } from '../../../canonical-model/src/open-item.js';
import { CURRENCY_CAPABILITY_IDS } from '../../../canonical-model/src/currency-capabilities.js';
import { bookkeepingCurrencyIds } from './currency.js';
// It hands its table of wear to whatever lists one.
import './wear-for-tax.js';

const version = 'v6' as const;
const normalizationProfileVersion = 'northstar.normalization/v6' as const;

export const BOOKKEEPING_NAMESPACE = 'northstar.bookkeeping' as const;

/**
 * The ledger engine's registered capabilities (ADR-0093). Their local names
 * are names of the `ledger` engine itself, never first-party vocabulary, so
 * the engine's own files may name them.
 */
export const LEDGER_BOOKS_START_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_books_start' as const;
export const LEDGER_ACCOUNT_PUT_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_account_put' as const;
export const LEDGER_CHART_SETUP_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_chart_setup' as const;
/** STOCK-ACCOUNT-SETUP-1: the stock accounts and each stock action's route. */
export const LEDGER_STOCK_SETUP_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_stock_setup' as const;

const reference = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: version,
  targetId,
});

/** Where a company lives: the released legal-entity master, owned elsewhere. */
export interface BookkeepingCompanyRecord {
  readonly entityId: string;
  readonly getQueryId: string;
}

function ids(namespace: string) {
  return {
    contentCapabilityId: `${namespace}:capability.standard_surface_content`,
    moduleId: `${namespace}:module.bookkeeping_books`,
    namespace,
    operationIds: {
      accountName: `${namespace}:operation.bookkeeping_account_name`,
      accountPut: `${namespace}:operation.bookkeeping_account_put`,
      booksStart: `${namespace}:operation.bookkeeping_books_start_set`,
      chartSetup: `${namespace}:operation.bookkeeping_chart_setup`,
      stockSetup: `${namespace}:operation.bookkeeping_stock_setup`,
    },
    packageId: `${namespace}:package.bookkeeping_books`,
    permissionIds: {
      accountPut: `${namespace}:permission.bookkeeping_account_put`,
      booksStart: `${namespace}:permission.bookkeeping_books_start_set`,
      chartSetup: `${namespace}:permission.bookkeeping_chart_setup`,
      stockSetup: `${namespace}:permission.bookkeeping_stock_setup`,
    },
  } as const;
}

const ledgerCapability = (capabilityId: string) => ({
  capabilityId,
  capabilityVersion: 1,
  declaredEffects: ['recordMutation'],
  kind: 'capabilityRequirement',
  requiredProjections: [
    'storage',
    'policy',
    'query',
    'operation',
    'surface',
    'agent',
    'reporting',
    'verification',
  ],
  schemaVersion: version,
  supportStatus: 'supported',
});

const standardSurfaceCapability = (namespace: string) => ({
  capabilityId: `${namespace}:capability.standard_surface_content`,
  capabilityVersion: 1,
  declaredEffects: ['read'],
  kind: 'capabilityRequirement',
  requiredProjections: [
    'storage',
    'policy',
    'query',
    'operation',
    'surface',
    'agent',
    'reporting',
    'verification',
  ],
  schemaVersion: version,
  supportStatus: 'supported',
});

/**
 * ACCOUNTING-1 slice 1a-ii: books by hand. The confirmation-class ledger
 * operations act on a company, the released legal-entity record; the ledger
 * engine owns their storage and refusals (ADR-0093): books start, putting an
 * account and setting up a chart from a starter.
 */
export function bookkeepingModuleDefinition(
  namespace: string,
  company: BookkeepingCompanyRecord,
): Record<string, unknown> {
  const definitionIds = ids(namespace);
  const closeIds = bookkeepingCloseIds(namespace);
  const intercompanyIds = bookkeepingIntercompanyIds(namespace);
  const recognitionIds = bookkeepingRecognitionIds(namespace);
  const bankIds = bookkeepingBankIds(namespace);
  const fixedAssetIds = bookkeepingFixedAssetIds(namespace);
  const currencyIds = bookkeepingCurrencyIds(namespace);
  // DOCUMENT-POSTING slice 1: the staged manual journal and its post.
  const draft = bookkeepingDraftDeclarations(
    namespace,
    definitionIds.moduleId,
    definitionIds.contentCapabilityId,
  );
  const report = journalInquiryAccess(namespace, company.entityId);
  /** A confirmation-class operation on the company record, run by a ledger capability. */
  const ledgerOperation = (
    operationId: string,
    label: string,
    capabilityId: string,
    permissionId: string,
  ) => ({
    confirmation: 'humanRequired',
    effect: {
      capability: reference('capabilityReference', capabilityId),
      kind: 'registeredCapabilityEffect',
      schemaVersion: version,
    },
    kind: 'operationDefinition',
    label,
    module: reference('moduleReference', definitionIds.moduleId),
    operationId,
    permission: reference('permissionReference', permissionId),
    readBack: reference('queryReference', company.getQueryId),
    schemaVersion: version,
    tier: 'o1',
  });
  const ledgerPermission = (permissionId: string, label: string) => ({
    action: 'transition',
    kind: 'permissionDefinition',
    label,
    permissionId,
    resource: reference('entityReference', company.entityId),
    schemaVersion: version,
  });
  return {
    assertions: draft.assertions,
    capabilityRequirements: [
      standardSurfaceCapability(namespace),
      ...[
        LEDGER_BOOKS_START_CAPABILITY_ID,
        LEDGER_ACCOUNT_PUT_CAPABILITY_ID,
        LEDGER_MAP_PUT_CAPABILITY,
        LEDGER_CHART_SETUP_CAPABILITY_ID,
        LEDGER_STOCK_SETUP_CAPABILITY_ID,
        LEDGER_BOOKS_CLOSE_CAPABILITY_ID,
        LEDGER_BOOKS_REOPEN_CAPABILITY_ID,
        LEDGER_INTERCOMPANY_DESIGNATE_CAPABILITY_ID,
        LEDGER_INTERCOMPANY_POST_CAPABILITY_ID,
        LEDGER_INTERCOMPANY_REVERSE_CAPABILITY_ID,
        LEDGER_RECOGNITION_RUN_CAPABILITY_ID,
        LEDGER_RECOGNITION_REVERSE_CAPABILITY_ID,
        ...Object.values(BANK_CAPABILITY_IDS),
        ...Object.values(FIXED_ASSET_CAPABILITY_IDS),
        ...Object.values(CURRENCY_CAPABILITY_IDS),
        draft.capabilityId,
      ].map(ledgerCapability),
      report.capability,
    ],
    entities: draft.entities,
    fields: draft.fields,
    hashAlgorithm: 'sha256',
    impactAnalyses: [],
    kind: 'applicationPackageRevision',
    languageVersion: version,
    modules: [
      {
        composition: {
          kind: 'compositionSeam',
          schemaVersion: version,
          status: 'unsupported',
        },
        kind: 'moduleDefinition',
        label: 'Books',
        moduleId: definitionIds.moduleId,
        orderKey: 10,
        ownerPackageId: definitionIds.packageId,
        schemaVersion: version,
      },
    ],
    normalizationProfileVersion,
    operations: [
      ledgerOperation(
        definitionIds.operationIds.booksStart,
        'Set books start',
        LEDGER_BOOKS_START_CAPABILITY_ID,
        definitionIds.permissionIds.booksStart,
      ),
      ledgerOperation(
        definitionIds.operationIds.accountPut,
        'Put account',
        LEDGER_ACCOUNT_PUT_CAPABILITY_ID,
        definitionIds.permissionIds.accountPut,
      ),
      // RULE-ACCOUNT-1: under the right to put an account, no new one.
      ledgerOperation(
        definitionIds.operationIds.accountName,
        'Say which account is used',
        LEDGER_MAP_PUT_CAPABILITY,
        definitionIds.permissionIds.accountPut,
      ),
      ledgerOperation(
        definitionIds.operationIds.chartSetup,
        'Set up chart',
        LEDGER_CHART_SETUP_CAPABILITY_ID,
        definitionIds.permissionIds.chartSetup,
      ),
      // STOCK-ACCOUNT-SETUP-1: its own permission, never books_configure.
      ledgerOperation(
        definitionIds.operationIds.stockSetup,
        'Set up stock accounting',
        LEDGER_STOCK_SETUP_CAPABILITY_ID,
        definitionIds.permissionIds.stockSetup,
      ),
      // CLOSE-1: the books lock, each move under its own permission.
      ledgerOperation(
        closeIds.operationIds.close,
        'Close books through',
        LEDGER_BOOKS_CLOSE_CAPABILITY_ID,
        closeIds.permissionIds.close,
      ),
      ledgerOperation(
        closeIds.operationIds.reopen,
        'Reopen books to',
        LEDGER_BOOKS_REOPEN_CAPABILITY_ID,
        closeIds.permissionIds.reopen,
      ),
      // INTERCOMPANY-2: each under its own permission; post and reverse need
      // the ledger's intercompany_post in BOTH companies.
      ledgerOperation(
        intercompanyIds.operationIds.designate,
        'Set intercompany accounts',
        LEDGER_INTERCOMPANY_DESIGNATE_CAPABILITY_ID,
        intercompanyIds.permissionIds.designate,
      ),
      ledgerOperation(
        intercompanyIds.operationIds.post,
        'Post intercompany step',
        LEDGER_INTERCOMPANY_POST_CAPABILITY_ID,
        intercompanyIds.permissionIds.post,
      ),
      ledgerOperation(
        intercompanyIds.operationIds.reverse,
        'Reverse intercompany step',
        LEDGER_INTERCOMPANY_REVERSE_CAPABILITY_ID,
        intercompanyIds.permissionIds.reverse,
      ),
      // DEFERRED-REVENUE-1: run and reverse recognition, one permission.
      ledgerOperation(
        recognitionIds.operationIds.run,
        'Recognize revenue',
        LEDGER_RECOGNITION_RUN_CAPABILITY_ID,
        recognitionIds.permissionId,
      ),
      ledgerOperation(
        recognitionIds.operationIds.reverse,
        'Reverse last recognition',
        LEDGER_RECOGNITION_REVERSE_CAPABILITY_ID,
        recognitionIds.permissionId,
      ),
      // BANK-RECONCILIATION-1: deposits and reconciliation, three permissions.
      ...bankIds.operations.map((op) =>
        ledgerOperation(
          op.operationId,
          op.label,
          op.capabilityId,
          op.permissionId,
        ),
      ),
      // FIXED-ASSETS-WIRING-1: the fixed-asset register, three permissions.
      ...fixedAssetIds.operations.map((op) =>
        ledgerOperation(
          op.operationId,
          op.label,
          op.capabilityId,
          op.permissionId,
        ),
      ),
      // CURRENCY-1: other currencies, one permission for each act.
      ...currencyIds.operations.map((op) =>
        ledgerOperation(
          op.operationId,
          op.label,
          op.capabilityId,
          op.permissionId,
        ),
      ),
      ...draft.operations,
    ],
    package: {
      kind: 'packageDefinition',
      namespace,
      packageId: definitionIds.packageId,
      provenance: 'firstParty',
      schemaVersion: version,
      version: '1.0.0',
    },
    permissions: [
      ledgerPermission(
        definitionIds.permissionIds.booksStart,
        'Set books start',
      ),
      ledgerPermission(definitionIds.permissionIds.accountPut, 'Put account'),
      ledgerPermission(definitionIds.permissionIds.chartSetup, 'Set up chart'),
      ledgerPermission(
        definitionIds.permissionIds.stockSetup,
        'Set up stock accounting',
      ),
      ledgerPermission(closeIds.permissionIds.close, 'Close books through'),
      ledgerPermission(closeIds.permissionIds.reopen, 'Reopen books to'),
      ledgerPermission(
        intercompanyIds.permissionIds.designate,
        'Set intercompany accounts',
      ),
      ledgerPermission(
        intercompanyIds.permissionIds.post,
        'Post intercompany step',
      ),
      ledgerPermission(
        intercompanyIds.permissionIds.reverse,
        'Reverse intercompany step',
      ),
      ledgerPermission(recognitionIds.permissionId, 'Recognize revenue'),
      ...bankIds.permissions.map((p) =>
        ledgerPermission(p.permissionId, p.label),
      ),
      ...fixedAssetIds.permissions.map((p) =>
        ledgerPermission(p.permissionId, p.label),
      ),
      ...currencyIds.permissions.map((p) =>
        ledgerPermission(p.permissionId, p.label),
      ),
      ...draft.permissions,
      report.permission,
    ],
    queries: draft.queries,
    relations: draft.relations,
    schemaVersion: version,
    stateMachines: draft.stateMachines,
    storageMappings: draft.storageMappings,
    surfaces: draft.surfaces,
  };
}

export const BOOKKEEPING_IDS = Object.freeze(ids(BOOKKEEPING_NAMESPACE));
