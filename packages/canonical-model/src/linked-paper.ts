/**
 * PAPERS-LINKED-1: what a printed paper takes from records that link to its
 * record, and the figures its record works out when it is read.
 *
 * - `worked` prints a total, a figure worked out from totals, or a calculated
 *   field of the record's own read: the figure the page shows, never typed.
 * - `linkedTable` prints the records that link here through one named link,
 *   with an order, a sum and, under each, one table of its own lines or of
 *   records that link to it. Two levels, never three.
 *
 * What a figure was added up from is kept with the paper as `PaperPath`s, so
 * the check that asks "is it still as printed?" sees those records too.
 */
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import type { DocumentTemplateRevision } from './document-template-schema.js';
import {
  bindLineTotals,
  currencyBindingOf,
  derivedOperandIds,
  isTimeEntryRollup,
  readsRollups,
  rollupChildFieldIds,
  type CompiledDerivedTotal,
  type CompiledRollup,
} from './line-totals.js';

/** An older reader would not know the two layout blocks. */
export const LINKED_PAPER_SURFACE_READER = 223;
/** Linked records a table prints at most, as a line table does. */
export const LINKED_PAPER_MAX_RECORDS = 100;
/** Rows printed under them, or added up in a printed total, at most. */
export const LINKED_PAPER_MAX_ROWS = 300;
/** Sources one paper keeps at most (the check on `document_versions`). */
export const LINKED_PAPER_MAX_SOURCES = 25;

export type PaperDefinition = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Block = DocumentTemplateRevision['layout'][number];
export type LinkedTableBlock = Extract<Block, { kind: 'linkedTable' }>;

export const printsLinkedRecords = (
  revision: Pick<DocumentTemplateRevision, 'layout'>,
): boolean =>
  revision.layout.some(
    ({ kind }) => kind === 'worked' || kind === 'linkedTable',
  );

/**
 * A set of records behind a figure: read through `queryId`, reached from the
 * printed record by `path`, nearest link last (one or two links).
 */
export interface PaperPath {
  readonly queryId: string;
  readonly path: readonly [string] | readonly [string, string];
}

/** The figures a get works out on read, as its compiled query states them. */
export interface WorkedFigures {
  readonly rollups?: readonly CompiledRollup[];
  readonly derivedTotals?: readonly CompiledDerivedTotal[];
}

/** The totals `fieldId` is made of, or null when it is no total of the get. */
function totalsBehind(
  figures: WorkedFigures,
  fieldId: string,
): readonly CompiledRollup[] | null {
  const own = figures.rollups?.find((total) => total.fieldId === fieldId);
  if (own) return [own];
  const derived = figures.derivedTotals?.find(
    (total) => total.fieldId === fieldId,
  );
  // A derived total reads only earlier ones, so this ends.
  return derived
    ? [...derivedOperandIds(derived.expression)].flatMap(
        (operand) => totalsBehind(figures, operand) ?? [],
      )
    : null;
}

/** Every set of records the figure was added up from, each once. */
export function paperPathsOf(
  figures: WorkedFigures,
  fieldId: string,
): readonly PaperPath[] {
  const found = new Map<string, PaperPath>();
  for (const total of totalsBehind(figures, fieldId) ?? []) {
    const inner = total.aggregandTotal;
    for (const one of [
      { queryId: total.lineQueryId, path: [total.relationId] as const },
      ...(inner
        ? [
            {
              queryId: inner.lineQueryId,
              path: [inner.relationId, total.relationId] as const,
            },
          ]
        : []),
    ])
      found.set(`${one.queryId} ${one.path.join(' ')}`, one);
  }
  return [...found.values()];
}

/** Clocked hours have no records a paper could be compared with. */
export const countsClockedTime = (
  figures: WorkedFigures,
  fieldId: string,
): boolean =>
  (totalsBehind(figures, fieldId) ?? []).some(
    (total) =>
      isTimeEntryRollup(total) ||
      (total.aggregandTotal !== undefined &&
        isTimeEntryRollup(total.aggregandTotal)),
  );

/** The declared decimals of a total of this get; null for no total of it. */
export const workedScale = (
  figures: WorkedFigures,
  fieldId: string,
): number | null =>
  [...(figures.rollups ?? []), ...(figures.derivedTotals ?? [])].find(
    (total) => total.fieldId === fieldId,
  )?.scale ?? null;

/** Every part of a paper that one reader may be refused, by a stable key. */
export const leftOutKey = (
  block: number,
  part: 'whole' | 'lines' = 'whole',
  fieldId?: string,
): string =>
  [String(block), ...(part === 'lines' ? ['lines'] : []), fieldId ?? '']
    .filter(Boolean)
    .join('/');

/**
 * The field of a linked record that says in which currency its summed amount
 * is. Null when nothing needs comparing: no money, one fixed currency, or the
 * currency of the printed record itself, the same for every row. Undefined
 * when it cannot be told.
 */
export function sumCurrencyField(
  definition: Parameters<typeof currencyBindingOf>[0],
  block: Pick<LinkedTableBlock, 'relationId' | 'sum'>,
): string | null | undefined {
  const field = definition.fields.find(
    ({ fieldId }) => fieldId === block.sum?.fieldId,
  );
  const binding = field ? currencyBindingOf(definition, field) : null;
  if (binding === undefined) return undefined;
  if (!binding?.startsWith('stored:')) return null;
  const parts = binding.slice('stored:'.length).split('>');
  if (parts.length === 1) return parts[0];
  return parts[0] === block.relationId ? null : undefined;
}

const typesOf = new WeakMap<
  object,
  ReadonlyMap<string, { readonly currency: string | null }>
>();
/** The one fixed currency a figure is in, or null when it has none of its own. */
export function workedCurrency(
  definition: Parameters<typeof bindLineTotals>[0],
  fieldId: string,
): string | null {
  const calculated =
    definition.languageVersion === 'v6'
      ? definition.calculatedDisplayFields?.find(
          (one) => one.fieldId === fieldId,
        )
      : undefined;
  if (calculated) return calculated.resultType.currency;
  let types = typesOf.get(definition);
  if (!types) {
    const bound = bindLineTotals(definition);
    types = bound.status === 'bound' ? bound.binding.totalTypes : new Map();
    typesOf.set(definition, types);
  }
  const currency = types.get(fieldId)?.currency ?? null;
  return currency !== null && /^[A-Z]{3}$/u.test(currency) ? currency : null;
}

/** The figures this get works out, as the release will state them. */
export function workedFiguresOf(
  definition: PaperDefinition,
  query: {
    readonly queryType: string;
    readonly lifecycle: string;
    readonly tier: string;
    readonly sourceEntity: { readonly targetId: string };
  },
): WorkedFigures | string {
  if (!readsRollups(query)) return {};
  const bound = bindLineTotals(definition);
  if (bound.status === 'refused') return bound.message;
  const rollups = bound.binding.rollups.get(query.sourceEntity.targetId);
  return rollups?.length
    ? {
        rollups,
        derivedTotals:
          bound.binding.derivedTotals.get(query.sourceEntity.targetId) ?? [],
      }
    : {};
}

/** Why this figure of the record's read cannot be printed, or null. */
export function workedRefusal(
  definition: PaperDefinition,
  header: {
    readonly queryId: string;
    readonly sourceEntity: { readonly targetId: string };
  },
  figures: WorkedFigures,
  fieldId: string,
  /** The paper's own; null while none is chosen. */
  currency: string | null,
): string | null {
  const open = (ids: Iterable<string>) =>
    [...ids].every((id) => {
      const field = definition.fields.find((one) => one.fieldId === id);
      return field
        ? field.lifecycle === 'active' &&
            (field.classification === 'public' ||
              field.classification === 'internal')
        : [...(figures.rollups ?? []), ...(figures.derivedTotals ?? [])].some(
            (total) => total.fieldId === id,
          );
    });
  const confidential = 'it is worked out from a field that is not printed.';
  const calculated = definition.calculatedDisplayFields?.find(
    (one) =>
      one.fieldId === fieldId && one.entityId === header.sourceEntity.targetId,
  );
  if (calculated) {
    if (
      !calculated.displaySinks.some(({ surfaceId }) =>
        definition.surfaces.some(
          (surface) =>
            surface.surfaceId === surfaceId &&
            surface.lifecycle === 'active' &&
            surface.dataSource.targetId === header.queryId,
        ),
      )
    )
      return 'the record’s page does not show it.';
    if (
      calculated.resultType.currency !== null &&
      currency !== null &&
      calculated.resultType.currency !== currency
    )
      return 'it is in another currency than the paper.';
    return open(
      [calculated.expression.left, calculated.expression.right].flatMap(
        (operand) => (operand.kind === 'field' ? [operand.fieldId] : []),
      ),
    )
      ? null
      : confidential;
  }
  const total = figures.rollups?.find((one) => one.fieldId === fieldId);
  const derived = figures.derivedTotals?.find((one) => one.fieldId === fieldId);
  if (!total && !derived)
    return 'choose a total or a worked-out field that the record already shows.';
  const own = workedCurrency(definition, fieldId);
  if (own !== null && currency !== null && own !== currency)
    return 'it is in another currency than the paper.';
  if (countsClockedTime(figures, fieldId))
    return 'clocked time cannot be printed yet, because a paper could not tell later whether it changed.';
  if (total)
    return open([
      ...rollupChildFieldIds(total),
      ...(total.aggregandTotal
        ? rollupChildFieldIds(total.aggregandTotal)
        : []),
    ])
      ? null
      : confidential;
  for (const operand of derivedOperandIds(derived!.expression)) {
    const isFigure = [
      ...(figures.rollups ?? []),
      ...(figures.derivedTotals ?? []),
    ].some((one) => one.fieldId === operand);
    const problem = isFigure
      ? workedRefusal(definition, header, figures, operand, currency)
      : open([operand])
        ? null
        : confidential;
    if (problem) return problem;
  }
  return null;
}
