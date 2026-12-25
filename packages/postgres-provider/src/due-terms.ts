/**
 * CUSTOMER-TERMS-1: when one invoice or bill is due, read from the records as
 * they stand in the transaction that asks. The rule is
 * `canonical-model/due-terms.ts`; this file finds who is asked: the records
 * whose claims stand on the bill's live lines, the ones those belong to, the
 * ones the bill links to, its customer.
 *
 * It locks nothing. The day is worked out in Issue's own transaction and then
 * stored on the bill; a customer changed at the same moment counts for the
 * next one. Under the module role every read stays in the tenant, and a
 * record that belongs to a company is read in the bill's company only.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  DUE_DAYS_LIMIT,
  dueAnswerKey,
  dueAnswerWords,
  dueDateOf,
  dueOrderWords,
  readDueAnswer,
  type DueFields,
  type DueSay,
  type DueTerms,
} from '../../canonical-model/src/due-terms.js';
import type {
  OpenItemDueTerms,
  OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { mayRead } from './supplied-line-words.js';

type Entity = StorageTargetPayloadV1['entities'][number];

/** A due date that cannot be told, in words a person can act on. */
export class DueTermsRefusal extends Error {
  readonly name = 'DueTermsRefusal';
}

export interface DueRecord {
  readonly entityId: string;
  readonly recordId: string;
}
/** What was answered, and by whom; null: the company. */
export interface DueSaid {
  readonly answer: DueSay;
  readonly by: DueFields | null;
}
/** One draft of a type with days to pay. */
export interface DueDraft {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly storage: StorageTargetPayloadV1;
  readonly item: OpenItemTypeBinding;
  readonly due: OpenItemDueTerms;
  readonly company: string;
}

const entityOf = (storage: StorageTargetPayloadV1, entityId: string) => {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  if (!entity) throw new Error('Days to pay need their record type');
  return entity;
};
const columnOf = (entity: Entity, fieldId: string) => {
  const name = entity.columns.find(
    (c) => c.canonicalFieldId === fieldId,
  )?.physicalName;
  if (name === undefined) throw new Error('Days to pay need their field');
  return identifier(name);
};
const linkOf = (
  storage: StorageTargetPayloadV1,
  entityId: string,
  relationId: string,
) => {
  const relation = storage.relations.find(
    (r) => r.relationId === relationId && r.sourceEntityId === entityId,
  );
  if (!relation) throw new Error('Days to pay need their link');
  return identifier(relation.relationColumn.physicalName);
};

/** What each of these records says; a record that says nothing is absent. */
async function answersOf(
  client: PoolClient,
  { storage, tenantId, environmentId, company }: DueDraft,
  fields: DueFields,
  recordIds: readonly string[],
): Promise<ReadonlyMap<string, DueSay>> {
  const said = new Map<string, DueSay>();
  const ids = [...new Set(recordIds)];
  if (!ids.length) return said;
  const entity = entityOf(storage, fields.entityId);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string; days: string | null; end: boolean | null }>(
      `SELECT record_id::text AS id, ${columnOf(entity, fields.daysFieldId)}::text AS days,
              ${columnOf(entity, fields.endOfNextMonthFieldId)} AS "end"
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
          AND ${entity.legalEntity ? `${identifier(entity.legalEntity.column)} = $4::uuid` : '$4::text IS NOT NULL'}`,
      [tenantId, environmentId, ids, company],
    ),
  );
  if (rows.length !== ids.length)
    throw new DueTermsRefusal(
      `A ${fields.name} this is made from cannot be read any more, so its days to pay are not known. Type the due date on the draft.`,
    );
  for (const { id, days, end } of rows) {
    const read = readDueAnswer(days, end);
    if (read.status === 'both')
      throw new DueTermsRefusal(
        `The ${fields.name} says two things: a number of days to pay, and the end of the next month. Keep one of them there, or type the due date on the draft.`,
      );
    if (read.status === 'range')
      throw new DueTermsRefusal(
        `The days to pay on the ${fields.name} are not a whole number from 0 to ${String(DUE_DAYS_LIMIT)}. Correct them there, or type the due date on the draft.`,
      );
    if (read.status === 'said') said.set(id, read.answer);
  }
  return said;
}

/** Whom each of these records belongs to by this link, where it names one. */
async function aboveOf(
  client: PoolClient,
  { storage, tenantId, environmentId, company }: DueDraft,
  above: { readonly entityId: string; readonly relationId: string },
  recordIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (!recordIds.length) return new Map();
  const entity = entityOf(storage, above.entityId);
  const link = linkOf(storage, above.entityId, above.relationId);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string; above: string }>(
      `SELECT record_id::text AS id, ${link}::text AS above
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
          AND ${link} IS NOT NULL
          AND ${entity.legalEntity ? `${identifier(entity.legalEntity.column)} = $4::uuid` : '$4::text IS NOT NULL'}`,
      [tenantId, environmentId, [...recordIds], company],
    ),
  );
  return new Map(rows.map((row) => [row.id, row.above]));
}

/**
 * What applies to each billed record of one customer: its own answer, else
 * the one it belongs to, else what the bill links to, else the customer's,
 * else the company's. The key is the record's ID; the empty key stands for a
 * bill that is made from none.
 */
export async function dueAnswers(
  client: PoolClient,
  draft: DueDraft,
  asked: {
    readonly counterpartyId: string;
    readonly billed: readonly DueRecord[];
    readonly linked: readonly DueRecord[];
    /** `billed` is read from claims, which may name a line's record and the
     * one above it: that one is asked through the lower, never beside it. */
    readonly claims?: boolean;
  },
): Promise<ReadonlyMap<string, DueSaid>> {
  const { terms } = draft.due;
  const orders = terms.orders ?? [];
  const idsOf = (records: readonly DueRecord[], entityId: string) =>
    records.filter((r) => r.entityId === entityId).map((r) => r.recordId);
  const found = new Map<string, DueSaid>();
  for (const by of orders.filter((o) => !o.relationId && !o.above))
    for (const [id, answer] of await answersOf(
      client,
      draft,
      by,
      idsOf(asked.billed, by.entityId),
    ))
      found.set(id, { answer, by });
  const above = new Set<string>();
  for (const by of orders) {
    if (!by.above) continue;
    const up = await aboveOf(
      client,
      draft,
      by.above,
      idsOf(asked.billed, by.above.entityId),
    );
    if (asked.claims) for (const id of up.values()) above.add(id);
    const silent = [...up].filter(([id]) => !found.has(id));
    const said = await answersOf(
      client,
      draft,
      by,
      silent.map(([, id]) => id),
    );
    for (const [id, over] of silent) {
      const answer = said.get(over);
      if (answer) found.set(id, { answer, by });
    }
  }
  const billed = asked.billed.filter(({ recordId }) => !above.has(recordId));
  const answers = new Map<string, DueSaid>();
  for (const { recordId } of billed)
    if (found.has(recordId)) answers.set(recordId, found.get(recordId)!);
  const silent = billed.length
    ? billed.map(({ recordId }) => recordId).filter((id) => !answers.has(id))
    : [''];
  if (!silent.length) return answers;
  const linked: DueSaid[] = [];
  for (const by of orders.filter((o) => o.relationId))
    for (const answer of (
      await answersOf(client, draft, by, idsOf(asked.linked, by.entityId))
    ).values())
      linked.push({ answer, by });
  if (new Set(linked.map(({ answer }) => dueAnswerKey(answer))).size > 1)
    throw new DueTermsRefusal(
      'It links to records with different days to pay. Correct one of them, or type the due date on the draft.',
    );
  let otherwise = linked[0];
  if (!otherwise) {
    const by = terms.counterparty;
    const answer = (
      await answersOf(client, draft, by, [asked.counterpartyId])
    ).get(asked.counterpartyId);
    otherwise = answer ? { answer, by } : { answer: terms.company, by: null };
  }
  for (const id of silent) answers.set(id, otherwise);
  return answers;
}

/** What a stored draft says of itself: its dates, customer and links. */
async function draftHeader(
  client: PoolClient,
  { storage, item, due, tenantId, environmentId }: DueDraft,
  documentId: string,
) {
  const document = entityOf(storage, item.entityId);
  const links = (due.terms.orders ?? []).flatMap(({ entityId, relationId }) =>
    relationId === undefined ? [] : [{ entityId, relationId }],
  );
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<Record<string, string | null>>(
      `SELECT ${columnOf(document, due.documentDateFieldId)}::text AS day,
              ${columnOf(document, due.dueDateFieldId)}::text AS typed,
              ${linkOf(storage, item.entityId, item.counterpartyRelationId)}::text AS party
              ${links.map(({ relationId }, at) => `, ${linkOf(storage, item.entityId, relationId)}::text AS "o${String(at)}"`).join('')}
         FROM ${fulfillmentTable(document)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
      [tenantId, environmentId, documentId],
    ),
  );
  const row = rows[0];
  if (!row) throw new Error('Days to pay need the draft');
  return {
    day: row.day ?? null,
    typed: row.typed ?? null,
    party: row.party!,
    linked: links.flatMap(({ entityId }, at): DueRecord[] => {
      const recordId = row[`o${String(at)}`];
      return recordId ? [{ entityId, recordId }] : [];
    }),
  };
}
export const typedDue = async (
  client: PoolClient,
  draft: DueDraft,
  documentId: string,
): Promise<{ readonly typed: string | null; linked: readonly DueRecord[] }> =>
  draftHeader(client, draft, documentId);

/** The records the live lines of a draft bill, of the types that are asked. */
async function billedOn(
  client: PoolClient,
  { storage, item, due, tenantId, environmentId }: DueDraft,
  documentId: string,
): Promise<readonly DueRecord[]> {
  const types = [
    ...new Set(
      (due.terms.orders ?? [])
        .filter((o) => !o.relationId)
        .map((o) => o.above?.entityId ?? o.entityId),
    ),
  ];
  if (!types.length || !item.lines) return [];
  const line = entityOf(storage, item.lines.entityId);
  const parent = linkOf(storage, item.lines.entityId, item.lines.relationId);
  const live = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${fulfillmentTable(line)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${parent}=$3 AND archived_at IS NULL`,
      [tenantId, environmentId, documentId],
    ),
  );
  // A claim names what it bills in its sources, or beside them in its fence.
  const { rows } = await client.query<DueRecord>(
    `SELECT DISTINCT x->>'entityId' AS "entityId", x->>'recordId' AS "recordId"
       FROM platform.open_item_supplied_of($1) s
       LEFT JOIN platform.open_item_supplied_fences($1) f ON f.line_id = s.line_id
      CROSS JOIN LATERAL jsonb_array_elements(
              coalesce(s.sources, '[]'::jsonb) || coalesce(f.header_fence, '[]'::jsonb)) x
      WHERE NOT s.released AND s.line_id = ANY($2::uuid[]) AND x->>'entityId' = ANY($3::text[])
      ORDER BY 2`,
    [documentId, live.rows.map(({ id }) => id), types],
  );
  return rows;
}

/** Who may be told who said it: asked before a transaction is opened. */
export async function dueReaders(
  view: RequestRuntimeView,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  storage: StorageTargetPayloadV1,
  company: string,
  due: OpenItemDueTerms | undefined,
): Promise<(said: DueSaid) => boolean> {
  const may = new Set<string>();
  for (const fields of due
    ? [...(due.terms.orders ?? []), due.terms.counterparty]
    : [])
    if (
      !may.has(fields.daysFieldId) &&
      (await mayRead(
        view,
        queries,
        company,
        entityOf(storage, fields.entityId),
        [fields.daysFieldId, fields.endOfNextMonthFieldId],
      ))
    )
      may.add(fields.daysFieldId);
  return ({ by }) => by === null || may.has(by.daysFieldId);
}

/** The ready-made customer has a list of its own that says nothing here. */
const PAYMENT_TERMS = /:field\.party_payment_terms$/u;
export const notReadWords = (
  storage: StorageTargetPayloadV1,
  { counterparty }: DueTerms,
): string =>
  entityOf(storage, counterparty.entityId).columns.some((c) =>
    PAYMENT_TERMS.test(c.canonicalFieldId),
  )
    ? ` “Payment terms” on the ${counterparty.name} is not read.`
    : '';

export interface DocumentDue {
  readonly date: string;
  /** For the review: the day, who said it, and the order of asking. */
  readonly words: string;
}

/**
 * The due date Issue stores on this draft, whose header the caller holds.
 * `told` says who said it only to who may read that; without it no sentence
 * names a date.
 */
export async function documentDue(
  client: PoolClient,
  draft: DueDraft,
  documentId: string,
  told?: (said: DueSaid) => boolean,
): Promise<DocumentDue> {
  const { terms } = draft.due;
  const { day, typed, party, linked } = await draftHeader(
    client,
    draft,
    documentId,
  );
  const asking = `Asked in this order: ${dueOrderWords(terms)}.${notReadWords(draft.storage, terms)}`;
  if (typed)
    return {
      date: typed,
      words: `Due ${typed}, as typed on the draft. ${asking}`,
    };
  if (!day)
    throw new DueTermsRefusal(
      'It has no document date, and the days to pay are counted from it. Fill in the date, then issue it.',
    );
  const answers = [
    ...(
      await dueAnswers(client, draft, {
        counterpartyId: party,
        billed: await billedOn(client, draft, documentId),
        linked,
        claims: true,
      })
    ).values(),
  ];
  if (new Set(answers.map((a) => dueAnswerKey(a.answer))).size > 1) {
    const dates = [
      ...new Set(answers.map((a) => dueDateOf(day, a.answer))),
    ].sort();
    throw new DueTermsRefusal(
      `It is made from records with different days to pay${told ? `: due ${dates.join(' and ')}` : ''}. Make a draft for each of them, or type the one due date on this draft. Nothing was issued.`,
    );
  }
  const said = answers[0]!;
  const date = dueDateOf(day, said.answer);
  return {
    date,
    words: `Due ${date}${
      told?.(said)
        ? `: ${dueAnswerWords(said.answer)}, as the ${said.by?.name ?? 'company'} says`
        : ', by the days that were agreed'
    }. ${asking}`,
  };
}

/**
 * The one answer of all that a draft is made from, for a press that would put
 * more on it: null where a date is typed on it, nothing is billed on it yet,
 * or its records differ already.
 */
export async function draftAnswer(
  client: PoolClient,
  draft: DueDraft,
  documentId: string,
): Promise<string | null> {
  const { typed, party, linked } = await draftHeader(client, draft, documentId);
  if (typed) return null;
  const billed = await billedOn(client, draft, documentId);
  if (!billed.length) return null;
  const keys = new Set(
    [
      ...(
        await dueAnswers(client, draft, {
          counterpartyId: party,
          billed,
          linked,
          claims: true,
        })
      ).values(),
    ].map((a) => dueAnswerKey(a.answer)),
  );
  return keys.size === 1 ? [...keys][0]! : null;
}
