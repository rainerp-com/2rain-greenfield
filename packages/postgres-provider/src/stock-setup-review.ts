import type { Pool, PoolClient } from 'pg';
import {
  publishedPostingRoles,
  STOCK_ACCOUNTS_ONLY,
} from '../../customization/src/published-posting-requirements.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  authorisedStockBooksSource,
  previewStockBooksChoices,
  type FirstStock,
  type StockBooksSource,
} from './published-stock-books-choices.js';
import type { StockBooksFactsRead } from './published-stock-books-facts.js';
import { reviewStockBooksSelection } from './published-stock-books-selection.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * STOCK-ACCOUNT-SETUP-1: the review step of "Set up stock accounting".
 *
 * The person names a stock action by its plain name and each account by its
 * code. Before anything can be confirmed, `prepareStockSetup` resolves each
 * code to one account of the slot's kind in this company, runs the existing
 * read-only stock account review (BUILDER-STOCK-SELECTION-1) on exactly
 * those accounts, and returns them as confirmed tokens: the account's id
 * with the code and name the review showed. The confirmed input binds those
 * tokens, never a code, so the apply (0193) resolves each account by id and
 * refuses it when its code or name changed after the review. Re-coding
 * accounts between the review and the confirmation cannot steer the choice.
 *
 * `reviewStockSetupChoice` is the same review over confirmed tokens; the
 * ledger executor runs it again inside the write transaction. Every account
 * named is reviewed: an account for a slot the action does not use is
 * refused, never designated unreviewed.
 *
 * Normalisation happens in one place: the task trims what was typed, this
 * module resolves it, and the database refuses any value that is not
 * already in that form. Nothing here repairs or defaults a value.
 */

export const LEDGER_STOCK_SETUP_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_stock_setup';

export type StockSetupSlot =
  'inventoryAsset' | 'receiptClearing' | 'costOfSales';

export const STOCK_SETUP_SLOTS = Object.freeze([
  {
    slot: 'inventoryAsset',
    argument: 'inventoryAccount',
    roleId: 'northstar.ledger:role.inventory_asset',
    kind: 'Inventory asset',
  },
  {
    slot: 'receiptClearing',
    argument: 'clearingAccount',
    roleId: 'northstar.ledger:role.accrued_liability',
    kind: 'Goods received not billed',
  },
  {
    slot: 'costOfSales',
    argument: 'costOfSalesAccount',
    roleId: 'northstar.ledger:role.cost_of_sales',
    kind: 'Cost of sales',
  },
] as const satisfies readonly {
  slot: StockSetupSlot;
  argument: string;
  roleId: string;
  kind: string;
}[]);

export interface ConfirmedAccount {
  readonly accountId: string;
  readonly code: string;
  readonly name: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** The token the confirmed input carries (0193 `stock_setup_confirmed`). */
export const confirmedAccountToken = (account: ConfirmedAccount): string =>
  JSON.stringify({
    accountId: account.accountId,
    code: account.code,
    name: account.name,
  });

/** A confirmed token, exactly as 0193 accepts it, or null. */
export function parseConfirmedAccount(token: unknown): ConfirmedAccount | null {
  if (typeof token !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(token);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    return null;
  const value = parsed as Record<string, unknown>;
  if (
    Object.keys(value).some(
      (key) => !['accountId', 'code', 'name'].includes(key),
    )
  )
    return null;
  const { accountId, code, name } = value;
  if (
    typeof accountId !== 'string' ||
    !UUID.test(accountId) ||
    typeof code !== 'string' ||
    typeof name !== 'string'
  )
    return null;
  return { accountId, code, name };
}

export interface StockAction {
  readonly operationId: string;
  readonly label: string;
}

const EFFECT_WORDS: Readonly<Record<string, string>> = {
  receive: 'receives stock',
  receipt: 'receives stock',
  issue: 'issues stock',
  shipment: 'ships stock',
  return: 'returns stock',
};

/**
 * The released operations that post stock to accounts, each by a plain
 * name: its command word and the document it posts, as "Post (Goods
 * receipt)". `documents` maps a document's entity id to its label. Names
 * that would repeat add what the action does ("Post (Slip, issues stock)"),
 * then, only if still repeated, a number in operation order. Every name is
 * unique and none is an identifier.
 */
export function stockActions(
  releaseId: string,
  operations: unknown,
  documents: Readonly<Record<string, string>> = {},
): readonly StockAction[] {
  if (!Array.isArray(operations)) return [];
  const found: { operationId: string; base: string; effect: string }[] = [];
  for (const op of operations as unknown[]) {
    if (!op || typeof op !== 'object') continue;
    const { operationId, label, lifecycle, documentPosting } = op as Record<
      string,
      unknown
    >;
    if (typeof operationId !== 'string' || lifecycle !== 'active') continue;
    const roles = publishedPostingRoles({ releaseId, operations }, operationId);
    if ('kind' in roles) continue;
    const entity = (documentPosting as { header?: { entity?: unknown } })
      ?.header?.entity;
    const document = typeof entity === 'string' ? documents[entity] : undefined;
    const verb =
      typeof label === 'string' && label.trim() ? label.trim() : 'Post';
    found.push({
      operationId,
      base: document ? `${verb} (${document}` : `${verb} (`,
      effect: EFFECT_WORDS[roles.effect] ?? 'posts stock',
    });
  }
  const count = (names: readonly string[], name: string) =>
    names.filter((n) => n === name).length;
  const plain = found.map((f) =>
    f.base.endsWith('(') ? f.base.slice(0, -2) : f.base + ')',
  );
  const withEffect = found.map((f, i) =>
    count(plain, plain[i]!) > 1
      ? f.base.endsWith('(')
        ? `${f.base}${f.effect})`
        : `${f.base}, ${f.effect})`
      : plain[i]!,
  );
  const ordered = [...found.keys()].sort((a, b) =>
    found[a]!.operationId < found[b]!.operationId ? -1 : 1,
  );
  const actions = found.map((f, i) => {
    const name = withEffect[i]!;
    if (count(withEffect, name) === 1)
      return { operationId: f.operationId, label: name };
    const nth = ordered.filter((j) => withEffect[j] === name).indexOf(i) + 1;
    return { operationId: f.operationId, label: `${name} ${String(nth)}` };
  });
  return actions.sort((a, b) => a.label.localeCompare(b.label));
}

/** The stock actions of one release, named through `source`. */
export async function namedStockActions(
  source: StockBooksSource,
  releaseId: string,
): Promise<readonly StockAction[]> {
  return stockActions(
    releaseId,
    await source.operations(releaseId),
    (await source.documents?.()) ?? {},
  );
}

/**
 * FIRST-STOCK-1: the choice of a company whose design has no stock action yet:
 * the accounts now, the action once there is one. What gives stock its first
 * cost is then the count of opening stock.
 */
export const ACCOUNTS_ONLY_ACTION: StockAction = Object.freeze({
  operationId: STOCK_ACCOUNTS_ONLY,
  label: 'Only the accounts, no stock action yet',
});

const STOCK_MOVED =
  'Stock has moved in this company already, so it can no longer be kept in the books. Nothing was changed. The accounts are chosen before the first count, arrival or adjustment.';
const OPENING_CLOSED =
  'Bringing opening stock into the books is not open here yet, so the accounts cannot be chosen before a stock action is live. Nothing was changed. The owner can ask whoever set this system up to open it.';

/** The choices of a company: the accounts alone only while it has none. */
export function stockSetupChoices(
  actions: readonly StockAction[],
  read: StockBooksFactsRead,
  first: FirstStock | undefined,
): readonly StockAction[] {
  return read.kind === 'facts' &&
    !read.facts.enrolment &&
    first?.moved === false &&
    first.open.includes('openingStock')
    ? [...actions, ACCOUNTS_ONLY_ACTION]
    : actions;
}

/** What cannot be undone, and what comes next, before the yes. */
export function firstStockNotice(
  accountsOnly: boolean,
  first: FirstStock | undefined,
): string {
  const closed = [
    ['openingStock', 'opening stock'],
    ['stockDifferences', 'counts with a difference, scrap and damage'],
    ['stockTransfers', 'moving stock between places by hand'],
  ]
    .filter(([kind]) => first && !first.open.includes(kind!))
    .map(([, words]) => words!);
  return [
    'This cannot be undone. From now on every movement of stock in this company is booked. Neither of the two accounts can be changed later, and keeping stock in the books cannot be switched off.',
    'Choose the stock accounts before you enter what you have: stock that moved before can never be put in the books.',
    'A stock action of your design that takes or receives pieces without a cost is refused in this company from then on, and it cannot be switched to “with cost” later: its record type has to be made again.',
    ...(first?.day
      ? [
          `Opening stock is booked on ${first.day}, the day before your books start. ${first.closed ? 'That day is closed now, so open that month again first' : 'If the month of that day is closed, open it again first'}: until then opening stock is refused. An ordinary count would work, but it books the goods as a stock difference, so as profit.`,
        ]
      : []),
    ...(accountsOnly
      ? [
          'Next, enter what lies on your shelves as a stock count of the type “Opening inventory”: it asks what each item cost. Once a record type brings goods in at a cost, come back here and enable its action with the same accounts.',
        ]
      : []),
    ...(closed.length
      ? [
          `Not open here yet: ${closed.join('; ')}. After your yes these are refused in this company until whoever set this system up opens them.`,
        ]
      : []),
  ].join(' ');
}

/** STOCK-BOOKS-CARRY-2: the actions nobody has enabled for this release yet
 * come first; each group keeps its order by name. */
export function needingSetupFirst(
  actions: readonly StockAction[],
  read: StockBooksFactsRead,
): readonly StockAction[] {
  const enabled = new Set(
    read.kind === 'facts' ? read.facts.enabledOperationIds : [],
  );
  return [
    ...actions.filter((a) => !enabled.has(a.operationId)),
    ...actions.filter((a) => enabled.has(a.operationId)),
  ];
}

export type StockSetupRefusal = {
  readonly kind: 'refused';
  readonly message: string;
};

export interface ReviewedSlot {
  readonly slot: StockSetupSlot;
  readonly kind: string;
  /** chosen: confirmed now; kept: already set; unused: not this action's. */
  readonly state: 'chosen' | 'kept' | 'unused';
  readonly account: ConfirmedAccount | null;
}

export type StockSetupReview =
  | {
      readonly kind: 'reviewed';
      readonly operationId: string;
      readonly slots: readonly ReviewedSlot[];
    }
  | StockSetupRefusal;

const refused = (message: string): StockSetupRefusal => ({
  kind: 'refused',
  message,
});

/**
 * The existing read-only review over the confirmed accounts, for one
 * company, release and stock action. Never writes.
 */
export async function reviewStockSetupChoice(
  client: PoolClient,
  source: StockBooksSource,
  ask: {
    readonly companyId: string;
    readonly releaseId: string;
    readonly operationId: string;
    readonly accounts: Partial<Record<StockSetupSlot, ConfirmedAccount>>;
  },
): Promise<StockSetupReview> {
  const choicesAsk = {
    companyId: ask.companyId,
    releaseId: ask.releaseId,
    operationId: ask.operationId,
  };
  const preview = await previewStockBooksChoices(client, choicesAsk, source);
  if (preview.kind !== 'preview')
    return refused('stockSetup.reviewRefused: ' + preview.reason);
  const chosen = (await source.chosen?.()) ?? [];
  const selections: { slot: string; accountId: string }[] = [];
  const slots: ReviewedSlot[] = [];
  for (const { slot, kind } of STOCK_SETUP_SLOTS) {
    const named = ask.accounts[slot] ?? null;
    const needed = preview.slots.find((s) => s.slot === slot);
    if (!needed) {
      if (named)
        return refused(
          `stockSetup.notNeeded: this action does not use a ${kind} account; leave it empty`,
        );
      slots.push({ slot, kind, state: 'unused', account: null });
      continue;
    }
    if (needed.state === 'choose' || needed.state === 'noEligibleAccount') {
      if (named) {
        const candidate = [
          ...needed.eligible,
          ...needed.blocked.map((b) => b.candidate),
        ].find((c) => c.accountId === named.accountId);
        if (
          candidate &&
          (candidate.accountCode !== named.code ||
            candidate.label !== named.name)
        )
          return refused(
            `stockSetup.accountChanged: the ${kind} account changed after it was reviewed; review it again`,
          );
        selections.push({ slot, accountId: named.accountId });
      }
      slots.push({ slot, kind, state: 'chosen', account: named });
      continue;
    }
    if (needed.state !== 'fixed')
      return refused(
        `stockSetup.reviewRefused: invalidAssignment ${slot} ${needed.state}`,
      );
    // Already set and permanent: only the same account may be named again.
    const kept = chosen.find((c) => c.accountId === needed.accountId);
    if (!kept) return refused('stockSetup.reviewRefused: malformed');
    if (named && named.accountId !== kept.accountId)
      return refused(
        `stockSetup.alreadyChosen: the ${kind} account is already set to ${kept.accountCode} ${kept.label}`,
      );
    if (named && (named.code !== kept.accountCode || named.name !== kept.label))
      return refused(
        `stockSetup.accountChanged: the ${kind} account changed after it was reviewed; review it again`,
      );
    slots.push({
      slot,
      kind,
      state: 'kept',
      account: {
        accountId: kept.accountId,
        code: kept.accountCode,
        name: kept.label,
      },
    });
  }
  const review = await reviewStockBooksSelection(
    client,
    { ...choicesAsk, selections },
    source,
  );
  if (review.kind !== 'selectionReview')
    return refused('stockSetup.reviewRefused: ' + review.reason);
  if (!review.selectionsValid)
    return refused(
      'stockSetup.reviewRefused: ' +
        review.problems
          .map((p) => p.kind + ' ' + ('slot' in p ? p.slot : p.slots.join('/')))
          .join(', '),
    );
  return { kind: 'reviewed', operationId: ask.operationId, slots };
}

/**
 * The review step: the plain action name and the typed codes resolved to one
 * released stock action and one account each, reviewed, and returned as the
 * values the confirmed input binds.
 */
export async function prepareStockSetup(
  client: PoolClient,
  source: StockBooksSource,
  ask: {
    readonly companyId: string;
    readonly releaseId: string;
    readonly action: string;
    readonly codes: Partial<Record<StockSetupSlot, string>>;
  },
): Promise<
  | (Extract<StockSetupReview, { kind: 'reviewed' }> & {
      readonly action: StockAction;
      /** Said before the yes that puts the stock of a company in its books. */
      readonly notice?: string;
    })
  | StockSetupRefusal
> {
  const facts = await source.facts({
    companyId: ask.companyId,
    releaseId: ask.releaseId,
    operationId: '',
  });
  const first = await source.firstStock?.();
  if (facts.kind === 'facts' && !facts.facts.enrolment && first?.moved)
    return refused(STOCK_MOVED);
  const actions = stockSetupChoices(
    await namedStockActions(source, ask.releaseId),
    facts,
    first,
  );
  const named = actions.filter(
    (a) => a.label.toLowerCase() === ask.action.toLowerCase(),
  );
  if (named.length !== 1)
    return refused(
      named.length > 1
        ? `Two stock actions are named ${ask.action}. Rename one in the design first.`
        : actions.length
          ? `Choose one of these stock actions: ${actions.map((a) => a.label).join(', ')}.`
          : facts.kind === 'facts' && !facts.facts.enrolment && first
            ? OPENING_CLOSED
            : 'This design has no stock action that posts to accounts.',
    );
  const action = named[0]!;
  const chosen = (await source.chosen?.()) ?? [];
  const roles = [...new Set(STOCK_SETUP_SLOTS.map((s) => s.roleId))];
  const raw = await source.candidates(ask.companyId, roles);
  const candidates = Array.isArray(raw)
    ? (raw as {
        accountId: string;
        roleId: string;
        accountCode: string;
        label: string;
      }[])
    : [];
  const accounts: Partial<Record<StockSetupSlot, ConfirmedAccount>> = {};
  for (const { slot, roleId, kind } of STOCK_SETUP_SLOTS) {
    const code = ask.codes[slot] ?? '';
    if (!code) continue;
    const match = [...candidates, ...chosen].find(
      (c) => c.roleId === roleId && c.accountCode === code,
    );
    if (!match)
      return refused(`No active ${kind} account has the code ${code}.`);
    accounts[slot] = {
      accountId: match.accountId,
      code: match.accountCode,
      name: match.label,
    };
  }
  const review = await reviewStockSetupChoice(client, source, {
    companyId: ask.companyId,
    releaseId: ask.releaseId,
    operationId: action.operationId,
    accounts,
  });
  return review.kind === 'reviewed'
    ? {
        ...review,
        action,
        ...(facts.kind === 'facts' &&
          !facts.facts.enrolment && {
            notice: firstStockNotice(action === ACCOUNTS_ONLY_ACTION, first),
          }),
      }
    : review;
}

/** One action input bound to an operation argument. */
interface BoundAction {
  readonly steps: readonly {
    readonly operation: { readonly targetId: string };
    readonly bindings: readonly {
      readonly path: readonly string[];
      readonly value: { readonly source: string; readonly inputId?: string };
    }[];
  }[];
}

export type TaskInputReview =
  | {
      readonly kind: 'reviewed';
      /** The values the confirmed input binds, by input id. */
      readonly inputs: Readonly<Record<string, string>>;
      /** What the review shows for each input, by input id. */
      readonly shown: Readonly<Record<string, string>>;
      /** Values kept in the typed inputs for the next review (Edit inputs). */
      readonly carried?: Readonly<Record<string, string>>;
      /** Values the per-row steps bind in place of the typed ones, by row. */
      readonly rowInputs?: Readonly<
        Record<string, Readonly<Record<string, string>>>
      >;
      /** Said on the review, before the confirmation. */
      readonly notice?: string;
      /** FREIGHT-COST-1: what the act would do, line by line. */
      readonly table?: {
        readonly summary: string;
        readonly columns: readonly string[];
        readonly rows: readonly (readonly string[])[];
      };
      /** CURRENCY-1: the amount the act books on a day, for what it is worth at home. */
      readonly books?: {
        readonly currency: string;
        readonly amount: string;
        readonly day: string;
      };
    }
  | StockSetupRefusal;

/** What else a review reads: the page's company and the rows entered. */
export interface TaskReviewContext {
  readonly company: string | null;
  readonly rows: readonly {
    readonly rowId: string;
    readonly values: Readonly<Record<string, unknown>>;
    readonly inputs: Readonly<Record<string, string>>;
  }[];
}

/**
 * MADE-COST-1: a company that switches on the action that puts what it makes
 * into stock is offered to take its own hours and overhead into the cost, as
 * the recommended way. Nothing is chosen for it; null for any other action.
 */
export function costsOffered(
  operations: unknown,
  operationId: string,
): string | null {
  const gathers = (
    Array.isArray(operations)
      ? (operations as Record<string, unknown>[]).find(
          (one) => one.operationId === operationId,
        )
      : undefined
  )?.documentPosting as
    { gathers?: { lines?: readonly unknown[] } } | undefined;
  if (!gathers?.gathers) return null;
  return gathers.gathers.lines?.length
    ? 'What is made here takes its parts and bills into its cost. Recommended: also the hours your own people work on it and your overhead, waiting on an account of their own until it is finished. Press “How cost is gathered” on one of those records and choose the accounts; none is chosen for you, and until then those costs stay out.'
    : 'What is made here takes its parts and bills into its cost, and nothing else. Recommended, if your own people make it: let whoever changes the design turn on “What goes into the cost” for that record type; then hours and overhead can be in it too.';
}

const shownAccount = (slot: ReviewedSlot) =>
  slot.account
    ? `${slot.account.code} · ${slot.account.name} · ${slot.kind}${slot.state === 'kept' ? ' (already set)' : ''}`
    : slot.state === 'unused'
      ? 'Not used by this action'
      : 'Not chosen';

/**
 * The task review gateway for the stock setup action: suggestions for the
 * action input (the release's stock actions by plain name, those nobody
 * enabled yet first) and the review
 * step. Any other action is not this gateway's (null). Runs in a trusted
 * transaction as the signed-in person, through the authorised read of 0193.
 */
export function stockSetupTaskInputReview(pool: Pool) {
  const stockStep = (view: RequestRuntimeView, action: BoundAction) => {
    const step = action.steps.length === 1 ? action.steps[0] : undefined;
    if (!step) return null;
    const payload = view.projections.operation.payload as {
      operations?: unknown;
    } | null;
    const operations = Array.isArray(payload?.operations)
      ? (payload.operations as Record<string, unknown>[])
      : [];
    const operation = operations.find(
      (op) => op.operationId === step.operation.targetId,
    );
    const effect = operation?.effect as
      { capability?: { targetId?: unknown } } | undefined;
    if (effect?.capability?.targetId !== LEDGER_STOCK_SETUP_CAPABILITY_ID)
      return null;
    const inputOf = new Map<string, string>();
    for (const binding of step.bindings)
      if (
        binding.path.length === 2 &&
        binding.path[0] === 'arguments' &&
        binding.value.source === 'input' &&
        binding.value.inputId
      )
        inputOf.set(binding.path[1]!, binding.value.inputId);
    return inputOf;
  };
  const inTransaction = <T>(
    view: RequestRuntimeView,
    company: string,
    run: (client: PoolClient, source: StockBooksSource) => Promise<T>,
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        run(
          client,
          authorisedStockBooksSource(
            client,
            view.pointer.fence,
            company.toLowerCase(),
            view.release.releaseId.toLowerCase(),
          ),
        ),
    );
  return {
    async suggestions(
      view: RequestRuntimeView,
      action: BoundAction,
      company: string,
    ): Promise<Readonly<Record<string, readonly string[]>> | null> {
      const inputOf = stockStep(view, action);
      const input = inputOf?.get('operationId');
      if (!input) return null;
      const releaseId = view.release.releaseId.toLowerCase();
      const actions = await inTransaction(view, company, async (_, source) => {
        const facts = await source.facts({
          companyId: company.toLowerCase(),
          releaseId,
          operationId: '',
        });
        return stockSetupChoices(
          needingSetupFirst(await namedStockActions(source, releaseId), facts),
          facts,
          await source.firstStock?.(),
        );
      }).catch(() => []);
      return { [input]: actions.map((a) => a.label) };
    },
    async review(
      view: RequestRuntimeView,
      action: BoundAction,
      company: string,
      inputs: Readonly<Record<string, string>>,
    ): Promise<TaskInputReview | null> {
      const inputOf = stockStep(view, action);
      if (!inputOf) return null;
      const operationInput = inputOf.get('operationId');
      if (!operationInput)
        return refused('stockSetup.reviewRefused: malformed');
      const codes: Partial<Record<StockSetupSlot, string>> = {};
      for (const { slot, argument } of STOCK_SETUP_SLOTS) {
        const input = inputOf.get(argument);
        if (input) codes[slot] = inputs[input] ?? '';
      }
      const prepared = await inTransaction(view, company, (client, source) =>
        prepareStockSetup(client, source, {
          companyId: company.toLowerCase(),
          releaseId: view.release.releaseId.toLowerCase(),
          action: inputs[operationInput] ?? '',
          codes,
        }),
      ).catch(() =>
        refused(
          'The stock accounts could not be reviewed. You may not hold the stock setup permission for this company.',
        ),
      );
      if (prepared.kind === 'refused') return prepared;
      const bound: Record<string, string> = {
        [operationInput]: prepared.action.operationId,
      };
      const shown: Record<string, string> = {
        [operationInput]: prepared.action.label,
      };
      for (const slot of prepared.slots) {
        const { argument } = STOCK_SETUP_SLOTS.find(
          (s) => s.slot === slot.slot,
        )!;
        const input = inputOf.get(argument);
        if (!input) continue;
        bound[input] =
          slot.account && slot.state !== 'unused'
            ? confirmedAccountToken(slot.account)
            : '';
        shown[input] = shownAccount(slot);
      }
      const notice = [
        prepared.notice,
        costsOffered(
          (
            view.projections.operation.payload as {
              operations?: unknown;
            } | null
          )?.operations,
          prepared.action.operationId,
        ),
      ]
        .filter(Boolean)
        .join(' ');
      return {
        kind: 'reviewed',
        inputs: bound,
        shown,
        ...(notice && { notice }),
      };
    },
  };
}
