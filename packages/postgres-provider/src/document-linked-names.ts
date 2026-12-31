/**
 * PAPER-NAMES-1: reads the fields of linked records that a paper prints
 * (`linked-names.ts`), with the rights of the person who makes it: the links of
 * the printed rows first, then the records they name, a hundred in one read. A
 * place this person may not read stays empty and is named before the paper is
 * made, never with what stands there or how many. An issued bill is given the
 * words of the day it was issued, from the change documents.
 */
import type { AmountWordsLanguage } from '../../canonical-model/src/amount-words.js';
import type { Pool } from 'pg';

import type { DocumentTemplateRevision } from '../../canonical-model/src/document-template-schema.js';
import { unprintableInPdf } from '../../canonical-model/src/documents.js';
import {
  leftOutToken,
  linkedPlaceRefusal,
  partnerStep,
  placeToken,
  type LinkedPlace,
} from '../../canonical-model/src/linked-names.js';
import {
  leftOutKey,
  type PaperDefinition,
} from '../../canonical-model/src/linked-paper.js';
import { sharedRecordRelationIds } from '../../canonical-model/src/role-choices.js';
import {
  DocumentRequestError,
  type DocumentTarget,
} from '../../runtime/src/document-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  MAXIMUM_RELATION_TARGETS,
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type RegisteredQueryDefinition,
  type SemanticQueryGateway,
  type SemanticQueryResultEnvelope,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  documentQueryDigest,
  documentSourceField,
  formatField,
  isDocumentSqlCancellation,
  safeDocumentPdfText,
  unavailableBinding,
  type DocumentFieldAuthority,
  type PaperWords,
  type DocumentSourceContext,
} from './document-template-sources.js';
import { pinnedPartnerCodes } from '../../canonical-model/src/partner-codes.js';
import {
  codeRowsOfThing,
  codesOfThing,
} from '../../runtime/src/partner-codes.js';
import type { LeftOutPart } from './document-linked-sources.js';
import { auditFieldId } from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';

/**
 * Which linked records one part of a paper printed, by one list, and which of
 * their fields. It decides who opens the paper and what a customer link must
 * name; it is never compared with those records again.
 */
export interface LinkedNameSource {
  /** `header`, a block of the layout, or `n/lines` for the rows under it. */
  readonly at: string;
  /** What the printed rows were read by. */
  readonly from: string;
  /** The links from the printed row, the nearest first, as in `via`. */
  readonly path: readonly string[];
  readonly queryId: string;
  readonly queryDigest: string;
  readonly entityId: string;
  /** Null for records that every company shares. */
  readonly companyId: string | null;
  /** None of a record that only leads on to the next one. */
  readonly fields: readonly (DocumentFieldAuthority & {
    readonly fieldId: string;
  })[];
  readonly recordIds: readonly string[];
}

/** Records asked for in one read. */
const PER_READ = 100;
const LINKS_PER_READ = 8;
export const EMPTY = '-';

const batches = <T>(all: readonly T[], size: number): readonly T[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, index) =>
    all.slice(index * size, (index + 1) * size),
  );

/** What of one list the person may be told: null when nothing at all. */
interface Access {
  readonly query: RegisteredQueryDefinition;
  readonly field: (fieldId: string) => boolean;
  readonly link: (relationId: string) => boolean;
}

/** A field of a linked list that says nothing hidden, to ask a link by. */
export const linkAskedBy = (seen: Access): string | undefined =>
  seen.query.selections.find(({ fieldId }) => seen.field(fieldId))?.fieldId;

/** The record a link names; `hidden` where there is one but not for them. */
export const linkedRecordId = (
  row: SemanticRecordDto | undefined,
  relationId: string,
): string | null => {
  const link = row?.relationLabels?.[relationId];
  if (!link) throw unavailableBinding();
  return link.recordId ?? (link.label === null ? null : 'hidden');
};

const companyOf = (
  query: RegisteredQueryDefinition,
  target: Pick<DocumentTarget, 'companyId'>,
): string | null => {
  if (!query.legalEntityScope) return null;
  // A record of every company never prints one company's record.
  if (!target.companyId) throw unavailableBinding();
  return target.companyId;
};

const scopeArguments = (
  query: RegisteredQueryDefinition,
  company: string | null,
) =>
  query.legalEntityScope && company
    ? {
        [query.legalEntityScope.operand.parameterId]:
          query.legalEntityScope.cardinality === 'exactlyOne'
            ? company
            : [company],
      }
    : {};

/** The reads of linked records one person's request makes, each once. */
export function linkedRecordReads(
  view: RequestRuntimeView,
  /** The record itself only for its own links (`headerLinks`). */
  target: Pick<DocumentTarget, 'companyId'> &
    Partial<Pick<DocumentTarget, 'recordId'>>,
  gateway: SemanticQueryGateway,
  signal: AbortSignal,
) {
  const companies = target.companyId ? [target.companyId] : [];
  const known = new Map<string, Promise<Access | null>>();
  const decide = async (queryId: string): Promise<Access | null> => {
    const query = registeredQueryFromPinnedView(view, queryId);
    if (!query || query.lifecycle !== 'active') throw unavailableBinding();
    // SHARED-NAMES-1: a role of one company may see the names alone.
    const names = await gateway.previewNamesOnly(view, queryId);
    if (names)
      return { query, field: (id) => names.has(id), link: () => false };
    if (
      (await gateway.previewEligibility(
        view,
        queryId,
        companyOf(query, target),
      )) !== 'eligible'
    )
      return null;
    const hidden = await gateway.previewWithheldFields(
      view,
      queryId,
      companies,
    );
    // ROLE-CHOICES-1: a record shown by a tick shows only some of its links.
    const links = (await gateway.previewSharedRecord(view, queryId))
      ? sharedRecordRelationIds(query.sourceEntityId)
      : null;
    return {
      query,
      field: (id) => !hidden.has(id),
      link: (id) => !hidden.has(id) && (links === null || links.has(id)),
    };
  };
  const access = (queryId: string): Promise<Access | null> => {
    const before = known.get(queryId);
    if (before) return before;
    const now = decide(queryId);
    known.set(queryId, now);
    return now;
  };
  const failed = (error: unknown): never => {
    signal.throwIfAborted();
    if (isDocumentSqlCancellation(error))
      throw new DocumentRequestError(408, 'The file response expired.');
    throw unavailableBinding();
  };
  /**
   * These records of a list, archived ones too: a link that stands names them
   * still. One the person does not see is absent from the answer.
   */
  const records = async (
    { query }: Access,
    ids: readonly string[],
    links: readonly {
      readonly relationId: string;
      readonly queryId: string;
      readonly fieldId: string;
    }[] = [],
  ): Promise<ReadonlyMap<string, SemanticRecordDto>> => {
    const found = new Map<string, SemanticRecordDto>();
    // One read states eight links at most; more are asked for in groups.
    if (links.length > LINKS_PER_READ) {
      for (const some of batches(links, LINKS_PER_READ))
        for (const [id, row] of await records({ query } as Access, ids, some))
          found.set(id, {
            ...row,
            relationLabels: {
              ...found.get(id)?.relationLabels,
              ...row.relationLabels,
            },
          });
      return found;
    }
    const wanted = new Set(ids);
    for (const recordIds of batches(
      [...wanted],
      Math.min(PER_READ, query.maximumResultCount),
    )) {
      signal.throwIfAborted();
      const result = await gateway
        .invoke(
          view,
          {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
              includeArchived: true,
              list: {
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                cursor: null,
                pageSize: recordIds.length,
                search: '',
                matchMode: 'prefix',
                sort: [],
                relationLabels: links.map((link) => ({ ...link })),
                recordIds,
              },
              ...scopeArguments(query, companyOf(query, target)),
            },
          },
          { acceptNamesOnly: true },
        )
        .catch((error: unknown) =>
          error instanceof SemanticQueryPolicyDeniedError
            ? null
            : failed(error),
        );
      if (!result) continue;
      if (
        result.outcome !== 'exact' ||
        result.listCoverage?.hasMore !== false ||
        result.records.some(
          ({ recordId, entityId }) =>
            !wanted.has(recordId) || entityId !== query.sourceEntityId,
        )
      )
        throw unavailableBinding();
      for (const row of result.records) found.set(row.recordId, row);
    }
    return found;
  };
  /** The links of the printed record itself. */
  const headerLinks = async (
    queryId: string,
    relationIds: readonly string[],
  ): Promise<SemanticRecordDto> => {
    const { recordId } = target;
    const query = registeredQueryFromPinnedView(view, queryId);
    if (!query || !recordId) throw unavailableBinding();
    let record: SemanticRecordDto | undefined;
    for (const relationTargets of batches(
      relationIds,
      MAXIMUM_RELATION_TARGETS,
    )) {
      const result: SemanticQueryResultEnvelope = await gateway
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            recordId,
            relationTargets,
            ...scopeArguments(query, companyOf(query, target)),
          },
        })
        .catch(failed);
      const row = result.records[0];
      if (row?.recordId !== recordId) throw unavailableBinding();
      record = {
        ...row,
        relationLabels: { ...record?.relationLabels, ...row.relationLabels },
      };
    }
    if (!record) throw unavailableBinding();
    return record;
  };
  const gone = (queryId: string) =>
    registeredQueryFromPinnedView(view, queryId)?.lifecycle !== 'active';
  return { access, gone, records, headerLinks };
}

/** Whether a person may be told every record and field a paper printed. */
export async function mayReadLinkedNames(
  reads: ReturnType<typeof linkedRecordReads>,
  shown: readonly {
    readonly from: string;
    readonly path: readonly string[];
    readonly queryId: string;
    readonly recordIds: readonly string[];
    readonly fieldIds: readonly string[];
  }[],
): Promise<boolean> {
  for (const { from, path, queryId, recordIds, fieldIds } of shown) {
    // A list taken away since cannot be asked. The database has asked the right
    // to its type, by the design the paper was made with (0349).
    if (reads.gone(queryId)) continue;
    // Each link too: whose customer it is can be what is kept from them.
    const [near, far] = path;
    const lead = far
      ? shown.find((one) => one.path.length === 1 && one.path[0] === near)
      : undefined;
    if (
      !near ||
      (!reads.gone(from) && !(await reads.access(from))?.link(near)) ||
      (far &&
        !(lead && reads.gone(lead.queryId)) &&
        !(lead && (await reads.access(lead.queryId))?.link(far)))
    )
      return false;
    const seen = await reads.access(queryId);
    if (!seen || !fieldIds.every(seen.field)) return false;
    const found = await reads.records(seen, recordIds);
    if (recordIds.some((id) => !found.has(id))) return false;
  }
  return true;
}

/** The words of the day a bill was issued: field by record, where one moved. */
export type AsIssued = ((
  entityId: string,
  recordIds: readonly string[],
  fieldIds: readonly string[],
) => Promise<ReadonlyMap<string, ReadonlyMap<string, unknown>>>) & {
  /** Where the Issue stands in the order of all changes. */
  readonly order: string;
  /** The records whose link went from one of these to another one since. */
  readonly leftSince: (
    entityId: string,
    relationId: string,
    targetIds: readonly string[],
  ) => Promise<readonly string[]>;
};
/** What the change documents call whether a record is archived. */
const ARCHIVED = 'archiveStatus';

/** PARTNER-CODES-1: when each of these records was added, in the order of all
 * changes: of several codes for one thing a paper prints the last one. One
 * whose first writing left no document is absent. */
export type AddedOrder = (
  entityId: string,
  recordIds: readonly string[],
) => Promise<ReadonlyMap<string, bigint>>;
export const addedOrderReader =
  (pool: Pool, view: RequestRuntimeView): AddedOrder =>
  async (entityId, recordIds) => {
    if (!recordIds.length) return new Map();
    const context = trustedContextForRequestRuntimeView(view);
    const { rows } = await withTrustedRequestRead(pool, context, (client) =>
      client.query<{ record: string; at: string }>(
        `SELECT record_id AS record, min(stored_order)::text AS at
           FROM platform.trust_business_change_documents
          WHERE tenant_id = $1 AND environment_id = $2 AND record_type = $3
            AND record_id = ANY($4::text[]) AND revision = 1
          GROUP BY record_id`,
        [context.tenantId, context.environmentId, entityId, [...recordIds]],
      ),
    );
    return new Map(rows.map(({ record, at }) => [record, BigInt(at)]));
  };

/**
 * The change documents say what every field was before each change, and Issue
 * left one of its own on the bill. The first change of a field after it says
 * what stood there at Issue. Null: the record draws no number at an Issue, or
 * was not issued, and prints what stands there today.
 */
export async function asIssuedReader(
  pool: Pool,
  view: RequestRuntimeView,
  target: DocumentTarget,
  entityId: string,
): Promise<AsIssued | null> {
  const context = trustedContextForRequestRuntimeView(view);
  const { companyId } = target;
  if (!companyId) return null;
  const issued = await withTrustedRequestRead(pool, context, async (client) => {
    const { rows } = await client.query<{ at: string | null }>(
      'SELECT platform.document_issued_order($1,$2,$3)::text AS at',
      [companyId, entityId, target.recordId],
    );
    return rows[0]?.at ?? null;
  });
  if (issued === null) return null;
  if (issued === '0')
    throw new DocumentRequestError(
      422,
      'Nothing says any more on which day this was issued, so the names of that day cannot be printed. Nothing was made.',
    );
  const words = async (
    type: string,
    recordIds: readonly string[],
    fieldIds: readonly string[],
  ) => {
    const byName = new Map(
      fieldIds.map((id) => [id === ARCHIVED ? id : auditFieldId(id), id]),
    );
    const changed = new Map<string, Map<string, unknown>>();
    if (!recordIds.length || !byName.size) return changed;
    const rows = await withTrustedRequestRead(pool, context, async (client) => {
      const answer = await client.query<{
        record: string;
        field: string;
        before: {
          readonly state: string;
          readonly representation?: string;
          readonly value?: unknown;
        };
      }>(
        `SELECT DISTINCT ON (d.record_id, c->>'fieldId')
                d.record_id AS record, c->>'fieldId' AS field, c->'oldState' AS before
           FROM platform.trust_business_change_documents d
           CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
          WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.record_type = $3
            AND d.record_id = ANY($4::text[]) AND d.stored_order > $5::bigint
            AND c->>'fieldId' = ANY($6::text[])
          ORDER BY d.record_id, c->>'fieldId', d.stored_order`,
        [
          context.tenantId,
          context.environmentId,
          type,
          [...recordIds],
          issued,
          [...byName.keys()],
        ],
      );
      return answer.rows;
    });
    for (const { record, field, before } of rows) {
      if (before.state === 'VALUE' && before.representation === 'REDACTED')
        throw unavailableBinding();
      const own = changed.get(record) ?? new Map<string, unknown>();
      own.set(
        byName.get(field)!,
        before.state === 'VALUE' ? (before.value ?? null) : null,
      );
      changed.set(record, own);
    }
    return changed;
  };
  const leftSince: AsIssued['leftSince'] = async (type, relationId, targets) =>
    targets.length
      ? withTrustedRequestRead(pool, context, async (client) => {
          const { rows } = await client.query<{ record: string }>(
            `SELECT DISTINCT d.record_id AS record
               FROM platform.trust_business_change_documents d
               CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
              WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.record_type = $3
                AND d.stored_order > $4::bigint
                AND c->>'fieldId' = $5 AND c #>> '{oldState,value}' = ANY($6::text[])`,
            [
              context.tenantId,
              context.environmentId,
              type,
              issued,
              auditFieldId(relationId),
              [...targets],
            ],
          );
          return rows.map(({ record }) => record);
        })
      : [];
  return Object.assign(words, { order: issued, leftSince });
}

type Column = LinkedPlace<{ readonly fieldId: string; readonly label: string }>;
/** PAPERS-GAPS-1: whether a place holds something, and if not why. */
export type PlaceState = 'value' | 'empty' | 'unseen';
/** The text of one place beside one printed row. */
export type LinkedCells = ((rowId: string, column: Column) => string) & {
  readonly state: (rowId: string, column: Column) => PlaceState;
  /** What stands there as it is stored, to sort by. */
  readonly value: (rowId: string, column: Column) => unknown;
};
export const NO_LINKED_CELLS: LinkedCells = Object.assign(() => EMPTY, {
  state: (): PlaceState => 'empty',
  value: () => null,
});

/** How a paper writes a value of a field, and a text of its own; `where` names
 * it when it cannot be printed. */
export function printedWords(
  template: DocumentTemplateRevision,
  wordsOf: PaperWords,
) {
  /** Told to somebody who may read this very value. */
  const printable = (text: string, where: string): string => {
    const character = unprintableInPdf(text);
    if (character !== null)
      throw new DocumentRequestError(
        422,
        `${where} holds the character “${character}”, which the printed document cannot show. Nothing was made.`,
      );
    if (text.length > 1024)
      throw new DocumentRequestError(
        422,
        `${where} is longer than the 1,024 characters a printed place holds. Nothing was made.`,
      );
    return safeDocumentPdfText(text);
  };
  const say = (
    fieldId: string,
    authority: DocumentFieldAuthority,
    value: unknown,
    where: string,
    words?: AmountWordsLanguage,
    /** What the record itself names, where its amount holds no currency. */
    currency?: unknown,
  ) => {
    if (value === undefined) throw unavailableBinding();
    if (value === null || value === '') return EMPTY;
    return printable(
      formatField(
        { values: { [fieldId]: value as string } },
        { ...authority, fieldId },
        template,
        wordsOf,
        { words, currency },
      ),
      where,
    );
  };
  return { say, printable };
}

export function linkedNamesReader({
  view,
  target,
  template,
  context,
  gateway,
  signal,
  definition,
  asIssued,
  wordsOf,
  addedOrder,
}: {
  readonly view: RequestRuntimeView;
  readonly target: DocumentTarget;
  readonly template: DocumentTemplateRevision;
  readonly context: DocumentSourceContext;
  readonly gateway: SemanticQueryGateway;
  readonly signal: AbortSignal;
  readonly definition: PaperDefinition;
  readonly asIssued: () => Promise<AsIssued | null>;
  readonly wordsOf: PaperWords;
  readonly addedOrder: AddedOrder;
}) {
  const reads = linkedRecordReads(view, target, gateway, signal);
  const leftOut: LeftOutPart[] = [];
  const sources: LinkedNameSource[] = [];
  let moment: Promise<AsIssued | null> | undefined;
  const then = () => (moment ??= asIssued());

  const { say } = printedWords(template, wordsOf);

  /** The places of `columns`, read beside rows of one list or the header. */
  const read = async (
    at: string,
    queryId: string,
    header: boolean,
    rowIds: readonly string[],
    columns: readonly Column[],
    /** How the question calls a place: its key and its name. */
    name: (column: Column) => LeftOutPart,
  ): Promise<LinkedCells> => {
    const own = await reads.access(queryId);
    if (!own) throw unavailableBinding();
    const { query: start } = own;
    for (const column of columns)
      if (
        linkedPlaceRefusal(
          definition,
          start.sourceEntityId,
          target.companyId !== null,
          column,
          template.entityId,
        )
      )
        throw unavailableBinding();
    const texts = new Map<string, string>();
    const stored = new Map<string, unknown>();
    const unseen = new Set<string>();
    /** PARTNER-CODES-1: what nothing tells any more, for nobody. */
    const untold = new Set<string>();
    /** By its first link, and by its second where it has one. */
    const groups = new Map<string, Map<string | null, Column[]>>();
    const nearLinks = new Map<string, Column['via'][number]>();
    /** PARTNER-CODES-1: what a partner calls the record at the first link. */
    const coded: Column[] = [];
    for (const column of columns) {
      const [near, far] = column.via;
      if (far?.partner !== undefined) {
        coded.push(column);
        // Read beside the others, so that the record itself is known.
        const byNear =
          groups.get(near!.relationId) ?? new Map<string | null, Column[]>();
        if (own.link(near!.relationId) && (await reads.access(near!.queryId)))
          groups.set(near!.relationId, byNear);
        else unseen.add(placeToken(column));
        nearLinks.set(near!.relationId, near!);
        continue;
      }
      nearLinks.set(near!.relationId, near!);
      const nearAccess = await reads.access(near!.queryId);
      const farAccess = far ? await reads.access(far.queryId) : nearAccess;
      if (
        !own.link(near!.relationId) ||
        !nearAccess ||
        !farAccess ||
        (far && !nearAccess.link(far.relationId)) ||
        !farAccess.field(column.fieldId)
      ) {
        unseen.add(placeToken(column));
        continue;
      }
      const byNear =
        groups.get(near!.relationId) ?? new Map<string | null, Column[]>();
      const key = far?.relationId ?? null;
      byNear.set(key, [...(byNear.get(key) ?? []), column]);
      groups.set(near!.relationId, byNear);
    }
    const asked = [];
    for (const [relationId, inner] of groups) {
      const link = nearLinks.get(relationId)!;
      const fieldId = linkAskedBy((await reads.access(link.queryId))!);
      if (fieldId) {
        asked.push({ relationId, queryId: link.queryId, fieldId });
        continue;
      }
      for (const column of [
        ...[...inner.values()].flat(),
        ...coded.filter(({ via }) => via[0]!.relationId === relationId),
      ])
        unseen.add(placeToken(column));
      groups.delete(relationId);
    }
    /** The partner of one row, by a link of its own or of the paper's record. */
    const partnerLinks = new Map<string, 'row' | 'paper'>();
    for (const column of coded) {
      const { partner } = column.via[1]!;
      const type = pinnedPartnerCodes(view.projections.surface.payload).find(
        ({ thingRelationId }) => thingRelationId === column.via[1]!.relationId,
      );
      const host = partnerStep(
        definition,
        column.via[1]!,
        type!.thing.entityId,
        [start.sourceEntityId, template.entityId],
      )?.host;
      if (!type || !host || !partner) throw unavailableBinding();
      const at = host === start.sourceEntityId ? 'row' : 'paper';
      const by = await reads.access(
        at === 'row' ? queryId : template.headerQueryId,
      );
      if (!by?.link(partner)) {
        unseen.add(placeToken(column));
        continue;
      }
      partnerLinks.set(partner, at);
      if (at === 'row' && !asked.some((one) => one.relationId === partner)) {
        const side = await reads.access(type.partner.queryId);
        if (side?.field(type.partner.fieldId))
          asked.push({
            relationId: partner,
            queryId: type.partner.queryId,
            fieldId: type.partner.fieldId,
          });
        else unseen.add(placeToken(column));
      }
    }
    const linksOf = new Map<string, SemanticRecordDto>();
    if (asked.length && rowIds.length)
      if (header)
        linksOf.set(
          target.recordId,
          await reads.headerLinks(
            queryId,
            asked.map(({ relationId }) => relationId),
          ),
        );
      else
        for (const [id, row] of await reads.records(own, rowIds, asked))
          linksOf.set(id, row);
    if (asked.length && rowIds.some((id) => !linksOf.has(id)))
      throw unavailableBinding();
    const keep = (
      path: readonly string[],
      { query }: Access,
      fieldIds: readonly string[],
      recordIds: readonly string[],
    ) => {
      const entity = context.storage.entities.find(
        ({ entityId }) => entityId === query.sourceEntityId,
      );
      if (!entity) throw unavailableBinding();
      const companyId = companyOf(query, target);
      if (Boolean(entity.legalEntity) !== (companyId !== null))
        throw unavailableBinding();
      sources.push({
        at,
        from: queryId,
        path,
        queryId: query.queryId,
        queryDigest: documentQueryDigest(query),
        entityId: query.sourceEntityId,
        companyId,
        fields: [...new Set(fieldIds)].map((fieldId) =>
          documentSourceField(context, query, entity, fieldId),
        ),
        recordIds: [...recordIds].sort(),
      });
    };
    /** The records as they stand, or stood when the bill was issued. */
    const valuesOf = async (
      seen: Access,
      rows: ReadonlyMap<string, SemanticRecordDto>,
      fieldIds: readonly string[],
      links: readonly string[] = [],
    ) => {
      const before = await (
        await then()
      )?.(seen.query.sourceEntityId, [...rows.keys()], [...fieldIds, ...links]);
      return (id: string, fieldId: string): unknown => {
        const old = before?.get(id);
        return old?.has(fieldId)
          ? old.get(fieldId)
          : rows.get(id)!.values[fieldId];
      };
    };
    const linkBefore = async (
      seen: Access,
      rows: ReadonlyMap<string, SemanticRecordDto>,
      links: readonly string[],
    ) => {
      const before = await (
        await then()
      )?.(seen.query.sourceEntityId, [...rows.keys()], links);
      return (id: string, relationId: string): string | null => {
        const old = before?.get(id);
        if (!old?.has(relationId))
          return linkedRecordId(rows.get(id), relationId);
        const value = old.get(relationId);
        return typeof value === 'string' ? value : null;
      };
    };
    const fill = (
      column: Column,
      seen: Access,
      recordOf: (rowId: string) => string | null,
      rows: ReadonlyMap<string, SemanticRecordDto>,
      value: (id: string, fieldId: string) => unknown,
    ) => {
      const entity = context.storage.entities.find(
        ({ entityId }) => entityId === seen.query.sourceEntityId,
      )!;
      const authority = documentSourceField(
        context,
        seen.query,
        entity,
        column.fieldId,
      );
      const token = placeToken(column);
      for (const [index, rowId] of rowIds.entries()) {
        const id = recordOf(rowId);
        if (id === null) continue;
        // Linked, and not this person's to see: another's record, or gone.
        if (!rows.has(id)) unseen.add(token);
        else {
          stored.set(`${rowId} ${token}`, value(id, column.fieldId));
          texts.set(
            `${rowId} ${token}`,
            say(
              column.fieldId,
              authority,
              value(id, column.fieldId),
              `${name(column).name}${header ? '' : `, line ${String(index + 1)},`}`,
              // PAY-FILE-1: only a block of the header can ask for words.
              (column as { readonly words?: AmountWordsLanguage }).words,
            ),
          );
        }
      }
    };

    /** The last code each partner has for each record, added before the Issue
     * where there was one. Nothing is printed where there is none. */
    const fillTheirs = async (
      places: readonly Column[],
      nearId: string,
      nearOf: (rowId: string) => string | null,
      nearRows: ReadonlyMap<string, SemanticRecordDto>,
      partnerBy: (partner: string) => Promise<(rowId: string) => string | null>,
    ) => {
      const byStep = new Map<string, Column[]>();
      for (const place of places) {
        const { relationId, partner } = place.via[1]!;
        const key = `${relationId} ${partner!}`;
        byStep.set(key, [...(byStep.get(key) ?? []), place]);
      }
      for (const same of byStep.values()) {
        const step = same[0]!.via[1]!;
        const type = pinnedPartnerCodes(view.projections.surface.payload).find(
          ({ thingRelationId }) => thingRelationId === step.relationId,
        )!;
        const seen = await reads.access(step.queryId);
        const partnerOf = await partnerBy(step.partner!);
        if (!seen || !same.every(({ fieldId }) => seen.field(fieldId))) {
          for (const place of same) unseen.add(placeToken(place));
          continue;
        }
        const pairs = new Map<string, readonly [string, string]>();
        for (const rowId of rowIds) {
          const thing = nearOf(rowId);
          const partner = partnerOf(rowId);
          if (thing === null || partner === null) continue;
          if (partner === 'hidden' || !nearRows.has(thing))
            for (const place of same) unseen.add(placeToken(place));
          else pairs.set(`${thing} ${partner}`, [thing, partner]);
        }
        const ask = { view, company: target.companyId, queries: gateway };
        /** Four reads at a time. */
        const each = async <T>(
          all: Iterable<T>,
          read: (one: T) => Promise<void>,
        ) => {
          const waiting = [...all];
          const next = async () => {
            while (waiting.length) {
              signal.throwIfAborted();
              await read(waiting.shift()!);
            }
          };
          await Promise.all(Array.from({ length: 4 }, next)).catch(
            (error: unknown) => {
              signal.throwIfAborted();
              if (error instanceof DocumentRequestError) throw error;
              throw unavailableBinding();
            },
          );
        };
        const issue = await then();
        const rows = new Map<string, readonly string[]>();
        let added: ReadonlyMap<string, bigint>;
        if (issue) {
          // As they stood at the Issue: archived, brought back or put at
          // something else since, a row is judged by what it was that day.
          // The partner of that day may be another one than is linked now.
          const side = await reads.access(type.partner.queryId);
          const shown =
            side &&
            (await reads.records(
              side,
              [...pairs.values()].map(([, partner]) => partner),
            ));
          for (const [key, [, partner]] of pairs)
            if (!shown?.has(partner)) {
              pairs.delete(key);
              for (const place of same) unseen.add(placeToken(place));
            }
          const things = [...new Set([...pairs.values()].map(([id]) => id))];
          const ids = new Set(
            await issue.leftSince(type.entityId, type.thingRelationId, things),
          );
          await each(things, async (thing) => {
            for (const id of await codeRowsOfThing(ask, type, thing))
              ids.add(id);
          });
          const links = [
            { side: type.partner, relationId: type.partnerRelationId },
            { side: type.thing, relationId: type.thingRelationId },
          ];
          const stood = await reads.records(
            seen,
            [...ids],
            links.map(({ side, relationId }) => ({
              relationId,
              queryId: side.queryId,
              fieldId: side.fieldId,
            })),
          );
          const linkThen = await linkBefore(
            seen,
            stood,
            links.map(({ relationId }) => relationId),
          );
          const archived = await issue(
            type.entityId,
            [...stood.keys()],
            [ARCHIVED],
          );
          added = await addedOrder(type.entityId, [...stood.keys()]);
          const lost = new Set<string>();
          for (const [id, row] of stood) {
            const key = links
              .map(({ relationId }) => linkThen(id, relationId))
              .reverse()
              .join(' ');
            const at = added.get(id);
            if (
              !pairs.has(key) ||
              (archived.get(id)?.get(ARCHIVED) ?? row.archived) === true ||
              (at !== undefined && at > BigInt(issue.order))
            )
              continue;
            if (at === undefined) lost.add(key);
            else rows.set(key, [...(rows.get(key) ?? []), id]);
          }
          // One without a history may have been the last one of that day.
          for (const key of lost) rows.delete(key);
          if (lost.size)
            for (const place of same) untold.add(placeToken(place));
        } else {
          await each(pairs, async ([key, [thing, partner]]) => {
            const codes = await codesOfThing(ask, type, thing, partner);
            rows.set(
              key,
              codes.map(({ row }) => row.recordId),
            );
          });
          added = await addedOrder(type.entityId, [...rows.values()].flat());
        }
        const last = new Map<string, string>();
        for (const [key, ids] of rows) {
          const [newest] = ids
            .map((id) => ({ id, at: added.get(id) ?? 0n }))
            .sort((a, b) =>
              a.at === b.at ? (a.id < b.id ? 1 : -1) : a.at < b.at ? 1 : -1,
            );
          if (newest) last.set(key, newest.id);
        }
        const codeRows = await reads.records(seen, [...last.values()]);
        const fieldIds = same.map(({ fieldId }) => fieldId);
        keep([nearId, step.relationId], seen, fieldIds, [...codeRows.keys()]);
        const value = await valuesOf(seen, codeRows, fieldIds);
        const codeOf = (rowId: string) =>
          last.get(`${String(nearOf(rowId))} ${String(partnerOf(rowId))}`) ??
          null;
        for (const place of same) {
          fill(place, seen, codeOf, codeRows, value);
          // Nothing where there is no code, or no words beside it.
          for (const rowId of rowIds) {
            const key = `${rowId} ${placeToken(place)}`;
            if (codeOf(rowId) === null || texts.get(key) === EMPTY)
              texts.set(key, '');
          }
        }
      }
    };

    // The bill's own links too: one that nothing posts by can be set anew.
    const nearNow = await linkBefore(own, linksOf, [...groups.keys()]);
    for (const [nearId, inner] of groups) {
      const nearAccess = (await reads.access(nearLinks.get(nearId)!.queryId))!;
      const nearOf = (rowId: string) => nearNow(rowId, nearId);
      const nearIds = [
        ...new Set(rowIds.map(nearOf).filter((id) => id !== null)),
      ].filter((id) => id !== 'hidden');
      const farLinks = [];
      for (const [farId, places] of inner) {
        if (farId === null) continue;
        const link = places[0]!.via[1]!;
        const fieldId = linkAskedBy((await reads.access(link.queryId))!);
        if (fieldId)
          farLinks.push({ relationId: farId, queryId: link.queryId, fieldId });
        else for (const place of places) unseen.add(placeToken(place));
      }
      const nearRows = await reads.records(nearAccess, nearIds, farLinks);
      const direct = inner.get(null) ?? [];
      const directIds = direct.map(({ fieldId }) => fieldId);
      keep([nearId], nearAccess, directIds, [...nearRows.keys()]);
      const nearValue = await valuesOf(nearAccess, nearRows, directIds);
      for (const column of direct)
        fill(column, nearAccess, nearOf, nearRows, nearValue);
      const theirs = coded.filter(
        (column) =>
          column.via[0]!.relationId === nearId &&
          !unseen.has(placeToken(column)),
      );
      if (theirs.length)
        await fillTheirs(theirs, nearId, nearOf, nearRows, async (partner) => {
          if (partnerLinks.get(partner) === 'row') {
            const at = await linkBefore(own, linksOf, [partner]);
            return (rowId) => at(rowId, partner);
          }
          const row = await reads.headerLinks(template.headerQueryId, [
            partner,
          ]);
          const paper = await reads.access(template.headerQueryId);
          const at = await linkBefore(
            paper!,
            new Map([[target.recordId, row]]),
            [partner],
          );
          return () => at(target.recordId, partner);
        });
      if (!farLinks.length) continue;
      const farNow = await linkBefore(
        nearAccess,
        nearRows,
        farLinks.map(({ relationId }) => relationId),
      );
      for (const { relationId: farId, queryId: farQuery } of farLinks) {
        const places = inner.get(farId)!;
        const farAccess = (await reads.access(farQuery))!;
        const farOf = (rowId: string) => {
          const near = nearOf(rowId);
          if (near === null || !nearRows.has(near)) return near && 'hidden';
          return farNow(near, farId);
        };
        const farIds = [
          ...new Set(rowIds.map(farOf).filter((id) => id !== null)),
        ].filter((id) => id !== 'hidden');
        const farRows = await reads.records(farAccess, farIds);
        const fieldIds = places.map(({ fieldId }) => fieldId);
        keep([nearId, farId], farAccess, fieldIds, [...farRows.keys()]);
        const farValue = await valuesOf(farAccess, farRows, fieldIds);
        for (const column of places)
          fill(column, farAccess, farOf, farRows, farValue);
      }
    }
    for (const column of columns)
      if (unseen.has(placeToken(column))) leftOut.push(name(column));
      else if (untold.has(placeToken(column)))
        leftOut.push({ ...name(column), untold: true });
    // Part of a column that was not all theirs to see is still told as read.
    const value = (rowId: string, column: Column) =>
      stored.get(`${rowId} ${placeToken(column)}`) ?? null;
    return Object.assign(
      (rowId: string, column: Column) =>
        texts.get(`${rowId} ${placeToken(column)}`) ?? EMPTY,
      {
        value,
        state: (rowId: string, column: Column): PlaceState => {
          const held = value(rowId, column);
          if (held !== null && held !== '') return 'value';
          return unseen.has(placeToken(column)) ? 'unseen' : 'empty';
        },
      },
    );
  };

  return {
    leftOut: leftOut as readonly LeftOutPart[],
    sources: sources as readonly LinkedNameSource[],
    /** The header's places, by the block that prints each. */
    header: async (): Promise<
      ((index: number) => string) & {
        readonly state: (index: number) => PlaceState;
      }
    > => {
      const places = template.layout.flatMap((block, index) =>
        block.kind === 'field' && block.via
          ? [{ ...block, via: block.via, index }]
          : [],
      );
      const at = (index: number) =>
        places.find((place) => place.index === index)!;
      if (!places.length)
        return Object.assign(() => EMPTY, {
          state: (): PlaceState => 'empty',
        });
      const said = await read(
        'header',
        template.headerQueryId,
        true,
        [target.recordId],
        places,
        (column) => ({
          key: leftOutKey(
            (column as (typeof places)[number]).index,
            'whole',
            leftOutToken(column),
          ),
          name: `“${column.label}”`,
        }),
      );
      return Object.assign(
        (index: number) => said(target.recordId, at(index)),
        { state: (index: number) => said.state(target.recordId, at(index)) },
      );
    },
    table: (
      index: number,
      part: 'whole' | 'lines',
      /** “Lines”, or the lines under “Sections”. */
      where: string,
      queryId: string,
      rowIds: readonly string[],
      columns: readonly Column[],
    ): Promise<LinkedCells> =>
      columns.length
        ? read(
            part === 'lines' ? `${String(index)}/lines` : String(index),
            queryId,
            false,
            rowIds,
            columns,
            (column) => ({
              key: leftOutKey(index, part, leftOutToken(column)),
              name: `“${column.label}” in ${where}`,
            }),
          )
        : Promise.resolve(NO_LINKED_CELLS),
  };
}
export type LinkedNames = ReturnType<typeof linkedNamesReader>;
