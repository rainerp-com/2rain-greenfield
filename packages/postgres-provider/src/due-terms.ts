/**
 * CUSTOMER-TERMS-1: when one invoice or bill is due, read from the records as
 * they stand in the transaction that asks. The rule is
 * `canonical-model/due-terms.ts`; this file finds who is asked: the records
 * whose claims stand on the bill's lines, the ones it links to, its customer.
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
  type DueSay,
  type DueFields,
  type DueTerms,
} from '../../canonical-model/src/due-terms.js';
import type { OpenItemDueTerms } from '../../canonical-model/src/open-item.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
}
type Entity = StorageTargetPayloadV1['entities'][number];

/** A due date that cannot be told, in words a person can act on. */
export class DueTermsRefusal extends Error {
  readonly name = 'DueTermsRefusal';
}

/** One record a bill is made from. */
export interface DueOrder {
  readonly entityId: string;
  readonly recordId: string;
}
/** What was answered, and by whom: a name of the declaration. */
export interface DueSaid {
  readonly answer: DueSay;
  readonly by: string;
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

/** What each of these records says; a record that says nothing is absent. */
async function answersOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  scope: Scope,
  company: string,
  fields: DueFields,
  recordIds: readonly string[],
): Promise<ReadonlyMap<string, DueSay>> {
  const said = new Map<string, DueSay>();
  if (!recordIds.length) return said;
  const entity = entityOf(storage, fields.entityId);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string; days: string | null; end: boolean | null }>(
      `SELECT record_id::text AS id, ${columnOf(entity, fields.daysFieldId)}::text AS days,
              ${columnOf(entity, fields.endOfNextMonthFieldId)} AS "end"
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
          AND ${entity.legalEntity ? `${identifier(entity.legalEntity.column)} = $4::uuid` : '$4::text IS NOT NULL'}`,
      [scope.tenantId, scope.environmentId, [...new Set(recordIds)], company],
    ),
  );
  if (rows.length !== new Set(recordIds).size)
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

/**
 * What applies to each of these records of one customer: its own answer, else
 * the customer's, else the company's. The key is the record's ID; the empty
 * key is the bill that is made from none of them.
 */
export async function dueAnswers(
  client: PoolClient,
  asked: Scope & {
    readonly storage: StorageTargetPayloadV1;
    readonly terms: DueTerms;
    readonly company: string;
    readonly counterpartyId: string;
    readonly orders: readonly DueOrder[];
  },
): Promise<ReadonlyMap<string, DueSaid>> {
  const { storage, terms, company, counterpartyId, orders } = asked;
  const own = new Map<string, DueSaid>();
  for (const fields of terms.orders ?? [])
    for (const [id, answer] of await answersOf(
      client,
      storage,
      asked,
      company,
      fields,
      orders
        .filter(
          ({ entityId, recordId }) =>
            entityId === fields.entityId && !own.has(recordId),
        )
        .map(({ recordId }) => recordId),
    ))
      own.set(id, { answer, by: fields.name });
  const silent = orders.filter(({ recordId }) => !own.has(recordId));
  if (orders.length && !silent.length) return own;
  const party = (
    await answersOf(client, storage, asked, company, terms.counterparty, [
      counterpartyId,
    ])
  ).get(counterpartyId);
  const otherwise: DueSaid = party
    ? { answer: party, by: terms.counterparty.name }
    : { answer: terms.company, by: 'company' };
  for (const { recordId } of silent) own.set(recordId, otherwise);
  if (!orders.length) own.set('', otherwise);
  return own;
}

/** The records with days of their own that a stored bill is made from. */
export async function dueOrdersOf(
  client: PoolClient,
  asked: Scope & {
    readonly storage: StorageTargetPayloadV1;
    readonly terms: DueTerms;
    readonly documentEntityId: string;
    readonly documentId: string;
  },
): Promise<readonly DueOrder[]> {
  const { storage, terms, documentEntityId, documentId } = asked;
  const found = new Map<string, DueOrder>();
  const add = (entityId: string, recordId: string | null | undefined) => {
    if (recordId) found.set(recordId, { entityId, recordId });
  };
  const made = new Set(
    (terms.orders ?? [])
      .filter(({ relationId }) => relationId === undefined)
      .map(({ entityId }) => entityId),
  );
  if (made.size) {
    // A line's claim names the record whose line it bills beside the line.
    const { rows } = await client.query<{ entity: string; record: string }>(
      `SELECT DISTINCT x->>'entityId' AS entity, x->>'recordId' AS record
         FROM platform.open_item_supplied_of($1) s
         LEFT JOIN platform.open_item_supplied_fences($1) f ON f.line_id = s.line_id
        CROSS JOIN LATERAL jsonb_array_elements(coalesce(s.sources, '[]'::jsonb) || coalesce(f.header_fence, '[]'::jsonb)
                || CASE WHEN f.hold IS NULL OR f.hold = 'null'::jsonb THEN '[]'::jsonb ELSE jsonb_build_array(f.hold) END) x
        WHERE NOT s.released AND x->>'entityId' = ANY($2::text[])`,
      [documentId, [...made]],
    );
    for (const { entity, record } of rows) add(entity, record);
  }
  const linked = (terms.orders ?? []).filter(
    ({ relationId }) => relationId !== undefined,
  );
  if (linked.length) {
    const document = entityOf(storage, documentEntityId);
    const columns = linked.map(({ relationId }, at) => {
      const relation = storage.relations.find(
        (r) =>
          r.relationId === relationId && r.sourceEntityId === documentEntityId,
      );
      if (!relation) throw new Error('Days to pay need their link');
      return `${identifier(relation.relationColumn.physicalName)}::text AS "o${String(at)}"`;
    });
    const row = (
      await withModuleRuntimeRole(client, () =>
        client.query<Record<string, string | null>>(
          `SELECT ${columns.join(', ')} FROM ${fulfillmentTable(document)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
          [asked.tenantId, asked.environmentId, documentId],
        ),
      )
    ).rows[0];
    for (const [at, { entityId }] of linked.entries())
      add(entityId, row?.[`o${String(at)}`]);
  }
  return [...found.values()].sort((a, b) =>
    a.recordId < b.recordId ? -1 : a.recordId > b.recordId ? 1 : 0,
  );
}

export interface DocumentDue {
  readonly date: string;
  /** For the review: the day, who said it, and the order of asking. */
  readonly words: string;
  /** What `date` comes from; null: typed on the draft. */
  readonly said: DueSaid | null;
}

/** The due date Issue stores on this draft, whose header the caller holds. */
export async function documentDue(
  client: PoolClient,
  asked: Scope & {
    readonly storage: StorageTargetPayloadV1;
    readonly due: OpenItemDueTerms;
    readonly documentEntityId: string;
    readonly counterpartyRelationId: string;
    readonly company: string;
    readonly documentId: string;
  },
): Promise<DocumentDue> {
  const { storage, due, documentEntityId, documentId } = asked;
  const document = entityOf(storage, documentEntityId);
  const party = storage.relations.find(
    (r) =>
      r.relationId === asked.counterpartyRelationId &&
      r.sourceEntityId === documentEntityId,
  );
  if (!party) throw new Error('Days to pay need the customer');
  const row = (
    await withModuleRuntimeRole(client, () =>
      client.query<{
        day: string | null;
        typed: string | null;
        party: string;
      }>(
        `SELECT ${columnOf(document, due.documentDateFieldId)}::text AS day,
                ${columnOf(document, due.dueDateFieldId)}::text AS typed,
                ${identifier(party.relationColumn.physicalName)}::text AS party
           FROM ${fulfillmentTable(document)}
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
        [asked.tenantId, asked.environmentId, documentId],
      ),
    )
  ).rows[0];
  if (!row) throw new Error('Days to pay need the draft');
  const asking = `Asked in this order: ${dueOrderWords(due.terms)}.`;
  if (row.typed)
    return {
      date: row.typed,
      said: null,
      words: `Due ${row.typed}, as typed on the draft. ${asking}`,
    };
  if (!row.day)
    throw new DueTermsRefusal(
      'It has no document date, and the days to pay are counted from it. Fill in the date, then issue it.',
    );
  const day = row.day;
  const scope = {
    tenantId: asked.tenantId,
    environmentId: asked.environmentId,
  };
  const answers = [
    ...(
      await dueAnswers(client, {
        ...scope,
        storage,
        terms: due.terms,
        company: asked.company,
        counterpartyId: row.party,
        orders: await dueOrdersOf(client, {
          ...scope,
          storage,
          terms: due.terms,
          documentEntityId,
          documentId,
        }),
      })
    ).values(),
  ];
  const differing = new Map(answers.map((a) => [dueAnswerKey(a.answer), a]));
  if (differing.size > 1)
    throw new DueTermsRefusal(
      `It is made from records with different days to pay: due ${[
        ...new Set(
          [...differing.values()].map((a) => dueDateOf(day, a.answer)),
        ),
      ]
        .sort()
        .join(
          ' and ',
        )}. Make a draft for each of them, or type the one due date on this draft. Nothing was issued.`,
    );
  const said = answers[0]!;
  const date = dueDateOf(day, said.answer);
  return {
    date,
    said,
    words: `Due ${date}: ${dueAnswerWords(said.answer)}, as the ${said.by} says. ${asking}`,
  };
}

/**
 * Whether one more record can stand on this draft: nobody typed a date on it,
 * and all it is made from says the same as the record.
 */
export async function dueWithDraft(
  client: PoolClient,
  asked: Scope & {
    readonly storage: StorageTargetPayloadV1;
    readonly due: OpenItemDueTerms;
    readonly documentEntityId: string;
    readonly documentId: string;
    readonly company: string;
    readonly counterpartyId: string;
    readonly order: DueOrder;
  },
): Promise<boolean> {
  const { due, order } = asked;
  if (await typedDue(client, asked)) return false;
  const there = await dueOrdersOf(client, { ...asked, terms: due.terms });
  const answers = await dueAnswers(client, {
    ...asked,
    terms: due.terms,
    orders: [...there.filter((o) => o.recordId !== order.recordId), order],
  });
  return (
    new Set([...answers.values()].map((a) => dueAnswerKey(a.answer))).size === 1
  );
}

/** The date a person typed on this draft, if any. */
export async function typedDue(
  client: PoolClient,
  asked: Scope & {
    readonly storage: StorageTargetPayloadV1;
    readonly due: OpenItemDueTerms;
    readonly documentEntityId: string;
    readonly documentId: string;
  },
): Promise<string | null> {
  const document = entityOf(asked.storage, asked.documentEntityId);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ typed: string | null }>(
      `SELECT ${columnOf(document, asked.due.dueDateFieldId)}::text AS typed
         FROM ${fulfillmentTable(document)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
      [asked.tenantId, asked.environmentId, asked.documentId],
    ),
  );
  return rows[0]?.typed ?? null;
}
