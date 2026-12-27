/**
 * CODE-FLOW-1: a workflow body reads the rows and figures that engines declare
 * (`engine-sources.ts`), and with them whatever a company adds to that
 * catalogue. It is the `query` call the body already has, by another ID, so
 * the journal, the replay and "may this person be told" need nothing of their
 * own. The rows come through the same reader as a list over the source, asked
 * with the policy that says yes only where the robot AND whoever approved the
 * workflow may. More than a limit is an answer (`unsupported`), never a part.
 */
import type { Pool } from 'pg';

import {
  narrowsTo,
  type EngineCatalogue,
  type EngineValue,
  type ProvidedFigure,
  type ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import {
  pinnedEngineEntries,
  restsAsker,
  type RestsAsker,
} from '../../runtime/src/engine-rests.js';
import type {
  CurrentPolicyGateway,
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { figuresOfRecord } from './engine-figure-read.js';
import {
  createSourceListReader,
  SourceListRefusal,
} from './engine-source-list.js';
import { CompanyQueryRefusal } from './company-query-source.js';
import { WorkflowEffectRefusal } from './workflow-execution.js';
import './engine-readers.js';

const QUERY_LIMITS: ReadonlySet<string> = new Set([
  'tooManyRows',
  'tooMuch',
  'tooLong',
]);

/** Rows one read gives a body; what is more is an answer, not a part. */
export const WORKFLOW_SOURCE_ROWS = 500;

export interface WorkflowReads {
  readonly sources: ReadonlyMap<string, ProvidedSource>;
  readonly figures: ReadonlyMap<string, ProvidedFigure>;
}
/** What the pinned release has of them; a draft hands in its own design's. */
export const pinnedReads = (view: RequestRuntimeView): WorkflowReads => ({
  sources: new Map(
    pinnedEngineEntries<ProvidedSource>(view, 'engineSources').map((one) => [
      one.sourceId,
      one,
    ]),
  ),
  figures: new Map(
    pinnedEngineEntries<ProvidedFigure>(view, 'engineFigures').map((one) => [
      one.figureId,
      one,
    ]),
  ),
});
export const catalogueReads = ({
  sources,
  figures,
}: EngineCatalogue): WorkflowReads => ({ sources, figures });

const valueWords = (value: EngineValue): string =>
  value.kind === 'choice'
    ? value.options.map(({ optionId }) => JSON.stringify(optionId)).join(' | ')
    : 'string';
const valueNote = (label: string, value: EngineValue): string => {
  const kind =
    value.kind === 'count' ||
    (value.kind === 'quantity' && typeof value.unit === 'string')
      ? `${value.kind}, ${String(value.unit)}`
      : value.kind === 'record'
        ? 'record: its type ID, a space, its ID'
        : value.kind === 'yesNo'
          ? '"true" or "false"'
          : value.kind;
  return `/** ${`${label} (${kind})`.replaceAll('*/', '')} */ `;
};
/** The record types whose record a source can be asked about. */
const typesOf = (source: ProvidedSource): readonly string[] =>
  [
    ...new Set(
      source.columns.flatMap(({ value }) =>
        value.kind === 'record' ? value.typeIds : [],
      ),
    ),
  ]
    .filter((typeId) => narrowsTo(source, typeId) !== undefined)
    .sort();

/** The call as the body's author sees it. */
export function readDeclaration(reads: WorkflowReads, id: string): string {
  const source = reads.sources.get(id);
  const figure = reads.figures.get(id);
  if (!source && !figure)
    throw new Error(`Workflow read grant does not resolve: ${id}`);
  const columns = source
    ? source.columns.map(({ columnId, label, value }) => ({
        columnId,
        label,
        value,
      }))
    : [
        { columnId: id, label: figure!.label, value: figure!.value },
        ...(figure!.beside ?? []),
      ];
  const types = source ? typesOf(source) : [];
  const input = figure
    ? 'recordId: string'
    : types.length
      ? `/** The rows about one record; all of them without it. */ of?: Readonly<{ recordTypeId: ${types.map((one) => JSON.stringify(one)).join(' | ')}; recordId: string }>`
      : '';
  return `/** ${(source?.label ?? figure!.label).replaceAll('*/', '')}. */ query(id: ${JSON.stringify(id)}, input: Readonly<{ ${input} }>): Readonly<{ outcome: "exact" | "unsupported"; records: readonly Readonly<{ recordId: string; values: Readonly<{ ${columns.map(({ columnId, label, value }) => `${valueNote(label, value)}${JSON.stringify(columnId)}: ${valueWords(value)} | null`).join('; ')} }> }>[] }>;`;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
type Input = Readonly<Record<string, ImmutableJsonValue>>;
/** Which record a call asks about; undefined: all rows of the source. */
function askedOf(reads: WorkflowReads, id: string, input: Input) {
  const refuse = () => new Error(`Invalid workflow input for ${id}`);
  if (reads.figures.has(id)) {
    const { recordId, ...more } = input;
    if (
      typeof recordId !== 'string' ||
      !UUID.test(recordId) ||
      Object.keys(more).length
    )
      throw refuse();
    return { recordId, recordTypeId: reads.figures.get(id)!.ofTypeId };
  }
  const { of, ...more } = input;
  if (Object.keys(more).length) throw refuse();
  if (of === undefined) return undefined;
  const { recordTypeId, recordId, ...rest } = (of ?? {}) as Input;
  if (
    typeof recordTypeId !== 'string' ||
    typeof recordId !== 'string' ||
    !UUID.test(recordId) ||
    Object.keys(rest).length ||
    !typesOf(reads.sources.get(id)!).includes(recordTypeId)
  )
    throw refuse();
  return { recordTypeId, recordId };
}
export const assertReadInput = (
  reads: WorkflowReads,
  id: string,
  input: Input,
): void => void askedOf(reads, id, input);

/**
 * Whether a reader may be told ALL that a read can give in one company: every
 * part, column and name of it, and of every record. A body is never given a
 * part that looks like the whole, so whoever is kept to their own records, or
 * from one name, is not told at all. Null: it is no engine's read.
 */
export async function mayReadEngine(
  asker: RestsAsker,
  view: RequestRuntimeView,
  id: string,
  company: string,
): Promise<boolean | null> {
  const { sources, figures } = pinnedReads(view);
  const source = sources.get(id);
  const figure = figures.get(id);
  if (!source && !figure) return null;
  const ask = restsAsker(asker, view, company);
  const all = source
    ? [
        ...source.parts.map(({ rests }) => rests),
        ...source.columns.flatMap(({ rests }) => (rests ? [rests] : [])),
      ]
    : [figure!.rests];
  for (const rests of all) {
    const may = await ask(rests);
    if (!may || may.hidden.size) return false;
    for (const plans of may.own.values()) if (plans.length) return false;
  }
  return true;
}

/** `withheld`: the robot or whoever approved it may not be told all of it. */
export async function readEngine(
  options: {
    readonly pool: Pool;
    readonly queryGateway: SemanticQueryGateway;
    readonly policy: CurrentPolicyGateway;
  },
  view: RequestRuntimeView,
  company: string,
  id: string,
  input: Input,
): Promise<ImmutableJsonValue | 'withheld'> {
  const reads = pinnedReads(view);
  const asker = { gateway: options.queryGateway, policy: options.policy };
  if (!(await mayReadEngine(asker, view, id, company))) return 'withheld';
  const asked = askedOf(reads, id, input);
  const host = {
    pool: options.pool,
    queryGateway: options.queryGateway,
    policy: () => Promise.resolve(options.policy),
    storage: () => storageOf(options.pool, view),
  };
  if (reads.figures.has(id)) {
    const { recordId } = asked!;
    const [found] = await figuresOfRecord(host)(view, {
      company,
      recordId,
      figureIds: [id],
    });
    if (!found || found.state === 'withheld') return 'withheld';
    return found.state === 'unread'
      ? { outcome: 'unsupported', records: [] }
      : {
          outcome: 'exact',
          records: Object.values(found.values).some((one) => one !== null)
            ? [{ recordId, values: found.values }]
            : [],
        };
  }
  try {
    const found = await createSourceListReader(host).rowsOfRecord(view, {
      sourceId: id,
      company,
      ...(asked && { entityId: asked.recordTypeId, recordId: asked.recordId }),
      most: WORKFLOW_SOURCE_ROWS,
    });
    if (!found || found.withheld.length) return 'withheld';
    return found.more
      ? { outcome: 'unsupported', records: [] }
      : {
          outcome: 'exact',
          records: found.rows.map(({ rowId, values }) => ({
            recordId: rowId,
            values,
          })),
        };
  } catch (error) {
    if (error instanceof CompanyQueryRefusal) {
      // A limit is an answer; what may be otherwise in a moment is tried again;
      // everything else stops the run in words.
      if (QUERY_LIMITS.has(error.reason))
        return { outcome: 'unsupported', records: [] };
      if (error.reason === 'notShown') return 'withheld';
      if (error.reason === 'busy' || error.reason === 'changed') throw error;
      throw new WorkflowEffectRefusal('company-query-gave-no-rows');
    }
    if (
      error instanceof SourceListRefusal &&
      error.code === 'SOURCE_LIST_TOO_MANY'
    )
      return { outcome: 'unsupported', records: [] };
    throw error;
  }
}
