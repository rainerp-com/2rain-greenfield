/**
 * COPY-RECORD-1 behind the catalogue: a new record from what one says now, with
 * its lines. What goes along the design says (`record-copy.ts`); here it is read
 * as the person who presses, and handed to the one writer of a record with its
 * lines (`record-with-lines.ts`), which looks, says what the design would write
 * otherwise, and makes all of it once or nothing. Nothing here writes.
 */
import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import { canonicalizeAndHash } from '@north-star/canonical-model';
import { SavedDateTimeSchema } from '../../canonical-model/src/date-time-field.js';
import {
  pinnedRecordCopies,
  type BoundRecordCopy,
} from '../../canonical-model/src/record-copy.js';
import { isStartingValue } from '../../canonical-model/src/starting-value-schema.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import {
  linesWords,
  placeWords,
  RECORD_WITH_LINES_LIMITS,
  type GivenDifference,
  type GivenPlace,
  type RecordWithLinesGateway,
  type RecordWithLinesReady,
  type RecordWithLinesRefused,
  type RecordWithLinesRequest,
  type RecordWithLinesThere,
} from '../../runtime/src/record-with-lines.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  MAXIMUM_RELATION_TARGETS,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { designWords } from './design-words.js';
import { surfacesOf } from './page-labels.js';
import { recordChoices } from './record-choices.js';
import {
  recordLabel,
  recordLabelFields,
  UNOPENABLE_RECORD,
} from './record-labels.js';
import type {
  StepAnswers,
  StepDone,
  StepEngine,
  StepPart,
  StepRecord,
  StepRefused,
  StepThing,
  StepYes,
} from './step-engines.js';
import { stepRecord } from './step-record.js';

type Values = Record<string, ImmutableJsonValue>;
type Kind = BoundRecordCopy['kinds'][number];
interface Row {
  readonly values: Values;
  readonly links: Record<string, string>;
}
/** What this person's copy takes along, before the design is asked. */
interface Taken {
  readonly rows: readonly (readonly Row[])[];
  /** Withheld from them, or leading where they may not go; a sentence each. */
  readonly left: readonly string[];
  /** Where a price that goes along came from, as its line keeps it. */
  readonly origins: readonly {
    readonly at: string;
    readonly row: readonly [string, string, string];
  }[];
}

/** So often what the setup writes itself is left to it, one after the other: a
 * value may start from another one that started anew. */
const TURNS = 4;
const MOST_CHOICES = 50;
/** As the lists and their files say it (`NAME_NOT_SHOWN`). */
const notShown = (names: readonly string[]) =>
  `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}` : names[0]!} ${names.length > 1 ? 'are' : 'is'} not shown to you, so ${names.length > 1 ? 'they do' : 'it does'} not go along.`;
/** What the yes needs to ask for the very same again, as its review found it:
 * which values were left to the design, by kind, column and lines from and to.
 * It comes back from a browser. So it only says what to try: what is written is
 * compared with what was agreed to before it is kept. */
const ReviewedSchema = z.strictObject({
  copy: z.string(),
  seen: z.string(),
  parts: z.string(),
  left: z.array(
    z.tuple([
      z.int().nonnegative(),
      z.string(),
      z.array(z.tuple([z.int().positive(), z.int().positive()])),
    ]),
  ),
});
type Reviewed = z.infer<typeof ReviewedSchema>;
/** Longer than this it does not travel, and the yes looks for itself. */
const MOST_PROOF = 64 * 1024;
const reviewedOf = (proof: string | null | undefined): Reviewed | null => {
  if (!proof || proof.length > MOST_PROOF) return null;
  try {
    return ReviewedSchema.safeParse(JSON.parse(proof)).data ?? null;
  } catch {
    return null;
  }
};
const leftIn = (
  rows: readonly (readonly { readonly anew: readonly string[] }[])[],
): Reviewed['left'] =>
  rows.flatMap((own, kind) => {
    const by = new Map<string, [number, number][]>();
    for (const [index, { anew }] of own.entries())
      for (const id of anew) {
        const runs = by.get(id) ?? [];
        const last = runs.at(-1);
        if (last?.[1] === index) last[1] = index + 1;
        else runs.push([index + 1, index + 1]);
        by.set(id, runs);
      }
    return [...by].map(([id, runs]): Reviewed['left'][number] => [
      kind,
      id,
      runs,
    ]);
  });
const said = (sentence: string): StepRefused => ({
  kind: 'refused',
  reason: 'said',
  sentence,
});
/** A moment as somebody would type it again: the time of its place, and which
 * of two where the clock was set back. The create works out the rest. */
const whole = (value: ImmutableJsonValue): ImmutableJsonValue => {
  const saved = SavedDateTimeSchema.safeParse(value);
  if (!saved.success) return value;
  const { schemaVersion, civil, offsetSeconds, zone, zoneSource } = saved.data;
  return {
    schemaVersion,
    civil,
    offsetSeconds,
    ...(zoneSource.kind === 'perRecordIana' && { zone }),
  };
};
const keyOf = ({
  entityId,
  columnId,
  line,
}: Pick<GivenPlace, 'entityId' | 'columnId' | 'line'>) =>
  JSON.stringify([entityId, columnId, line]);

export function copyRecordEngine({
  operationGateway,
  queryGateway,
  records,
  readTogether,
}: {
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'previewTaskEligibility'
  >;
  readonly queryGateway: SemanticQueryGateway;
  readonly records: RecordWithLinesGateway;
  /** Many reads of one person as one: their rights are read once for all of
   * them, and all is read again when those moved meanwhile. */
  readonly readTogether: <T>(work: () => Promise<T>) => Promise<T>;
}): StepEngine {
  const copiesOf = (view: RequestRuntimeView, entityId: string) =>
    pinnedRecordCopies(view.projections.surface.payload).filter(
      (one) => one.entityId === entityId,
    );
  const createOf = (view: RequestRuntimeView, entityId: string) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (op) =>
        op.lifecycle === 'active' &&
        op.effect.kind === 'createRecordEffect' &&
        op.effect.entity.targetId === entityId,
    );
  /** The right to add the record and every kind of its lines that goes along. */
  const mayMake = async (
    view: RequestRuntimeView,
    { kinds }: BoundRecordCopy,
    company: string | null,
  ) => {
    const creates = kinds.map(({ entityId }) => createOf(view, entityId));
    return (
      creates.every((one) => one !== undefined) &&
      (await operationGateway.previewTaskEligibility(
        view,
        creates.map((one) => one!.operationId),
        company,
      )) === 'eligible'
    );
  };
  const standing = async (view: RequestRuntimeView, thing: StepThing) => {
    const found: BoundRecordCopy[] = [];
    for (const copy of copiesOf(view, thing.entityId!))
      if (await mayMake(view, copy, thing.company)) found.push(copy);
    return found;
  };

  /** Of these lines, the ones that are no part of another line. */
  const standAlone = async (
    view: RequestRuntimeView,
    company: string | null,
    entityId: string,
    partOf: string,
    lines: readonly SemanticRecordDto[],
  ): Promise<readonly SemanticRecordDto[]> => {
    const alone: SemanticRecordDto[] = [];
    for (const line of lines) {
      const row = await stepRecord(
        queryGateway,
        view,
        { entityId, recordId: line.recordId, company, rowId: null },
        [partOf],
      );
      const { recordId, label } = row?.relationLabels?.[partOf] ?? {};
      if (!recordId && !label) alone.push(line);
    }
    return alone;
  };

  /** The lines of one kind, in their own order; null: not theirs to read. */
  const linesOf = async (
    view: RequestRuntimeView,
    thing: StepThing,
    { entityId, relationId }: Kind,
  ): Promise<readonly SemanticRecordDto[] | null> => {
    const queries = (
      view.projections.query.payload as unknown as {
        readonly queries: readonly {
          readonly queryId: string;
          readonly queryType: string;
          readonly lifecycle: string;
          readonly sourceEntityId: string;
          readonly readModel?: unknown;
          readonly maximumResultCount: number;
          readonly legalEntityScope?: {
            readonly cardinality: string;
            readonly operand: { readonly parameterId: string };
          };
        }[];
      }
    ).queries.filter(
      (one) =>
        one.queryType === 'list' &&
        one.lifecycle === 'active' &&
        one.sourceEntityId === entityId &&
        one.readModel === undefined,
    );
    const editor = surfacesOf(view)
      .map(
        ({ documentEditor }) =>
          documentEditor as
            | {
                readonly parentRelationId?: string;
                readonly lineQueryId?: string;
                readonly lineNumberFieldId?: string;
              }
            | undefined,
      )
      .find((one) => one?.parentRelationId === relationId);
    const [, local] = entityId.split(':entity.');
    const query =
      queries.find(({ queryId }) => queryId === editor?.lineQueryId) ??
      queries.find(({ queryId }) =>
        queryId.endsWith(`:query.${local!}_list`),
      ) ??
      queries[0];
    if (!query) return null;
    const scope = query.legalEntityScope;
    const found: SemanticRecordDto[] = [];
    let cursor: string | null = null;
    try {
      do {
        const page: ReturnType<
          typeof requireSharedListResult<SemanticRecordDto>
        > = requireSharedListResult<SemanticRecordDto>(
          await queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
              ...(scope && {
                [scope.operand.parameterId]:
                  scope.cardinality === 'exactlyOne'
                    ? thing.company
                    : [thing.company],
              }),
              includeArchived: false,
              list: {
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                cursor,
                matchMode: 'substring',
                pageSize: query.maximumResultCount,
                search: '',
                sort: [],
                relationLabels: [],
                parentScope: { relationId, recordId: thing.recordId },
              },
            },
          } as never),
        );
        const { records: some, listCoverage } = page;
        // Never all lines of the type where one record's were asked for.
        if (listCoverage.parentScope?.recordId !== thing.recordId)
          throw new Error('The lines were not read of one record.');
        found.push(...some);
        cursor = listCoverage.nextCursor;
        // One too many is enough for the writer to say so.
      } while (cursor && found.length <= RECORD_WITH_LINES_LIMITS.lines);
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError) return null;
      throw error;
    }
    const numberId =
      editor?.lineNumberFieldId ??
      `${entityId.replace(':entity.', ':field.')}_line_number`;
    const at = ({ values }: SemanticRecordDto) => {
      const number = Number(values[numberId] ?? Number.NaN);
      return Number.isNaN(number) ? Number.POSITIVE_INFINITY : number;
    };
    return found
      .map((row, index) => ({ row, index }))
      .sort((a, b) => {
        const [one, other] = [at(a.row), at(b.row)];
        return one === other ? a.index - b.index : one - other;
      })
      .map(({ row }) => row);
  };

  const read = async (
    view: RequestRuntimeView,
    thing: StepThing,
    copy: BoundRecordCopy,
    first: SemanticRecordDto,
  ): Promise<Taken> => {
    const name = (id: string) => copy.labels[id] ?? id;
    const { company } = thing;
    const left: string[] = [];
    const origins: Taken['origins'][number][] = [];
    /** Each linked record is opened once; null: archived, or not theirs. */
    const opened = new Map<string, Promise<SemanticRecordDto | null>>();
    const open = (entityId: string, recordId: string) => {
      const key = `${entityId} ${recordId}`;
      const found =
        opened.get(key) ??
        stepRecord(queryGateway, view, {
          entityId,
          recordId,
          company,
          rowId: null,
        });
      opened.set(key, found);
      return found;
    };
    const rows: Row[][] = [];
    for (const kind of copy.kinds) {
      const own: Row[] = [];
      rows.push(own);
      const all =
        kind.relationId === null ? [first] : await linesOf(view, thing, kind);
      if (!all) {
        left.push(notShown([kind.label]));
        continue;
      }
      // SETS-1: the parts of a line that goes along are written with it, from
      // its list as it is today; taken along too they would stand twice.
      const lines = kind.partOf
        ? await standAlone(view, company, kind.entityId, kind.partOf, all)
        : all;
      if (lines.length < all.length)
        left.push(
          `${String(all.length - lines.length)} of ${kind.label} ${all.length - lines.length === 1 ? 'is a part' : 'are parts'} of another line: ${all.length - lines.length === 1 ? 'it is' : 'they are'} written anew with that line, as its list is today.`,
        );
      if (lines.length > RECORD_WITH_LINES_LIMITS.lines) {
        // The writer says it in its own words; the links need not be read.
        own.push(...lines.map(() => ({ values: {}, links: {} })));
        continue;
      }
      const contract = createOf(view, kind.entityId)!.inputContract!;
      const fields = kind.fields.filter((id) =>
        contract.writableFieldIds.includes(id),
      );
      const links = kind.links.filter(
        ({ relationId, text }) =>
          !text &&
          contract.relationInputs.some((one) => one.relationId === relationId),
      );
      const chosen = kind.links.filter(
        ({ relationId, text }) =>
          text && contract.writableFieldIds.includes(relationId),
      );
      const hidden = new Set<string>();
      const closed = new Map<string, number[]>();
      for (const [index, line] of lines.entries()) {
        const values: Values = {};
        for (const id of fields) {
          const value = line.values[id];
          if (value === undefined || line.withheldFieldIds?.includes(id))
            hidden.add(id);
          else if (value !== null && value !== '') values[id] = whole(value);
        }
        const linked: Record<string, string> = {};
        const shut = (id: string) =>
          closed.set(id, [...(closed.get(id) ?? []), index + 1]);
        for (const { relationId: id, entityId, required } of chosen) {
          const value = line.values[id];
          if (value === undefined || line.withheldFieldIds?.includes(id))
            hidden.add(id);
          else if (typeof value === 'string' && value)
            if (required || (await open(entityId, value))) values[id] = value;
            else shut(id);
        }
        for (let at = 0; at < links.length; at += MAXIMUM_RELATION_TARGETS) {
          const some = links.slice(at, at + MAXIMUM_RELATION_TARGETS);
          const row = await stepRecord(
            queryGateway,
            view,
            {
              entityId: kind.entityId,
              recordId: line.recordId,
              company,
              rowId: null,
            },
            some.map(({ relationId }) => relationId),
          );
          for (const { relationId, entityId, required } of some) {
            const { recordId, label } = row?.relationLabels?.[relationId] ?? {};
            if (!recordId && !label) continue;
            // One that must be filled goes along all the same: the writer then
            // says which line cannot stand, and why.
            if (recordId && (required || (await open(entityId, recordId))))
              linked[relationId] = recordId;
            else shut(relationId);
          }
        }
        own.push({ values, links: linked });
        for (const rule of contract.resolvedValues ?? []) {
          if (values[rule.fieldId] === undefined) continue;
          const from = await originOf(view, line, rule, open);
          if (from)
            origins.push({
              at: keyOf({
                entityId: kind.entityId,
                columnId: rule.fieldId,
                line: kind.relationId === null ? null : index + 1,
              }),
              row: [
                kind.relationId === null
                  ? ''
                  : `${kind.label} ${String(index + 1)}`,
                name(rule.fieldId),
                from,
              ],
            });
        }
      }
      if (hidden.size)
        left.push(
          notShown(
            [...hidden].map((id) =>
              kind.relationId === null
                ? name(id)
                : `${kind.label}: ${name(id)}`,
            ),
          ),
        );
      for (const [id, at] of closed)
        left.push(
          `${name(id)}${kind.relationId === null ? '' : ` (${kind.label} ${linesWords(at)})`} leads to a record that is archived or that you cannot open, so it is left empty.`,
        );
    }
    return { rows, left, origins };
  };

  /** Where a price stood when it was filled in, with its end. A price list may
   * be for one customer, and be over by now. */
  const originOf = async (
    view: RequestRuntimeView,
    line: SemanticRecordDto,
    rule: NonNullable<
      NonNullable<
        ReturnType<typeof parsePinnedOperationCatalog>[number]['inputContract']
      >['resolvedValues']
    >[number],
    open: (
      entityId: string,
      recordId: string,
    ) => Promise<SemanticRecordDto | null>,
  ): Promise<string | null> => {
    const value = (id: string) =>
      line.withheldFieldIds?.includes(id) ? undefined : line.values[id];
    const basis = value(rule.basisFieldId);
    if (typeof basis !== 'string' || !basis) return null;
    if (isStartingValue(rule)) return rule.prices ? basis : null;
    if (basis === rule.basis.override) return 'typed by hand';
    const [entry, table] = [rule.sourceRowFieldId, rule.tableFieldId].map(
      value,
    );
    if (typeof entry !== 'string' || typeof table !== 'string') return null;
    const [row, list] = [
      await open(rule.rows.entityId, entry),
      await open(rule.tables.entityId, table),
    ];
    // Archived since, or not theirs to open: that it had one is said.
    if (!row || !list) return `a price list: ${UNOPENABLE_RECORD}`;
    const end =
      rule.selectionPolicy &&
      row.values[rule.selectionPolicy.rowRange.toFieldId];
    return `price list “${recordLabel(list, recordLabelFields(view, rule.tables.entityId))}”${typeof end === 'string' && end ? `, until ${end.slice(0, 10)}` : ''}`;
  };

  /** The new record as it is asked for, each value in its place. */
  const askingFor = (
    view: RequestRuntimeView,
    thing: StepThing,
    copy: BoundRecordCopy,
    taken: Taken,
    answers: StepAnswers,
    key: string,
  ) => {
    const rows = taken.rows.map((own) =>
      own.map(({ values, links }) => ({
        values: { ...values },
        links: { ...links },
        /** Left to the design: the writer tells it beside its own. */
        anew: [] as string[],
      })),
    );
    const header = rows[0]![0]!;
    if (copy.asksField && answers.name)
      header.values[copy.asksField] = answers.name;
    if (copy.asksLink && answers.to)
      (copy.asksLink.includes(':field.') ? header.values : header.links)[
        copy.asksLink
      ] = answers.to;
    if (copy.backLink)
      (copy.backLink.includes(':field.') ? header.values : header.links)[
        copy.backLink
      ] = thing.recordId!;
    // What the person just said themselves is not asked anew.
    const saidNow = (id: string) =>
      (id === copy.asksLink && !!answers.to) ||
      (id === copy.asksField && !!answers.name) ||
      id === copy.backLink;
    const ruled = copy.kinds.map(
      ({ entityId }) =>
        new Set(
          (createOf(view, entityId)!.inputContract!.resolvedValues ?? []).map(
            ({ fieldId }) => fieldId as string,
          ),
        ),
    );
    const rowAt = ({ entityId, line }: GivenPlace) =>
      rows[copy.kinds.findIndex((one) => one.entityId === entityId)]?.[
        (line ?? 1) - 1
      ];
    return {
      rows,
      ruled,
      saidNow,
      rowAt,
      /** Leaves one to the design; false where it was left already, or where
       * the design has nothing to say. */
      leave: (kind: number, line: number, id: string): boolean => {
        const row = rows[kind]?.[line - 1];
        if (
          !row ||
          !ruled[kind]!.has(id) ||
          row.anew.includes(id) ||
          !(id in row.values || id in row.links)
        )
          return false;
        row.anew.push(id);
        return true;
      },
      request: (): RecordWithLinesRequest => ({
        entityId: copy.entityId,
        company: thing.company!,
        key,
        channel: 'UI',
        ...header,
        lines: copy.kinds.flatMap(({ entityId, relationId }, at) =>
          relationId !== null && rows[at]!.length
            ? [{ entityId, parentRelationId: relationId, rows: rows[at]! }]
            : [],
        ),
      }),
    };
  };

  /** The design as the new record would stand by it, asked as often as leaving
   * a value to it changes another one. */
  const asked = async (
    view: RequestRuntimeView,
    copy: BoundRecordCopy,
    {
      rows,
      ruled,
      saidNow,
      rowAt,
      leave,
      request,
    }: ReturnType<typeof askingFor>,
  ) => {
    const leaveAt = ({ entityId, columnId, line }: GivenPlace) =>
      leave(
        copy.kinds.findIndex((one) => one.entityId === entityId),
        line ?? 1,
        columnId ?? '',
      );
    // All that the design fills in by itself is asked of it at once: one look
    // finds what is different today, on every line.
    let together = false;
    if (copy.starts === 'asToday')
      for (const [at, own] of rows.entries())
        for (const line of own.keys())
          for (const id of ruled[at]!)
            if (!(at === 0 && saidNow(id)))
              together = leave(at, line + 1, id) || together;
    /** Not theirs to set: these stay with the design, whatever it says. */
    const notTheirs = new Set<string>();
    for (let turn = 0; ; turn += 1) {
      const found = await records.look(view, request());
      if (found.status === 'doubts' && together) {
        // It cannot stand like that. What stands in the way is said of the
        // record as it was, with each value left to the design by itself.
        together = false;
        for (const row of rows.flat()) row.anew.length = 0;
        continue;
      }
      if (found.status === 'doubts') {
        const own = found.doubts.filter((doubt) => doubt.ownWouldDo);
        const less = own.filter(leaveAt);
        if (turn >= TURNS || !less.length) return found;
        for (const one of less) notTheirs.add(keyOf(one));
        continue;
      }
      if (found.status !== 'ready' || copy.starts === 'asTheyWere')
        return found;
      // The setup has none of its own today: what stood on the first one stays.
      const none = found.anew.filter(
        (one) => one.empty && !notTheirs.has(keyOf(one)),
      );
      for (const one of none) {
        const { anew } = rowAt(one)!;
        anew.splice(anew.indexOf(one.columnId!), 1);
      }
      if (none.length) continue;
      const less = found.differs.filter(
        (one) =>
          turn < TURNS &&
          one.kept === 'given' &&
          !(one.line === null && saidNow(one.columnId ?? '')) &&
          leaveAt(one),
      );
      if (!less.length) return found;
    }
  };

  /** The new record and its lines as they will stand, then what a person has to
   * know of them. */
  const partsOf = (
    copy: BoundRecordCopy,
    ready: RecordWithLinesReady,
    taken: Taken,
  ): StepPart[] => {
    // At the old prices only what is not theirs to set is left to the setup.
    const notTheirs = copy.starts === 'asTheyWere' ? ready.anew : [];
    const left = new Set(ready.anew.map(keyOf));
    const where = (place: GivenPlace) =>
      placeWords({ ...place, column: null }) || ready.type;
    const changed = ready.differs.filter(
      (one) =>
        one.kept === 'ours' && left.has(keyOf(one)) && one.given !== one.ours,
    );
    const stays = ready.differs.filter(({ kept }) => kept === 'given');
    const pairs = (
      title: string,
      heads: readonly [string, string],
      rows: readonly GivenDifference[],
    ): StepPart[] =>
      rows.length
        ? [
            {
              kind: 'table',
              title,
              columns: [
                { label: 'Where' },
                { label: 'What' },
                ...heads.map((label) => ({ label, figures: true as const })),
              ],
              rows: rows.map((one) => [
                where(one),
                one.column ?? '',
                one.given,
                one.ours,
              ]),
            },
          ]
        : [];
    /** Each column once, with its lines. */
    const listed = (places: readonly GivenPlace[]) => {
      const by = new Map<string, { name: string; lines: number[] }>();
      for (const { kind, column, line, columnId } of places) {
        const one = by.get(`${kind ?? ''} ${columnId ?? ''}`) ?? {
          name: `${column ?? ''}${kind ? ` (${kind}` : ''}`,
          lines: [],
        };
        if (line !== null) one.lines.push(line);
        by.set(`${kind ?? ''} ${columnId ?? ''}`, one);
      }
      return [...by.values()].map(({ name, lines }) =>
        lines.length ? `${name} ${linesWords(lines)})` : name,
      );
    };
    // A price of a list that goes along says which list, and until when.
    // One that is left to the setup is not that price any more.
    const origins =
      copy.starts === 'asTheyWere'
        ? taken.origins.filter(({ at }) => !left.has(at))
        : [];
    const sentences = [
      ...(changed.length
        ? [
            `${String(changed.length)} ${changed.length === 1 ? 'value is' : 'values are'} of today and not as on the first one.`,
          ]
        : copy.starts === 'asToday'
          ? ['Nothing your setup fills in is different today.']
          : []),
      ...(ready.unfound.length
        ? [
            `Your setup has none today for ${listed(ready.unfound).join(', ')}, so what stood on the first one stays.`,
          ]
        : []),
      ...(notTheirs.length
        ? [
            `You may not set ${listed(notTheirs).join(', ')} to what it was, so your setup’s own is taken.`,
          ]
        : []),
      ...taken.left,
      ...(copy.anew.length
        ? [`These start anew, by your setup: ${copy.anew.join(', ')}.`]
        : []),
      ...(copy.without.length
        ? [`Lines that stay behind, by your setup: ${copy.without.join(', ')}.`]
        : []),
      ...(copy.below ? ['Lines that belong to a line stay behind.'] : []),
    ];
    return [
      ...pairs(
        'What is different today',
        ['On the first one', 'Today'],
        changed,
      ),
      ...pairs(
        'What stays, though your setup says something else today',
        ['It stays', 'Your setup today'],
        stays,
      ),
      ...(origins.length
        ? [
            {
              kind: 'table' as const,
              title: 'Where these prices came from',
              columns: [
                { label: 'Where' },
                { label: 'What' },
                { label: 'From' },
              ],
              rows: origins.map(({ row }) => row),
            },
          ]
        : []),
      ...(sentences.length
        ? [{ kind: 'follows' as const, title: 'To know', sentences }]
        : []),
      {
        kind: 'facts',
        rows: ready.record.cells.map(({ column, value }) => ({
          label: column,
          value,
        })),
      },
      ...ready.lines
        .filter(({ rows }) => rows.length)
        .map(({ kind, rows }): StepPart => {
          const columns = [
            ...new Set(rows.flatMap(({ cells }) => cells.map((c) => c.column))),
          ];
          return {
            kind: 'table',
            title: `${kind}: ${String(rows.length)}`,
            columns: [
              { label: 'Line' },
              ...columns.map((label) => ({ label })),
            ],
            rows: rows.map(({ cells }, at) => [
              String(at + 1),
              ...columns.map(
                (column) =>
                  cells.find((cell) => cell.column === column)?.value ?? '',
              ),
            ]),
          };
        }),
    ];
  };

  const madeOf = (
    entityId: string,
    { type, record }: Pick<RecordWithLinesThere, 'type' | 'record'>,
  ): StepDone => ({
    kind: 'done',
    says: [
      record
        ? `${type} ${record.label} was made.`
        : `A ${type} was made that you may not open.`,
    ],
    ...(record && {
      made: [{ entityId, recordId: record.recordId, label: record.label }],
    }),
  });

  return Object.freeze({
    kind: 'copyRecord',
    may: async (
      view: RequestRuntimeView,
      thing: StepThing,
      answers: StepAnswers,
    ) => {
      for (const copy of copiesOf(view, thing.entityId!))
        if (
          (!answers.copy || answers.copy === copy.id) &&
          (await mayMake(view, copy, thing.company))
        )
          return true;
      return false;
    },
    there: async (view: RequestRuntimeView, thing: StepThing) =>
      thing.company !== null && (await standing(view, thing)).length
        ? {}
        : null,
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
      answers: StepAnswers,
      { filled, search, requestKey, proof },
    ): ReturnType<StepEngine['read']> {
      const first = await stepRecord(queryGateway, view, thing);
      if (!first || thing.company === null)
        return { kind: 'refused', reason: 'notFound' };
      const all = await standing(view, thing);
      const [only, ...more] = all;
      if (!only) return { kind: 'refused', reason: 'notAllowed' };
      const copy =
        all.find(({ id }) => id === answers.copy) ??
        (!answers.copy && !more.length ? only : undefined);
      if (answers.copy && !copy)
        return { kind: 'refused', reason: 'unavailable' };
      const type = designWords(view, thing.entityId!).own;
      const from: StepRecord = {
        entityId: thing.entityId!,
        recordId: thing.recordId!,
        label: recordLabel(first, recordLabelFields(view, thing.entityId!)),
      };
      const about: StepPart = {
        kind: 'facts',
        rows: [
          { label: `Made from ${type}`, value: from },
          ...(copy ? [{ label: 'Which copy', value: copy.label }] : []),
        ],
      };
      if (!filled || !copy) {
        const link = copy?.asksLink && copy.asksType;
        const name = (id: string) => copy?.labels[id] ?? id;
        const offered = link
          ? await recordChoices(
              queryGateway,
              view,
              link,
              [search.to ?? ''],
              answers.to ? [answers.to] : [],
              thing.company,
              MOST_CHOICES,
            )
          : [];
        const text = copy?.asksField;
        const now =
          text && copy.kinds[0]!.fields.includes(text)
            ? first.values[text]
            : undefined;
        return {
          kind: 'ask',
          parts: [about],
          starts: {
            ...(!more.length && { copy: only.id }),
            ...(typeof now === 'string' && { name: now }),
          },
          choices: {
            copy: all.map(({ id, label }) => ({ id, label })),
            to: offered,
          },
          ...(copy && {
            closed: {
              ...(!more.length && { copy: copy.label }),
              ...(!link && { to: 'Not asked for this copy.' }),
              ...(!text && { name: 'Not asked for this copy.' }),
            },
          }),
          hints: [
            ...(copy && link
              ? [
                  `“For which one” is ${name(copy.asksLink!)} of the new one.${copy.kinds[0]!.links.some(({ relationId }) => relationId === copy.asksLink) ? ' Left empty, it stays the one of the first.' : ''}`,
                ]
              : []),
            ...(copy && text
              ? [`“What it is called” is ${name(text)} of the new one.`]
              : []),
            ...(offered.length >= MOST_CHOICES
              ? ['There are more. Search to find another one.']
              : []),
          ],
          problem: filled ? 'Say which copy it is.' : null,
        };
      }
      const taken = await readTogether(() => read(view, thing, copy, first));
      const ask = askingFor(
        view,
        thing,
        copy,
        taken,
        answers,
        requestKey ?? randomUUID(),
      );
      const doubtful = ({
        type: of,
        doubts,
      }: Pick<
        Extract<RecordWithLinesRefused, { readonly status: 'doubts' }>,
        'type' | 'doubts'
      >): StepRefused => ({
        kind: 'refused',
        reason: 'doubts',
        parts: [
          {
            kind: 'table',
            title: 'What stands in the way',
            columns: [{ label: 'Where' }, { label: 'Why' }],
            rows: doubts.map((one) => [placeWords(one) || of, one.reason]),
          },
        ],
      });
      const partsNow = (ready: RecordWithLinesReady) => [
        about,
        ...partsOf(copy, ready, taken),
      ];
      // The writer's own mark holds every value, link, difference and rule;
      // beside it stands all that the page says, also of the first record.
      const agreedTo = (seen: string, parts: readonly StepPart[]) => ({
        copy: copy.id,
        seen,
        parts: canonicalizeAndHash(parts as never).contentHash,
      });
      const press =
        (seen: string) =>
        async ({
          requestKey: key,
          stillAgreed,
        }: StepYes): Promise<StepDone | StepRefused> => {
          // Compared with what was agreed to once it is written, and only then
          // kept: nothing can change between that look and this yes.
          const done = await records.make(
            view,
            { ...ask.request(), key },
            seen,
            (now) => stillAgreed(agreedTo(now.seen, partsNow(now))),
          );
          switch (done.status) {
            case 'made':
              return madeOf(thing.entityId!, { type: done.type, record: done });
            case 'there':
              return madeOf(thing.entityId!, done);
            case 'busy':
              return done.waiting
                ? said(done.reason)
                : { kind: 'refused', reason: 'notKnown' };
            case 'refused':
              return said(done.reason);
            case 'doubts':
              // A right that went away since: the setup's own would do now.
              return done.doubts.every(({ ownWouldDo }) => ownWouldDo)
                ? { kind: 'refused', reason: 'changed' }
                : doubtful(done);
            default:
              return { kind: 'refused', reason: 'changed' };
          }
        };
      // At the yes its review says what to ask for, so it is made once and
      // compared in the write itself, and not tried beforehand.
      const reviewed = reviewedOf(proof);
      if (reviewed?.copy === copy.id) {
        for (const [kind, id, runs] of reviewed.left)
          for (const [from, to] of runs)
            for (
              let line = from;
              line <= Math.min(to, ask.rows[kind]?.length ?? 0);
              line += 1
            )
              ask.leave(kind, line, id);
        const { seen, parts } = reviewed;
        return {
          kind: 'review',
          parts: [about],
          agreed: { copy: copy.id, seen, parts },
          locks: null,
          run: press(seen),
        };
      }
      const found = await asked(view, copy, ask);
      if (found.status === 'doubts') return doubtful(found);
      if (found.status === 'refused' || found.status === 'busy')
        return said(found.reason);
      if (found.status === 'there')
        return {
          kind: 'nothing',
          says: madeOf(thing.entityId!, found).says.join(' '),
        };
      const parts = partsNow(found);
      const agreed = agreedTo(found.seen, parts);
      return {
        kind: 'review',
        parts,
        agreed,
        locks: null,
        proof: () => {
          const text = JSON.stringify({
            ...agreed,
            left: leftIn(ask.rows),
          } satisfies Reviewed);
          return text.length > MOST_PROOF ? '' : text;
        },
        run: press(found.seen),
      };
    },
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ): Promise<StepDone | null> => {
      if (thing.company === null) return null;
      const made = await records.made(view, {
        entityId: thing.entityId!,
        company: thing.company,
        key: requestKey,
      });
      return made && madeOf(thing.entityId!, made);
    },
  } satisfies StepEngine);
}
