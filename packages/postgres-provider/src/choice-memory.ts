/**
 * CHOICE-MEMORY-1: what was chosen before in a field when some other fields
 * were the same. It counts over the stored records and keeps nothing itself.
 *
 * Who asks has been asked already whether this person may read the type, the
 * field and what it goes by; the records that are not theirs are left out in
 * the statement itself (`own`), so no number and no value tells of them. The
 * company stands in every statement. Only that something was forgotten has a
 * table of its own (`choice_memory_forgotten`).
 *
 * Whether a record counts is told by the words beside the field (chosen,
 * checked, filled in) AND by the change that wrote it: what the assistant or a
 * timed step wrote is no choice of a person, whatever the words say.
 */
import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { CompiledMemory } from '../../canonical-model/src/starting-value-schema.js';
import {
  CHOSEN_WORDS,
  LEFT_EMPTY,
  type ChosenTold,
} from '../../canonical-model/src/starting-value.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import {
  agentDelegationOf,
  standingAuthorityOf,
  type TrustedRequestContext,
} from '../../runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { TrustedInvocationChannel } from '../../runtime/src/semantic-operation-gateway.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import {
  asTrustedRuntimeLogin,
  auditFieldId,
  ownRecordsCondition,
} from './module-runtime-interpreter.js';

/** Up to so many records with the same values all are looked at. */
export const REMEMBERED_AT_MOST = 2_000;
/** Above it the newest changes of the type are walked back, a few at first and
 * then more, until a choice is found or 50,000 were walked. */
const STEPS_BACK = [250, 2_000, 5_000, 10_000, 32_750] as const;
/** Several questions at once find so many records together at most; what is
 * over it is asked one by one. */
const TOGETHER_AT_MOST = 50_000;

type Entity = StorageTargetPayloadV1['entities'][number];
const q = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** One field that remembers, in one company, as one person may read it. */
export interface MemoryAsked {
  readonly client: PoolClient;
  readonly storage: StorageTargetPayloadV1;
  /** Whose changes are read, from the trusted request: the login that reads
   * them is told its tenant by nothing else. */
  readonly scope: Pick<TrustedRequestContext, 'tenantId' | 'environmentId'>;
  readonly entityId: string;
  /** The field or link that is chosen, and the words that say how. */
  readonly fieldId: string;
  readonly basisFieldId: string;
  readonly remembers: CompiledMemory;
  /** Null: a type every company shares. */
  readonly company: string | null;
  /** The company somebody works in: the day is told by its calendar. */
  readonly worksIn: string | null;
  /** By record type: the conditions that keep the person to their own. */
  readonly own: ReadonlyMap<string, readonly OwnRecordsPlan[]>;
  /** Of a list, which asks for many: throws once its time is over. */
  readonly inTime?: () => void;
}
export interface RememberedChoice {
  /** The choice as the column writes it. */
  readonly choice: string;
  /** The newest record that has it. */
  readonly recordId: string;
  readonly times: number;
  readonly more?: true;
  /** The change that chose it last; null: made before changes were kept. */
  readonly order: string | null;
  readonly at: string | null;
  readonly documentId: string | null;
  /** FIRST-GUESS-1: how many of the times were brought in with a file. */
  readonly brought: number;
  /** The newest of them is one of those: the day it is of. Nobody here chose
   * it. */
  readonly broughtDay?: string;
}

const entityOf = (storage: StorageTargetPayloadV1, id: string): Entity => {
  const found = storage.entities.find(({ entityId }) => entityId === id);
  if (!found) throw new Error(`choice memory ${id} has no storage`);
  return found;
};
/** The column of a field or link of a type, with what it holds. */
function columnOf(
  storage: StorageTargetPayloadV1,
  entityId: string,
  id: string,
): { readonly name: string; readonly type: string } {
  const field = entityOf(storage, entityId).columns.find(
    ({ canonicalFieldId }) => canonicalFieldId === id,
  );
  if (field) return { name: field.physicalName, type: field.postgresqlType };
  const link = storage.relations.find(
    (one) => one.relationId === id && one.sourceEntityId === entityId,
  );
  if (!link) throw new Error(`choice memory ${id} has no storage`);
  return { name: link.relationColumn.physicalName, type: 'uuid' };
}

/** Capitals and spaces make no difference in a text; an empty one is none. */
const plain = (value: string, kind: CompiledMemory['same'][number]['kind']) =>
  kind === 'text'
    ? `nullif(lower(regexp_replace(btrim(${value}::text),'\\s+',' ','g')),'')`
    : `${value}::text`;

export interface SameOf {
  /** Of the record that is made: its own values and its links. */
  readonly values: Readonly<Record<string, unknown>>;
  readonly links: Readonly<Record<string, string | null>>;
  /** What is known without a record: by the ID of each field it goes by, also
   * of those that stand on the record a line belongs to. */
  readonly given?: Readonly<Record<string, unknown>>;
  /** Of a line in a form: what is typed on the record above it, by field and
   * link, whether that is saved or not. */
  readonly above?: Readonly<Record<string, unknown>>;
}
/** What the fields it goes by say on each of these records, as it is compared;
 * null: empty, or no such value at all. */
export async function sameValues(
  {
    client,
    storage,
    remembers,
    company,
  }: Pick<MemoryAsked, 'client' | 'storage' | 'remembers' | 'company'>,
  records: readonly SameOf[],
): Promise<readonly (readonly (string | null)[])[]> {
  const found: (readonly (string | null)[])[] = [];
  for (let from = 0; from < records.length; from += 1_000) {
    const values: unknown[] = [];
    const bind = (value: unknown) => `$${String(values.push(value))}`;
    const typed = (value: unknown, type: string) => {
      const text = `${bind(
        value === undefined || value === null || value === ''
          ? null
          : String(value as string | number | boolean),
      )}::text`;
      // What is no such value is refused by the save, not by this read.
      return `(CASE WHEN pg_input_is_valid(${text}, ${bind(type)}) THEN (${text})::${type} END)`;
    };
    const rows = records.slice(from, from + 1_000).map((record, at) => {
      const said = remembers.same.map(({ via, entityId, fieldId, kind }) => {
        const { name, type } = columnOf(storage, entityId, fieldId);
        const known =
          record.given ?? (via === undefined ? undefined : record.above);
        if (known) return plain(typed(known[fieldId], type), kind);
        if (via === undefined)
          return plain(
            typed(
              kind === 'link' ? record.links[fieldId] : record.values[fieldId],
              type,
            ),
            kind,
          );
        const parent = entityOf(storage, entityId);
        return `(SELECT ${plain(`p.${q(name)}`, kind)}
           FROM north_star_module.${q(parent.physicalTableName)} p
          WHERE p.tenant_id = north_star_internal.trusted_tenant_id()
            AND p.environment_id = north_star_internal.trusted_environment_id()
            AND p.${q(parent.recordIdentity.column)} = ${bind(record.links[via] ?? null)}::uuid${
              parent.legalEntity
                ? ` AND p.${q(parent.legalEntity.column)} = ${bind(company)}::uuid`
                : ''
            })`;
      });
      return `SELECT ${String(at)} AS at, ARRAY[${said.join(', ')}]::text[] AS said`;
    });
    const read = await client.query<{ said: (string | null)[] }>(
      `SELECT said FROM (${rows.join(' UNION ALL ')}) x ORDER BY at`,
      values,
    );
    found.push(...read.rows.map(({ said }) => said));
  }
  return found;
}

/** The records that count, joined to the record they stand on where a field it
 * goes by stands there. `where` holds all but what has to be the same. */
export function countedRecords(
  asked: MemoryAsked,
  values: unknown[],
  /** FIRST-GUESS-1: instead, those on which a person left the field empty. */
  emptied = false,
) {
  const { storage, remembers, company, own } = asked;
  const entity = entityOf(storage, asked.entityId);
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const chosen = `s.${q(columnOf(storage, asked.entityId, asked.fieldId).name)}`;
  const basis = `s.${q(columnOf(storage, asked.entityId, asked.basisFieldId).name)}`;
  const { begins, checked } = CHOSEN_WORDS;
  // Without words it was given before the field remembered.
  const kind = emptied
    ? 'NULL'
    : `CASE WHEN ${basis} IS NULL OR ${begins
        .map((words) => `starts_with(${basis}, ${bind(words)})`)
        .join(
          ' OR ',
        )} THEN 'chosen' WHEN ${basis} = ${bind(checked)} THEN 'checked' END`;
  const where = [
    's.tenant_id = north_star_internal.trusted_tenant_id()',
    's.environment_id = north_star_internal.trusted_environment_id()',
    `s.${q(entity.archive.archivedAtColumn)} IS NULL`,
    ...(entity.legalEntity
      ? [`s.${q(entity.legalEntity.column)} = ${bind(company)}::uuid`]
      : []),
    ...(emptied
      ? [`${chosen} IS NULL`, `${basis} = ${bind(LEFT_EMPTY)}`]
      : [
          `${chosen} IS NOT NULL`,
          `${chosen}::text <> ''`,
          `${kind} IS NOT NULL`,
        ]),
  ];
  for (const plan of own.get(asked.entityId) ?? [])
    where.push(ownRecordsCondition(storage, plan, values, 's'));
  if (remembers.notIn)
    where.push(
      `s.${q(columnOf(storage, asked.entityId, remembers.notIn.fieldId).name)}::text <> ALL(${bind(remembers.notIn.stateIds)}::text[])`,
    );
  const parents = new Map<string, string>();
  const joins: string[] = [];
  for (const { via, entityId } of [
    ...remembers.same,
    ...(remembers.day ? [remembers.day] : []),
  ]) {
    if (via === undefined || parents.has(via)) continue;
    const alias = `p${String(parents.size)}`;
    parents.set(via, alias);
    const parent = entityOf(storage, entityId);
    joins.push(
      `JOIN north_star_module.${q(parent.physicalTableName)} ${alias}
         ON ${alias}.tenant_id = s.tenant_id AND ${alias}.environment_id = s.environment_id
        AND ${alias}.${q(parent.recordIdentity.column)} = s.${q(columnOf(storage, asked.entityId, via).name)}`,
    );
    where.push(`${alias}.${q(parent.archive.archivedAtColumn)} IS NULL`);
    if (parent.legalEntity)
      where.push(
        `${alias}.${q(parent.legalEntity.column)} = ${bind(company)}::uuid`,
      );
    for (const plan of own.get(entityId) ?? [])
      where.push(ownRecordsCondition(storage, plan, values, alias));
  }
  // A line made together with its record has no change of its own: it was
  // chosen when that record was made.
  const line = storage.relations.find(
    (one) =>
      one.sourceEntityId === asked.entityId &&
      one.ownership === 'parentScopedChild',
  );
  const { day } = remembers;
  return {
    chosen: `${chosen}::text`,
    kind,
    day: day
      ? `to_char(${day.via === undefined ? 's' : parents.get(day.via)!}.${q(columnOf(storage, day.entityId, day.fieldId).name)}, 'YYYY-MM-DD')`
      : 'NULL',
    /** Given before the field remembered: nothing beside it says by whom. */
    unsaid: `${basis} IS NULL`,
    id: `s.${q(entity.recordIdentity.column)}`,
    parent: line ? `s.${q(line.relationColumn.physicalName)}::text` : 'NULL',
    parentType: line?.targetEntityId ?? null,
    from: `north_star_module.${q(entity.physicalTableName)} s ${joins.join('\n')}`,
    where,
    /** Each field it goes by: its column as it stands, and as it is compared. */
    same: remembers.same.map(({ via, entityId, fieldId, kind }) => {
      const { name, type } = columnOf(storage, entityId, fieldId);
      const column = `${via === undefined ? 's' : parents.get(via)!}.${q(name)}`;
      return { column, type, kind, said: plain(column, kind) };
    }),
  };
}

/** One spelling of a value: "12.0" is "12.00". */
const spelled = (value: string | null) =>
  value !== null && /^-?\d+\.\d+$/u.test(value)
    ? value.replace(/\.?0+$/u, '')
    : value;
const print = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** What the table keeps in place of the values: nobody reads them from it. */
export const samePrint = (
  { remembers }: Pick<MemoryAsked, 'remembers'>,
  said: readonly (string | null)[],
): string =>
  print(
    remembers.same
      .map(({ via, fieldId, kind }, at) => [
        via ?? '',
        fieldId,
        kind === 'text' ? said[at] : spelled(said[at]!),
      ])
      .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)),
  );
export const choicePrint = (choice: string): string => print(spelled(choice));

/** By the print of the values and of the choice: up to which change it was
 * forgotten, and on which day. Null: whatever the values. */
type Forgotten = ReadonlyMap<
  string,
  { readonly order: bigint; readonly on: string }
>;
async function forgottenOf(
  asked: MemoryAsked,
  prints: readonly string[] | null,
): Promise<Forgotten> {
  const { client, scope, entityId, fieldId, company } = asked;
  const zone = await zoneOf(asked);
  const { rows } = await asTrustedRuntimeLogin(client, () =>
    client.query<{ of: string; through: string; on: string }>(
      `SELECT same_print || ' ' || choice_print AS of, max(through_order)::text AS through,
              max(to_char(forgotten_at AT TIME ZONE $7, 'YYYY-MM-DD')) AS "on"
         FROM platform.choice_memory_forgotten
        WHERE tenant_id = $1 AND environment_id = $2 AND entity_id = $3 AND field_id = $4
          AND legal_entity_id IS NOT DISTINCT FROM $5::uuid AND ($6::text[] IS NULL OR same_print = ANY($6::text[]))
        GROUP BY same_print, choice_print`,
      [
        scope.tenantId,
        scope.environmentId,
        entityId,
        fieldId,
        company,
        prints && [...new Set(prints)],
        zone,
      ],
    ),
  );
  return new Map(
    rows.map((row) => [row.of, { order: BigInt(row.through), on: row.on }]),
  );
}
/** Whether this person's form forgot something already. */
export const forgottenAlready = async (
  client: PoolClient,
  { tenantId, environmentId, principalId }: TrustedRequestContext,
  formKey: string,
): Promise<boolean> =>
  (
    await client.query(
      `SELECT FROM platform.choice_memory_forgotten
        WHERE tenant_id = $1 AND environment_id = $2 AND forgotten_by = $3 AND form_key = $4`,
      [tenantId, environmentId, principalId, formKey],
    )
  ).rowCount !== 0;

interface Candidate {
  readonly id: string;
  readonly choice: string;
  readonly parent: string | null;
  readonly kind: 'chosen' | 'checked';
  /** The day of the record, where the company says which date that is. */
  readonly day: string | null;
}
interface Chosen {
  readonly order: string;
  readonly at: Date;
  readonly document: string;
  readonly writer: Writer;
  /** A file made the record, and nobody changed the field here since. */
  readonly brought: boolean;
  /** The day it was stored, by the company's calendar. */
  readonly on: string;
}

/** Only what a file made is old: a value that a file changed on a record that
 * is there was chosen when the file was read, as if it were typed. */
const BROUGHT = `(i.channel = 'IMPORT' AND x.revision = 1)`;
const on = (zone: string) =>
  `to_char(x.recorded_at AT TIME ZONE ${zone}, 'YYYY-MM-DD')`;
/** Of a type every company shares: UTC. */
const zones = new WeakMap<MemoryAsked, Promise<string>>();
const zoneOf = (asked: MemoryAsked): Promise<string> => {
  const known =
    zones.get(asked) ??
    asTrustedRuntimeLogin(asked.client, () =>
      asked.client.query<{ zone: string }>(
        `SELECT coalesce(CASE WHEN $1::uuid IS NOT NULL THEN
                  (SELECT c.time_zone FROM platform.business_calendar_read($1::uuid) c) END, 'UTC') AS zone`,
        [asked.company],
      ),
    ).then(({ rows }) => rows[0]!.zone);
  zones.set(asked, known);
  return known;
};

/** `person`: it is what the words say; `checked`: the program wrote it and a
 * person said yes to it; `program`: nobody did. */
export type Writer = 'person' | 'checked' | 'program';
/** The ways in by which the program writes, also in the name of a person: a
 * chat with the assistant signs as whoever talks to it. */
const NO_PERSON: readonly TrustedInvocationChannel[] = [
  'AGENT',
  'SYSTEM',
  'WORKFLOW',
];
/** Who gives a value, one rule told twice: here for the words that are written
 * on the record, in `WRITER` for the change that is read again later. No
 * channel: nothing is written. */
export const writerOf = (
  context: TrustedRequestContext,
  channel: TrustedInvocationChannel | null,
): Writer => {
  const agent = agentDelegationOf(context);
  return channel !== null &&
    !NO_PERSON.includes(channel) &&
    !agent &&
    !standingAuthorityOf(context)
    ? 'person'
    : agent?.approvingHumanId
      ? 'checked'
      : 'program';
};
const WRITER = `CASE WHEN i.channel NOT IN (${NO_PERSON.map((one) => `'${one}'`).join(',')})
                         AND x.execution_principal_kind = 'HUMAN' THEN 'person'
                    WHEN x.approving_human_id IS NOT NULL THEN 'checked'
                    ELSE 'program' END`;
const DOCUMENTS = `platform.trust_business_change_documents x
             JOIN platform.trust_action_invocations i
               ON (i.tenant_id, i.environment_id, i.invocation_id)
                = (x.tenant_id, x.environment_id, x.invocation_id)
            WHERE x.tenant_id = $1::uuid AND x.environment_id = $2::uuid`;

/** The field, and the words beside it, as a change names them. */
const written = ({ fieldId, basisFieldId }: MemoryAsked) =>
  [fieldId, basisFieldId].map((id) =>
    JSON.stringify([{ fieldId: auditFieldId(id) }]),
  );
/** A change that gave the field another value than it had, or the words beside
 * it (a person said yes). A form sends what nobody touched as well, with the
 * same old and new value: that is no choice. `field` and `words` are the places
 * of `written`. */
const changed = (
  { storage, entityId, fieldId }: MemoryAsked,
  of: string,
  field: string,
  words: string,
) => {
  const told = (state: string) => `nullif(c->'${state}'->>'value', '')`;
  // "12.5" is typed where "12.50" is stored.
  const type = columnOf(storage, entityId, fieldId).type;
  const as = type.startsWith('numeric') ? '::numeric' : '';
  return `((${of}.changes @> ${field}::jsonb OR ${of}.changes @> ${words}::jsonb)
           AND EXISTS (SELECT FROM jsonb_array_elements(${of}.changes) c
                 WHERE CASE c->>'fieldId'
                       WHEN ${field}::jsonb->0->>'fieldId'
                       THEN (${told('newState')})${as} IS DISTINCT FROM (${told('oldState')})${as}
                       WHEN ${words}::jsonb->0->>'fieldId'
                       THEN ${told('newState')} IS DISTINCT FROM ${told('oldState')}
                       ELSE false END))`;
};

/** The last such change of each record. A line made together with its record
 * has none of its own: it was chosen when that record was made. */
async function chosenAt(
  asked: MemoryAsked,
  found: readonly Pick<Candidate, 'id' | 'parent'>[],
  parentType: string | null,
): Promise<ReadonlyMap<string, Chosen>> {
  const zone = await zoneOf(asked);
  const { rows } = await asTrustedRuntimeLogin(asked.client, () =>
    asked.client.query<Chosen & { id: string }>(
      `SELECT c.id, coalesce(d.stored_order, p.stored_order)::text AS "order",
              coalesce(d.recorded_at, p.recorded_at) AS at,
              coalesce(d.change_document_id, p.change_document_id)::text AS document,
              coalesce(d.writer, p.writer) AS writer,
              coalesce(d.brought, p.brought) AS brought,
              coalesce(d."on", p."on") AS "on"
         FROM (SELECT DISTINCT * FROM unnest($3::text[], $4::text[]) u(id, parent)) c
         LEFT JOIN LATERAL (
           SELECT x.stored_order, x.recorded_at, x.change_document_id, ${WRITER} AS writer, ${BROUGHT} AS brought, ${on('$9')} AS "on"
             FROM ${DOCUMENTS}
              AND x.record_type = $5 AND x.record_id = c.id
              AND ${changed(asked, 'x', '$6', '$7')}
            ORDER BY x.stored_order DESC LIMIT 1) d ON true
         LEFT JOIN LATERAL (
           SELECT x.stored_order, x.recorded_at, x.change_document_id, ${WRITER} AS writer, ${BROUGHT} AS brought, ${on('$9')} AS "on"
             FROM ${DOCUMENTS}
              AND d.stored_order IS NULL
              AND x.record_type = $8 AND x.record_id = c.parent
            ORDER BY x.stored_order LIMIT 1) p ON true
        WHERE coalesce(d.stored_order, p.stored_order) IS NOT NULL`,
      [
        asked.scope.tenantId,
        asked.scope.environmentId,
        found.map(({ id }) => id),
        found.map(({ parent }) => parent),
        asked.entityId,
        ...written(asked),
        parentType,
        zone,
      ],
    ),
  );
  return new Map(rows.map(({ id, ...chosen }) => [id, chosen]));
}

/** The records with these values; of several questions, each with its place. */
async function candidatesOf(
  asked: MemoryAsked,
  questions: readonly (readonly string[])[],
  among: readonly string[] | null,
): Promise<{
  readonly rows: readonly (Candidate & { readonly at: number })[];
  readonly parentType: string | null;
}> {
  const values: unknown[] = [];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const { chosen, kind, id, parent, parentType, from, where, same, day } =
    countedRecords(asked, values);
  const one = questions.length === 1 ? questions[0]! : null;
  const compared = same.map(({ column, type, kind: of, said }, at) => {
    const wanted = one ? `(${bind(one[at])}::text)` : `a.v${String(at)}`;
    return of === 'text'
      ? `${said} = ${wanted}`
      : `${column} = ${wanted}::${type}`;
  });
  const all = [
    ...where,
    ...compared,
    ...(among === null ? [] : [`${id} = ANY(${bind(among)}::uuid[])`]),
  ].join('\n          AND ');
  const columns = `${id}::text AS id, ${chosen} AS choice, ${parent} AS parent, ${kind} AS kind, ${day} AS day`;
  const text = one
    ? `SELECT 0 AS at, ${columns} FROM ${from} WHERE ${all}
        ${among === null ? `LIMIT ${String(REMEMBERED_AT_MOST + 1)}` : ''}`
    : `SELECT * FROM (
         SELECT a.at::int AS at, ${columns}, row_number() OVER (PARTITION BY a.at) AS n
           FROM unnest(${same.map((_one, at) => `${bind(questions.map((said) => said[at]))}::text[]`).join(', ')})
                WITH ORDINALITY a(${same.map((_one, at) => `v${String(at)}`).join(', ')}, at)
           CROSS JOIN ${from} WHERE ${all}) x
        WHERE n <= ${String(REMEMBERED_AT_MOST + 1)} LIMIT ${String(TOGETHER_AT_MOST + 1)}`;
  const { rows } = await asked.client.query<Candidate & { at: number }>(
    text,
    values,
  );
  return {
    rows: one ? rows : rows.map((row) => ({ ...row, at: row.at - 1 })),
    parentType,
  };
}

/** The day of what was brought in: its own where the company says which date
 * that is, and never later than the day it came. Null: it was chosen here. */
const broughtDay = (
  change: Chosen | undefined,
  day: string | null,
): string | null =>
  !change?.brought ? null : day === null || day > change.on ? change.on : day;

/**
 * FIRST-GUESS-1: what was brought in stands where its own day puts it: before
 * the first choice that was made here on that day or later. What was made here
 * keeps the order it was stored in, for `recorded_at` is told by two clocks.
 */
function placesOf(
  counted: readonly {
    readonly order: bigint;
    readonly day: string | null;
    readonly change?: Chosen | undefined;
  }[],
): (one: (typeof counted)[number]) => string {
  const own = ({ change, day }: (typeof counted)[number]) =>
    broughtDay(change, day);
  const here = counted
    .filter((one) => own(one) === null)
    .sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
  let last = '';
  const until = here.map(({ change }) => {
    const day = change?.on ?? '';
    return (last = day > last ? day : last);
  });
  const places = new Map<(typeof counted)[number], string>();
  // As text: the place among those made here, then the day.
  const at = (n: number, day: string) => `${String(n).padStart(9, '0')} ${day}`;
  for (const [n, one] of here.entries()) places.set(one, at(n, '~'));
  for (const one of counted) {
    const day = own(one);
    if (day === null) continue;
    let [low, high] = [0, here.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (until[middle]! >= day) high = middle;
      else low = middle + 1;
    }
    places.set(one, at(low, day));
  }
  return (one) => places.get(one)!;
}

/** By choice, the one a person chose last first; one that was only ever checked
 * comes after all of them. */
function inOrder(
  found: readonly Candidate[],
  at: ReadonlyMap<string, Chosen>,
  more: boolean,
  forgotten: Forgotten,
  same: string,
): readonly RememberedChoice[] {
  const counted = found.flatMap((one) => {
    const change = at.get(one.id);
    if (change?.writer === 'program') return [];
    const through = forgotten.get(`${same} ${choicePrint(one.choice)}`);
    // What was brought in goes by its own day: an old record that comes after
    // "Forget" does not bring it back.
    const old = broughtDay(change, one.day);
    if (
      through !== undefined &&
      (old === null
        ? BigInt(change?.order ?? -1) <= through.order
        : old <= through.on)
    )
      return [];
    return [
      {
        ...one,
        change,
        chosen: one.kind === 'chosen' && change?.writer !== 'checked',
        order: BigInt(change?.order ?? -1),
      },
    ];
  });
  const place = placesOf(counted);
  const newer = (
    a: (typeof counted)[number],
    b: (typeof counted)[number],
  ): number =>
    a.chosen !== b.chosen
      ? a.chosen
        ? -1
        : 1
      : place(a) !== place(b)
        ? place(a) < place(b)
          ? 1
          : -1
        : a.order !== b.order
          ? a.order < b.order
            ? 1
            : -1
          : a.id < b.id
            ? 1
            : -1;
  return [
    ...Map.groupBy(counted.sort(newer), ({ choice }) => choice).entries(),
  ].map(([choice, all]) => {
    const { id, change, day } = all[0]!;
    return {
      choice,
      recordId: id,
      times: all.length,
      ...(more && { more: true as const }),
      order: change?.order ?? null,
      at: change?.at.toISOString() ?? null,
      documentId: change?.document ?? null,
      brought: all.filter((one) => one.change?.brought).length,
      ...(change?.brought && { broughtDay: broughtDay(change, day)! }),
    };
  });
}

/** Very many are the same: the newest changes of this field, step by step, until
 * a person's choice in this company is among them. */
async function walkedBack(
  asked: MemoryAsked,
  said: readonly string[],
  forgotten: Forgotten,
): Promise<readonly RememberedChoice[]> {
  const same = samePrint(asked, said);
  const { client } = asked;
  const at = new Map<string, Chosen>();
  const found: Candidate[] = [];
  const zone = await zoneOf(asked);
  let before: string | null = null;
  for (const many of STEPS_BACK) {
    const step: {
      rows: { until: string | null; full: boolean; seen: unknown }[];
    } = await asTrustedRuntimeLogin(client, () =>
      client.query(
        `WITH step AS MATERIALIZED (
           SELECT d.record_id, d.stored_order, d.change_document_id,
                  ${changed(asked, 'd', '$4', '$5')} AS wrote
             FROM platform.trust_business_change_documents d
            WHERE d.tenant_id = $1::uuid AND d.environment_id = $2::uuid
              AND d.record_type = $3
              AND d.stored_order < coalesce($6::bigint, 9223372036854775807)
            ORDER BY d.stored_order DESC LIMIT ${String(many)}),
         newest AS (
           SELECT DISTINCT ON (record_id) change_document_id
             FROM step WHERE wrote ORDER BY record_id, stored_order DESC)
         SELECT (SELECT min(stored_order)::text FROM step) AS until,
                (SELECT count(*) FROM step) = ${String(many)} AS "full",
                (SELECT coalesce(jsonb_agg(jsonb_build_array(x.record_id, x.stored_order::text,
                          x.recorded_at, x.change_document_id, ${WRITER}, ${BROUGHT}, ${on('$7')})), '[]')
                   FROM ${DOCUMENTS}
                    AND x.change_document_id IN (SELECT change_document_id FROM newest)) AS seen`,
        [
          asked.scope.tenantId,
          asked.scope.environmentId,
          asked.entityId,
          ...written(asked),
          before,
          zone,
        ],
      ),
    );
    const { until, full, seen } = step.rows[0]!;
    const fresh: string[] = [];
    for (const [id, order, moment, document, writer, brought, day] of seen as [
      string,
      string,
      string,
      string,
      Chosen['writer'],
      boolean,
      string,
    ][])
      if (!at.has(id)) {
        at.set(id, {
          order,
          at: new Date(moment),
          document,
          writer,
          brought,
          on: day,
        });
        fresh.push(id);
      }
    if (fresh.length)
      found.push(...(await candidatesOf(asked, [said], fresh)).rows);
    if (
      !full ||
      inOrder(found, at, true, forgotten, same).some(({ order, choice }) =>
        found.some(
          ({ id, kind, choice: of }) =>
            of === choice &&
            kind === 'chosen' &&
            at.get(id)?.order === order &&
            at.get(id)?.writer === 'person' &&
            // One that was brought in may be of an older day than what
            // was stored before it: then the walk goes on.
            !at.get(id)?.brought,
        ),
      )
    )
      break;
    before = until;
  }
  return inOrder(found, at, true, forgotten, same);
}

/**
 * The choices made before for each of these values, the newest first. Null
 * among them: a field is empty, and empty is not "the same", so there is none.
 * Several questions are one read.
 */
export async function chosenBefore(
  asked: MemoryAsked,
  questions: readonly (readonly (string | null)[])[],
): Promise<readonly (readonly RememberedChoice[])[]> {
  const answers: (readonly RememberedChoice[])[] = questions.map(() => []);
  const open = questions.flatMap((said, at) =>
    said.every((one) => one !== null) ? [{ said: said as string[], at }] : [],
  );
  if (!open.length) return answers;
  asked.inTime?.();
  const { rows, parentType } = await candidatesOf(
    asked,
    open.map(({ said }) => said),
    null,
  );
  if (open.length > 1 && rows.length > TOGETHER_AT_MOST) {
    for (const { said, at } of open)
      answers[at] = (await chosenBefore(asked, [said]))[0]!;
    return answers;
  }
  const of = Map.groupBy(rows, ({ at }) => at);
  const few = rows.filter(({ at }) => of.get(at)!.length <= REMEMBERED_AT_MOST);
  const when = few.length ? await chosenAt(asked, few, parentType) : new Map();
  const prints = open.map(({ said }) => samePrint(asked, said));
  const forgotten = rows.length
    ? await forgottenOf(
        asked,
        prints.filter((_one, place) => of.has(place)),
      )
    : new Map();
  for (const [place, { said, at }] of open.entries()) {
    const own = of.get(place) ?? [];
    if (own.length > REMEMBERED_AT_MOST) asked.inTime?.();
    if (own.length)
      answers[at] =
        own.length > REMEMBERED_AT_MOST
          ? await walkedBack(asked, said, forgotten)
          : inOrder(own, when, false, forgotten, prints[place]!);
  }
  return answers;
}

/** FIRST-GUESS-1: for which of these values a person left the field empty, on a
 * record that the one who asks may open: that is a no, and it is kept. */
export async function turnedDown(
  asked: MemoryAsked,
  questions: readonly (readonly (string | null)[])[],
): Promise<readonly boolean[]> {
  const values: unknown[] = [];
  const { from, where, same } = countedRecords(asked, values, true);
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const { rows } = await asked.client.query<{ at: number }>(
    `SELECT a.at::int AS at
       FROM unnest(${same.map((_one, n) => `${bind(questions.map((said) => said[n] ?? null))}::text[]`).join(', ')})
            WITH ORDINALITY a(${same.map((_one, n) => `v${String(n)}`).join(', ')}, at)
      WHERE EXISTS (SELECT FROM ${from}
                     WHERE ${[
                       ...where,
                       ...same.map(({ column, type, kind, said }, n) =>
                         kind === 'text'
                           ? `${said} = a.v${String(n)}`
                           : `${column} = a.v${String(n)}::${type}`,
                       ),
                     ].join(' AND ')})`,
    values,
  );
  const down = new Set(rows.map(({ at }) => at - 1));
  return questions.map((_one, at) => down.has(at));
}

/** FIRST-GUESS-1: by case, the prints of the choices that were forgotten for
 * it: a guess does not bring them back. */
export async function forgottenFor(
  asked: MemoryAsked,
  questions: readonly (readonly (string | null)[])[],
): Promise<readonly (readonly string[])[]> {
  const prints = questions.map((said) => samePrint(asked, said));
  const forgotten = [...(await forgottenOf(asked, prints)).keys()];
  return prints.map((same) =>
    forgotten.flatMap((key) =>
      key.startsWith(`${same} `) ? [key.slice(same.length + 1)] : [],
    ),
  );
}

/** One choice for one set of same values, by one record that has it. */
export interface ChoiceRow {
  readonly recordId: string;
  /** What the column `about` holds there. */
  readonly about: string | null;
}
/** The questions in portions that one read each can hold, by how many records
 * have the same values. One that has to be walked back stands alone. */
export function inPortions<T extends { readonly n: number }>(
  questions: readonly T[],
): readonly (readonly T[])[] {
  const portions: T[][] = [];
  let room = 0;
  for (const one of questions) {
    const needs = one.n > REMEMBERED_AT_MOST ? TOGETHER_AT_MOST : one.n;
    if (needs > room) {
      portions.push([]);
      room = TOGETHER_AT_MOST;
    }
    portions.at(-1)!.push(one);
    room -= needs;
  }
  return portions;
}

/**
 * The rows of a list, before anybody counts them or cuts a page: without what
 * was forgotten and without what only the program wrote. A choice that is too
 * far back to be found stays, and is described as such. Null: more than `most`.
 */
export async function choiceRows(
  asked: MemoryAsked,
  about: number | null,
  /** Of the column `about`: these alone. */
  only: readonly string[] | null,
  most: number,
): Promise<readonly ChoiceRow[] | null> {
  const values: unknown[] = [];
  const { chosen, id, parent, parentType, unsaid, from, where, same } =
    countedRecords(asked, values);
  const link = about === null ? null : same[about]!.column;
  if (only) values.push(only);
  // One record speaks for all that have the choice: its ID, a space, and the
  // record it stands on.
  const { rows } = await asked.client.query<{
    one: string;
    about: string | null;
    said: string[];
    choice: string;
    unsaid: boolean;
    n: number;
  }>(
    `SELECT min(${id}::text || ' ' || coalesce(${parent}, '')) AS one,
            ${link ? `min(${link}::text)` : 'NULL::text'} AS about,
            ARRAY[${same.map(({ said }) => said).join(', ')}]::text[] AS said,
            ${chosen} AS choice, bool_and(${unsaid}) AS unsaid, count(*)::int AS n
       FROM ${from}
      WHERE ${[
        ...where,
        ...same.map(({ said }) => `${said} IS NOT NULL`),
        ...(only ? [`${link!} = ANY($${String(values.length)}::uuid[])`] : []),
      ].join(' AND ')}
      GROUP BY ${[...same.map(({ said }) => said), chosen].join(', ')}
      LIMIT ${String(2 * most + 1)}`,
    values,
  );
  if (rows.length > 2 * most) return null;
  const groups = rows.map(({ one, ...row }) => ({
    ...row,
    id: one.slice(0, one.indexOf(' ')),
    parent: one.slice(one.indexOf(' ') + 1) || null,
    same: samePrint(asked, row.said),
  }));
  const forgotten = await forgottenOf(asked, null);
  const isForgotten = ({ same: of, choice }: (typeof groups)[number]) =>
    forgotten.get(`${of} ${choicePrint(choice)}`);
  // The words beside a value say whether a person gave it. Who did is looked up
  // where there are none, and when, where the choice was forgotten once.
  const open = groups.filter(
    (one) => one.unsaid || isForgotten(one) !== undefined,
  );
  const when = open.length
    ? await chosenAt(asked, open, parentType)
    : new Map<string, Chosen>();
  const many = new Map<string, number>();
  for (const { same: of, n } of groups) many.set(of, (many.get(of) ?? 0) + n);
  // Where that one record does not count, the others are asked, by the very
  // function that proposes. One of very many stays unless it was forgotten.
  const unsure = open.filter((one) => {
    const change = when.get(one.id);
    const through = isForgotten(one);
    return through === undefined
      ? change?.writer === 'program' &&
          many.get(one.same)! <= REMEMBERED_AT_MOST
      : change?.writer === 'program' ||
          // What was brought in goes by its day, which is looked up there.
          change?.brought === true ||
          BigInt(change?.order ?? -1) <= through.order;
  });
  const questions = [
    ...new Map(
      unsure.map(({ same: of, said }) => [of, { of, said, n: many.get(of)! }]),
    ).values(),
  ];
  const found = new Map<string, readonly RememberedChoice[]>();
  for (const portion of inPortions(questions)) {
    const answers = await chosenBefore(
      asked,
      portion.map(({ said }) => said),
    );
    for (const [at, { of }] of portion.entries()) found.set(of, answers[at]!);
  }
  const gone = new Set(
    unsure.filter(
      (one) =>
        !found.get(one.same)!.some(({ choice }) => choice === one.choice),
    ),
  );
  const left = groups.filter((one) => !gone.has(one));
  return left.length > most
    ? null
    : left.map((one) => ({ recordId: one.id, about: one.about }));
}

/** What some records say and chose, with everything that was chosen for the same
 * values: the rows of a list, each by one record that has the choice. */
export async function choicesOfRecords(
  asked: MemoryAsked,
  recordIds: readonly string[],
): Promise<
  readonly {
    readonly recordId: string;
    readonly said: readonly (string | null)[];
    /** As they are stored, to be read. */
    readonly raw: readonly (string | null)[];
    /** Null: it counts no more, or it is too far back to be found. */
    readonly stored: RememberedChoice | null;
    readonly choice: string;
    readonly all: readonly RememberedChoice[];
  }[]
> {
  const values: unknown[] = [];
  const { chosen, id, from, where, same } = countedRecords(asked, values);
  values.push(recordIds);
  const { rows } = await asked.client.query<{
    id: string;
    choice: string;
    said: (string | null)[];
    raw: (string | null)[];
  }>(
    `SELECT ${id}::text AS id, ${chosen} AS choice,
            ARRAY[${same.map(({ said }) => said).join(', ')}]::text[] AS said,
            ARRAY[${same.map(({ column }) => `${column}::text`).join(', ')}]::text[] AS raw
       FROM ${from}
      WHERE ${where.join(' AND ')} AND ${id} = ANY($${String(values.length)}::uuid[])`,
    values,
  );
  // Many rows of a page hold the same values: that is one question.
  const questions = new Map(
    rows.map(({ said }) => [JSON.stringify(said), said]),
  );
  const found = await chosenBefore(asked, [...questions.values()]);
  const answers = new Map(
    [...questions.keys()].map((of, n) => [of, found[n]!]),
  );
  return rows.map(({ id: recordId, choice, said, raw }) => {
    const all = answers.get(JSON.stringify(said))!;
    return {
      recordId,
      said,
      raw,
      choice,
      stored: all.find((one) => one.choice === choice) ?? null,
      all,
    };
  });
}

/** How often, when last and by whom, as this person may be told it: a name goes
 * by the rule of the record's History, the day by the company's calendar. */
export async function choiceTold(
  { client, entityId, company, worksIn }: MemoryAsked,
  view: RequestRuntimeView,
  choices: readonly RememberedChoice[],
): Promise<readonly ChosenTold[]> {
  const known = choices.filter(({ documentId }) => documentId !== null);
  const { rows } = known.length
    ? await asTrustedRuntimeLogin(client, () =>
        client.query<{ id: string; last: string; by: string | null }>(
          `SELECT d.id, to_char(d.at AT TIME ZONE coalesce(CASE WHEN $6::uuid IS NOT NULL THEN
                    (SELECT c.time_zone FROM platform.business_calendar_read($6::uuid) c) END, 'UTC'),
                    'YYYY-MM-DD') AS last, min(p.name) AS by
             FROM (SELECT DISTINCT * FROM unnest($1::text[], $2::timestamptz[]) u(id, at)) d
             LEFT JOIN platform.record_change_people($4, $5, $3::uuid, $1::uuid[]) p
               ON p.document_id::text = d.id
            GROUP BY d.id, d.at`,
          [
            known.map(({ documentId }) => documentId),
            known.map(({ at }) => at),
            company,
            pinnedRecordReadQuery(view, entityId)?.permissionId ?? null,
            entityId,
            worksIn,
          ],
        ),
      )
    : { rows: [] };
  const of = new Map(rows.map((row) => [row.id, row]));
  return choices.map(({ times, more, documentId, brought, broughtDay }) => {
    const row = documentId === null ? undefined : of.get(documentId);
    // Whoever brought it in is not who chose it.
    const old = brought ? { brought } : {};
    if (broughtDay !== undefined)
      return {
        times,
        ...(more && { more }),
        ...old,
        last: broughtDay,
        by: null,
      };
    return {
      times,
      ...(more && { more }),
      ...old,
      last: row?.last ?? null,
      by: row?.by ?? null,
    };
  });
}

/** What was asked in one press, by the field, the company and the values. Many
 * lines with the same supplier are one question. */
export type AskedInPress = Map<string, Promise<readonly RememberedChoice[]>>;
const press = new AsyncLocalStorage<AskedInPress>();
/** One press that writes many records, each by a request of its own (a file). */
export const inOneChoicePress = <T>(run: () => Promise<T>): Promise<T> =>
  press.getStore() ? run() : press.run(new Map(), run);
export const askedInPress = (): AskedInPress | undefined => press.getStore();
export const questionKey = (
  { fieldId, company }: Pick<MemoryAsked, 'fieldId' | 'company'>,
  said: readonly (string | null)[],
): string => JSON.stringify([fieldId, company, said]);
