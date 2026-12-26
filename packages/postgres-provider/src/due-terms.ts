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

/** One line of a bill, by a key of the caller's, and the records its claim
 * names: the row it bills first, then the one above it where the claim has it. */
export interface DueLine {
  readonly key: string;
  readonly records: readonly DueRecord[];
}

/**
 * What applies to each line of one customer: the first of its records that
 * the owner asks and that says something, else the one a record belongs to,
 * else what the bill links to, else the customer, else the company. A line of
 * a record nobody asks is answered like any other, never passed over. The
 * empty key stands for a bill whose lines bill nothing.
 */
export async function dueAnswers(
  client: PoolClient,
  draft: DueDraft,
  asked: {
    readonly counterpartyId: string;
    readonly lines: readonly DueLine[];
    readonly linked: readonly DueRecord[];
  },
): Promise<ReadonlyMap<string, DueSaid>> {
  const { terms } = draft.due;
  const orders = terms.orders ?? [];
  const idsOf = (records: readonly DueRecord[], entityId: string) =>
    records.filter((r) => r.entityId === entityId).map((r) => r.recordId);
  const answers = new Map<string, DueSaid>();
  const silent = () => asked.lines.filter(({ key }) => !answers.has(key));
  const take = (found: ReadonlyMap<string, DueSaid>) => {
    for (const { key, records } of silent()) {
      const by = records.find(({ recordId }) => found.has(recordId));
      if (by) answers.set(key, found.get(by.recordId)!);
    }
  };
  const own = new Map<string, DueSaid>();
  for (const by of orders.filter((o) => !o.relationId && !o.above))
    for (const [id, answer] of await answersOf(
      client,
      draft,
      by,
      idsOf(
        asked.lines.flatMap(({ records }) => records),
        by.entityId,
      ),
    ))
      own.set(id, { answer, by });
  take(own);
  const upper = new Map<string, DueSaid>();
  for (const by of orders) {
    if (!by.above) continue;
    const up = await aboveOf(
      client,
      draft,
      by.above,
      idsOf(
        silent().flatMap(({ records }) => records),
        by.above.entityId,
      ),
    );
    const said = await answersOf(client, draft, by, [...up.values()]);
    for (const [id, over] of up) {
      const answer = said.get(over);
      if (answer) upper.set(id, { answer, by });
    }
  }
  take(upper);
  const left = asked.lines.length ? silent().map(({ key }) => key) : [''];
  if (!left.length) return answers;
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
  for (const key of left) answers.set(key, otherwise);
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

/** The live lines of a draft that bill something, with what each one's claim
 * names. A line typed by hand bills nothing and is not among them. */
async function billedOn(
  client: PoolClient,
  { storage, item, tenantId, environmentId }: DueDraft,
  documentId: string,
): Promise<readonly DueLine[]> {
  if (!item.lines) return [];
  const line = entityOf(storage, item.lines.entityId);
  const parent = linkOf(storage, item.lines.entityId, item.lines.relationId);
  const live = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${fulfillmentTable(line)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${parent}=$3 AND archived_at IS NULL`,
      [tenantId, environmentId, documentId],
    ),
  );
  // A claim names what it bills in its sources, and beside them in its fence.
  const { rows } = await client.query<DueLine>(
    `SELECT s.line_id::text AS key,
            coalesce(s.sources, '[]'::jsonb) || coalesce(f.header_fence, '[]'::jsonb) AS records
       FROM platform.open_item_supplied_of($1) s
       LEFT JOIN platform.open_item_supplied_fences($1) f ON f.line_id = s.line_id
      WHERE NOT s.released AND s.line_id = ANY($2::uuid[])
      ORDER BY 1`,
    [documentId, live.rows.map(({ id }) => id)],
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
  /** It stands on the draft already. */
  readonly typed: boolean;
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
      typed: true,
      words: `Due ${typed}, as typed on the draft. ${asking}`,
    };
  if (!day)
    throw new DueTermsRefusal(
      'It has no document date, and the days to pay are counted from it. Fill in the date, then issue it.',
    );
  const lines = await billedOn(client, draft, documentId);
  const answers = [
    ...(
      await dueAnswers(client, draft, {
        counterpartyId: party,
        lines,
        linked,
      })
    ).values(),
  ];
  if (new Set(answers.map((a) => dueAnswerKey(a.answer))).size > 1) {
    const dates = [
      ...new Set(answers.map((a) => dueDateOf(day, a.answer))),
    ].sort();
    // All of one order (SEVERAL-UNITS-1): its press makes one draft for it.
    const ofOne = lines[0]?.records.some(({ recordId }) =>
      lines.every(({ records }) =>
        records.some((record) => record.recordId === recordId),
      ),
    );
    throw new DueTermsRefusal(
      `It is made from records with different days to pay${told ? `: due ${dates.join(' and ')}` : ''}. Type the one due date on this draft${ofOne ? '' : ', or make a draft for each of them'}. Nothing was issued.`,
    );
  }
  const said = answers[0]!;
  const date = dueDateOf(day, said.answer);
  return {
    date,
    typed: false,
    words: `Due ${date}${
      told?.(said)
        ? `: ${dueAnswerWords(said.answer)}, as the ${said.by?.name ?? 'company'} says`
        : ', by the days that were agreed'
    }. ${asking}`,
  };
}

/**
 * The one answer of all that a draft bills, for a press that would put more on
 * it: `typed` where a person typed its date, which holds for all of it; null
 * where nothing is billed on it yet or its lines differ already.
 */
export async function draftAnswer(
  client: PoolClient,
  draft: DueDraft,
  documentId: string,
): Promise<{ readonly typed: true } | { readonly key: string } | null> {
  const { typed, party, linked } = await draftHeader(client, draft, documentId);
  if (typed) return { typed: true };
  const lines = await billedOn(client, draft, documentId);
  if (!lines.length) return null;
  let answers: ReadonlyMap<string, DueSaid>;
  try {
    answers = await dueAnswers(client, draft, {
      counterpartyId: party,
      lines,
      linked,
    });
  } catch (error) {
    // What is wrong on that draft is said when that one is issued.
    if (error instanceof DueTermsRefusal) return null;
    throw error;
  }
  const keys = new Set(
    [...answers.values()].map((a) => dueAnswerKey(a.answer)),
  );
  return keys.size === 1 ? { key: [...keys][0]! } : null;
}
