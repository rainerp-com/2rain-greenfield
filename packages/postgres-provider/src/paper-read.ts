/**
 * The reading half of `paper-source.ts` (SOURCES-MORE-1): what was recorded about sending
 * a paper comes from the one function that says it (0243), for a company at
 * once. A paper is told of here by its own state, as "issued" is bound.
 */
import {
  PAPERS,
  PAPERS_PROVIDER,
  PAPER_STATES,
  paperFigureId,
  paperWay,
} from '../../canonical-model/src/paper-source.js';
import {
  DOCUMENT_SEND_WAYS,
  type DocumentSendWay,
} from '../../canonical-model/src/document-send.js';
import { documentSendOf } from '../../runtime/src/document-send-operations.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import {
  recordsAsked,
  sqlOptions,
  sqlText,
  typedRecords,
} from './engine-typed-rows.js';
import { dueStorage } from './meter-readings.js';

const ways = Object.keys(DOCUMENT_SEND_WAYS) as DocumentSendWay[];
const WAY = sqlOptions(
  's.way',
  Object.fromEntries(ways.map((way) => [way, paperWay(way)])),
);
/** "by email", as the page of the paper says it. */
const HOW = sqlOptions('s.way', {
  byHand: 'by hand',
  other: 'another way',
  email: 'by email',
  post: 'by post',
});
const STATE = `CASE WHEN s.send_no IS NOT NULL THEN ${sqlText(PAPER_STATES.sent)}
                    WHEN COALESCE(c.carried_in, false) THEN ${sqlText(PAPER_STATES.carriedIn)}
                    ELSE ${sqlText(PAPER_STATES.notSent)} END`;

const sending = (view: RequestRuntimeView, entityId: string) =>
  documentSendOf(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    entityId,
  )?.documentSend;

/** The send that stands, and whether the paper was taken over, by record. */
const recorded = (
  name: string,
  entityId: string,
  company: string,
  records: string,
) => `
  ${name} AS MATERIALIZED (SELECT * FROM north_star_internal.open_item_sends_read(${sqlText(entityId)}, ARRAY[${company}::uuid], ${records}))`;
const joined = (name: string, id: string) => `
  LEFT JOIN (SELECT * FROM ${name} WHERE send_no IS NOT NULL AND withdrawn_reason IS NULL) s ON s.record_id = ${id}
  LEFT JOIN (SELECT DISTINCT record_id, carried_in FROM ${name} WHERE carried_in) c ON c.record_id = ${id}`;

registerEngineSourceReader({
  provider: PAPERS_PROVIDER,

  source: async (at, sourceId, partIds, only): Promise<EngineRelation> => {
    const values: unknown[] = [at.companies[0]!.company];
    const bind = (value: unknown) => `$${String(values.push(value))}`;
    const asked = recordsAsked(only) ?? only?.rowIds ?? null;
    const records = asked ? `${bind(asked)}::uuid[]` : 'NULL::uuid[]';
    // A paper without a date of its own is never left out by its age.
    let since: string | undefined;
    const sinceDay = () => (since ??= bind(at.period!.from));
    const types = typedRecords(
      at,
      sourceId,
      partIds,
      PAPERS_PROVIDER,
      values,
    ).flatMap((type) => {
      const send = sending(at.view, type.entityId);
      return send ? [{ ...type, send }] : [];
    });
    if (types.length === 0) return { kind: 'rows', rows: [] };
    return {
      kind: 'statement',
      steps: types
        .map(({ entityId }, index) =>
          recorded(`sent_${String(index)}`, entityId, '$1', records),
        )
        .join(','),
      text: types
        .map(
          ({ entityId, at: of, title, from, where, live, send }, index) => `
          SELECT r.${of.id}::text AS row_id, ${sqlText(entityId)} || ' ' || r.${of.id}::text AS of_record,
                 ${title} AS title, ${sqlText(entityId)} AS type,
                 ${send.documentDateFieldId ? `r.${of.column(send.documentDateFieldId)}::date` : 'NULL::date'} AS dated,
                 ${STATE} AS state, s.sent_on::date AS sent_on, ${WAY} AS way, s.sent_to, s.send_no
            FROM ${from} ${joined(`sent_${String(index)}`, `r.${of.id}`)}
           WHERE ${where} AND ${live} AND r.${of.column(send.stateFieldId)} = ANY(${bind(send.states.issued)}::text[])
             ${send.documentDateFieldId ? `AND (r.${of.column(send.documentDateFieldId)} IS NULL OR r.${of.column(send.documentDateFieldId)}::date >= ${sinceDay()}::date)` : ''}
             ${asked ? `AND r.${of.id} = ANY(${records})` : ''}`,
        )
        .join('\nUNION ALL\n'),
      values,
      columns: {
        of_record: PAPERS.record,
        title: PAPERS.title,
        type: PAPERS.type,
        dated: PAPERS.dated,
        state: PAPERS.state,
        sent_on: PAPERS.on,
        way: PAPERS.way,
        sent_to: PAPERS.to,
        send_no: PAPERS.times,
      },
    };
  },

  figure: async ({ view, storage, companies }, figureId, recordIds) => {
    const { ofTypeId } = view.engines!.figures.find(
      (one) => one.figureId === figureId,
    )!;
    const send = sending(view, ofTypeId);
    if (!send) return { kind: 'rows', rows: [] };
    const at = dueStorage(storage, ofTypeId);
    const state = `r.${at.column(send.stateFieldId)}`;
    return {
      kind: 'statement',
      // A paper that was voided after it went out still says that it went.
      text: `WITH ${recorded('sent', ofTypeId, '$1', '$4::uuid[]')}
        SELECT r.${at.id}::text AS row_id, ${STATE} AS state, s.sent_on::date AS sent_on, ${WAY} AS way, s.send_no,
               CASE WHEN s.send_no IS NOT NULL THEN s.sent_on || ', ' || ${HOW} || CASE WHEN ${state} = $3 THEN '; voided after' ELSE '' END END AS note
          FROM ${at.table} r ${joined('sent', `r.${at.id}`)}
         WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
           AND r.environment_id = north_star_internal.trusted_environment_id()
           AND r.legal_entity_id = $1::uuid AND ($4::uuid[] IS NULL OR r.${at.id} = ANY($4::uuid[]))
           AND (${state} = ANY($2::text[]) OR (${state} = $3 AND s.send_no IS NOT NULL))`,
      values: [
        companies[0]!.company,
        send.states.issued,
        send.states.void,
        recordIds ?? null,
      ],
      columns: {
        state: paperFigureId(ofTypeId),
        note: PAPERS.note,
        sent_on: PAPERS.on,
        way: PAPERS.way,
        send_no: PAPERS.times,
      },
    };
  },
});
