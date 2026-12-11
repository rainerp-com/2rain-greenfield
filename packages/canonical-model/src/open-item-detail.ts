import { inspectPredicateForExecution } from './predicate-kernel.js';
import { compareCodeUnits } from './diagnostics.js';
import { canonicalize } from './canonicalize.js';
import {
  evaluateGroupedFacts,
  type GroupedMeasure,
  type GroupedRow,
} from './grouped-aggregate.js';
import {
  ageBand,
  ageDays,
  DEFAULT_AGE_BANDS,
  renderDecimal,
  REPORT_MINOR_UNITS,
} from './grouped-aggregate-v2.js';
import type { OpenItemDeclaration } from './open-item-schema.js';
import {
  CanonicalIdSchema,
  type V6NormalizedApplicationPackage,
} from './schemas.js';

export interface OpenItemPopulation {
  direction: OpenItemDeclaration['direction'];
  counterpartyEntityId: string;
  titleFieldId: string;
  partyQueryId: string;
  sourceQueryIds: readonly string[];
}

/** Derive each operand, including optional dates, from the release. The list
 * supplies disclosure authority. The independent item inventory supplies
 * population coverage, including sources the selected lists would miss. */
export function bindOpenItemDetail(
  def: V6NormalizedApplicationPackage,
  population: OpenItemPopulation,
) {
  const list = (id: string) => {
    const q = def.queries.find((q) => q.queryId === id);
    if (
      !q ||
      q.tier !== 'q0' ||
      q.lifecycle !== 'active' ||
      q.queryType !== 'list' ||
      q.readModel ||
      inspectPredicateForExecution(q.filter).outcome !== 'accepted' ||
      q.parameters?.some(
        (p) => p.parameterId !== q.legalEntityScope?.operand.parameterId,
      ) ||
      (q.legalEntityScope && q.legalEntityScope.cardinality !== 'exactlyOne')
    )
      throw new Error('An unfiltered governed collection is required.');
    return q;
  };
  const party = list(population.partyQueryId);
  const title = def.fields.find((f) => f.fieldId === population.titleFieldId);
  if (
    party.sourceEntity.targetId !== population.counterpartyEntityId ||
    !title ||
    title.entity.targetId !== population.counterpartyEntityId ||
    title.fieldType.kind !== 'textFieldType' ||
    title.presence !== 'required' ||
    title.lifecycle !== 'active' ||
    !['public', 'internal'].includes(title.classification) ||
    !title.reportable ||
    !party.selections.some((s) => s.field.targetId === title.fieldId)
  )
    throw new Error('Counterparty title unavailable.');
  const inventory = (def.openItems ?? []).filter(
    (item) =>
      item.direction === population.direction &&
      def.relations.some(
        (r) =>
          r.lifecycle === 'active' &&
          r.relationId === item.counterpartyRelationId &&
          r.targetEntity.targetId === population.counterpartyEntityId,
      ),
  );
  const lists = population.sourceQueryIds.map(list);
  const selected = new Set<string>(lists.map((q) => q.sourceEntity.targetId));
  if (
    !inventory.length ||
    selected.size !== lists.length ||
    inventory.some((item) => !selected.has(item.entityId))
  )
    throw new Error('Open-item population coverage unavailable.');
  const sources = lists.map((q) => {
    const item = inventory.find(
      (candidate) => candidate.entityId === q.sourceEntity.targetId,
    );
    if (!item)
      throw new Error('Open-item source does not belong to this population.');
    if (
      !def.relations.some(
        (r) =>
          r.relationId === item.counterpartyRelationId &&
          r.joinEligibility === 'query',
      )
    )
      throw new Error('Counterparty query join unavailable.');
    const machine = def.stateMachines.find(
      (m) => m.machineId === item.states.machineId,
    )!;
    const fieldIds = [
      item.numberFieldId,
      item.currencyFieldId,
      item.totalFieldId,
      item.appliedFieldId,
      item.balanceFieldId,
      ...[item.documentDateFieldId, item.dueDateFieldId].filter(
        (v): v is string => !!v,
      ),
    ];
    if (
      !q.legalEntityScope ||
      !q.selections.some(
        (s) => s.field.targetId === machine.stateField.fieldId,
      ) ||
      !fieldIds.every(
        (id) =>
          q.selections.some((s) => s.field.targetId === id) &&
          def.fields.some(
            (f) =>
              f.fieldId === id &&
              f.entity.targetId === item.entityId &&
              f.lifecycle === 'active' &&
              f.reportable &&
              ['public', 'internal'].includes(f.classification),
          ),
      )
    )
      throw new Error('Open-item source operands unavailable.');
    const ft = def.fields.find(
      (f) => f.fieldId === item.balanceFieldId,
    )!.fieldType;
    if (ft.kind !== 'exactDecimalFieldType')
      throw new Error('Open-item balance requires an exact decimal.');
    return {
      item,
      queryId: q.queryId,
      fieldIds: [
        ...fieldIds,
        machine.stateField.fieldId,
        item.counterpartyRelationId,
      ],
      stateFieldId: machine.stateField.fieldId,
      scale: ft.scale,
      label: def.entities.find((e) => e.entityId === item.entityId)!.label,
    };
  });
  return { population, sources };
}
export type OpenItemDetailBinding = ReturnType<typeof bindOpenItemDetail>;

export interface OpenItemDetailRow {
  partyId: string;
  partyTitle: string;
  entityId: string;
  recordId: string;
  revision: string;
  number: string;
  label: string;
  side: 'debit' | 'credit';
  scale: number;
  currency: string | null;
  documentDate: string | null;
  dueDate: string | null;
  total: string;
  applied: string;
  residual: string;
}

function units(amount: string, scale: number) {
  if (!/^\d+(?:\.\d+)?$/u.test(amount))
    throw new RangeError('Invalid open-item amount');
  const [integer, fraction = ''] = amount.split('.');
  if (fraction.length > scale) throw new RangeError('Invalid open-item scale');
  return BigInt(integer + fraction.padEnd(scale, '0'));
}

function reportCurrency(code: string | null) {
  return code && Object.hasOwn(REPORT_MINOR_UNITS, code) ? code : null;
}

/** Compute each currency at the widest source scale, and keep the exact rows
 * explaining the totals. Allocation reduces both open ends by the same amount. */
export function summarizeOpenItems(
  rows: readonly OpenItemDetailRow[],
  businessDate: string,
) {
  const partitions = new Map<string, OpenItemDetailRow[]>();
  for (const row of rows) {
    const currency = reportCurrency(row.currency);
    const key = JSON.stringify([row.partyId, currency]);
    const group = partitions.get(key) ?? [];
    group.push(row);
    partitions.set(key, group);
  }
  return [...partitions.values()]
    .map((lines) => {
      const mixed = lines.some((row) => row.currency !== lines[0]!.currency);
      const scale = Math.max(...lines.map((row) => row.scale));
      let debit = 0n,
        credit = 0n,
        overdue = 0n;
      const bands = new Map<string | null, bigint>([
        ...DEFAULT_AGE_BANDS.map((b) => [b.bandId, 0n] as const),
        [null, 0n],
      ]);
      const ordered = lines.sort(
        (a, b) =>
          (a.dueDate === null ? 1 : 0) - (b.dueDate === null ? 1 : 0) ||
          compareCodeUnits(a.dueDate ?? '', b.dueDate ?? '') ||
          compareCodeUnits(a.entityId, b.entityId) ||
          compareCodeUnits(a.recordId, b.recordId),
      );
      const details = ordered.map((row) => {
        const operandScale = mixed ? row.scale : scale;
        const residual = units(row.residual, operandScale);
        if (
          residual <= 0n ||
          units(row.total, operandScale) - units(row.applied, operandScale) !==
            residual
        )
          throw new RangeError('Inconsistent open-item residual');
        const age =
          row.dueDate === null ? null : ageDays(businessDate, row.dueDate);
        const band = age === null ? null : ageBand(DEFAULT_AGE_BANDS, age)!;
        if (!mixed && row.side === 'credit') credit += residual;
        else if (!mixed) {
          debit += residual;
          if (age !== null && age > 0) overdue += residual;
          bands.set(band, bands.get(band)! + residual);
        }
        return { ...row, age, band: row.side === 'debit' ? band : null };
      });
      const amount = (v: bigint) => (mixed ? null : renderDecimal(v, scale));
      const first = lines[0]!;
      return {
        partyId: first.partyId,
        partyTitle: first.partyTitle,
        currency: reportCurrency(first.currency),
        debit: amount(debit),
        credit: amount(credit),
        net: amount(debit - credit),
        overdue: amount(overdue),
        bands: [...bands].map(([bandId, value]) => ({
          bandId,
          value: amount(value),
        })),
        details,
      };
    })
    .sort(
      (a, b) =>
        compareCodeUnits(a.partyTitle, b.partyTitle) ||
        compareCodeUnits(a.partyId, b.partyId) ||
        compareCodeUnits(a.currency ?? '~', b.currency ?? '~'),
    );
}

/** ACCT-AP-AGING-1: the words of one balances block, by direction. Amounts
 * are relative to the counterparty either way (a charge is debit), so only
 * the words change: what a customer owes us, or what we owe a supplier. */
export function openItemAccountWords(
  direction: OpenItemDeclaration['direction'],
) {
  return direction === 'payable'
    ? {
        party: 'Supplier',
        parties: 'suppliers',
        debit: 'Open bills',
        credit: 'Unapplied payments and credits',
        net: 'Net we owe',
        overdue: 'Overdue bills',
        creditOnAccount: 'prepaid to supplier',
        nothing: 'Nothing owed to this supplier.',
        charges: 'Age of open bills',
        payments: 'Payments made',
        paid: 'Paid',
      }
    : {
        party: 'Customer',
        parties: 'customers',
        debit: 'Open charges',
        credit: 'Unapplied credit',
        net: 'Net owed',
        overdue: 'Overdue charges',
        creditOnAccount: 'credit on account',
        nothing: 'Nothing owed.',
        charges: 'Age of open charges',
        payments: 'Payments received',
        paid: 'Received',
      };
}

/** REPORTS receives the same partitioned amounts, detail coverage and civil horizon
 * as the clerk's List, including exact band totals per currency. */
export function accountAgingReport(
  result: {
    accounts: ReturnType<typeof summarizeOpenItems>;
    horizon: OpenItemAccountHorizon;
  },
  direction: OpenItemDeclaration['direction'] = 'receivable',
) {
  const words = openItemAccountWords(direction);
  const fields = [
    ['debit', words.debit],
    ['credit', words.credit],
    ['net', words.net],
    ['overdue', words.overdue],
    ...DEFAULT_AGE_BANDS.map((b) => [b.bandId, b.label]),
    ['undated', 'No due date'],
  ] as const;
  const currencyField = CanonicalIdSchema.parse(
    'northstar.runtime:field.open_item_currency',
  );
  type Account = (typeof result.accounts)[number];
  const partitions = new Map<string | null, Account[]>();
  for (const account of result.accounts) {
    const partition = partitions.get(account.currency) ?? [];
    partition.push(account);
    partitions.set(account.currency, partition);
  }
  const groups: GroupedRow[] = [];
  const totals: GroupedRow[] = [];
  for (const [currency, accounts] of partitions) {
    const scale = accounts.reduce(
      (max, a) => a.details.reduce((n, row) => Math.max(n, row.scale), max),
      0,
    );
    const measures: GroupedMeasure[] = fields.map(([id]) => ({
      id,
      operator: 'sum',
      fieldId: id,
      scale,
      currency: {
        kind: 'stored',
        fieldId: currencyField,
        codes: ['CAD', 'USD', 'EUR'],
      },
    }));
    const facts = accounts.map((a) => ({
      party: a.partyId,
      [currencyField]: currency,
      debit: a.debit,
      credit: a.credit,
      net: a.net,
      overdue: a.overdue,
      ...Object.fromEntries(
        a.bands.map((b) => [b.bandId ?? 'undated', b.value]),
      ),
    }));
    const firstCode = accounts[0]!.details[0]!.currency;
    if (
      currency === null &&
      accounts.some((a) => a.details.some((row) => row.currency !== firstCode))
    ) {
      // Each customer can still have comparable operands even when the total cannot.
      const partition = { kind: 'noCurrency' } as const;
      for (const [i, a] of accounts.entries()) {
        const fact: Record<string, string | null> = facts[i]!;
        groups.push({
          keys: [a.partyId],
          keyLabels: [a.partyTitle],
          partition,
          cells: fields.map(([id]) => ({
            measureId: id,
            value: fact[id] ?? null,
            recordsWithoutMeasure: 0,
          })),
        });
      }
      totals.push({
        keys: [],
        partition,
        cells: fields.map(([id]) => ({
          measureId: id,
          value: null,
          recordsWithoutMeasure: 0,
        })),
      });
    } else {
      const grouped = evaluateGroupedFacts(['party'], measures, facts);
      groups.push(
        ...grouped.groups.map((r, i) => ({
          ...r,
          keyLabels: [accounts[i]!.partyTitle],
        })),
      );
      totals.push(...grouped.totals);
    }
  }
  return {
    groups,
    totals,
    horizon: result.horizon,
    facts: result.accounts.reduce((n, a) => n + a.details.length, 0),
    measureLabels: fields.map(([, label]) => label),
    partyLabel: words.party,
  };
}

export const OPEN_ITEM_DETAIL_QUERY_READER = 16;
export const OPEN_ITEM_ACCOUNT_SURFACE_READER = 78;
export interface RegisteredOpenItemDetail extends OpenItemDetailBinding {
  surfaceId: string;
  queryId: string;
}

export function declaredOpenItemDetails(
  def: V6NormalizedApplicationPackage,
): RegisteredOpenItemDetail[] {
  return def.surfaces.flatMap((s) =>
    s.lifecycle === 'active' && s.openItemAccount
      ? [
          {
            surfaceId: s.surfaceId,
            queryId: openItemDetailQueryId(s.surfaceId),
            ...bindOpenItemDetail(def, s.openItemAccount),
          },
        ]
      : [],
  );
}

export const OPEN_ITEM_AGING_PROFILE = 'open-item-aging/v1';
export function agingReportSource(binding: RegisteredOpenItemDetail) {
  return {
    queryId: openItemAgingQueryId(binding.surfaceId),
    profile: OPEN_ITEM_AGING_PROFILE,
    sourceQueryId: binding.queryId,
    sourceQueryIds: [
      binding.population.partyQueryId,
      ...binding.population.sourceQueryIds,
    ],
    surfaceId: binding.surfaceId,
  };
}

/** Immutable bytes alone do not establish operand lineage. Rebind from the release. */
export function openItemCatalogMatches(def: unknown, catalog: unknown) {
  const payload = catalog as {
    openItemDetails?: unknown;
    reportReadModels?: unknown;
  };
  if (!hasOpenItemAccounts(def))
    return (
      payload?.openItemDetails === undefined &&
      !(
        Array.isArray(payload?.reportReadModels) &&
        payload.reportReadModels.some(
          (r) => r?.profile === OPEN_ITEM_AGING_PROFILE,
        )
      )
    );
  const details = declaredOpenItemDetails(
    def as V6NormalizedApplicationPackage,
  );
  return (
    Array.isArray(payload.openItemDetails) &&
    canonicalize(payload.openItemDetails) === canonicalize(details) &&
    Array.isArray(payload.reportReadModels) &&
    canonicalize(
      payload.reportReadModels.filter(
        (r) => r?.profile === OPEN_ITEM_AGING_PROFILE,
      ),
    ) === canonicalize(details.map(agingReportSource))
  );
}

export function openItemDetailQueryId(surfaceId: string) {
  return surfaceId.replace(':surface.', ':query.open_item_detail_');
}
export function openItemAgingQueryId(surfaceId: string) {
  return surfaceId.replace(':surface.', ':query.open_item_aging_');
}
export function hasOpenItemAccounts(def: unknown) {
  return (
    !!def &&
    typeof def === 'object' &&
    'surfaces' in def &&
    Array.isArray(def.surfaces) &&
    def.surfaces.some(
      (s: unknown) => !!s && typeof s === 'object' && 'openItemAccount' in s,
    )
  );
}

export interface OpenItemAccountHorizon {
  readInstant: string;
  businessDate: string;
  zone: string;
  boundary: string;
  calendarId: string;
  calendarVersion: number;
}
export interface OpenItemCoverage {
  kind: 'releasedPopulation';
  company: string;
  counterpartyEntityId: string;
  sourceEntityIds: string[];
}
/** ACCT-AP-AGING-1: a civil-day period, `until` exclusive. */
export interface OpenItemPeriod {
  from: string;
  until: string;
}
export function openItemPeriod(value: unknown): OpenItemPeriod | null {
  const day = (v: unknown): v is string =>
    typeof v === 'string' &&
    /^\d{4}-\d\d-\d\d$/u.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().slice(0, 10) === v;
  if (!value || typeof value !== 'object') return null;
  const { from, until } = value as Record<string, unknown>;
  return day(from) && day(until) && from < until ? { from, until } : null;
}
/** The population's payments: credit-side items with an entered amount (a
 * payment or receipt, not a credit note with lines), dated by document date. */
export function openItemPaymentSources(binding: OpenItemDetailBinding) {
  return binding.sources.filter(
    (s) => s.item.side === 'credit' && s.item.amountFieldId !== undefined,
  );
}
export interface OpenItemPaymentRow {
  partyId: string;
  partyTitle: string;
  currency: string | null;
  /** Exact decimal sum of issued, unvoided payment totals. */
  paid: string;
  documents: number;
}
/** Combine per-source sums of one party and currency exactly. */
export function combinePayments(
  rows: readonly (OpenItemPaymentRow & { scale: number })[],
): OpenItemPaymentRow[] {
  const groups = new Map<string, (OpenItemPaymentRow & { scale: number })[]>();
  for (const row of rows) {
    const key = JSON.stringify([row.partyId, row.currency]);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()]
    .map((lines) => {
      const scale = Math.max(...lines.map((l) => l.scale));
      const sum = lines.reduce((n, l) => n + units(l.paid, scale), 0n);
      return {
        partyId: lines[0]!.partyId,
        partyTitle: lines[0]!.partyTitle,
        currency: lines[0]!.currency,
        paid: renderDecimal(sum, scale),
        documents: lines.reduce((n, l) => n + l.documents, 0),
      };
    })
    .sort(
      (a, b) =>
        compareCodeUnits(a.partyTitle, b.partyTitle) ||
        compareCodeUnits(a.partyId, b.partyId) ||
        compareCodeUnits(a.currency ?? '~', b.currency ?? '~'),
    );
}
export type OpenItemPaymentsResult =
  | { kind: 'unavailable' }
  /** Fix round 1: issued, unvoided payments with no document date cannot be
   * placed in any period; the table is withheld and they are counted. */
  | { kind: 'undated'; documents: number }
  | ({ kind: 'payments'; rows: OpenItemPaymentRow[] } & OpenItemPeriod);

export type OpenItemAccountsResult =
  | { kind: 'unavailable' | 'narrow' | 'refresh' }
  | {
      kind: 'accounts';
      selectedParty?: { id: string; title: string };
      horizon: OpenItemAccountHorizon;
      aging: ReturnType<typeof accountAgingReport>;
      coverage: OpenItemCoverage;
      accounts: ReturnType<typeof summarizeOpenItems>;
      /** ACCT-AP-AGING-1: payments in the requested period, when asked. */
      payments?: OpenItemPaymentsResult;
    };
