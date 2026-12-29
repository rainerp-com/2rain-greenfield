import type { PoolClient } from 'pg';
import { z } from 'zod';
import {
  planPostingSetup,
  type AccountProblem,
  type EstablishedBy,
  type SetupFinding,
  type Slot,
} from '../../customization/src/published-posting-requirements.js';
import {
  interpretStockBooksFacts,
  readPublishedStockBooksFacts,
  type StockBooksFactsRead,
} from './published-stock-books-facts.js';

/**
 * BUILDER-BOOKS-CHOICES-1: which of a company's existing accounts an owner
 * could select for each account a verified, published stock operation
 * needs. Internal, read-only, unmounted. It previews; it never chooses,
 * defaults, enrols, designates or changes an account.
 *
 * The required slots and roles come only from the planner reading the
 * verified release's own operation catalog
 * (`ledger_release_projection(release, operation-catalog)`), and the current
 * mapping only from `readPublishedStockBooksFacts`. A slot the mapping
 * already fills stays fixed and offers nothing: enrolment and the cost of
 * sales designation are immutable rows. For a missing slot, a candidate is
 * an active account of this company whose stored kind role is exactly the
 * slot's role. A candidate the existing setup function would refuse is
 * listed as blocked with the refusal, never as eligible:
 * - `stock_enrol_company` (0170) refuses an asset or clearing account that
 *   is already an origin account (its insert would conflict), that has an
 *   unbalanced currency, or that carries a line outside a durable open-item
 *   issue/void pair;
 * - `stock_designate_cost_of_sales` (0164) refuses the enrolled asset or
 *   clearing account, and needs the company enrolled first;
 * - one account never serves two required slots.
 * Company-level preconditions of enrolment (books start, the period lock
 * row, no stock movements yet, a released stock-accounting route) are not
 * account facts and are reported as `notChecked`, never as satisfied.
 *
 * The caller owns the transaction, trusted scope, authorization and the
 * verified release. Use REPEATABLE READ for one snapshot across the reads.
 */

export interface StockBooksChoicesAsk {
  readonly companyId: string;
  readonly releaseId: string;
  readonly operationId: string;
  readonly currency?: string;
}

export type CandidateBlock =
  | 'originAccount'
  | 'unbalanced'
  | 'liveEntry'
  | 'enrolledAccount'
  | 'assignedElsewhere';

export interface AccountCandidate {
  readonly accountId: string;
  readonly companyId: string;
  readonly roleId: string;
  readonly accountCode: string;
  readonly label: string;
}

export interface SlotChoice {
  readonly slot: Slot;
  readonly roleId: string;
  readonly establishedBy: EstablishedBy;
  readonly state:
    'fixed' | 'fixedIncompatible' | 'choose' | 'noEligibleAccount' | 'stale';
  /** The mapped account, when the mapping fills the slot. */
  readonly accountId: string | null;
  readonly problems: readonly AccountProblem[];
  /** The setup step that must come first, when there is one. */
  readonly waitsFor: 'stock_enrol_company' | null;
  readonly eligible: readonly AccountCandidate[];
  readonly blocked: readonly {
    readonly candidate: AccountCandidate;
    readonly reasons: readonly CandidateBlock[];
  }[];
  readonly notChecked: readonly string[];
}

export type StockBooksChoices =
  | {
      readonly kind: 'unsupported';
      readonly operationId: string;
      readonly reason: string;
    }
  | {
      readonly kind: 'unavailable';
      readonly reason: string;
      readonly restriction?: string;
      readonly nextConnection: string;
    }
  | {
      readonly kind: 'preview';
      readonly operationId: string;
      readonly releaseId: string;
      readonly companyId: string;
      readonly findings: readonly SetupFinding[];
      readonly slots: readonly SlotChoice[];
    };

const ENROLMENT_NOT_CHECKED = Object.freeze([
  'booksStart',
  'periodLock',
  'noStockMovements',
  'releasedStockAccountingRoute',
]);

export const STOCK_BOOKS_CATALOG_SQL = `
SELECT north_star_internal.ledger_release_projection($1::uuid,
  'northstar.compiler:projection-family.operation-catalog')->'operations' AS operations`;

/** Active accounts of this company with exactly the asked roles. */
export const STOCK_BOOKS_CANDIDATES_SQL = `
WITH scope AS MATERIALIZED (
  SELECT north_star_internal.trusted_tenant_id() AS t,
         north_star_internal.trusted_environment_id() AS e
)
SELECT a.account_id AS "accountId", a.company_id AS "companyId", a.kind_role_id AS "roleId",
  a.account_code AS "accountCode", a.label,
  EXISTS (SELECT FROM platform.ledger_origin_accounts o
    WHERE (o.tenant_id,o.environment_id,o.company_id,o.account_id)=(a.tenant_id,a.environment_id,a.company_id,a.account_id)) AS origin,
  EXISTS (SELECT FROM platform.ledger_balances b
    WHERE (b.tenant_id,b.environment_id,b.company_id,b.account_id)=(a.tenant_id,a.environment_id,a.company_id,a.account_id)
    GROUP BY b.currency_code HAVING sum(b.debit_total)<>sum(b.credit_total)) AS unbalanced,
  EXISTS (SELECT FROM platform.ledger_lines l
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.account_id)=(a.tenant_id,a.environment_id,a.company_id,a.account_id)
      AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions i JOIN platform.open_item_post_dispositions v
        USING(tenant_id,environment_id,company_id,entity_id,record_id,currency_code)
        WHERE (i.tenant_id,i.environment_id,i.company_id)=(a.tenant_id,a.environment_id,a.company_id)
          AND i.reason_code='openItem.issue' AND v.reason_code='openItem.void'
          AND i.entry_id IS NOT NULL AND v.entry_id IS NOT NULL AND l.entry_id IN (i.entry_id,v.entry_id))) AS live
  FROM platform.ledger_accounts a, scope
 WHERE (a.tenant_id,a.environment_id,a.company_id)=(scope.t,scope.e,$1::uuid)
   AND a.active AND a.kind_role_id=ANY($2::text[])
 ORDER BY a.kind_role_id, a.account_id`;

const candidateRow = z.strictObject({
  accountId: z.uuid(),
  companyId: z.uuid(),
  roleId: z.string().min(1),
  accountCode: z.string(),
  label: z.string(),
  origin: z.boolean(),
  unbalanced: z.boolean(),
  live: z.boolean(),
});

const NEXT =
  'an authorized trusted books-setup read for this company and release; the caller supplies the transaction, scope and authorization';

const refused = (error: unknown): StockBooksChoices => {
  if ((error as { code?: unknown }).code !== '42501') throw error;
  return {
    kind: 'unavailable',
    reason: 'restricted',
    restriction: String((error as { message?: unknown }).message ?? ''),
    nextConnection: NEXT,
  };
};

/**
 * Where the preview reads its three inputs. The default reads the tables
 * directly under the caller's role (an owner connection). STOCK-ACCOUNT-
 * SETUP-1's `authorisedStockBooksSource` reads the same columns through
 * `platform.ledger_stock_setup_read` (0193), which refuses anyone without
 * the stock setup permission on the verified release.
 */
export interface StockBooksSource {
  facts(ask: StockBooksChoicesAsk): Promise<StockBooksFactsRead>;
  operations(releaseId: string): Promise<unknown>;
  candidates(companyId: string, roles: readonly string[]): Promise<unknown>;
  /** The accounts already chosen for the company, with code and name. */
  chosen?(): Promise<readonly ChosenAccount[]>;
  /** The label of each document a released operation posts, by entity. */
  documents?(): Promise<Readonly<Record<string, string>>>;
  /** FIRST-STOCK-1: whether stock moved, and what may be posted by hand here. */
  firstStock?(): Promise<FirstStock>;
}

export interface FirstStock {
  readonly moved: boolean;
  readonly open: readonly string[];
  /** The day opening stock is booked on; null: the books have no start yet. */
  readonly day: string | null;
  readonly closed: boolean;
}
const firstStockRow = z.strictObject({
  moved: z.boolean(),
  open: z.array(z.string()),
  day: z.string().nullable(),
  closed: z.boolean(),
});

export interface ChosenAccount {
  readonly accountId: string;
  readonly roleId: string;
  readonly accountCode: string;
  readonly label: string;
}

const chosenRow = z.strictObject({
  accountId: z.uuid(),
  roleId: z.string().min(1),
  accountCode: z.string(),
  label: z.string(),
});

const directSource = (client: PoolClient): StockBooksSource => ({
  facts: (ask) => readPublishedStockBooksFacts(client, ask),
  operations: async (releaseId) =>
    (await client.query(STOCK_BOOKS_CATALOG_SQL, [releaseId])).rows[0]
      ?.operations,
  candidates: async (companyId, roles) =>
    (await client.query(STOCK_BOOKS_CANDIDATES_SQL, [companyId, [...roles]]))
      .rows,
});

/**
 * The authorised source for one company and one verified release, inside
 * the caller's trusted transaction under the runtime role. One read answers
 * every question; any other company or release reads nothing.
 */
export function authorisedStockBooksSource(
  client: PoolClient,
  fence: number,
  companyId: string,
  releaseId: string,
): StockBooksSource {
  let row: Promise<Record<string, unknown> | undefined> | undefined;
  const read = () =>
    (row ??= client
      .query<{ read: Record<string, unknown> | null }>(
        'SELECT platform.ledger_stock_setup_read($1,$2,$3) AS read',
        [releaseId, fence, companyId],
      )
      .then((result) => result.rows[0]?.read ?? undefined));
  const ours = (company: string, release = releaseId) =>
    company.toLowerCase() === companyId && release.toLowerCase() === releaseId;
  return {
    facts: async (ask) => {
      if (!ours(ask.companyId, ask.releaseId))
        return interpretStockBooksFacts([], ask.companyId, ask.releaseId);
      const found = await read();
      if (!found) return interpretStockBooksFacts([], companyId, releaseId);
      const {
        operations,
        candidates,
        chosen,
        documents,
        first_stock: firstStock,
        ...facts
      } = found;
      void firstStock;
      void operations;
      void candidates;
      void chosen;
      void documents;
      return interpretStockBooksFacts([facts], companyId, releaseId);
    },
    operations: async (release) =>
      release.toLowerCase() === releaseId
        ? (await read())?.operations
        : undefined,
    candidates: async (company, roles) => {
      if (!ours(company)) return undefined;
      const all = (await read())?.candidates;
      return Array.isArray(all)
        ? all.filter(
            (c) =>
              !!c &&
              typeof c === 'object' &&
              roles.includes(String((c as { roleId?: unknown }).roleId)),
          )
        : all;
    },
    chosen: async () => {
      const parsed = z.array(chosenRow).safeParse((await read())?.chosen);
      return parsed.success ? parsed.data : [];
    },
    documents: async () => {
      const parsed = z
        .record(z.string(), z.string())
        .safeParse((await read())?.documents);
      return parsed.success ? parsed.data : {};
    },
    firstStock: async () => firstStockRow.parse((await read())?.first_stock),
  };
}

/** The preview for one company and one verified release. Never writes. */
export async function previewStockBooksChoices(
  client: PoolClient,
  ask: StockBooksChoicesAsk,
  source: StockBooksSource = directSource(client),
): Promise<StockBooksChoices> {
  const facts = await source.facts(ask);
  if (facts.kind === 'unavailable') return facts;
  const { companyId, releaseId } = facts.facts;
  let operations: unknown;
  try {
    operations = await source.operations(releaseId);
  } catch (error) {
    return refused(error);
  }
  if (!Array.isArray(operations))
    return {
      kind: 'unavailable',
      reason: 'catalogUnavailable',
      nextConnection:
        'the verified release must have a stored operation catalog projection',
    };
  const plan = planPostingSetup({ releaseId, operations }, facts.facts, {
    companyId,
    operationId: ask.operationId,
    ...(ask.currency === undefined ? {} : { currency: ask.currency }),
  });
  if (plan.kind === 'unsupported')
    return {
      kind: 'unsupported',
      operationId: plan.operationId,
      reason: plan.reason,
    };
  if (plan.kind === 'unavailable')
    return {
      kind: 'unavailable',
      reason: plan.reason,
      nextConnection: plan.nextConnection,
    };
  const missing = plan.requirements.filter((r) => r.status === 'missing');
  let rows: z.infer<typeof candidateRow>[] = [];
  if (missing.length > 0) {
    let raw: unknown;
    try {
      raw = await source.candidates(companyId, [
        ...new Set(missing.map((r) => r.roleId)),
      ]);
    } catch (error) {
      return refused(error);
    }
    const parsed = z.array(candidateRow).safeParse(raw);
    if (
      !parsed.success ||
      parsed.data.some(
        (c) =>
          c.companyId !== companyId ||
          !missing.some((r) => r.roleId === c.roleId),
      )
    )
      return { kind: 'unavailable', reason: 'malformed', nextConnection: NEXT };
    rows = parsed.data;
  }
  const assigned = new Set(
    plan.requirements
      .map((r) => r.accountId)
      .filter((id): id is string => id !== null),
  );
  const enrolment = facts.facts.enrolment;
  const enrolled = new Set(
    enrolment ? [enrolment.assetAccountId, enrolment.clearingAccountId] : [],
  );
  const slots = plan.requirements.map((r): SlotChoice => {
    const enrolSlot = r.establishedBy === 'stock_enrol_company';
    const base = {
      slot: r.slot,
      roleId: r.roleId,
      establishedBy: r.establishedBy,
      accountId: r.accountId,
      problems: r.problems,
      waitsFor:
        !enrolSlot && enrolment === null
          ? ('stock_enrol_company' as const)
          : null,
    };
    if (r.status !== 'missing')
      return {
        ...base,
        state:
          r.status === 'ready'
            ? 'fixed'
            : r.status === 'stale'
              ? 'stale'
              : 'fixedIncompatible',
        eligible: [],
        blocked: [],
        notChecked: [],
      };
    const eligible: AccountCandidate[] = [];
    const blocked: SlotChoice['blocked'][number][] = [];
    for (const row of rows.filter((c) => c.roleId === r.roleId)) {
      const { origin, unbalanced, live, ...candidate } = row;
      const reasons: CandidateBlock[] = [];
      if (assigned.has(row.accountId)) reasons.push('assignedElsewhere');
      if (enrolSlot) {
        if (origin) reasons.push('originAccount');
        if (unbalanced) reasons.push('unbalanced');
        if (live) reasons.push('liveEntry');
      } else if (enrolled.has(row.accountId)) reasons.push('enrolledAccount');
      if (reasons.length) blocked.push({ candidate, reasons });
      else eligible.push(candidate);
    }
    return {
      ...base,
      state: eligible.length ? 'choose' : 'noEligibleAccount',
      eligible,
      blocked,
      notChecked: enrolSlot ? ENROLMENT_NOT_CHECKED : [],
    };
  });
  return {
    kind: 'preview',
    operationId: ask.operationId,
    releaseId,
    companyId,
    findings: plan.findings,
    slots,
  };
}
