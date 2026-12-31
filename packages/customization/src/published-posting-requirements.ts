import {
  DocumentPostingBinding,
  STOCK_PRICED_RECEIVE_BINDING_VERSION,
  STOCK_PART_RETURN_BINDING_VERSION,
  STOCK_VALUED_BINDING_VERSION,
  STOCK_SEND_BACK_BINDING_VERSION,
  STOCK_FINISH_BINDING_VERSION,
} from '../../canonical-model/src/document-posting-schema.js';
import { declaresDocumentStock } from '../../canonical-model/src/inventory-document-posting.js';
import {
  StockAccountingBinding,
  stockAccountingProblem,
} from '../../canonical-model/src/stock-accounting.js';
import routes from '../../canonical-model/src/stock-accounting-routes.json' with { type: 'json' };

/**
 * BUILDER-BOOKS-SETUP-1: the owner's account setup planner. Read-only and
 * pure. For one operation of a published operation catalog it derives the
 * ledger roles that operation's current binding posts to, then compares them
 * with verified company mapping facts read for the same release. It names
 * what is missing or incompatible; it never proposes an account, a code, a
 * chart, a default, an enrolment or a new rule.
 *
 * Where each role comes from, exactly:
 * - `stockAccounting/v1` carries `assetRole` and `counterRole` itself, checked
 *   by `stockAccountingProblem` against `stock-accounting-routes.json`.
 * - `documentStock/*` carries no ledger role. The rule that decides which
 *   accounts it needs lives in the database: `stock_enrol_company` (an active
 *   inventory asset and an active accrued liability, 0170),
 *   `stock_designate_cost_of_sales` (an active cost of sales other than both,
 *   0164) and `stock_enable_document_books` (actual-cost receive, or
 *   moving-average issue and return with cost of sales, per release, 0169).
 *   `publishedPostingRoles` mirrors exactly that rule and nothing more, so
 *   it can drift from those functions; the orchestrator's database check
 *   is the authority.
 *
 * Outcomes stay distinct: `unsupported` means this operation has no stock
 * or document posting binding that posts a journal (an operation that posts
 * through another rule, such as an open-item posting, carries no marker in
 * the catalog and is outside this planner); `unavailable` posts one whose
 * accounts this binding does not determine, and names the connection that
 * would; `setup` lists every required account with its state.
 */

/**
 * FIRST-STOCK-1: no action yet, only the two accounts every company that keeps
 * stock in its books has. No released operation has this name: an operation id
 * holds its namespace.
 */
export const STOCK_ACCOUNTS_ONLY = 'accountsOnly';

const role = <T extends string>(name: T) =>
  `northstar.ledger:role.${name}` as const;
const ASSET = role('inventory_asset');
const CLEARING = role('accrued_liability');
const COST_OF_SALES = role('cost_of_sales');

/** Normal balances as `platform.ledger_core_roles` seeds them (0071). */
const NORMAL_SIDE: Readonly<Record<string, Side>> = {
  [ASSET]: 'D',
  [CLEARING]: 'C',
  [COST_OF_SALES]: 'D',
};

export type Side = 'D' | 'C';
export type Slot = 'inventoryAsset' | 'receiptClearing' | 'costOfSales';
/** The existing owner action that maps the slot. Named, never invoked. */
export type EstablishedBy =
  'stock_enrol_company' | 'stock_designate_cost_of_sales';

const SLOT_ROLE: Readonly<Record<Slot, string>> = {
  inventoryAsset: ASSET,
  receiptClearing: CLEARING,
  costOfSales: COST_OF_SALES,
};
const SLOT_SOURCE: Readonly<Record<Slot, EstablishedBy>> = {
  inventoryAsset: 'stock_enrol_company',
  receiptClearing: 'stock_enrol_company',
  costOfSales: 'stock_designate_cost_of_sales',
};

/** The published catalog: one release's operations as projected. */
export interface PublishedOperationCatalog {
  readonly releaseId: string;
  readonly operations: readonly unknown[];
}

export interface LedgerAccountFact {
  readonly companyId: string;
  readonly accountId: string;
  readonly kindRoleId: string;
  readonly active: boolean;
}

/** Company mapping facts as verified for one release. Read elsewhere. */
export interface CompanyBooksFacts {
  readonly companyId: string;
  /** The release the facts were verified for. */
  readonly releaseId: string;
  /** `platform.stock_accounting_companies`, or null when not enrolled. */
  readonly enrolment: {
    readonly assetAccountId: string;
    readonly clearingAccountId: string;
  } | null;
  /** `platform.stock_cost_of_sales_accounts`, or null. */
  readonly costOfSalesAccountId: string | null;
  /** `platform.stock_document_routes` operations for `releaseId`. */
  readonly enabledOperationIds: readonly string[];
  /** `platform.ledger_accounts` rows the mapping names. */
  readonly accounts: readonly LedgerAccountFact[];
  /** `platform.ledger_currencies`, when read. */
  readonly currencies?: readonly string[];
}

export interface SetupAsk {
  readonly companyId: string;
  readonly operationId: string;
  /** A posting currency to check, when the owner names one. */
  readonly currency?: string;
}

export type UnsupportedReason =
  | 'notPublished'
  | 'notActive'
  | 'noStockOrDocumentBinding'
  | 'malformedBinding'
  | 'quantityOnly';

export type AccountProblem =
  | 'unknownAccount'
  | 'otherCompany'
  | 'inactive'
  | 'role'
  | 'direction'
  | 'shared';

export interface Requirement {
  readonly slot: Slot;
  readonly roleId: string;
  readonly normalSide: Side;
  /** The side of the forward posting, or null when enrolment needs it unposted. */
  readonly postingSide: Side | null;
  readonly establishedBy: EstablishedBy;
  readonly accountId: string | null;
  readonly status: 'ready' | 'missing' | 'incompatible' | 'stale';
  readonly problems: readonly AccountProblem[];
}

export type CurrencySource =
  | { readonly kind: 'recordField'; readonly fieldId: string }
  | { readonly kind: 'unavailable'; readonly nextConnection: string };

export type SetupFinding =
  | {
      readonly kind: 'staleMap';
      readonly mappedReleaseId: string;
      readonly publishedReleaseId: string;
    }
  | { readonly kind: 'wrongCompany'; readonly mappedCompanyId: string }
  | {
      readonly kind: 'routeNotEnabled';
      readonly establishedBy: 'stock_enable_document_books';
    }
  | { readonly kind: 'currencyUnknown'; readonly currency: string }
  /** A currency was asked for and the facts carry no currencies to check. */
  | { readonly kind: 'currencyUnverified'; readonly currency: string };

export type PostingSetupPlan =
  | {
      readonly kind: 'unsupported';
      readonly operationId: string;
      readonly reason: UnsupportedReason;
    }
  | {
      readonly kind: 'unavailable';
      readonly operationId: string;
      readonly reason: string;
      readonly nextConnection: string;
    }
  | {
      readonly kind: 'setup';
      readonly operationId: string;
      readonly releaseId: string;
      readonly companyId: string;
      readonly binding: string;
      readonly effect: string;
      readonly requirements: readonly Requirement[];
      readonly currency: CurrencySource;
      readonly findings: readonly SetupFinding[];
      readonly ready: boolean;
    };

interface Derived {
  readonly binding: string;
  readonly effect: string;
  readonly slots: readonly { slot: Slot; postingSide: Side | null }[];
  readonly currency: CurrencySource;
  /** Whether a per-release route designation is part of the rule. */
  readonly routed: boolean;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** The required roles of one published operation, or why there are none. */
export function publishedPostingRoles(
  catalog: PublishedOperationCatalog,
  operationId: string,
):
  Derived | Extract<PostingSetupPlan, { kind: 'unsupported' | 'unavailable' }> {
  if (operationId === STOCK_ACCOUNTS_ONLY)
    return {
      binding: STOCK_ACCOUNTS_ONLY,
      effect: 'none',
      routed: false,
      slots: [
        { slot: 'inventoryAsset', postingSide: null },
        { slot: 'receiptClearing', postingSide: null },
      ],
      currency: {
        kind: 'unavailable',
        nextConnection: 'the currency of the first stock that is counted',
      },
    };
  const found = catalog.operations.filter(
    (op) => isObject(op) && op.operationId === operationId,
  );
  if (found.length !== 1)
    return { kind: 'unsupported', operationId, reason: 'notPublished' };
  const op = found[0] as Json;
  if (op.lifecycle !== 'active')
    return { kind: 'unsupported', operationId, reason: 'notActive' };
  const hasStock = Object.hasOwn(op, 'stockBinding');
  const hasDocument = Object.hasOwn(op, 'documentPosting');
  if (!hasStock && !hasDocument)
    return {
      kind: 'unsupported',
      operationId,
      reason: 'noStockOrDocumentBinding',
    };
  if (hasStock)
    return legacyRoles(op as Parameters<typeof stockAccountingProblem>[0]);
  const parsed = DocumentPostingBinding.safeParse(op.documentPosting);
  if (!parsed.success)
    return { kind: 'unsupported', operationId, reason: 'malformedBinding' };
  const block = parsed.data;
  if (!declaresDocumentStock(op))
    return {
      kind: 'unavailable',
      operationId,
      reason: 'accountsNotInBinding',
      // A journal-shaped document names its accounts per line, as codes.
      nextConnection:
        'the account each line names, read from the record when it posts (' +
        block.engine +
        ')',
    };
  const effect = 'effect' in block ? block.effect : undefined;
  const costing = 'costing' in block ? block.costing : undefined;
  if (costing === 'quantityOnly')
    return { kind: 'unsupported', operationId, reason: 'quantityOnly' };
  if (
    block.bindingVersion === STOCK_PRICED_RECEIVE_BINDING_VERSION &&
    effect === 'receive' &&
    costing === 'actual'
  )
    return {
      binding: block.bindingVersion,
      effect,
      routed: true,
      slots: [
        { slot: 'inventoryAsset', postingSide: 'D' },
        { slot: 'receiptClearing', postingSide: 'C' },
      ],
      currency: { kind: 'recordField', fieldId: block.roles.currency! },
    };
  // MAKE-STOCK-1: finished goods credit the accounts the cost stands on, and
  // their undo is the mirror; neither touches goods received not billed.
  const finish =
    block.bindingVersion === STOCK_FINISH_BINDING_VERSION ||
    ('receiveOperation' in block &&
      catalog.operations.some(
        (one) =>
          isObject(one) &&
          one.operationId === block.receiveOperation &&
          isObject(one.documentPosting) &&
          one.documentPosting.bindingVersion === STOCK_FINISH_BINDING_VERSION,
      ));
  if (finish)
    return {
      binding: block.bindingVersion,
      effect: effect!,
      routed: true,
      slots: [
        {
          slot: 'inventoryAsset',
          postingSide: effect === 'receive' ? 'D' : 'C',
        },
        // Enrolment requires the clearing account; a finish never posts it.
        { slot: 'receiptClearing', postingSide: null },
        // The accounts it credits are the ones the record's cost stands on,
        // cost of sales or expense, so there is none to choose here.
      ],
      currency: {
        kind: 'unavailable',
        nextConnection:
          'the currency the cost of the record stands in, read from the journal when it posts',
      },
    };
  if (
    block.bindingVersion === STOCK_SEND_BACK_BINDING_VERSION &&
    (effect === 'sendBack' || effect === 'takeBack') &&
    costing === 'actual'
  )
    return {
      binding: block.bindingVersion,
      effect,
      routed: true,
      slots: [
        {
          slot: 'inventoryAsset',
          postingSide: effect === 'sendBack' ? 'C' : 'D',
        },
        {
          slot: 'receiptClearing',
          postingSide: effect === 'sendBack' ? 'D' : 'C',
        },
      ],
      currency: {
        kind: 'unavailable',
        nextConnection:
          'the frozen cost currency of the original receipt these goods go back out of',
      },
    };
  if (
    // documentStock/v2 is quantity-only by schema; only v3 values cost, and
    // v7, a return with its own lines, on the same accounts as its issue.
    (block.bindingVersion === STOCK_VALUED_BINDING_VERSION ||
      block.bindingVersion === STOCK_PART_RETURN_BINDING_VERSION) &&
    costing === 'movingAverage' &&
    (effect === 'issue' || effect === 'return')
  ) {
    const issue = effect === 'issue';
    return {
      binding: block.bindingVersion,
      effect,
      routed: true,
      slots: [
        { slot: 'inventoryAsset', postingSide: issue ? 'C' : 'D' },
        // Enrolment requires the clearing account; an issue never posts it.
        { slot: 'receiptClearing', postingSide: null },
        { slot: 'costOfSales', postingSide: issue ? 'D' : 'C' },
      ],
      currency: {
        kind: 'unavailable',
        // A return mirrors its original issue's frozen cost currency (0169).
        nextConnection: issue
          ? 'the moving-average cost currency of each item at the posting instant'
          : 'the frozen cost currency of the original issue this return mirrors',
      },
    };
  }
  return { kind: 'unsupported', operationId, reason: 'malformedBinding' };
}

function legacyRoles(
  op: Parameters<typeof stockAccountingProblem>[0],
):
  Derived | Extract<PostingSetupPlan, { kind: 'unsupported' | 'unavailable' }> {
  const operationId = op.operationId;
  const parsed = StockAccountingBinding.safeParse(op.stockBinding);
  if (!parsed.success || stockAccountingProblem(op) !== undefined)
    return { kind: 'unsupported', operationId, reason: 'malformedBinding' };
  const b = parsed.data;
  const counters: readonly string[] = routes[b.effect].counters;
  if (!counters.includes(b.counterRole))
    return { kind: 'unsupported', operationId, reason: 'malformedBinding' };
  const currency: CurrencySource = {
    kind: 'unavailable',
    nextConnection: 'the cost currency of each movement at the posting instant',
  };
  if (b.effect === 'receipt' && b.counterRole === CLEARING) {
    // SUPPLIER-CREDIT-1: goods sent back post the other way round.
    const back = operationId.endsWith(
      `:operation.${routes.receipt.sendBack.operation}`,
    );
    return {
      binding: b.bindingVersion,
      effect: b.effect,
      routed: false,
      slots: [
        { slot: 'inventoryAsset', postingSide: back ? 'C' : 'D' },
        { slot: 'receiptClearing', postingSide: back ? 'D' : 'C' },
      ],
      currency,
    };
  }
  // A transfer moves quantity between locations and records a
  // neutralTransfer outcome without a journal (0164_stock_books_ship.sql).
  if (b.effect === 'transfer')
    return { kind: 'unsupported', operationId, reason: 'quantityOnly' };
  if (b.effect === 'shipment' && b.counterRole === COST_OF_SALES)
    return {
      binding: b.bindingVersion,
      effect: b.effect,
      routed: false,
      slots: [
        { slot: 'inventoryAsset', postingSide: 'C' },
        { slot: 'receiptClearing', postingSide: null },
        { slot: 'costOfSales', postingSide: 'D' },
      ],
      currency,
    };
  return {
    kind: 'unavailable',
    operationId,
    reason: 'counterAccountNotMapped',
    nextConnection:
      'a company designation of the ' +
      b.counterRole +
      ' account for the ' +
      b.effect +
      ' route; no setup fact maps it today',
  };
}

/**
 * The plan for one company. Facts for another company or another release
 * never satisfy a role; the plan says which and stops there.
 */
export function planPostingSetup(
  catalog: PublishedOperationCatalog,
  facts: CompanyBooksFacts | null,
  ask: SetupAsk,
): PostingSetupPlan {
  const derived = publishedPostingRoles(catalog, ask.operationId);
  if ('kind' in derived) return derived;
  const findings: SetupFinding[] = [];
  const wrongCompany = facts !== null && facts.companyId !== ask.companyId;
  const stale =
    facts !== null && !wrongCompany && facts.releaseId !== catalog.releaseId;
  if (wrongCompany)
    findings.push({ kind: 'wrongCompany', mappedCompanyId: facts.companyId });
  if (stale)
    findings.push({
      kind: 'staleMap',
      mappedReleaseId: facts.releaseId,
      publishedReleaseId: catalog.releaseId,
    });
  const usable = facts !== null && !wrongCompany && !stale ? facts : null;
  const mapped = (slot: Slot): string | null => {
    const source = wrongCompany ? null : facts;
    if (!source) return null;
    if (slot === 'costOfSales') return source.costOfSalesAccountId;
    if (!source.enrolment) return null;
    return slot === 'inventoryAsset'
      ? source.enrolment.assetAccountId
      : source.enrolment.clearingAccountId;
  };
  const assigned = derived.slots.map(({ slot }) => mapped(slot));
  const requirements = derived.slots.map(({ slot, postingSide }, index) => {
    const roleId = SLOT_ROLE[slot];
    const accountId = assigned[index]!;
    const base = {
      slot,
      roleId,
      normalSide: NORMAL_SIDE[roleId]!,
      postingSide,
      establishedBy: SLOT_SOURCE[slot],
      accountId,
    };
    if (accountId === null)
      return { ...base, status: 'missing' as const, problems: [] };
    if (stale) return { ...base, status: 'stale' as const, problems: [] };
    const problems = accountProblems(
      usable!,
      ask.companyId,
      roleId,
      accountId,
      assigned.filter((other, at) => at !== index && other === accountId)
        .length > 0,
    );
    return {
      ...base,
      status: problems.length ? ('incompatible' as const) : ('ready' as const),
      problems,
    };
  });
  if (
    derived.routed &&
    usable &&
    !usable.enabledOperationIds.includes(ask.operationId)
  )
    findings.push({
      kind: 'routeNotEnabled',
      establishedBy: 'stock_enable_document_books',
    });
  if (
    ask.currency !== undefined &&
    usable?.currencies !== undefined &&
    !usable.currencies.includes(ask.currency)
  )
    findings.push({ kind: 'currencyUnknown', currency: ask.currency });
  // An explicitly asked currency with no currency fact is never assumed.
  if (ask.currency !== undefined && usable?.currencies === undefined)
    findings.push({ kind: 'currencyUnverified', currency: ask.currency });
  return {
    kind: 'setup',
    operationId: ask.operationId,
    releaseId: catalog.releaseId,
    companyId: ask.companyId,
    binding: derived.binding,
    effect: derived.effect,
    requirements,
    currency: derived.currency,
    findings,
    ready:
      usable !== null &&
      findings.length === 0 &&
      requirements.every((r) => r.status === 'ready'),
  };
}

function accountProblems(
  facts: CompanyBooksFacts,
  companyId: string,
  roleId: string,
  accountId: string,
  shared: boolean,
): AccountProblem[] {
  const problems: AccountProblem[] = [];
  const rows = facts.accounts.filter((a) => a.accountId === accountId);
  const own = rows.filter((a) => a.companyId === companyId);
  if (rows.length > 0 && own.length === 0) problems.push('otherCompany');
  else if (own.length !== 1) problems.push('unknownAccount');
  else {
    const account = own[0]!;
    if (!account.active) problems.push('inactive');
    if (account.kindRoleId !== roleId) {
      problems.push('role');
      const side = NORMAL_SIDE[account.kindRoleId];
      // Only the seeded sides above are known here; never guess another.
      if (side !== undefined && side !== NORMAL_SIDE[roleId])
        problems.push('direction');
    }
  }
  if (shared) problems.push('shared');
  return problems;
}
