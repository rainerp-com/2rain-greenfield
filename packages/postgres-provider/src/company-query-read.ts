/**
 * CODE-READ-1: the reads of a company's own query, as the person who asks. Each
 * is an ordinary read of the one query gateway, with every check a page has;
 * nothing here is SQL on a record. All reads of a run stand in one read-only
 * snapshot, which is closed before anything runs.
 *
 * Refused before a record is read, in this order:
 *
 * 1. who is not a person that asks: an AI employee, scheduled work, an
 *    automation (`notAPerson`), but for the run of a workflow that names the
 *    query, asked through a gateway that says yes only where its robot AND its
 *    approver may (`run`); and everybody on the signed-in server, until
 *    the process that holds no login exists (ADR-0096, condition 10; `notHere`);
 * 2. any list, field or link that a read names, for a column or only to narrow,
 *    when it is kept from the person; and records of others, where the person
 *    sees only their own and the design does not say `onlyOwn` (`notShown`).
 *
 * Asked by preview, so that a card on a page fills no list of denials. The
 * gateway decides again at each read.
 */
import type { Pool, PoolClient } from 'pg';

import {
  companyQueries,
  engineRestsOf,
  figureColumns,
  plannedCompanyQuery,
  type CompanyQueries,
  type CompanyQueryPlan,
  type PlannedColumn,
  type PlannedRead,
} from '../../canonical-model/src/company-query.js';
import type {
  EngineColumnDeclaration,
  EngineRests,
  ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import type { AllowedRests } from '../../runtime/src/engine-rests.js';
import { calendarAt, daySpans, type DaySpans } from './day-spans.js';
import {
  everyRight,
  readEngineFigure,
  readEngineSource,
  type EngineRowText,
} from './company-query-engines.js';
import { MODULE_RUNTIME_READ_ROLE } from './module-runtime-interpreter.js';
import {
  enginesInUse,
  type EnginesInUse,
} from '../../canonical-model/src/engines-in-use.js';
import type { LogicBlockDefinition } from '../../canonical-model/src/logic-block.js';
import { NOT_VISIBLE_TO_YOU } from '../../canonical-model/src/role-reads.js';
import {
  active,
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import {
  whoActs,
  type TrustedRequestContext,
} from '../../runtime/src/request-context.js';
import {
  trustedContextForRequestRuntimeView,
  viewWithEngines,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticQueryResultEnvelope,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  companyQuestions,
  type AskedRead,
  type CompanyReading,
  type CompanyReadingDoor,
  type ReadHandle,
  type ReadRow,
} from './company-query-run.js';
import type { LogicBlockOptions } from './logic-block-runtime.js';
import { companyAccountHorizon } from './open-item-detail.js';
import {
  isStaffRequest,
  ReadSnapshotPolicyChangedError,
  withReadSnapshot,
  withTrustedRequestRead,
} from './request-context.js';

type Gateway = Pick<
  SemanticQueryGateway,
  | 'invoke'
  | 'previewEligibility'
  | 'previewOwnRecordsOnly'
  | 'previewWithheldFields'
>;

/** What a design says of its fields, for the values that are said in words. */
interface FieldWords {
  readonly kind: string;
  readonly labels: ReadonlyMap<string, string>;
  readonly unit: string | null;
  readonly instant: boolean;
  readonly currency:
    { readonly code: string } | { readonly fieldId: string } | null;
}
export interface CompanyQueryDesign {
  readonly queries: CompanyQueries;
  /** One that does not stand in the design yet, planned against it. */
  readonly planned: (block: LogicBlockDefinition) => CompanyQueryPlan | string;
  /** What engines give to this design once that one stands in it. */
  readonly engines: (block: LogicBlockDefinition) => EnginesInUse | null;
  readonly words: (fieldId: string) => FieldWords | undefined;
}
/** One walk of a release's design for all its queries; kept with the release. */
export function companyQueryDesign(definition: unknown): CompanyQueryDesign {
  let fields: ReadonlyMap<string, FieldWords> | undefined;
  const walk = () => {
    const amounts = new Map(
      rows(definition, 'entities').flatMap(({ reportSource }) =>
        (
          ((reportSource as Json | undefined)?.amounts as Json[] | undefined) ??
          []
        ).map(({ fieldId, currency }) => [fieldId, currency as Json] as const),
      ),
    );
    return new Map(
      rows(definition, 'fields')
        .filter(active)
        .map((field) => {
          const type = field.fieldType as Json;
          const currency = amounts.get(field.fieldId);
          const unit = target(type.baseUnit);
          return [
            String(field.fieldId),
            {
              kind: String(type.kind),
              labels: new Map(
                ((type.options as Json[] | undefined) ?? []).map(
                  ({ optionId, label }) =>
                    [String(optionId), String(label)] as const,
                ),
              ),
              unit: unit
                ? (unit.split('.').at(-1)?.toUpperCase() ?? null)
                : null,
              instant: type.timezoneSemantics === 'utcInstant',
              currency:
                currency === undefined
                  ? null
                  : currency.kind === 'fixed'
                    ? { code: String(currency.currencyCode) }
                    : { fieldId: String(currency.fieldId) },
            } satisfies FieldWords,
          ] as const;
        }),
    );
  };
  const stages = new Map(
    rows(definition, 'stateMachines')
      .filter(active)
      .flatMap((machine) =>
        ((machine.states as Json[] | undefined) ?? []).map(
          ({ stateId, label }) => [String(stateId), String(label)] as const,
        ),
      ),
  );
  return {
    queries: companyQueries(definition),
    planned: (block) => plannedCompanyQuery(definition, block),
    engines: (block) =>
      enginesInUse({
        ...(definition as object),
        logicBlocks: [
          ...rows(definition, 'logicBlocks').filter(
            ({ logicBlockId }) => logicBlockId !== block.logicBlockId,
          ),
          block,
        ],
      }),
    words: (fieldId) =>
      (fields ??= walk()).get(fieldId) ?? {
        // A type's stage, which no field declares.
        kind: 'enumFieldType',
        labels: stages,
        unit: null,
        instant: false,
        currency: null,
      },
  };
}

const two = (value: number) => String(value).padStart(2, '0');
/** A moment with the offset the company's clock had then. */
function companyMoment(instant: Date, zone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(instant)
      .map(({ type, value }) => [type, value]),
  );
  const local = `${parts.year!}-${parts.month!}-${parts.day!}T${parts.hour!}:${parts.minute!}:${parts.second!}`;
  const minutes = Math.round(
    (Date.parse(`${local}Z`) - Math.floor(instant.getTime() / 1000) * 1000) /
      60_000,
  );
  const away = Math.abs(minutes);
  return `${local}${minutes < 0 ? '-' : '+'}${two(Math.floor(away / 60))}:${two(away % 60)}`;
}
/** The company's own day of a moment, by the calendar of that moment: it begins
 * at `boundary`, not midnight. */
function companyDay(instant: Date, calendar: Calendar): string {
  const { zone, boundary } = calendarAt(instant, calendar.spans, calendar);
  const [hours = 0, minutes = 0] = boundary.split(':').map(Number);
  const local = Date.parse(`${companyMoment(instant, zone).slice(0, 19)}Z`);
  return new Date(local - (hours * 60 + minutes) * 60_000)
    .toISOString()
    .slice(0, 10);
}

class NotShown extends Error {}
class TooMany extends Error {}
class TimedOut extends Error {}

type Calendar = {
  readonly zone: string;
  readonly boundary: string;
  readonly spans: DaySpans;
};

/** A value an engine declares, as the column says it. */
function engineSaid(
  { said, of }: PlannedColumn & { readonly of: { readonly kind: 'engine' } },
  columns: readonly EngineColumnDeclaration[],
  row: EngineRowText | undefined,
  calendar: Calendar,
): string | boolean | null {
  const declared = columns.find(({ columnId }) => columnId === of.valueId);
  const value = declared?.value;
  const text = row?.[of.valueId] ?? null;
  if (!value) throw new NotShown();
  if (said === 'currency' || said === 'unit') {
    const beside =
      value.kind === 'money'
        ? value.currency
        : value.kind === 'quantity'
          ? value.unit
          : null;
    return typeof beside === 'object' && beside
      ? (row?.[beside.columnId] ?? null)
      : beside;
  }
  if (text === null || text === '') return null;
  if (said === 'label')
    return value.kind === 'choice'
      ? (value.options.find(({ optionId }) => optionId === text)?.label ?? null)
      : null;
  if (said === 'moment')
    return companyMoment(
      new Date(text),
      calendarAt(new Date(text), calendar.spans, calendar).zone,
    );
  return value.kind === 'yesNo' ? text === 'true' : text;
}
/** One row of an engine's source, as the program is handed it. */
function sourceRow(
  read: PlannedRead,
  source: ProvidedSource,
  rowId: string,
  row: EngineRowText,
  calendar: Calendar,
): ReadRow {
  const values: Record<string, string | boolean | null> = {};
  const links: Record<string, ReadHandle | null> = {};
  for (const column of read.columns) {
    const { key, of } = column;
    if (of.kind === 'link') {
      const stands = row[of.relationId] ?? null;
      const recordId = stands?.split(' ').at(-1);
      // Another kind of record than the design was told of.
      if (stands && stands !== `${of.typeId} ${recordId!}`)
        throw new NotShown();
      links[key] = recordId
        ? { recordId, title: row[of.titleFieldId] ?? null }
        : null;
    } else if (of.kind === 'engine')
      values[key] = engineSaid(
        { ...column, of },
        source.columns,
        row,
        calendar,
      );
  }
  return { itself: { recordId: rowId, title: null }, values, links };
}

function rowOf(
  read: PlannedRead,
  record: SemanticRecordDto,
  words: CompanyQueryDesign['words'],
  calendar: Calendar,
  figures: ReadonlyMap<string, ReadonlyMap<string, EngineRowText>>,
): ReadRow {
  // A single record can keep a field that the list as a whole shows.
  const kept = new Set(record.withheldFieldIds ?? []);
  const stored = (fieldId: string) => {
    if (kept.has(fieldId) || !Object.hasOwn(record.values, fieldId))
      throw new NotShown();
    return record.values[fieldId] ?? null;
  };
  if (record.namesOnly) throw new NotShown();
  // Every link the read names, one that only narrows it too.
  for (const { relationId } of read.links) {
    const linked = record.relationLabels?.[relationId];
    if (!linked || linked.label === NOT_VISIBLE_TO_YOU) throw new NotShown();
  }
  const values: Record<string, string | boolean | null> = {};
  const links: Record<string, ReadHandle | null> = {};
  for (const { key, said, of } of read.columns) {
    if (of.kind === 'itself') continue;
    if (of.kind === 'link') {
      const linked = record.relationLabels![of.relationId]!;
      links[key] =
        linked.recordId === null
          ? null
          : { recordId: linked.recordId, title: linked.label };
      continue;
    }
    if (of.kind === 'engine') {
      const figure = read.figures.find(
        ({ figureId }) => figureId === of.valueId,
      )!;
      values[key] = engineSaid(
        { key, said, of },
        figureColumns(figure),
        figures.get(of.valueId)?.get(record.recordId),
        calendar,
      );
      continue;
    }
    const field = words(of.fieldId);
    const value = stored(of.fieldId);
    if (value === null || value === '') {
      values[key] = null;
      continue;
    }
    if (typeof value === 'boolean') {
      values[key] = value;
      continue;
    }
    const text =
      typeof value === 'object'
        ? String((value as { instant?: unknown }).instant ?? '')
        : String(value);
    switch (said) {
      case 'label':
        values[key] = field?.labels.get(text) ?? null;
        break;
      case 'unit':
        values[key] = field?.unit ?? null;
        break;
      case 'currency': {
        const currency = field?.currency;
        const code =
          currency && 'fieldId' in currency ? stored(currency.fieldId) : null;
        values[key] =
          currency && 'code' in currency
            ? currency.code
            : typeof code === 'string' && code
              ? (words((currency as { fieldId: string }).fieldId)?.labels.get(
                  code,
                ) ?? code)
              : null;
        break;
      }
      case 'moment':
        values[key] = companyMoment(
          new Date(text),
          calendarAt(new Date(text), calendar.spans, calendar).zone,
        );
        break;
      default:
        values[key] =
          field?.kind === 'dateTimeFieldType'
            ? field.instant
              ? companyDay(new Date(text), calendar)
              : text.slice(0, 10)
            : text;
    }
  }
  const title =
    read.titleFieldId === undefined ? null : stored(read.titleFieldId);
  return {
    itself: {
      recordId: record.recordId,
      title: typeof title === 'string' && title ? title : null,
    },
    values,
    links,
  };
}

export interface CompanyReadingRequest {
  readonly pool: Pool;
  readonly view: Parameters<SemanticQueryGateway['invoke']>[0];
  readonly gateway: Gateway;
  readonly words: CompanyQueryDesign['words'];
  /** The rights to what engines declare, asked as lists ask them. */
  readonly ask: (
    company: string,
  ) => (rests: EngineRests) => Promise<AllowedRests | null>;
  readonly storage: () => StorageTargetPayloadV1;
  readonly here?: boolean;
  /** CODE-FLOW-1: a run of a workflow asks, and `gateway` and `ask` answer for
   * its robot and its approver together. It gets the whole or nothing: also a
   * read that says `onlyOwn` is refused where either is kept to a part. */
  readonly run?: boolean;
}

/**
 * Whether whoever this context stands for may ask at all: null, or why not. It
 * is decided from the trusted context alone, and before anything is read.
 */
export async function whoMayAsk(
  context: TrustedRequestContext,
  isAutomation: () => Promise<boolean>,
  /** Whether a company's code may run here: the composition says so, and
   * silence is no. */
  here: boolean,
  /** A run of a workflow: the one automation that is answered. */
  run = false,
): Promise<'notAPerson' | 'notHere' | null> {
  // DOOR-1: a program neither, until the slice that reads queries for one.
  if (whoActs(context).kind !== 'person') return 'notAPerson';
  if (!here) return 'notHere';
  // Until the process that holds no login runs a company's code.
  if (isStaffRequest(context)) return 'notHere';
  // Nor may anybody else pass as a run.
  return (await isAutomation()) === run ? null : 'notAPerson';
}

export function companyReadingDoor({
  pool,
  view,
  gateway,
  words,
  ask,
  storage,
  here = false,
  run = false,
}: CompanyReadingRequest): CompanyReadingDoor {
  const context = trustedContextForRequestRuntimeView(view);

  /** Everything a read names is shown to this person, or nothing is read. */
  const shown = async (
    company: string,
    read: PlannedRead,
  ): Promise<{ readonly own: boolean }> => {
    const queries = [
      { queryId: read.queryId, named: namedFields(read) },
      ...read.links.map(({ queryId, titleFieldId }) => ({
        queryId,
        named: [titleFieldId],
      })),
    ];
    let own = false;
    for (const { queryId, named } of queries) {
      // Asked as the list itself is: a type all companies share is asked
      // without a company, so a role held in one company alone does not open it.
      const scoped = registeredQueryFromPinnedView(view, queryId);
      if (
        !scoped ||
        (await gateway.previewEligibility(
          view,
          queryId,
          scoped.legalEntityScope ? company : null,
        )) !== 'eligible'
      )
        throw new NotShown();
      const kept = await gateway.previewWithheldFields(view, queryId, [
        company,
      ]);
      if (named.some((fieldId) => kept.has(fieldId))) throw new NotShown();
      if (await gateway.previewOwnRecordsOnly(view, queryId, [company])) {
        // Worked out from a part, it would say something false.
        if (!read.onlyOwn || run) throw new NotShown();
        own = true;
      }
    }
    return { own };
  };

  const onSnapshot = <T>(work: (client: PoolClient) => Promise<T>) =>
    withTrustedRequestRead(
      pool,
      context,
      (client) => work(client),
      MODULE_RUNTIME_READ_ROLE,
    );
  /** Every right an engine's rows rest on, whole; what keeps the person to
   * their own is taken only by a read that says so. */
  const engineRights = async (
    company: string,
    read: PlannedRead,
    rests: readonly EngineRests[],
  ) => {
    const own = await everyRight(ask(company), rests);
    if (!own || (own.size > 0 && (!read.onlyOwn || run))) throw new NotShown();
    return own;
  };
  const engineRows = async (
    company: string,
    { read }: AskedRead,
    source: ProvidedSource,
    calendar: Calendar,
    remaining: () => number,
  ): Promise<readonly ReadRow[]> => {
    if (remaining() <= 0) throw new TimedOut();
    const own = await engineRights(company, read, engineRestsOf(read));
    const rows = await onSnapshot((client) =>
      readEngineSource(
        { client, view, storage: storage(), company, own, remaining },
        source,
        // Only what is known for every row can be read here at all.
        source.columns.filter(({ known }) => known !== 'shown'),
        read.most,
      ),
    );
    if (rows === 'refused') throw new NotShown();
    if (rows === 'tooMany') throw new TooMany();
    return [...rows].map(([rowId, row]) =>
      sourceRow(read, source, rowId, row, calendar),
    );
  };

  const list = async (
    company: string,
    { read, only }: AskedRead,
    calendar: Calendar,
    remaining: () => number,
  ): Promise<readonly ReadRow[]> => {
    const definition = registeredQueryFromPinnedView(view, read.queryId);
    if (!definition) throw new NotShown();
    const scope = definition.legalEntityScope;
    const links = new Set(read.links.map(({ relationId }) => relationId));
    const byLink = only.filter(({ of }) => links.has(of));
    const byChoice = only.filter(({ of }) => !links.has(of));
    const whole = definition.exportMaximumResultCount !== undefined;
    const request = (cursor: string | null) => ({
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: read.queryId,
      arguments: {
        includeArchived: false,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
        list: {
          cursor,
          ...(byChoice.length && {
            fieldFilters: byChoice.map(({ of, value }) => ({
              fieldId: of,
              value,
            })),
          }),
          ...(byLink[0] && {
            referenceScope: {
              relationId: byLink[0].of,
              recordId: byLink[0].value,
            },
          }),
          matchMode: 'substring',
          ...(whole && { outputMode: 'export' }),
          pageSize: read.most,
          relationLabels: read.links.map(
            ({ relationId, queryId, titleFieldId }) => ({
              fieldId: titleFieldId,
              queryId,
              relationId,
            }),
          ),
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          search: '',
          sort: [],
        },
      },
    });
    const found: SemanticRecordDto[] = [];
    let cursor: string | null = null;
    do {
      if (remaining() <= 0) throw new TimedOut();
      const answer: SemanticQueryResultEnvelope = await gateway.invoke(
        view,
        request(cursor),
      );
      if (answer.outcome !== 'exact' || !answer.listCoverage)
        throw new NotShown();
      found.push(...answer.records);
      cursor = answer.listCoverage.hasMore
        ? answer.listCoverage.nextCursor
        : null;
      // An export never pages: what is over its limit is over ours.
      if (
        found.length > read.most ||
        (answer.listCoverage.hasMore && (whole || found.length >= read.most))
      )
        throw new TooMany();
    } while (cursor !== null);
    const figures = new Map<string, ReadonlyMap<string, EngineRowText>>();
    for (const figure of read.figures) {
      const own = await engineRights(company, read, [figure.rests]);
      const rows = await onSnapshot((client) =>
        readEngineFigure(
          { client, view, storage: storage(), company, own, remaining },
          figure,
          found.map(({ recordId }) => recordId),
        ),
      );
      if (rows === 'refused') throw new NotShown();
      if (rows === 'tooMany') throw new TooMany();
      figures.set(figure.figureId, rows);
    }
    return found
      .map((record) => rowOf(read, record, words, calendar, figures))
      .sort((a, b) => (a.itself.recordId < b.itself.recordId ? -1 : 1));
  };

  return {
    tenant: context.tenantId,
    person: context.principalId,
    mayAsk: () =>
      whoMayAsk(
        context,
        () =>
          withTrustedRequestRead(
            pool,
            context,
            async (client) =>
              (
                await client.query<{ found: boolean }>(
                  `SELECT EXISTS (SELECT FROM platform.workflow_definitions
                   WHERE tenant_id=$1 AND environment_id=$2 AND automation_principal_id=$3) AS found`,
                  [
                    context.tenantId,
                    context.environmentId,
                    context.principalId,
                  ],
                )
              ).rows[0]?.found !== false,
          ),
        here,
        run,
      ),
    reader: run ? 'run' : 'person',
    async read(company, asked, remaining): Promise<CompanyReading> {
      try {
        return await withReadSnapshot(pool, async () => {
          let onlyOwn = false;
          for (const { read } of asked) {
            onlyOwn =
              (await engineRights(company, read, engineRestsOf(read))).size >
                0 || onlyOwn;
            if (!read.source)
              onlyOwn = (await shown(company, read)).own || onlyOwn;
          }
          const calendar = await withTrustedRequestRead(
            pool,
            context,
            async (client) => ({
              ...(await companyAccountHorizon(client, company)),
              spans: await daySpans(client, company),
            }),
          );
          const reads: (readonly ReadRow[])[] = [];
          for (const one of asked)
            reads.push(
              one.read.source
                ? await engineRows(
                    company,
                    one,
                    one.read.source,
                    calendar,
                    remaining,
                  )
                : await list(company, one, calendar, remaining),
            );
          return {
            kind: 'read',
            asAt: calendar.readInstant,
            day: calendar.businessDate,
            onlyOwn,
            reads,
          };
        });
      } catch (error) {
        if (error instanceof ReadSnapshotPolicyChangedError)
          return { kind: 'refused', reason: 'changed' };
        if (error instanceof TooMany)
          return { kind: 'refused', reason: 'tooManyRows' };
        if (error instanceof TimedOut)
          return { kind: 'refused', reason: 'tooLong' };
        if (
          error instanceof NotShown ||
          error instanceof SemanticQueryPolicyDeniedError
        )
          return { kind: 'refused', reason: 'notShown' };
        throw error;
      }
    },
  };
}

/** Every field and link the read itself names, and what its records are
 * called. */
const namedFields = (read: PlannedRead): readonly string[] => [
  ...read.named,
  ...read.links.map(({ relationId }) => relationId),
];

/** The queries of one request: the design's, and one page's questions. */
export function companyQueriesOf(
  request: Omit<CompanyReadingRequest, 'words'> &
    LogicBlockOptions & {
      readonly design: CompanyQueryDesign;
    },
) {
  const { design } = request;
  const through = (view: RequestRuntimeView) =>
    companyReadingDoor({ ...request, view, words: design.words });
  const live = through(request.view);
  // QUERY-TRIAL-1: the release that runs knows nothing of what a draft alone
  // reads; without it a figure ended in an error, and rows were told as none.
  const drafts = new WeakMap<PlannedRead, LogicBlockDefinition>();
  const door: CompanyReadingDoor = {
    ...live,
    read: (company, asked, remaining) => {
      const draft = asked[0] && drafts.get(asked[0].read);
      return (
        draft
          ? through(viewWithEngines(request.view, design.engines(draft)))
          : live
      ).read(company, asked, remaining);
    },
  };
  const page = companyQuestions({
    door,
    ...(request.execute && { execute: request.execute }),
  });
  return {
    of: design.queries.of,
    ids: design.queries.ids,
    planned: (block: LogicBlockDefinition) => {
      const plan = design.planned(block);
      if (typeof plan === 'object')
        for (const read of plan.reads) drafts.set(read, block);
      return plan;
    },
    ...page,
  };
}
