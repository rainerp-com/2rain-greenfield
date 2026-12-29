/**
 * LINES-AT-ONCE-1: a record with its lines, made at once from given values
 * (`record-with-lines.ts` of the runtime says what is asked and answered).
 *
 * It has no way of its own to write: the record and each line go through their
 * type's own create in the operation gateway, asked of this person's rights,
 * one after another in ONE transaction (`commitConfirmedSteps`). A look is that
 * very run, undone at its end; the press keeps it only when it came out as the
 * look said. So whatever the gateway refuses to a form is refused here.
 *
 * Once only, without a table: the key gives the record its ID, or the source
 * does, within its company and type. Presses of one key or one source take the
 * same transaction lock, and whoever comes second reads what is there.
 */
import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  canonicalize,
  DATE_TIME_VALUE_VERSION,
  type SurfaceDocumentEditor,
} from '@north-star/canonical-model';
import {
  startingEvidence,
  startingValues,
  type CompiledStartingValue,
} from '../../canonical-model/src/starting-value-schema.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  RECORD_WITH_LINES_LIMITS,
  type GivenDifference,
  type GivenDoubt,
  type GivenMade,
  type GivenPlace,
  type GivenRecord,
  type RecordWithLinesGateway,
  type RecordWithLinesLook,
  type RecordWithLinesMade,
  type RecordWithLinesReady,
  type RecordWithLinesRefused,
  type RecordWithLinesRequest,
  type RecordWithLinesThere,
} from '../../runtime/src/record-with-lines.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import { templateCreateSurface } from '../../runtime/src/record-template-library.js';
import { personFacingRefusal } from '../../runtime/src/refusal-sentences.js';
import {
  assertRequestRuntimeView,
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type RegisteredOperationDefinition,
  type RegisteredOperationInputContract,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  canonicalDecimal,
  createValuesFor,
  DECIMAL_KINDS,
  declaredDefault,
  utcControlValue,
} from '../../runtime/src/typed-values.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { designWords } from './design-words.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import { surfacesOf } from './page-labels.js';
import { recordNamed } from './record-by-name.js';
import {
  readRecordLabels,
  recordLabel,
  recordLabelFields,
} from './record-labels.js';
import {
  commitGivenRecord,
  rehearseGivenRecord,
  rehearseRecordWrites,
  withConfirmedStepRequest,
  withRecordWrite,
  withRecordWriterChildRequest,
  GIVEN_RECORD_LIMITS,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { hearRuleReads } from './rule-reads.js';
import { foldedKey } from './row-matches.js';
import { moduleRead } from './stock-numbers-read.js';

type SurfaceEditorField = SurfaceDocumentEditor['headerFields'][number];
type Values = Record<string, ImmutableJsonValue>;
type Operation = RegisteredOperationDefinition & {
  readonly inputContract: RegisteredOperationInputContract;
};
type Fields = Operation['inputContract']['fields'];

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
/** How often one source may be brought again after its record was archived. */
const TIMES_AGAIN = 200;
/** Of a record that was made from other values, so many differences are told. */
const DIFFERENCES_TOLD = 20;

/** One kind of record of the request: the record itself, or one of its lines. */
interface Kind {
  readonly entityId: string;
  /** Null: the record itself. */
  readonly label: string | null;
  readonly create: Operation;
  readonly editor: SurfaceDocumentEditor | undefined;
  readonly parentRelationId: string | null;
  /** What the form shows of each field, and what the text fields point to. */
  readonly form: ReadonlyMap<string, SurfaceEditorField>;
  readonly column: (id: string) => string;
  /** By type that is linked, the fields that tell its records apart. */
  readonly codes: ReadonlyMap<string, readonly string[]>;
  readonly totals: readonly string[];
}
const lineNumberOf = ({ editor, entityId }: Kind) =>
  editor?.lineNumberFieldId ??
  `${entityId.replace(':entity.', ':field.')}_line_number`;
/** One record to make, ready for its create, or with what stops it. */
interface PlacedDoubt extends GivenDoubt {
  readonly at: number;
}
interface Planned {
  /** Its place among everything that was given. */
  readonly at: number;
  readonly kind: Kind;
  readonly place: GivenPlace;
  readonly recordId: string;
  readonly part: string;
  readonly values: Values;
  readonly links: Record<string, string>;
  /** Given for a field that only the system writes: compared, never written. */
  readonly compared: Readonly<Values>;
  /** Written by the form itself, and worth telling. */
  readonly filled: readonly string[];
  /** Different on every run without anything having changed. */
  readonly passing: ReadonlySet<string>;
}
/** One question to the database, on the connection of whoever asks. */
type Ask = (
  sql: string,
  values: unknown[],
) => Promise<{ readonly rows: readonly MadeRow[] }>;
/** A create that stands, and the ID of the request that made it. */
interface MadeRow {
  readonly record_id: string;
  readonly request_id: string;
  readonly key: string | null;
}
/** What a new record is made under. */
interface Identity {
  readonly recordId: string;
  readonly createKey: string;
}
interface Plan {
  readonly records: readonly Planned[];
  readonly doubts: readonly PlacedDoubt[];
}

class RefusedAt extends Error {
  constructor(
    readonly record: Planned,
    cause: unknown,
  ) {
    super('a record was refused', { cause });
  }
}
/** A refusal of this writer's own, in the words the person reads. */
class SaidNo extends Error {
  constructor(readonly sentence: string) {
    super(sentence);
  }
}
/** What a run finds before it makes anything: it is there already. */
class ThereAlready extends Error {
  constructor(
    readonly by: 'key' | 'source',
    readonly made: MadeRow,
    /** As this person may open it. */
    readonly record: SemanticRecordDto | undefined,
  ) {
    super('the record is there already');
  }
}
/** An ordinary create took this ID, or every key of this source. */
class KeyTaken extends Error {}
class CameOutOtherwise extends Error {}

/** The part of every ID and key that keeps companies and types apart. */
const within = (
  {
    tenantId,
    environmentId,
  }: Pick<RequestRuntimeView, 'tenantId' | 'environmentId'>,
  { company, entityId }: Pick<RecordWithLinesRequest, 'company' | 'entityId'>,
  ...more: readonly string[]
) =>
  JSON.stringify([
    'northstar.record-with-lines/v1',
    tenantId,
    environmentId,
    company.toLowerCase(),
    entityId,
    ...more,
  ]);
/** A key is one person's own: somebody else's says nothing of a record. */
const keyPart = (view: RequestRuntimeView, request: RecordWithLinesRequest) =>
  within(view, request, 'key', view.principalId, request.key);
/** A source is the company's, whoever asks. */
const sourcePart = (
  view: Parameters<typeof within>[0],
  request: Parameters<typeof within>[1],
  { kind, id }: NonNullable<RecordWithLinesRequest['source']>,
) => within(view, request, 'source', kind, id);
/** The key of the create about a source, the first time or after an archive.
 * Anybody who knows the source can work it out: it proves nothing by itself. */
export const sourceCreateKey = (
  ...[view, request, source, time]: [...Parameters<typeof sourcePart>, number]
) =>
  openedRecordKey(sourcePart(view, request, source), `create ${String(time)}`);

/** A line is known by its kind and its place, whatever order the kinds have. */
const linePart = (entityId: string, line: number) =>
  `line ${entityId} ${String(line)}`;
const lineIdOf = (recordId: string, part: string) =>
  openedRecordKey(recordId, `${part} record`);

/**
 * The ID of the request that makes the record. Only the server gives requests
 * their IDs, so its first part proves that this writer made the record, and
 * its second part keeps of which content, for a press that comes again.
 */
const proofOf = (recordId: string) =>
  createHash('sha256')
    .update(`northstar.record-with-lines.made/v1\u0000${recordId}`)
    .digest('hex')
    .slice(0, 12);
const requestIdOf = (recordId: string, content: string) => {
  const proof = proofOf(recordId);
  return `${proof.slice(0, 8)}-${proof.slice(8)}-4${content.slice(0, 3)}-a${content.slice(3, 6)}-${content.slice(6, 18)}`;
};
const madeHere = ({ record_id, request_id }: MadeRow) =>
  request_id.replaceAll('-', '').startsWith(proofOf(record_id));
/** Everything that was given, and nothing about who gave it or when. */
const contentOf = ({ values, links, lines }: RecordWithLinesRequest) =>
  createHash('sha256')
    .update(
      canonicalize([
        values ?? {},
        links ?? {},
        lines.map((one) => [
          one.entityId,
          one.parentRelationId ?? null,
          one.rows.map((row) => [row.values ?? {}, row.links ?? {}]),
        ]),
      ] as unknown as ImmutableJsonValue),
    )
    .digest('hex');

const isFigure = (kind: string) =>
  DECIMAL_KINDS.includes(kind) || kind === 'integerFieldType';
const sameValue = (kind: string, a: unknown, b: unknown): boolean => {
  const plain = (value: unknown) =>
    isFigure(kind)
      ? (canonicalDecimal(String(value ?? '')) ?? String(value ?? ''))
      : typeof value === 'object'
        ? canonicalize((value ?? null) as ImmutableJsonValue)
        : String(value);
  return plain(a) === plain(b);
};
/** The caller's words for a thing it named, short enough for a sentence. */
const shortened = (text: string) =>
  text.length > 60 ? `${text.slice(0, 60)}…` : text;

export function recordWithLines(
  pool: Pool,
  operations: SemanticOperationGateway,
  queries: SemanticQueryGateway,
  mediation: SemanticOperationMediationAuthority,
  /** Each host its own: the mark of a look holds what the company's rules read,
   * and nobody may find that out by trying values against it. */
  key: Buffer,
  clock: () => Date = () => new Date(),
): RecordWithLinesGateway {
  type OperationView = Parameters<typeof operations.invoke>[0];

  // ------------------------------------------------ what the design says

  const creates = (view: RequestRuntimeView, entityId: string) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).filter(
      (one): one is Operation =>
        one.effect.kind === 'createRecordEffect' &&
        one.lifecycle === 'active' &&
        one.effect.entity.targetId === entityId &&
        one.inputContract !== undefined,
    );

  /** From the design itself: the names the owner gave these fields and links,
   * and the fields that tell the records of these types apart. */
  const designOf = async (
    view: RequestRuntimeView,
    entityId: string,
    ids: readonly string[],
    linkedTypes: readonly string[],
  ): Promise<{
    readonly labels: ReadonlyMap<string, string>;
    readonly codes: ReadonlyMap<string, readonly string[]>;
    /** What the record's own pages add up of its lines. */
    readonly totals: readonly string[];
    /** The types on whose every save a program of the company runs. */
    readonly programs: readonly string[];
  }> => {
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{
          id: string;
          label: string | null;
          type: string | null;
          total: boolean;
          programs: string[] | null;
        }>(
          `SELECT id, one->>'label' AS label,
                  CASE WHEN one ? 'businessKey' AND one->'fieldType'->>'kind' = 'textFieldType'
                       THEN one->'entity'->>'targetId' END AS type,
                  one->>'entityId' IS NOT NULL AS total,
                  programs.types AS programs
             FROM platform.tenant_releases AS release
             JOIN platform.app_package_revisions AS revision
               ON revision.tenant_id = release.tenant_id
              AND revision.revision_id = release.app_package_revision_id
            CROSS JOIN LATERAL (SELECT convert_from(revision.desired_state, 'UTF8')::jsonb AS design OFFSET 0) AS read
            CROSS JOIN LATERAL (
              SELECT array_agg(DISTINCT used->>'entityId') AS types
                FROM jsonb_array_elements(coalesce(read.design->'logicBlocks', '[]'::jsonb)) AS program
               CROSS JOIN LATERAL jsonb_array_elements(coalesce(program->'uses', '[]'::jsonb)) AS used
               WHERE NOT used ? 'proposes') AS programs
            CROSS JOIN LATERAL jsonb_array_elements(
                  coalesce(read.design->'fields', '[]'::jsonb)
                  || coalesce(read.design->'relations', '[]'::jsonb)
                  || coalesce(read.design->'rollups', '[]'::jsonb)) AS one
            CROSS JOIN LATERAL coalesce(one->>'fieldId', one->>'relationId') AS id
            WHERE release.tenant_id = $1 AND release.environment_id = $2
              AND release.release_id = $3 AND release.content_hash = $4
              AND (id = ANY($5::text[]) OR one->>'entityId' = $7
                   OR (one ? 'businessKey' AND one->'entity'->>'targetId' = ANY($6::text[])))`,
          [
            view.tenantId,
            view.environmentId,
            view.release.releaseId,
            view.release.contentHash,
            ids as string[],
            linkedTypes as string[],
            entityId,
          ],
        ),
    );
    const codes = new Map<string, string[]>();
    for (const { id, type } of rows)
      if (type) codes.set(type, [...(codes.get(type) ?? []), id]);
    return {
      labels: new Map(
        rows.flatMap(({ id, label }) => (label ? [[id, label]] : [])),
      ),
      codes,
      totals: rows.flatMap(({ id, total }) => (total ? [id] : [])),
      programs: rows[0]?.programs ?? [],
    };
  };

  const editorsOf = (view: RequestRuntimeView) =>
    surfacesOf(view).flatMap(({ documentEditor }) =>
      documentEditor
        ? [documentEditor as unknown as SurfaceDocumentEditor]
        : [],
    );

  /** The record's own create and that of each kind of lines, or why not. */
  const kindsOf = async (
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
  ): Promise<readonly Kind[] | { readonly reason: string }> => {
    const words = designWords(view, request.entityId);
    const [header, ...more] = creates(view, request.entityId);
    if (!header || more.length)
      return {
        reason: `${words.own} cannot be made this way: it has ${more.length ? 'more than one way' : 'no way'} to add a record.`,
      };
    const found: {
      entityId: string;
      create: Operation;
      parent: string | null;
    }[] = [{ entityId: request.entityId, create: header, parent: null }];
    for (const lines of request.lines) {
      const own = designWords(view, lines.entityId).own;
      const [create, ...others] = creates(view, lines.entityId);
      const parents = (create?.inputContract.relationInputs ?? []).filter(
        ({ targetEntityId, relationId }) =>
          targetEntityId === request.entityId &&
          (lines.parentRelationId === undefined ||
            relationId === lines.parentRelationId),
      );
      if (!create || others.length || parents.length !== 1)
        return {
          reason: `${own} cannot be made together with ${words.own}: ${parents.length > 1 ? 'say by which link they belong to it' : 'they do not belong to it by a link of their own form'}.`,
        };
      if (found.some((one) => one.entityId === lines.entityId))
        return { reason: `${own} are given twice. Give them as one list.` };
      found.push({
        entityId: lines.entityId,
        create,
        parent: parents[0]!.relationId,
      });
    }
    // Whether this person may make each of them is asked before anything else
    // is said: a name, a value or a record that is there would be news.
    for (const { entityId, create } of found) {
      if (
        (await operations.previewTaskEligibility(
          view as OperationView,
          [create.operationId],
          create.inputContract.systemInput ? request.company : null,
        )) !== 'eligible'
      )
        return {
          reason: `You may not add ${designWords(view, entityId).own} in this company.`,
        };
      if (
        requiresIssueReview(view as OperationView, create.operationId) ||
        templateCreateSurface(view, create.operationId)
      )
        return {
          reason: `${designWords(view, entityId).own} asks something of its own when one is made. Make it on its own form.`,
        };
    }
    const { labels, codes, totals, programs } = await designOf(
      view,
      request.entityId,
      found.flatMap(({ create: { inputContract: contract } }) => [
        ...contract.fields.map(({ fieldId }) => fieldId),
        ...contract.relationInputs.map(({ relationId }) => relationId),
        ...(contract.derivedFields ?? []).map(({ fieldId }) => fieldId),
        ...(contract.assignedFields ?? []).map(({ fieldId }) => fieldId),
      ]),
      found.flatMap(({ create: { inputContract: contract } }) =>
        contract.relationInputs.flatMap(({ targetEntityId }) =>
          targetEntityId ? [targetEntityId] : [],
        ),
      ),
    );
    const run = request.lines.reduce(
      (sum, { entityId, rows }) =>
        sum + (programs.includes(entityId) ? rows.length : 0),
      0,
    );
    if (run > RECORD_WITH_LINES_LIMITS.programmedLines)
      return {
        reason: `At most ${String(RECORD_WITH_LINES_LIMITS.programmedLines)} lines on which a program of your company runs can be made at once; these are ${String(run)}.`,
      };
    const editors = editorsOf(view);
    return found.map(({ entityId, create, parent }) => {
      const editor = editors.find((one) =>
        parent === null
          ? headerOf(view, one) === entityId
          : one.parentRelationId === parent,
      );
      const form = new Map(
        (parent === null ? editor?.headerFields : editor?.lineFields)?.map(
          (field) => [field.fieldId as string, field],
        ),
      );
      return {
        entityId,
        create,
        editor,
        parentRelationId: parent,
        codes,
        totals: parent === null ? totals : [],
        label:
          parent === null
            ? null
            : (editor?.linesLabel ?? designWords(view, entityId).own),
        form,
        column: (id) =>
          form.get(id)?.label ??
          labels.get(id) ??
          (parent === null ? words.link(id) : words.column(parent, id)),
      };
    });
  };
  /** The type an editor makes: the one its lines' link points to. */
  const headerOf = (
    view: RequestRuntimeView,
    editor: SurfaceDocumentEditor,
  ): string | undefined => {
    for (const one of parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ))
      for (const link of one.inputContract?.relationInputs ?? [])
        if (link.relationId === editor.parentRelationId)
          return link.targetEntityId;
    return undefined;
  };

  // ------------------------------------------------ from given to planned

  const planned = async (
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    kinds: readonly Kind[],
    recordId: string,
  ): Promise<Plan> => {
    const words = designWords(view, request.entityId);
    const now = clock();
    const offsets = [
      0,
      ...kinds.flatMap(({ form }) =>
        [...form.values()].flatMap(
          ({ defaultDaysFromToday: days }) => days ?? [],
        ),
      ),
    ];
    const days = await moduleRead(pool, view, (client) =>
      readCompanyCivilDays(client, request.company, now, [...new Set(offsets)]),
    );
    const civil = civilFields(view);
    const save = {
      instant: now.toISOString(),
      principalId: trustedContextForRequestRuntimeView(view).principalId,
    };
    /** Each name and each ID is looked up once, whatever number of lines. */
    const looked = new Map<string, { id: string } | { reason: string }>();
    const linked = async (entityId: string, label: string, given: string) => {
      const text = given.trim();
      const key = JSON.stringify([entityId, label, text]);
      let found = looked.get(key);
      if (!found) {
        found = UUID.test(text)
          ? (await readOne(view, request.company, entityId, text))
            ? { id: text.toLowerCase() }
            : { reason: `There is no such ${label} that you may open.` }
          : await recordNamed(
              queries,
              view,
              request.company,
              { entityId, label, codes: kinds[0]!.codes.get(entityId) },
              text,
            );
        looked.set(key, found);
      }
      return found;
    };
    const records: Planned[] = [];
    const doubts: PlacedDoubt[] = [];
    let at = 0;
    const one = async (
      kind: Kind,
      given: GivenRecord,
      line: number | null,
      part: string,
    ) => {
      const contract = kind.create.inputContract;
      at += 1;
      const place = (column: string | null) => ({
        at,
        kind: kind.label,
        line,
        column,
      });
      const before = doubts.length;
      const doubt = (id: string | null, reason: string) =>
        void doubts.push({
          ...place(id === null ? null : kind.column(id)),
          reason,
        });
      const values: Values = {};
      const links: Record<string, string> = {};
      const compared: Values = {};
      const filled: string[] = [];
      const passing = new Set<string>();
      const id = line === null ? recordId : lineIdOf(recordId, part);
      const system = systemFields(contract);
      const ownValues = kind.editor
        ? createValuesFor(
            kind.editor,
            { id, record: null, removed: false },
            line === null,
            save,
          )
        : {};
      for (const [fieldId, raw] of Object.entries(given.values ?? {})) {
        const field = contract.fields.find((f) => f.fieldId === fieldId);
        if (system.has(fieldId) || Object.hasOwn(ownValues, fieldId)) {
          if (raw !== null && raw !== '') compared[fieldId] = raw;
          continue;
        }
        if (!field || !contract.writableFieldIds.includes(fieldId)) {
          doubts.push({
            ...place(shortened(fieldId)),
            reason: 'There is no such column that you may fill in here.',
          });
          continue;
        }
        if (raw === null || raw === '') {
          values[fieldId] = null;
          continue;
        }
        const target = pointsTo(view, kind.form.get(fieldId));
        if (target) {
          const found = await linked(target, kind.column(fieldId), String(raw));
          if ('reason' in found) doubt(fieldId, found.reason);
          else values[fieldId] = found.id;
          continue;
        }
        const typed = typedValue(field, raw, {
          civil: civil.has(fieldId),
          option: (optionId) => words.value(fieldId, optionId),
          choice: kind.form.get(fieldId)?.presentation,
        });
        if ('reason' in typed) doubt(fieldId, typed.reason);
        else values[fieldId] = typed.value;
      }
      for (const [relationId, raw] of Object.entries(given.links ?? {})) {
        const link = contract.relationInputs.find(
          (r) => r.relationId === relationId,
        );
        if (!link?.targetEntityId || relationId === kind.parentRelationId) {
          doubts.push({
            ...place(shortened(relationId)),
            reason: 'There is no such link that you may fill in here.',
          });
          continue;
        }
        if (raw === null || raw === '') continue;
        const found =
          typeof raw === 'string'
            ? await linked(link.targetEntityId, kind.column(relationId), raw)
            : { reason: 'Give a name, a code or the ID of one record.' };
        if ('reason' in found) doubt(relationId, found.reason);
        else links[relationId] = found.id;
      }
      // What the form writes by itself, by the form's own declaration.
      for (const [fieldId, value] of Object.entries(ownValues)) {
        values[fieldId] = value;
        const source = kind.editor?.createValues?.find(
          (entry) => entry.fieldId === fieldId,
        )?.value.source;
        if (source === 'generated' || source === 'actor') passing.add(fieldId);
      }
      for (const [fieldId, field] of kind.form) {
        if (Object.hasOwn(values, fieldId) || system.has(fieldId)) continue;
        if (Object.hasOwn(given.values ?? {}, fieldId)) continue;
        const own = contract.fields.find((f) => f.fieldId === fieldId);
        const value = own && declaredDefault(field, now, days);
        if (value === undefined) continue;
        const typed = typedValue(own!, value, { civil: civil.has(fieldId) });
        if ('reason' in typed) continue;
        values[fieldId] = typed.value;
        filled.push(fieldId);
        if (field.defaultNow) passing.add(fieldId);
      }
      if (line !== null) {
        const numberId = lineNumberOf(kind);
        if (
          values[numberId] == null &&
          contract.writableFieldIds.includes(numberId)
        )
          values[numberId] = String(line);
        links[kind.parentRelationId!] = recordId;
      }
      const starts = new Set(
        (contract.resolvedValues ?? []).map(({ fieldId }) => fieldId as string),
      );
      const said = (fieldId: string) =>
        doubts
          .slice(before)
          .some(({ column }) => column === kind.column(fieldId));
      for (const field of contract.fields)
        if (
          field.required &&
          values[field.fieldId] == null &&
          !starts.has(field.fieldId) &&
          !system.has(field.fieldId) &&
          !said(field.fieldId)
        )
          doubt(field.fieldId, 'This value is required.');
      for (const link of contract.relationInputs)
        if (
          link.required &&
          !links[link.relationId] &&
          !starts.has(link.relationId) &&
          !said(link.relationId)
        )
          doubt(link.relationId, 'This value is required.');
      if (doubts.length === before)
        records.push({
          at,
          kind,
          place: { kind: kind.label, line, column: null },
          recordId: id,
          part,
          values,
          links,
          compared,
          filled,
          passing,
        });
    };
    await one(kinds[0]!, request, null, 'record');
    for (const [k, lines] of request.lines.entries())
      for (const [index, row] of lines.rows.entries())
        await one(
          kinds[k + 1]!,
          row,
          index + 1,
          linePart(lines.entityId, index + 1),
        );
    return { records, doubts };
  };

  // ------------------------------------------------ what is there already

  const readOne = async (
    view: RequestRuntimeView,
    company: string,
    entityId: string,
    recordId: string,
    includeArchived = false,
  ): Promise<SemanticRecordDto | undefined> => {
    const query = pinnedRecordReadQuery(view, entityId);
    if (query?.queryType !== 'get') return undefined;
    const scope = query.legalEntityScope;
    const { outcome, records } = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId,
        ...(includeArchived && { includeArchived }),
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
      },
    });
    return outcome === 'exact'
      ? records.find((record) => record.recordId === recordId)
      : undefined;
  };
  const opened = async (
    view: RequestRuntimeView,
    { company, entityId }: RecordWithLinesRequest,
    recordId: string,
  ): Promise<SemanticRecordDto | undefined> => {
    try {
      return await readOne(view, company, entityId, recordId, true);
    } catch (error) {
      if (uncertainFailure(error)) throw error;
      // A read that is refused says that they may not open it, no more.
      return undefined;
    }
  };
  const shownAs = (
    view: RequestRuntimeView,
    { entityId }: RecordWithLinesRequest,
    record: SemanticRecordDto | undefined,
  ) =>
    record
      ? {
          recordId: record.recordId,
          label: recordLabel(record, recordLabelFields(view, entityId)),
        }
      : null;

  /**
   * The first press of this key or this source, or what a new one is made
   * under. The record's ID comes from the person's own key and never from the
   * source, which anybody may know; the source gives the create its key alone.
   * An ordinary create can be sent with that ID or that key beforehand, so
   * neither is taken for ours without the mark in its request's ID, which only
   * the server gives.
   */
  const identity = async (
    ask: Ask,
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    create: Operation,
  ): Promise<Identity> => {
    const at = [view.tenantId, view.environmentId];
    const recordId = openedRecordKey(keyPart(view, request), 'id');
    const [mine] = (
      await ask(
        `SELECT record_id, request_id::text, NULL AS key
           FROM platform.trust_business_change_documents
          WHERE tenant_id = $1 AND environment_id = $2
            AND record_type = $3 AND record_id = $4 AND revision = 1
            AND invocation_outcome = 'SUCCEEDED'`,
        [...at, request.entityId, recordId],
      )
    ).rows;
    if (mine && !madeHere(mine)) throw new KeyTaken();
    if (mine)
      throw new ThereAlready(
        'key',
        mine,
        await opened(view, request, recordId),
      );
    const { source } = request;
    if (!source)
      return {
        recordId,
        createKey: openedRecordKey(keyPart(view, request), 'create'),
      };
    const keys = Array.from({ length: TIMES_AGAIN }, (_, time) =>
      sourceCreateKey(view, request, source, time),
    );
    const used = new Map(
      (
        await ask(
          `SELECT made.record_id, made.request_id::text,
                  receipt.idempotency_key::text AS key
             FROM platform.semantic_operation_receipts receipt
             JOIN platform.trust_business_change_documents made
               USING (tenant_id, environment_id, change_document_id)
            WHERE receipt.tenant_id = $1 AND receipt.environment_id = $2
              AND receipt.action_id = $3
              AND receipt.idempotency_key = ANY($4::uuid[])`,
          [...at, create.operationId, keys],
        )
      ).rows.map((row) => [row.key, row]),
    );
    for (const createKey of keys) {
      const made = used.get(createKey);
      if (!made) return { recordId, createKey };
      if (!madeHere(made)) continue;
      const record = await opened(view, request, made.record_id);
      if (!record?.archived) throw new ThereAlready('source', made, record);
    }
    throw new KeyTaken();
  };
  const lock = async (
    client: PoolClient,
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
  ) => {
    // The key first, then the source: every press takes them in this order.
    for (const name of [
      keyPart(view, request),
      ...(request.source ? [sourcePart(view, request, request.source)] : []),
    ])
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [name],
      );
  };

  // ------------------------------------------------ the one run

  type Stored = Map<Planned, SemanticRecordDto>;

  const makeOne = async (
    child: RequestRuntimeView,
    request: RecordWithLinesRequest,
    record: Planned,
    { createKey }: Identity,
  ): Promise<SemanticRecordDto> => {
    const { create } = record.kind;
    const input: ImmutableJsonValue = {
      recordId: record.recordId,
      values: record.values,
      ...(create.inputContract.systemInput && {
        [create.inputContract.systemInput.argumentKey]: request.company,
      }),
      ...(Object.keys(record.links).length > 0 && { relations: record.links }),
    };
    const own = child as OperationView;
    const done = await operations.invoke(
      own,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: create.operationId,
        input,
        idempotencyKey:
          record.place.line === null
            ? createKey
            : openedRecordKey(record.recordId, 'create'),
        // The press itself is the yes; it says no more than an ordinary one.
        confirmationGrant:
          create.confirmation === 'humanRequired'
            ? mediation.issueOrdinaryGrant(own, create.operationId, input)
            : null,
      },
      mediation.issueInvocation(own, request.channel, request.company),
    );
    if (done.outcome !== 'succeeded')
      throw new SaidNo('This cannot be made here.');
    // Written, and not theirs to read back: then nobody saw what it became.
    if (!done.readBack)
      throw new SaidNo(
        'You may add this but not open it, so what it becomes cannot be shown to you.',
      );
    return done.readBack;
  };

  /** Everything in the transaction of the caller; whole. */
  const run = async (
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    records: readonly Planned[],
    as: Identity,
    locked: boolean,
  ): Promise<{ readonly stored: Stored; readonly read: string }> => {
    const context = trustedContextForRequestRuntimeView(view);
    if (locked)
      await withRecordWrite(pool, context, (client) =>
        lock(client, view, request),
      );
    const now = await identity(
      (sql, values) =>
        withRecordWrite(pool, context, (client) =>
          client.query<MadeRow>(sql, values),
        ),
      view,
      request,
      records[0]!.kind.create,
    );
    // Archived between the look and the press: it is another time now.
    if (now.createKey !== as.createKey) throw new CameOutOtherwise();
    const { value: stored, digest: read } = await hearRuleReads(async () => {
      const rows = new Map<Planned, SemanticRecordDto>();
      for (const record of records)
        try {
          rows.set(
            record,
            await withConfirmedStepRequest(
              view,
              record.place.line === null
                ? requestIdOf(record.recordId, contentOf(request))
                : openedRecordKey(record.recordId, 'request'),
              (child) => makeOne(child, request, record, as),
            ),
          );
        } catch (error) {
          throw new RefusedAt(record, error);
        }
      return rows;
    });
    // The record as its lines leave it: totals are worked out with each line.
    if (records.length > 1) {
      const after = await opened(view, request, records[0]!.recordId);
      if (after) stored.set(records[0]!, after);
    }
    return { stored, read };
  };

  /** Each record tried by itself, so that every doubt is named and not only
   * the first. Nothing of it is ever kept. */
  const everyDoubt = async (
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    { records, doubts }: Plan,
    as: Identity,
  ): Promise<readonly GivenDoubt[]> => {
    const found = [...doubts];
    // Without the record itself no line can stand on anything.
    if (records[0]?.place.line === null)
      await rehearseRecordWrites(
        pool,
        trustedContextForRequestRuntimeView(view),
        randomUUID(),
        async () => {
          for (const record of records)
            try {
              await withRecordWriterChildRequest(view, (child) =>
                makeOne(child, request, record, as),
              );
            } catch (error) {
              found.push({ at: record.at, ...doubtOf(record, error) });
              if (record.place.line === null) return;
            }
        },
        GIVEN_RECORD_LIMITS,
      );
    return found
      .sort((a, b) => a.at - b.at)
      .map(({ kind, line, column, reason }) => ({
        kind,
        line,
        column,
        reason,
      }));
  };

  /** A refusal in words, beside the column it is about; a fault is thrown. */
  const doubtOf = (record: Planned, error: unknown): GivenDoubt => {
    if (uncertainFailure(error)) throw error;
    const { kind, place } = record;
    const denied = error instanceof SemanticOperationPolicyDeniedError;
    const refusal = personFacingRefusal(error);
    const { code, subjectId, details, sentence, message } = error as {
      readonly code?: unknown;
      readonly subjectId?: unknown;
      readonly details?: Readonly<Record<string, string>>;
      readonly sentence?: unknown;
      readonly message?: unknown;
    };
    const known = error instanceof ModuleRuntimeInterpreterError;
    if (!denied && !refusal && !known && typeof sentence !== 'string')
      if (!/^(?:SEMANTIC_OPERATION_INPUT|MODULE_)/u.test(String(code)))
        throw error;
    const contract = kind.create.inputContract;
    const columns = new Set([
      ...contract.fields.map(({ fieldId }) => fieldId),
      ...contract.relationInputs.map(({ relationId }) => relationId),
    ]);
    const at = [
      subjectId,
      details?.fieldId,
      ...anchorsOf(details?.fieldAnchors),
    ].find((id): id is string => typeof id === 'string' && columns.has(id));
    return {
      ...place,
      column: at ? kind.column(at) : null,
      reason: denied
        ? 'You may not make this with these values.'
        : (refusal?.sentence ??
          (typeof sentence === 'string'
            ? sentence
            : code === 'MODULE_REQUIRED_FIELD_MISSING' ||
                code === 'MODULE_REQUIRED_RELATION_MISSING'
              ? 'This value is required.'
              : code === 'MODULE_FIELD_VALUE_INVALID'
                ? 'This value does not fit here: it is too long, or not of the right kind.'
                : code === 'MODULE_UNIQUE_VIOLATION' && at
                  ? 'Another record, or an earlier line here, already has this value, and it must be different on each.'
                  : code === 'MODULE_RELATION_VIOLATION'
                    ? 'This record cannot be linked here: it is archived, or of another company.'
                    : String(message))),
    };
  };

  // ------------------------------------------------ what a person reads

  const readyOf = async (
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    records: readonly Planned[],
    { stored, read }: { readonly stored: Stored; readonly read: string },
    asked: ReadonlyMap<string, readonly GivenDifference[]>,
  ): Promise<RecordWithLinesReady> => {
    const words = designWords(view, request.entityId);
    const linkedIds = new Map<string, Set<string>>();
    const targets = (record: Planned) => [
      ...Object.entries(record.links)
        .filter(([id]) => id !== record.kind.parentRelationId)
        .map(([id, target]) => ({
          id,
          target,
          entityId: record.kind.create.inputContract.relationInputs.find(
            (link) => link.relationId === id,
          )!.targetEntityId!,
        })),
      ...Object.entries(record.values).flatMap(([id, target]) => {
        const entityId = pointsTo(view, record.kind.form.get(id));
        return entityId && typeof target === 'string'
          ? [{ id, target, entityId }]
          : [];
      }),
    ];
    for (const record of records)
      for (const { entityId, target } of targets(record))
        linkedIds.set(
          entityId,
          (linkedIds.get(entityId) ?? new Set()).add(target),
        );
    const names = new Map<string, string>();
    for (const [entityId, ids] of linkedIds)
      for (const [id, label] of await readRecordLabels(
        queries,
        view,
        entityId,
        [...ids],
        request.company,
      ))
        names.set(`${entityId}/${id}`, label);
    const cellsOf = (record: Planned): GivenMade => {
      const { kind } = record;
      const contract = kind.create.inputContract;
      const row = stored.get(record)!;
      const links = targets(record);
      const shown = new Set<string>([
        ...Object.keys(record.values),
        // Filled in by the company's own program, among others.
        ...contract.fields.map(({ fieldId }) => fieldId),
        ...(contract.resolvedValues ?? []).map(({ fieldId }) => fieldId),
        ...(contract.derivedFields ?? []).map(({ fieldId }) => fieldId),
        ...kind.totals,
      ]);
      return {
        cells: [
          ...links.map(({ id, entityId, target }) => ({
            column: kind.column(id),
            value: names.get(`${entityId}/${target}`)!,
          })),
          ...[...shown].flatMap((id) => {
            const value = row.values[id];
            return value == null ||
              value === '' ||
              links.some((link) => link.id === id) ||
              contract.relationInputs.some((r) => r.relationId === id) ||
              id === lineNumberOf(kind) ||
              kind.editor?.createValues?.some((v) => v.fieldId === id) ||
              kind.editor?.lineCreateValues?.some((v) => v.fieldId === id)
              ? []
              : [{ column: kind.column(id), value: said(words, id, value) }];
          }),
        ],
      };
    };
    const differs = records.flatMap((record) => [
      ...differencesOf(record, stored.get(record)!, words),
      ...(asked.get(record.recordId) ?? []),
    ]);
    const [header, ...lines] = records;
    return {
      status: 'ready',
      type: words.own,
      recordId: header!.recordId,
      record: cellsOf(header!),
      lines: request.lines.map(({ entityId }) => {
        const own = lines.filter((one) => one.kind.entityId === entityId);
        return {
          kind: own[0]?.kind.label ?? designWords(view, entityId).own,
          rows: own.map(cellsOf),
        };
      }),
      differs,
      filled: records.flatMap(({ kind, place, filled, values }) =>
        filled.map((id) => ({
          ...place,
          column: kind.column(id),
          value: said(words, id, values[id]),
        })),
      ),
      seen: seenOf(view, request, records, stored, differs, read),
    };
  };

  /** Beside a figure somebody gave stands what the design would have written:
   * the record keeps both, whoever typed the first. */
  const differencesOf = (
    { kind, place, values, compared }: Planned,
    row: SemanticRecordDto,
    words: ReturnType<typeof designWords>,
  ): GivenDifference[] => {
    const contract = kind.create.inputContract;
    const kindOf = (id: string) =>
      contract.fields.find(({ fieldId }) => fieldId === id)?.fieldKind ??
      'exactDecimalFieldType';
    return [
      ...(contract.resolvedValues ?? []).flatMap((rule): GivenDifference[] => {
        const { fieldId } = rule;
        const given = values[fieldId];
        const ours =
          rule.referenceValueFieldId === undefined
            ? null
            : row.values[rule.referenceValueFieldId];
        return given == null ||
          ours == null ||
          sameValue(kindOf(fieldId), given, ours)
          ? []
          : [
              {
                ...place,
                column: kind.column(fieldId),
                // As it is kept, so that both are written alike.
                given: said(words, fieldId, row.values[fieldId] ?? given),
                ours: said(words, fieldId, ours),
                kept: 'given',
              },
            ];
      }),
      ...Object.entries(compared).flatMap(([id, given]): GivenDifference[] => {
        const ours = row.values[id];
        // Not theirs to read: that it differs would tell them of it.
        return ours === undefined ||
          row.withheldFieldIds?.includes(id) ||
          sameValue(kindOf(id), given, ours)
          ? []
          : [
              {
                ...place,
                column: kind.column(id),
                given: shortened(String(given)),
                ours: ours === null ? 'empty' : said(words, id, ours),
                kept: 'ours',
              },
            ];
      }),
    ];
  };

  /** A given text, date or choice keeps no second value beside it, so what the
   * design would have written is found by leaving it out once. */
  const askedAnew = async (
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    records: readonly Planned[],
    as: Identity,
  ): Promise<ReadonlyMap<string, readonly GivenDifference[]>> => {
    const silent = ({ kind }: Planned) =>
      startingValues(kind.create.inputContract.resolvedValues)
        .filter((rule) => rule.referenceValueFieldId === undefined)
        .map(({ fieldId }) => fieldId as string);
    const typed = (record: Planned) =>
      silent(record).filter((id) => record.values[id] != null);
    if (!records.some((record) => typed(record).length)) return new Map();
    const without = records.map((record) => ({
      ...record,
      values: Object.fromEntries(
        Object.entries(record.values).filter(
          ([id]) => !typed(record).includes(id),
        ),
      ),
    }));
    let stored: Stored;
    try {
      ({ stored } = await rehearseGivenRecord(
        pool,
        trustedContextForRequestRuntimeView(view),
        randomUUID(),
        () => run(view, request, without, as, false),
      ));
    } catch (error) {
      if (!(error instanceof RefusedAt) || uncertainFailure(error.cause))
        throw error;
      // It cannot stand without the given value, so there is nothing of ours.
      return new Map();
    }
    const words = designWords(view, request.entityId);
    return new Map(
      records.map((record, index) => {
        const { kind, place, values } = record;
        const row = stored.get(without[index]!)!;
        return [
          record.recordId,
          typed(record).flatMap((id): GivenDifference[] => {
            const ours = row.values[id];
            const { fieldKind } = kind.create.inputContract.fields.find(
              ({ fieldId }) => fieldId === id,
            )!;
            return ours == null || sameValue(fieldKind, values[id], ours)
              ? []
              : [
                  {
                    ...place,
                    column: kind.column(id),
                    given: said(words, id, values[id]),
                    ours: said(words, id, ours),
                    kept: 'given',
                  },
                ];
          }),
        ];
      }),
    );
  };

  /** What the person read, as one mark: the release, every record as it was
   * stored, and what differed. A number the system gives next, the instant of
   * the press and who pressed are no change. */
  const seenOf = (
    view: RequestRuntimeView,
    { company }: RecordWithLinesRequest,
    records: readonly Planned[],
    stored: Stored,
    differs: readonly GivenDifference[],
    read: string,
  ): string =>
    // What the company's rules read stands apart: a change of that alone shows
    // nothing on the page, and is then said in so many words.
    `${createHmac('sha256', key).update(read).digest('hex')}.` +
    createHmac('sha256', key)
      .update(
        canonicalize([
          view.release.releaseId,
          view.release.contentHash,
          company,
          records.map((record) => {
            const { kind, recordId, links, passing } = record;
            const given = new Set(
              kind.create.inputContract.assignedFields?.map(
                ({ fieldId }) => fieldId,
              ),
            );
            return [
              kind.create.operationId,
              recordId,
              links,
              Object.fromEntries(
                Object.entries(stored.get(record)!.values).filter(
                  ([id]) => !given.has(id) && !passing.has(id),
                ),
              ),
            ];
          }),
          differs,
        ] as unknown as ImmutableJsonValue),
      )
      .digest('hex');

  // ------------------------------------------------ the two steps

  /** What is there already, for this person; where it was made from other
   * values, that is said, with what differs as far as they may open it. */
  const thereOf = async (
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    kinds: readonly Kind[],
    { by, made, record }: ThereAlready,
  ): Promise<RecordWithLinesThere> => {
    const type = designWords(view, request.entityId).own;
    const there = {
      status: 'there' as const,
      type,
      by,
      record: shownAs(view, request, record),
    };
    if (made.request_id === requestIdOf(made.record_id, contentOf(request)))
      return there;
    return {
      ...there,
      other: {
        differs: record
          ? await otherwiseThere(view, request, kinds, record)
          : [],
      },
    };
  };
  /** The given values beside what stands there now; the first of them. */
  const otherwiseThere = async (
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    kinds: readonly Kind[],
    header: SemanticRecordDto,
  ): Promise<readonly GivenDifference[]> => {
    const words = designWords(view, request.entityId);
    const { records } = await planned(view, request, kinds, header.recordId);
    const found: GivenDifference[] = [];
    const noLine = 'no such line';
    for (const { kind, place, recordId, values, filled } of records) {
      if (found.length >= DIFFERENCES_TOLD) return found;
      const row =
        place.line === null
          ? header
          : await readOne(view, request.company, kind.entityId, recordId);
      if (!row) {
        found.push({ ...place, given: 'a line', ours: noLine, kept: 'ours' });
        continue;
      }
      const given = request.lines.find((one) => one.entityId === kind.entityId);
      const typed = Object.keys(
        (place.line === null ? request : given?.rows[place.line - 1])?.values ??
          {},
      );
      for (const id of typed) {
        const ours = row.values[id];
        if (
          ours === undefined ||
          row.withheldFieldIds?.includes(id) ||
          !Object.hasOwn(values, id) ||
          filled.includes(id)
        )
          continue;
        const { fieldKind } = kind.create.inputContract.fields.find(
          ({ fieldId }) => fieldId === id,
        )!;
        if (!sameValue(fieldKind, values[id] ?? null, ours))
          found.push({
            ...place,
            column: kind.column(id),
            given: values[id] === null ? 'empty' : said(words, id, values[id]),
            ours: ours === null ? 'empty' : said(words, id, ours),
            kept: 'ours',
          });
      }
    }
    for (const [index, lines] of request.lines.entries()) {
      const kind = kinds[index + 1]!;
      const next = lines.rows.length + 1;
      if (
        await readOne(
          view,
          request.company,
          lines.entityId,
          lineIdOf(header.recordId, linePart(lines.entityId, next)),
        )
      )
        found.push({
          kind: kind.label,
          line: next,
          column: null,
          given: noLine,
          ours: 'a line',
          kept: 'ours',
        });
    }
    return found.slice(0, DIFFERENCES_TOLD);
  };

  type Prepared = {
    readonly status: 'plan';
    readonly as: Identity;
    readonly plan: Plan;
  };
  /** Everything both steps ask before a transaction is opened. */
  const prepared = async (
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
  ): Promise<RecordWithLinesRefused | RecordWithLinesThere | Prepared> => {
    assertRequestRuntimeView(view);
    const wrong = sizeProblem(request);
    if (wrong) return { status: 'refused', reason: wrong };
    const kinds = await kindsOf(view, request);
    if ('reason' in kinds) return { status: 'refused', reason: kinds.reason };
    let as: Identity;
    try {
      // Each question reads for itself: no read waits for another connection
      // while it holds one.
      as = await identity(
        (sql, values) =>
          withTrustedRequestRead(
            pool,
            trustedContextForRequestRuntimeView(view),
            (client) => client.query<MadeRow>(sql, values),
          ),
        view,
        request,
        kinds[0]!.create,
      );
    } catch (error) {
      if (error instanceof ThereAlready)
        return thereOf(view, request, kinds, error);
      throw error;
    }
    return {
      status: 'plan',
      as,
      plan: await planned(view, request, kinds, as.recordId),
    };
  };
  const lookAt = async (
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    { as, plan }: Prepared,
  ): Promise<RecordWithLinesReady | RecordWithLinesRefused> => {
    const doubtful = async () => ({
      status: 'doubts' as const,
      type: designWords(view, request.entityId).own,
      doubts: await everyDoubt(view, request, plan, as),
    });
    if (plan.doubts.length) return doubtful();
    let came: Awaited<ReturnType<typeof run>>;
    try {
      came = await rehearseGivenRecord(
        pool,
        trustedContextForRequestRuntimeView(view),
        randomUUID(),
        () => run(view, request, plan.records, as, false),
      );
    } catch (error) {
      if (!(error instanceof RefusedAt)) throw error;
      const first = doubtOf(error.record, error.cause);
      const all = await doubtful();
      // A rule of the whole that no record breaks by itself is told as it came.
      return all.doubts.length ? all : { ...all, doubts: [first] };
    }
    return readyOf(
      view,
      request,
      plan.records,
      came,
      await askedAnew(view, request, plan.records, as),
    );
  };
  /** One step from its beginning; what is found on the way that is neither a
   * record made nor a refusal begins it again once. */
  const step = async <T>(
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    work: (found: Prepared) => Promise<T>,
  ): Promise<T | RecordWithLinesThere | RecordWithLinesRefused> => {
    try {
      const found = await prepared(view, request);
      if (found.status !== 'plan') return found;
      try {
        return await work(found);
      } catch (error) {
        // Another press was first: it is read now as any press after it does.
        if (!(error instanceof ThereAlready)) throw error;
        const later = await prepared(view, request);
        if (later.status === 'plan') throw error;
        return later;
      }
    } catch (error) {
      if (error instanceof KeyTaken)
        return {
          status: 'refused',
          reason:
            'This form or this source was used for another record already. Begin again with a new form.',
        };
      if (error instanceof ThereAlready || uncertainFailure(error))
        return {
          status: 'busy',
          reason:
            'Somebody is making this now, or it took too long. Nothing is certain yet: look again in a moment.',
        };
      throw error;
    }
  };

  return {
    look: (view, request) =>
      step<RecordWithLinesLook>(view, request, (found) =>
        lookAt(view, request, found),
      ),
    make: (view, request, seen) =>
      step<RecordWithLinesMade>(view, request, async (found) => {
        const { as, plan } = found;
        const again = async (from: Prepared): Promise<RecordWithLinesMade> => {
          const now = await lookAt(view, request, from);
          if (now.status !== 'ready') return now;
          const [read, rest] = seen.split('.');
          const [readNow, restNow] = now.seen.split('.');
          return {
            status: 'changed',
            now,
            ...(rest === restNow && read !== readNow && { rules: true }),
          };
        };
        if (plan.doubts.length) return again(found);
        const asked = await askedAnew(view, request, plan.records, as);
        const words = designWords(view, request.entityId);
        let stored: Stored;
        try {
          ({ stored } = await commitGivenRecord(
            pool,
            trustedContextForRequestRuntimeView(view),
            randomUUID(),
            async () => {
              const made = await run(view, request, plan.records, as, true);
              const differs = plan.records.flatMap((record) => [
                ...differencesOf(record, made.stored.get(record)!, words),
                ...(asked.get(record.recordId) ?? []),
              ]);
              if (
                seenOf(
                  view,
                  request,
                  plan.records,
                  made.stored,
                  differs,
                  made.read,
                ) !== seen
              )
                throw new CameOutOtherwise();
              return made;
            },
          ));
        } catch (error) {
          if (error instanceof RefusedAt && !uncertainFailure(error.cause))
            return again(found);
          if (!(error instanceof CameOutOtherwise)) throw error;
          const later = await prepared(view, request);
          return later.status === 'plan' ? again(later) : later;
        }
        const header = stored.get(plan.records[0]!)!;
        return {
          status: 'made',
          type: words.own,
          recordId: as.recordId,
          label: recordLabel(header, recordLabelFields(view, request.entityId)),
          revision: header.revision,
          lines: request.lines.map(({ entityId }) => ({
            entityId,
            recordIds: plan.records
              .filter(
                ({ kind, place }) =>
                  place.line !== null && kind.entityId === entityId,
              )
              .map((record) => record.recordId),
          })),
        };
      }),
  };
}

// -------------------------------------------------- helpers

function sizeProblem(request: RecordWithLinesRequest): string | null {
  const { lines, kinds, bytes } = RECORD_WITH_LINES_LIMITS;
  const count = request.lines.reduce((sum, { rows }) => sum + rows.length, 0);
  if (!UUID.test(request.key) || !UUID.test(request.company))
    return 'This request does not say which form or which company it is from.';
  if (
    request.source &&
    (!request.source.kind.trim() ||
      !request.source.id.trim() ||
      request.source.kind.length + request.source.id.length > 1000)
  )
    return 'This request does not say what it is made from.';
  if (count > lines)
    return `At most ${String(lines)} lines can be made at once; these are ${String(count)}.`;
  if (request.lines.length > kinds)
    return `At most ${String(kinds)} kinds of lines can be made at once.`;
  if (Buffer.byteLength(JSON.stringify(request)) > bytes)
    return 'This is too much to make at once. Give it in parts.';
  return null;
}

/** What only the system writes on a create: numbers, sums and evidence. */
const systemFields = (contract: Operation['inputContract']) =>
  new Set<string>([
    ...(contract.assignedFields ?? []).map(({ fieldId }) => fieldId),
    ...(contract.derivedFields ?? []).map(({ fieldId }) => fieldId),
    ...(contract.resolvedValues ?? []).flatMap((rule) =>
      startingEvidence(rule as CompiledStartingValue),
    ),
  ]);

/** The record type a text field of the form points to, where it is a picker. */
function pointsTo(
  view: RequestRuntimeView,
  field: SurfaceEditorField | undefined,
): string | undefined {
  const { reference } = field ?? {};
  const queryId = reference?.getQueryId ?? reference?.queryId;
  return queryId
    ? registeredQueryFromPinnedView(view, queryId)?.sourceEntityId
    : undefined;
}

/** The date-times that are kept as a day and a time of a place (ADR-0087). */
const civilFields = (view: RequestRuntimeView): ReadonlySet<string> =>
  new Set(
    (
      (
        view.projections.surface.payload as {
          readonly dateTimeBindings?: readonly { readonly fieldId: string }[];
        }
      ).dateTimeBindings ?? []
    ).map(({ fieldId }) => fieldId),
  );

const anchorsOf = (text: string | undefined): readonly unknown[] => {
  try {
    const found: unknown = JSON.parse(text ?? '[]');
    return Array.isArray(found) ? found : [];
  } catch {
    return [];
  }
};

const said = (
  words: ReturnType<typeof designWords>,
  fieldId: string,
  value: unknown,
): string =>
  typeof value === 'object' && value !== null
    ? 'civil' in value
      ? String(value.civil).slice(0, 16).replace('T', ' ')
      : JSON.stringify(value)
    : words.value(fieldId, value);

/** A given value as the form would send it once it was typed. */
function typedValue(
  field: Fields[number],
  raw: ImmutableJsonValue,
  as: {
    readonly civil: boolean;
    readonly option?: (optionId: string) => string;
    readonly choice?: SurfaceEditorField['presentation'];
  },
): { readonly value: ImmutableJsonValue } | { readonly reason: string } {
  const { fieldKind, enumOptionIds } = field;
  if (typeof raw === 'object')
    return fieldKind === 'addressFieldType' ||
      (fieldKind === 'dateTimeFieldType' && as.civil)
      ? { value: raw }
      : { reason: 'Give one plain value.' };
  if (fieldKind === 'booleanFieldType')
    return raw === true || raw === 'true'
      ? { value: true }
      : raw === false || raw === 'false'
        ? { value: false }
        : { reason: 'Give yes or no as true or false.' };
  if (typeof raw === 'boolean') return { reason: 'Give one plain value.' };
  const text = String(raw);
  if (isFigure(fieldKind)) {
    const { precision, scale } = field.bounds;
    const whole = fieldKind === 'integerFieldType';
    const value = canonicalDecimal(text);
    if (value === null || (whole && value.includes('.')))
      return {
        reason: whole
          ? 'Give a whole number, such as 12.'
          : 'Give a plain number, such as 12.5.',
      };
    if (
      !whole &&
      precision !== null &&
      scale !== null &&
      canonicalDecimal(text, field.bounds) === null
    )
      return {
        reason: `Use at most ${String(scale)} digits after the decimal point and ${String(precision - scale)} before it.`,
      };
    return { value };
  }
  if (typeof raw === 'number') return { reason: 'Give this as text.' };
  // A choice by its own ID, or by exactly the words the form offers it with.
  const offered = enumOptionIds.length
    ? enumOptionIds.map((id) => ({ value: id, label: as.option?.(id) ?? id }))
    : as.choice?.kind === 'choice'
      ? as.choice.options
      : null;
  if (offered) {
    const wanted = foldedKey(text);
    const found =
      offered.find(({ value }) => value === text) ??
      onlyOne(offered.filter(({ label }) => foldedKey(label) === wanted));
    return found
      ? { value: found.value }
      : {
          reason: `“${shortened(text)}” is not one of its choices: ${shortened(offered.map(({ label }) => label).join(', '))}.`,
        };
  }
  if (fieldKind === 'dateTimeFieldType')
    return as.civil
      ? {
          value: {
            schemaVersion: DATE_TIME_VALUE_VERSION,
            civil: text.slice(0, 16),
          },
        }
      : {
          value:
            field.temporal.timezoneSemantics === 'utcInstant'
              ? utcControlValue(text, field.temporal.precision)
              : text,
        };
  return {
    value: fieldKind === 'textFieldType' ? text.replace(/\r\n?/gu, '\n') : text,
  };
}
const onlyOne = <T>(found: readonly T[]): T | undefined =>
  found.length === 1 ? found[0] : undefined;
