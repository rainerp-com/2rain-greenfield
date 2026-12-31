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
import {
  templateFieldIds,
  type DocumentTemplateRevision,
} from './document-template-schema.js';
import { addressComponents } from './address.js';
import { DATE_TIME_COMPONENTS } from './date-time-field.js';
import {
  bindLineTotals,
  currencyBindingOf,
  derivedOperandIds,
  termReadsToday,
  isBookedTimeRollup,
  isMadeRollup,
  isTimeEntryRollup,
  readsRollups,
  rollupChildFieldIds,
  type CompiledDerivedTotal,
  type CompiledRollup,
} from './line-totals.js';

/** An older reader would not know the two layout blocks. */
export const LINKED_PAPER_SURFACE_READER = 235;
/** Linked records a table prints at most, as a line table does. */
export const LINKED_PAPER_MAX_RECORDS = 100;
/** Rows printed under them, or added up in a printed total, at most. */
export const LINKED_PAPER_MAX_ROWS = 300;
/** Stored values compared of one linked record (a paper keeps each). */
export const LINKED_PAPER_MAX_VALUES = 50;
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
 * printed record by `path`, nearest link last (one or two links), and added up
 * or counted by `total`.
 */
export interface PaperPath {
  readonly queryId: string;
  readonly path: readonly [string] | readonly [string, string];
  readonly total: CompiledRollup;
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

/** Two totals over one link look at different fields, so each has its own. */
export const paperPathKey = ({ queryId, path, total }: PaperPath): string =>
  [queryId, ...path, total.fieldId].join(' ');

/** Every set of records the figure was added up from, each once. */
export function paperPathsOf(
  figures: WorkedFigures,
  fieldId: string,
): readonly PaperPath[] {
  const found = new Map<string, PaperPath>();
  for (const total of totalsBehind(figures, fieldId) ?? []) {
    const inner = total.aggregandTotal;
    for (const one of [
      { queryId: total.lineQueryId, path: [total.relationId] as const, total },
      ...(inner
        ? [
            {
              queryId: inner.lineQueryId,
              path: [inner.relationId, total.relationId] as const,
              total: inner,
            },
          ]
        : []),
    ])
      found.set(paperPathKey(one), one);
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

/** What a button made or billed (MADE-PLAN-1), or the time of a booking
 * (FACTS-OF-DATES-1): no link leads to it. */
const countsWhatWasMade = (figures: WorkedFigures, fieldId: string): boolean =>
  (totalsBehind(figures, fieldId) ?? []).some(
    (total) =>
      isMadeRollup(total) ||
      isBookedTimeRollup(total) ||
      (total.aggregandTotal !== undefined &&
        isMadeRollup(total.aggregandTotal)),
  );

/** FORMULAS-1: what asks TODAY, itself or through a figure it reads. */
const asksToday = (
  figures: WorkedFigures,
  fieldId: string,
  seen: ReadonlySet<string> = new Set(),
): boolean => {
  const one = figures.derivedTotals?.find((total) => total.fieldId === fieldId);
  return (
    one !== undefined &&
    !seen.has(fieldId) &&
    (termReadsToday(one.expression) ||
      [...derivedOperandIds(one.expression)].some((id) =>
        asksToday(figures, id, new Set([...seen, fieldId])),
      ))
  );
};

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
 * In which currency an amount is. `fixed` by the design; `stored` in a field of
 * the record `up` links away (0 is the amount's own record); null for a number
 * that is no money. Undefined when it cannot be told along `links`.
 */
export type PaperCurrency =
  | { readonly kind: 'fixed'; readonly code: string }
  | { readonly kind: 'stored'; readonly fieldId: string; readonly up: number };

function currencyOfBinding(
  binding: string | null | undefined,
  links: readonly string[],
): PaperCurrency | null | undefined {
  if (binding === null || binding === undefined) return binding;
  if (binding.startsWith('fixed:'))
    return { kind: 'fixed', code: binding.slice('fixed:'.length) };
  if (!binding.startsWith('stored:'))
    return /^[A-Z]{3}$/u.test(binding)
      ? { kind: 'fixed', code: binding }
      : undefined;
  const via = binding.slice('stored:'.length).split('>');
  const fieldId = via.pop()!;
  return via.every((link, index) => links[index] === link)
    ? { kind: 'stored', fieldId, up: via.length }
    : undefined;
}

/** The currency of a stored field of a record `links` away from the paper's. */
export function fieldCurrency(
  definition: PaperDefinition,
  fieldId: string,
  links: readonly string[],
): PaperCurrency | null | undefined {
  const field = definition.fields.find((one) => one.fieldId === fieldId);
  return field
    ? currencyOfBinding(currencyBindingOf(definition, field), links)
    : null;
}

const typesOf = new WeakMap<
  object,
  ReadonlyMap<string, { readonly currency: string | null }>
>();
/** The currency of a figure the paper's own record works out. */
export function workedCurrency(
  definition: PaperDefinition,
  fieldId: string,
): PaperCurrency | null | undefined {
  const calculated = definition.calculatedDisplayFields?.find(
    (one) => one.fieldId === fieldId,
  );
  if (calculated) return currencyOfBinding(calculated.resultType.currency, []);
  let types = typesOf.get(definition);
  if (!types) {
    const bound = bindLineTotals(definition);
    types = bound.status === 'bound' ? bound.binding.totalTypes : new Map();
    typesOf.set(definition, types);
  }
  return currencyOfBinding(types.get(fieldId)?.currency ?? null, []);
}

/** The stages of a record type, as its design names them; null without any. */
export function stagesOf(
  definition: PaperDefinition,
  entityId: string,
): {
  readonly fieldId: string;
  readonly states: readonly {
    readonly stateId: string;
    readonly label: string;
  }[];
  /** Some action of the type is marked as one that cancels the record. */
  readonly cancels: boolean;
} | null {
  const machine = definition.stateMachines.find(
    (one) => one.lifecycle === 'active' && one.entity.targetId === entityId,
  );
  return machine
    ? {
        fieldId: machine.stateField.fieldId,
        states: machine.states.map(({ stateId, label }) => ({
          stateId,
          label,
        })),
        cancels: machine.transitions.some(
          (move) => 'meaning' in move && move.meaning === 'cancels',
        ),
      }
    : null;
}

/**
 * The stages a paper prints beside linked records: those of every table whose
 * owner named no stage to leave out. By the fields that hold them.
 */
export function printedStageFieldIds(
  definition: PaperDefinition,
  revision: Pick<DocumentTemplateRevision, 'layout'>,
): readonly string[] {
  return revision.layout.flatMap((block) =>
    block.kind === 'linkedTable'
      ? [block, ...(block.lines ? [block.lines] : [])].flatMap(
          ({ queryId, leaveOut }) => {
            const query = definition.queries.find(
              (one) => one.queryId === queryId,
            );
            const stages =
              query && stagesOf(definition, query.sourceEntity.targetId);
            return stages && !leaveOut ? [stages.fieldId] : [];
          },
        )
      : [],
  );
}

/** Every field a paper shows; a customer link names exactly these. */
export const paperFieldIds = (
  definition: PaperDefinition,
  revision: DocumentTemplateRevision,
): string[] =>
  [
    ...new Set([
      ...templateFieldIds(revision),
      ...printedStageFieldIds(definition, revision),
    ]),
  ].sort();

/** How many stored values of one record these fields are compared by. */
export const storedValueCount = (
  definition: PaperDefinition,
  fieldIds: Iterable<string>,
): number =>
  [...new Set(fieldIds)].reduce(
    (count, id) =>
      count +
      (definition.connectorBindings?.some(({ fieldId }) => fieldId === id)
        ? addressComponents.length
        : definition.dateTimeFields?.some(({ fieldId }) => fieldId === id)
          ? 1 + DATE_TIME_COMPONENTS.length
          : 1),
    0,
  );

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
    const problem = paperCurrencyRefusal(
      workedCurrency(definition, fieldId),
      currency,
    );
    if (problem) return problem;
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
  const problem = paperCurrencyRefusal(
    workedCurrency(definition, fieldId),
    currency,
  );
  if (problem) return problem;
  if (countsClockedTime(figures, fieldId))
    return 'clocked time cannot be printed yet, because a paper could not tell later whether it changed.';
  if (asksToday(figures, fieldId))
    return 'a figure that asks TODAY cannot be printed, because a paper could not tell later whether it changed.';
  if (countsWhatWasMade(figures, fieldId))
    return 'what a button made or billed cannot be printed yet, because a paper could not tell later whether it changed.';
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

/** Why an amount in this currency cannot stand on a paper in another. */
export function paperCurrencyRefusal(
  amount: PaperCurrency | null | undefined,
  /** The paper's own; null while none is chosen. */
  paper: string | null,
): string | null {
  if (amount === undefined)
    return 'the currency of its amounts cannot be read with them.';
  return amount?.kind === 'fixed' && paper !== null && amount.code !== paper
    ? `it is in ${amount.code} and the paper is in ${paper}.`
    : null;
}
