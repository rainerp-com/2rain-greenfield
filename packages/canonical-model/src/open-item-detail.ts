import { compareCodeUnits } from './diagnostics.js';
import { canonicalize } from './canonicalize.js';
import {
  evaluateGroupedFacts,
  type GroupedMeasure,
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

export function isUnfilteredOpenItemSource(filter: {
  readonly kind: string;
  readonly value?: unknown;
}) {
  return filter.kind === 'booleanPredicate' && filter.value === true;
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
      !isUnfilteredOpenItemSource(q.filter) ||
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

/** Compute each currency at the widest source scale, and keep the exact rows
 * explaining the totals. Allocation reduces both open ends by the same amount. */
export function summarizeOpenItems(
  rows: readonly OpenItemDetailRow[],
  businessDate: string,
) {
  const partitions = new Map<string, OpenItemDetailRow[]>();
  for (const row of rows) {
    const currency =
      row.currency && Object.hasOwn(REPORT_MINOR_UNITS, row.currency)
        ? row.currency
        : null;
    const key = JSON.stringify([row.partyId, currency]);
    const group = partitions.get(key) ?? [];
    group.push({ ...row, currency });
    partitions.set(key, group);
  }
  return [...partitions.values()]
    .map((lines) => {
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
        const residual = units(row.residual, scale);
        if (
          residual <= 0n ||
          units(row.total, scale) - units(row.applied, scale) !== residual
        )
          throw new RangeError('Inconsistent open-item residual');
        const age =
          row.dueDate === null ? null : ageDays(businessDate, row.dueDate);
        const band = age === null ? null : ageBand(DEFAULT_AGE_BANDS, age)!;
        if (row.side === 'credit') credit += residual;
        else {
          debit += residual;
          if (age !== null && age > 0) overdue += residual;
          bands.set(band, bands.get(band)! + residual);
        }
        return { ...row, age, band: row.side === 'debit' ? band : null };
      });
      const amount = (v: bigint) => renderDecimal(v, scale);
      const first = lines[0]!;
      return {
        partyId: first.partyId,
        partyTitle: first.partyTitle,
        currency: first.currency,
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

/** REPORTS receives the same partitioned amounts, detail coverage and civil horizon
 * as the clerk's List, including exact band totals per currency. */
export function accountAgingReport(result: {
  accounts: ReturnType<typeof summarizeOpenItems>;
  horizon: OpenItemAccountHorizon;
}) {
  const fields = [
    ['debit', 'Open charges'],
    ['credit', 'Unapplied credit'],
    ['net', 'Net owed'],
    ['overdue', 'Overdue charges'],
    ...DEFAULT_AGE_BANDS.map((b) => [b.bandId, b.label]),
    ['undated', 'No due date'],
  ] as const;
  const scale = result.accounts.reduce(
    (max, a) => a.details.reduce((n, row) => Math.max(n, row.scale), max),
    0,
  );
  const currencyField = CanonicalIdSchema.parse(
    'northstar.runtime:field.open_item_currency',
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
  const titles = new Map(result.accounts.map((a) => [a.partyId, a.partyTitle]));
  const facts = result.accounts.map((a) => ({
    party: a.partyId,
    [currencyField]: a.currency,
    debit: a.debit,
    credit: a.credit,
    net: a.net,
    overdue: a.overdue,
    ...Object.fromEntries(a.bands.map((b) => [b.bandId ?? 'undated', b.value])),
  }));
  const grouped = evaluateGroupedFacts(['party'], measures, facts);
  return {
    groups: grouped.groups.map((r) => ({
      ...r,
      keyLabels: [titles.get(String(r.keys[0])) ?? null],
    })),
    totals: grouped.totals,
    horizon: result.horizon,
    facts: result.accounts.reduce((n, a) => n + a.details.length, 0),
    measureLabels: fields.map(([, label]) => label),
  };
}

export const OPEN_ITEM_DETAIL_QUERY_READER = 13;
export const OPEN_ITEM_ACCOUNT_SURFACE_READER = 76;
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
export type OpenItemAccountsResult =
  | { kind: 'unavailable' | 'narrow' | 'refresh' }
  | {
      kind: 'accounts';
      horizon: OpenItemAccountHorizon;
      aging: ReturnType<typeof accountAgingReport>;
      coverage: {
        kind: 'releasedPopulation';
        company: string;
        counterpartyEntityId: string;
        sourceEntityIds: string[];
      };
      accounts: ReturnType<typeof summarizeOpenItems>;
    };
