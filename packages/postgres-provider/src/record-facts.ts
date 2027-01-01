/**
 * FACTS-1: the answer to each fact of `record-fact.ts`, from the database, one
 * entry each. It is asked under the record's row lock when a move is refused,
 * and without it when a person is only warned. The server decides with its own
 * reads; what the sentence tells follows the person's.
 */
import type { PoolClient, QueryResultRow } from 'pg';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  MOVE_CONDITION_SENTENCES,
  type CompiledMoveCondition,
  type WaitingBooking,
} from '../../canonical-model/src/move-condition.js';
import {
  clocksRead,
  MAX_LINKED_HERE,
  partsReads,
  type FactCatalogs,
  type CompiledFact,
  type FactRead,
} from '../../canonical-model/src/record-fact.js';
import { showsText } from '../../canonical-model/src/given-text.js';
import { clockedOn } from '../../canonical-model/src/has-now-words.js';
import { LineStockBinding } from '../../canonical-model/src/line-stock.js';
import { zoned } from '../../runtime/src/refusal-sentences.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import { LineStockStorage, lineStockMachines } from './line-stock-guard.js';
import { clocksToStop, whereClocked } from './record-finish.js';
import { asRuntime as withRuntimeLogin, unitNow } from './record-holds.js';
import { hasNow } from './who-has.js';
import { readTakePosition } from './line-stock-draft.js';
import { partsOutFact } from './parts-out.js';
import { creditLimitFact } from './credit-limit-fact.js';
import { wordsAgreedFact } from './words-agreed.js';
import { billsPaidFact } from './bills-paid-fact.js';
import { listEmptyFact } from './ready-before.js';
import { noOtherFact } from './same-record.js';
import { fieldChangedFact } from './field-changed.js';
import { linkedHasFact } from './linked-has.js';
import { planHoldsFact } from './plan-holds-fact.js';
import { linkedActiveFact, linksAgreeFact } from './linked-record-facts.js';

/** One live booking of a record as the thing booked (migration 0263). */
export interface BookedBy {
  readonly entityId: string;
  readonly recordId: string;
  readonly state: 'hold' | 'confirmed' | 'inUse';
  /** The hours as entered, in the business calendar. */
  readonly start: string;
  readonly end: string;
  /** No business calendar is known here, so an hour not typed is in UTC. */
  readonly utc?: true;
  /** The same hours as instants. */
  readonly from: string;
  readonly until: string;
}
/** The business calendar's zone; the role a record is written in may not ask. */
const calendarZone = async (
  client: PoolClient,
  company: string | null,
  releaseId: string,
  record: { readonly entityId: string; readonly recordId: string },
): Promise<string | null> => {
  // SELL-HOME-1: a thing every company shares has none; the business's own zone.
  if (company === null) return (await hasNow(client, releaseId, record)).zone;
  const { rows } = await withRuntimeLogin(client, () =>
    client.query<{ zone: string }>(
      'SELECT time_zone AS zone FROM platform.business_calendar_read($1)',
      [company],
    ),
  );
  return rows[0]?.zone ?? null;
};
export async function bookingsOfRecord(
  client: PoolClient,
  releaseId: string,
  entityId: string,
  recordId: string,
  principalId: string,
  company: string | null,
  /** A page's own snapshot (0263); a writer or a review reads what is
   * committed now. */
  page = false,
): Promise<readonly BookedBy[]> {
  const { rows } = await client.query<{ blocked: { booked: BookedBy[] } }>(
    'SELECT north_star_internal.booking_move_open($1,$2,$3,$4,$5,$6,$7,$8,$9) AS blocked',
    [
      releaseId,
      entityId,
      recordId,
      // No move is asked about: these name none, so nothing owned is due.
      page ? '' : 'northstar.none:field.none',
      'northstar.none:state.none',
      false,
      principalId,
      company,
      '{}',
    ],
  );
  const { booked } = rows[0]!.blocked;
  if (booked.every((one) => one.start && one.end)) return booked;
  // Handed over at once ("now"): no hour was typed, so its own instant is
  // stated in the same business calendar.
  const zone = await calendarZone(client, company, releaseId, {
    entityId,
    recordId,
  });
  const wall = (instant: string) =>
    new Date(instant)
      .toLocaleString('sv-SE', { timeZone: zone ?? 'UTC' })
      .replace(' ', 'T');
  return booked.map((one) => ({
    ...one,
    ...(zone === null && !(one.start && one.end) ? { utc: true as const } : {}),
    start: one.start ?? wall(one.from),
    end: one.end ?? wall(one.until),
  }));
}

/** SELL-HOME-1: the times the booking engine has it out of service, now or
 * still to come (migration 0341), in the business calendar. */
export async function outagesOfRecord(
  client: PoolClient,
  given: FactSubject,
): Promise<readonly { readonly start: string; readonly end: string }[]> {
  const { rows } = await client.query<{
    found: readonly { from: string; until: string }[];
  }>(
    `SELECT north_star_internal.booking_move_open($1,$2,$3,'northstar.none:field.none',
              'northstar.none:state.none',false,$4,$5,'{}')->'outages' AS found`,
    [
      given.releaseId,
      given.entityId,
      given.recordId,
      given.principalId,
      given.company,
    ],
  );
  const { found } = rows[0]!;
  if (!found.length) return [];
  const zone = await calendarZone(
    client,
    given.company,
    given.releaseId,
    given,
  );
  const utc = zone === null ? ' UTC' : '';
  return found.map(({ from, until }) => ({
    start: zoned(from, zone) + utc,
    end: zoned(until, zone) + utc,
  }));
}

export type Storage = {
  readonly entities: readonly {
    readonly entityId: string;
    readonly physicalTableName: string;
    readonly columns: readonly {
      readonly canonicalFieldId?: string | null;
      readonly physicalName: string;
    }[];
    readonly legalEntity?: { readonly column: string } | undefined;
    readonly recordIdentity: { readonly column: string };
    readonly archive: { readonly archivedAtColumn: string };
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly sourceEntityId: string;
    readonly targetEntityId: string;
    readonly relationColumn: { readonly physicalName: string };
  }[];
};
export const q = (name: string) => {
  if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
    throw new Error('move condition storage name is not an identifier');
  return `"${name}"`;
};

/** How the caller names records: under the person's own reads. */
export interface ConditionNames {
  readonly type: (entityId: string) => string;
  /** A record's title where the person may read it, else null. */
  readonly title: (
    entityId: string,
    recordId: string,
  ) => Promise<string | null>;
  readonly state: (entityId: string, stateId: string) => string;
  /** Whether the person may read records through this get. */
  readonly mayRead: (queryId: string) => boolean;
  /** OWN-NAMES-1: of which of these records the person may be told anything:
   * a title (null: it has none), a number, an ID, a stage. Null for one they
   * may not open, also where they see only their own of its type. Asked once
   * for each record type; a list is never named one by one. */
  readonly told: (
    records: readonly {
      readonly entityId: string;
      readonly recordId: string;
    }[],
  ) => Promise<
    (
      entityId: string,
      recordId: string,
    ) => { readonly title: string | null } | null
  >;
  /** The same for one record. */
  readonly isTheirs: (entityId: string, recordId: string) => Promise<boolean>;
  /** Whether they see only their own of this type, or it is not known: how
   * many there are is then not told either. */
  readonly onlyTheirs: (entityId: string) => boolean;
}

/** What a fact is asked of, by whom. */
export interface FactSubject {
  readonly view: RequestRuntimeView;
  readonly releaseId: string;
  readonly principalId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly company: string | null;
  readonly subject: string;
  /** STEPS-1: the time blocks in which the move's own list stops the pressing
   * person's clock on this record (`ownClockOuts`). */
  readonly stops?: ReadonlySet<string>;
  /** SELL-HOME-1: the record whose own step makes this move. */
  readonly pressing?: { readonly entityId: string; readonly recordId: string };
  /** OUTSIDE-1-A4: the words this very press agrees to, by their digests. */
  readonly wordsRead?: readonly string[];
  /** And that among them are words the action does not hold any more. */
  readonly olderRead?: boolean;
}
export interface Asked<C> {
  readonly client: PoolClient;
  readonly storage: Storage;
  readonly given: FactSubject;
  readonly condition: C;
  readonly names: ConditionNames;
  /** OUTSIDE-1-A2: somebody only looks at what the action would say. The answer
   * is the one of the refusal, and nothing is held still for it. */
  readonly looks?: true | undefined;
}
/** Whether the answer has to stay true until the action is done. */
export const holdsStill = ({
  condition,
  looks,
}: Pick<Asked<CompiledMoveCondition>, 'condition' | 'looks'>): boolean =>
  condition.otherwise === 'refuse' && !looks;
type Kind = CompiledFact['kind'];
/**
 * FACTS-1: what stands in the way, as a value, so that a page can show it
 * without reading the sentence. It holds what the sentence may tell this
 * person and nothing more; what they may not know is null, never 0.
 */
export interface FactValue {
  /** The record type it is about: the lines, the bookings, the linked type;
   * for a clock still running the record's own. */
  readonly entityId: string | null;
  /** How many of them; null when it may not be told or is not known. */
  readonly count: number | null;
  /** The ones the sentence names: at most three linked records, every
   * booking. */
  readonly records: readonly {
    readonly recordId: string;
    readonly title: string | null;
    readonly stateId: string | null;
  }[];
}
/** Why the fact does not hold now: in words the person may read, and the same
 * as a value; `value` is null when the person may know nothing of it. */
export interface FactAnswer {
  readonly sentence: string;
  readonly value: FactValue | null;
}
export const tells = (
  sentence: string,
  entityId: string | null = null,
  count: number | null = null,
  records: FactValue['records'] = [],
): FactAnswer => ({ sentence, value: { entityId, count, records } });
export const hidden = (sentence: string): FactAnswer => ({
  sentence,
  value: null,
});
/** Null when the fact holds. */
type Answer<K extends Kind> = (
  asked: Asked<Extract<CompiledFact, { kind: K }>>,
) => Promise<FactAnswer | null>;

/** The compiled catalogs of a request, as `record-fact.ts` reads them. */
export const factCatalogs = (view: RequestRuntimeView): FactCatalogs => ({
  operations: (
    view.projections.operation.payload as unknown as {
      operations: readonly unknown[];
    }
  ).operations,
  queries: (
    view.projections.query.payload as unknown as {
      queries: readonly unknown[];
    }
  ).queries,
});

/** GREEN-TAG-1: the lines that lack a wanted answer, in line order. */
const linesFact: Answer<'linesIn'> = async ({
  client,
  storage,
  given,
  condition,
  names,
}) => {
  const lines = storage.entities.find(
    (e) => e.entityId === condition.lineEntityId,
  );
  const parent = storage.relations.find(
    (r) =>
      r.relationId === condition.relationId &&
      r.sourceEntityId === condition.lineEntityId,
  );
  const column = (fieldId: string) => {
    const found = lines?.columns.find((c) => c.canonicalFieldId === fieldId);
    if (!found) throw new Error(`move condition ${fieldId} has no storage`);
    return `l.${q(found.physicalName)}`;
  };
  if (!lines || !parent)
    throw new Error(`move condition ${condition.relationId} has no storage`);
  const answer = column(condition.fieldId);
  const wanted = `(${condition.whenFieldId ? `${column(condition.whenFieldId)} IS NOT TRUE OR ` : ''}COALESCE(${answer}::text = ANY($2::text[]), false))`;
  const number = condition.numberFieldId
    ? column(condition.numberFieldId)
    : 'NULL::integer';
  const { rows } = await client.query<{
    number: string | null;
    title: string | null;
    answer: string | null;
    met: boolean;
  }>(
    `SELECT ${number}::text AS number,
            ${condition.titleFieldId ? `${column(condition.titleFieldId)}::text` : 'NULL::text'} AS title,
            ${answer}::text AS answer, ${wanted} AS met
       FROM north_star_module.${q(lines.physicalTableName)} l
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND l.${q(parent.relationColumn.physicalName)} = $1
        AND l.${q(lines.archive.archivedAtColumn)} IS NULL
      ORDER BY ${number}, l.${q(lines.recordIdentity.column)}`,
    [given.recordId, condition.values],
  );
  const unmet = rows.filter((row) => !row.met);
  const none = rows.length === 0 && !condition.whenNone;
  if (!unmet.length && !none) return null;
  const label = (value: string) =>
    condition.options.find((option) => option.id === value)?.label ?? value;
  // Which line, how many and what it says are the lines' own.
  if (!names.mayRead(condition.readQueryId))
    return hidden(
      MOVE_CONDITION_SENTENCES.linesHidden(
        given.subject,
        condition.fieldLabel,
        condition.values.map(label),
      ),
    );
  return tells(
    MOVE_CONDITION_SENTENCES.lines(
      given.subject,
      condition.fieldLabel,
      condition.values.map(label),
      unmet.map((row, index) => ({
        line: `line ${row.number ?? String(index + 1)}${row.title ? ` (${row.title})` : ''}`,
        answer: row.answer === null ? null : label(row.answer),
      })),
      none,
    ),
    condition.lineEntityId,
    unmet.length,
  );
};

/** JOB-GAPS-276: a named list that must hold a line, as it is when the move is
 * made. Where the record can still be edited afterwards, so can its lines. */
const hasLineFact: Answer<'hasLine'> = async ({
  client,
  storage,
  given,
  condition,
  names,
}) => {
  const lines = storage.entities.find(
    (e) => e.entityId === condition.lineEntityId,
  );
  const parent = storage.relations.find(
    (r) =>
      r.relationId === condition.relationId &&
      r.sourceEntityId === condition.lineEntityId,
  );
  if (!lines || !parent)
    throw new Error(`move condition ${condition.relationId} has no storage`);
  const { rows } = await client.query(
    `SELECT 1 FROM north_star_module.${q(lines.physicalTableName)} l
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND l.${q(parent.relationColumn.physicalName)} = $1
        AND l.${q(lines.archive.archivedAtColumn)} IS NULL
      LIMIT 1`,
    [given.recordId],
  );
  if (rows.length) return null;
  const may = names.mayRead(condition.readQueryId);
  const sentence = MOVE_CONDITION_SENTENCES.noLine(
    given.subject,
    condition.linesLabel,
    may,
  );
  return may ? tells(sentence, condition.lineEntityId, 0) : hidden(sentence);
};

/** BANK-MATCH-1: whether the bank showed what the linked records booked, as the ledger keeps it. */
const bankMatchedFact: Answer<'bankMatched'> = async ({
  client,
  storage,
  given,
  condition,
  names,
}) => {
  const link = storage.relations.find(
    (one) =>
      one.relationId === condition.relationId &&
      one.sourceEntityId ===
        (condition.here ? condition.entityId : given.entityId) &&
      one.targetEntityId ===
        (condition.here ? given.entityId : condition.entityId),
  );
  const own = storage.entities.find((one) => one.entityId === given.entityId);
  const other = storage.entities.find(
    (one) => one.entityId === condition.entityId,
  );
  if (!link || !own || !other)
    throw new Error(`move condition ${condition.relationId} has no storage`);
  // A banked link belongs to two company-owned records. Without a
  // selected company the fact cannot be read.
  if (!given.company || !own.legalEntity || !other.legalEntity)
    return hidden(
      MOVE_CONDITION_SENTENCES.notMatched(
        given.subject,
        condition.label,
        0,
        0,
        false,
      ),
    );
  const column = q(link.relationColumn.physicalName);
  const { over } = condition;
  const stage = other.columns.find(
    (one) => one.canonicalFieldId === over?.stateFieldId,
  );
  if (over && !stage)
    throw new Error(`move condition ${condition.relationId} has no storage`);
  // The selected record and the one that booked the money each have a
  // company key. A matching UUID on either side is insufficient.
  const { rows } = await client.query<{
    stands: 'matched' | 'waits' | 'void' | 'none';
    stage: string | null;
  }>(
    `SELECT north_star_internal.bank_record_matched(o.${q(other.legalEntity.column)}, $2, o.${q(other.recordIdentity.column)}) AS stands,
            ${stage ? `o.${q(stage.physicalName)}::text` : 'NULL::text'} AS stage
       FROM north_star_module.${q(own.physicalTableName)} s
       JOIN north_star_module.${q(other.physicalTableName)} o
         ON o.tenant_id = s.tenant_id AND o.environment_id = s.environment_id
        AND o.${q(other.legalEntity.column)} = s.${q(own.legalEntity.column)}
        AND ${
          condition.here
            ? `o.${column} = s.${q(own.recordIdentity.column)} AND o.${q(other.archive.archivedAtColumn)} IS NULL`
            : `o.${q(other.recordIdentity.column)} = s.${column}`
        }
      WHERE s.tenant_id = north_star_internal.trusted_tenant_id()
        AND s.environment_id = north_star_internal.trusted_environment_id()
        AND s.${q(own.recordIdentity.column)} = $1
        AND s.${q(own.legalEntity.column)} = $3`,
    [given.recordId, condition.entityId, given.company],
  );
  // One that was made void and never matched is no money the bank could show; nor is one with
  // nothing in the books that no action leads back to posting: cancelled for good.
  const linked = rows.filter(
    ({ stands, stage }) =>
      stands !== 'void' &&
      !(stands === 'none' && stage && over?.stateIds.includes(stage)),
  );
  const open = linked.filter(({ stands }) => stands !== 'matched').length;
  if (linked.length && !open) return null;
  const may = names.mayRead(condition.readQueryId);
  const sentence = MOVE_CONDITION_SENTENCES.notMatched(
    given.subject,
    condition.label,
    linked.length,
    open,
    // How many there are is not told to who sees only their own.
    may && !names.onlyTheirs(condition.entityId),
  );
  return may && !names.onlyTheirs(condition.entityId)
    ? tells(sentence, condition.entityId, open)
    : hidden(sentence);
};

/** GREEN-TAG-1: lines whose parts were asked for and not taken, or taken and
 * no longer asked for, by the same read the Take draft decides by. */
const partsFact: Answer<'partsTaken'> = async ({
  client,
  storage,
  given,
  condition: { takeOperationId },
  names,
}) => {
  const { view } = given;
  const catalog = view.projections.operation.payload as {
    readonly operations?: readonly {
      readonly operationId: string;
      readonly lineStock?: unknown;
    }[];
  };
  const binding = LineStockBinding.parse(
    catalog.operations?.find((o) => o.operationId === takeOperationId)
      ?.lineStock,
  );
  if (given.company === null)
    throw new Error('a record with stock lines has a company');
  const target = storage as unknown as StorageTargetPayloadV1;
  const { lines, position } = await readTakePosition(client, {
    view,
    target,
    storage: new LineStockStorage(target),
    binding,
    machines: lineStockMachines(catalog, takeOperationId, binding),
    company: given.company,
    hostId: given.recordId,
  });
  // FACTS-1: the figure and the item are told by the reads they rest on.
  const { figure, item } = partsReads(takeOperationId, factCatalogs(view));
  const held = (reads: readonly FactRead[]) =>
    reads.length > 0 && reads.every(({ queryId }) => names.mayRead(queryId));
  const mayName = held(item);
  const open = position.lines.flatMap((one) => {
    const row = lines.rows.find((line) => line.id === one.lineId);
    return row &&
      (one.status.kind === 'toTake' ||
        one.status.kind === 'toDeliver' ||
        one.status.kind === 'toPutBack')
      ? [
          {
            number: row.number,
            item: mayName ? row.sku : null,
            outstanding: one.status.quantity,
            back: one.status.kind === 'toPutBack',
          },
        ]
      : [];
  });
  if (!open.length) return null;
  return figure && held(figure)
    ? tells(
        MOVE_CONDITION_SENTENCES.parts(given.subject, open),
        binding.host.lineEntity,
        open.length,
      )
    : hidden(MOVE_CONDITION_SENTENCES.partsHidden(given.subject));
};

/**
 * GREEN-TAG-1: somebody is still clocked in on the record, or on a line of it.
 * HAS-NOW-1 answers it, so that this wait and the finishing record's own never
 * contradict each other: a clock its person forgot stops neither.
 */
const clocksFact: Answer<'clocksStopped'> = async ({
  client,
  given,
  names,
}) => {
  const { has } = await hasNow(client, given.releaseId, given);
  const running = clocksToStop(has, given.recordId, given.stops ?? new Set());
  const clocks = running.length;
  if (clocks === 0) return null;
  // FACTS-1: how many is told only to a person who may read the time here;
  // the time of a line is a right of its own, so of lines no number is told.
  const onLines = running.some((one) => one.holder.recordId !== given.recordId);
  const [read] = clocksRead(given.entityId, factCatalogs(given.view));
  const told = !onLines && read && names.mayRead(read.queryId) ? clocks : null;
  const sentence = MOVE_CONDITION_SENTENCES.clocks(
    clockedOn(given.subject, whereClocked(running, given.recordId)),
    onLines && clocks > 1 ? 'several' : told,
  );
  return told === null
    ? hidden(sentence)
    : tells(sentence, given.entityId, told);
};

/** BOOKING-EDGES-1: the bookings that wait, each named by its own read. */
const bookedFact: Answer<'notBooked'> = async ({
  client,
  given,
  condition,
  names,
}) => {
  const booked = await bookingsOfRecord(
    client,
    given.releaseId,
    given.entityId,
    given.recordId,
    given.principalId,
    given.company,
  );
  // SELL-HOME-1: whatever else has it, such as a check that took it by a step.
  // A booking that handed it over is told by the booking itself.
  const now = condition.nobodyHas
    ? await hasNow(client, given.releaseId, given)
    : null;
  const holders = new Map(
    (now?.who ?? [])
      .filter(
        ({ source, holder }) =>
          // A running clock has a person; who and when is not told here.
          source !== 'clock' &&
          // What the pressing record has by its own step is what lets it go;
          // the hold is written before the move. Its booking still counts.
          !(
            source !== 'booking' &&
            holder.entityId === given.pressing?.entityId &&
            holder.recordId === given.pressing.recordId
          ) &&
          !booked.some(
            (one) => one.recordId === holder.recordId && one.state === 'inUse',
          ),
      )
      .map((one) => [one.holder.recordId, one]),
  );
  if (!booked.length && !holders.size) return null;
  const named = await names.told([
    ...booked,
    ...[...holders.values()].map(({ holder }) => holder),
  ]);
  const waiting: WaitingBooking[] = [];
  const seen: FactValue['records'][number][] = [];
  for (const one of booked) {
    const title = named(one.entityId, one.recordId)?.title ?? null;
    if (title) seen.push({ recordId: one.recordId, title, stateId: null });
    waiting.push({
      by: title ? `${names.type(one.entityId)} ${title}` : null,
      state: one.state,
      start: one.start.replace('T', ' ').slice(0, 16),
      end: one.end.replace('T', ' ').slice(0, 16) + (one.utc ? ' UTC' : ''),
    });
  }
  const having: string[] = [];
  for (const { holder, since } of holders.values()) {
    const title = named(holder.entityId, holder.recordId)?.title;
    if (!title) continue;
    seen.push({ recordId: holder.recordId, title, stateId: null });
    having.push(
      MOVE_CONDITION_SENTENCES.hasIt(
        `${names.type(holder.entityId)} ${title}`,
        `${zoned(since, now!.zone)}${now!.zone ? '' : ' UTC'}`,
      ),
    );
  }
  const told = waiting.filter((one) => one.by !== null);
  const sentence = condition.nobodyHas
    ? MOVE_CONDITION_SENTENCES.notFree(
        given.subject,
        [...having, ...told.map(MOVE_CONDITION_SENTENCES.bookedIt)],
        having.length < holders.size || told.length < waiting.length,
      )
    : MOVE_CONDITION_SENTENCES.booked(given.subject, waiting);
  if (!seen.length) return hidden(sentence);
  // Bookings of several types have no one type to name.
  const types = new Set([
    ...booked.map((one) => one.entityId),
    ...[...holders.values()].map(({ holder }) => holder.entityId),
  ]);
  const many = booked.length + holders.size;
  const all = seen.length === many;
  return tells(
    sentence,
    all && types.size === 1 ? [...types][0]! : null,
    all ? many : null,
    seen,
  );
};

/** BOOKING-EDGES-1: the record this one links to is in another state. */
const linkedFact: Answer<'linkedIn'> = async ({
  client,
  storage,
  given,
  condition,
  names,
}) => {
  const source = storage.entities.find((e) => e.entityId === given.entityId);
  const link = storage.relations.find(
    (r) =>
      r.relationId === condition.relationId &&
      r.sourceEntityId === given.entityId &&
      r.targetEntityId === condition.targetEntityId,
  );
  const target = storage.entities.find(
    (e) => e.entityId === condition.targetEntityId,
  );
  const state = target?.columns.find(
    (c) => c.canonicalFieldId === condition.targetStateFieldId,
  );
  if (!source || !link || !target || !state)
    throw new Error(`move condition ${condition.relationId} has no storage`);
  // Both records belong to one company. A link to a record that is gone,
  // archived or another company's is not met, and names nothing.
  const read = async (now: string | null) =>
    (
      await client.query<{ linked: string | null; state: string | null }>(
        `SELECT coalesce($2::uuid, s.${q(link.relationColumn.physicalName)})::text AS linked,
              t.${q(state.physicalName)}::text AS state
         FROM north_star_module.${q(source.physicalTableName)} s
         LEFT JOIN north_star_module.${q(target.physicalTableName)} t
           ON t.tenant_id = s.tenant_id AND t.environment_id = s.environment_id
          AND t.${q(target.recordIdentity.column)} = coalesce($2::uuid, s.${q(link.relationColumn.physicalName)})
          AND t.${q(target.archive.archivedAtColumn)} IS NULL
          AND t.${q(target.legalEntity!.column)} = s.${q(source.legalEntity!.column)}
        WHERE s.tenant_id = north_star_internal.trusted_tenant_id()
          AND s.environment_id = north_star_internal.trusted_environment_id()
          AND s.${q(source.recordIdentity.column)} = $1`,
        [given.recordId, now],
      )
    ).rows[0];
  let row = await read(null);
  if (row?.linked === null) return null;
  // Once its booking exchanged the linked record, the one it has now counts.
  const now = row?.linked
    ? await unitNow(
        client,
        given.releaseId,
        given,
        condition.relationId,
        condition.targetEntityId,
        row.linked,
        false,
      )
    : null;
  if (now && now !== row?.linked) row = await read(now);
  if (row?.state && condition.stateIds.includes(row.state)) return null;
  const title =
    row?.state && row.linked
      ? await names.title(condition.targetEntityId, row.linked)
      : null;
  const sentence = MOVE_CONDITION_SENTENCES.linked(
    names.type(condition.targetEntityId),
    title,
    row?.state ? names.state(condition.targetEntityId, row.state) : null,
    condition.stateIds.map((id) => names.state(condition.targetEntityId, id)),
  );
  return title && row?.state && row.linked
    ? tells(sentence, condition.targetEntityId, 1, [
        { recordId: row.linked, title, stateId: row.state },
      ])
    : hidden(sentence);
};

/** The refusal of a fact that cannot be decided at this moment. */
export const busy = (subject: string) =>
  new ModuleRuntimeInterpreterError(
    'MODULE_TRANSITION_GUARD_REFUSED',
    MOVE_CONDITION_SENTENCES.busy(subject),
  );

/**
 * FACTS-1: reads the records that hang on this one so that the answer is still
 * true when the move commits. A move that is refused locks first: this record
 * against a new one that links to it (its foreign key asks for a key lock),
 * then the ones that are there, archived ones too unless `only` leaves them
 * out, in ID order. It never waits:
 * a linked step holds the other record and waits for this one, so waiting here
 * would be a deadlock. A warning only looks.
 */
async function hangingOn<R extends QueryResultRow>(
  asked: Asked<CompiledMoveCondition>,
  relationId: string,
  sourceEntityId: string,
  columns: (
    of: Storage['entities'][number],
    column: (fieldId: string) => string,
  ) => string,
  /** Which of them, as a condition on `s` and its parameter `$2`. */
  only?: { readonly sql: string; readonly value: readonly string[] },
  /** How `s` hangs on this record, where not by a link of its own. */
  hangs?: string,
): Promise<readonly (R & { readonly id: string })[]> {
  const { client, storage, given } = asked;
  const own = storage.entities.find((e) => e.entityId === given.entityId);
  const source = storage.entities.find((e) => e.entityId === sourceEntityId);
  const link = storage.relations.find(
    (r) =>
      r.relationId === relationId &&
      (hangs !== undefined || r.sourceEntityId === sourceEntityId) &&
      r.targetEntityId === given.entityId,
  );
  if (!own || !source || !link)
    throw new Error(`move condition ${relationId} has no storage`);
  const column = (fieldId: string) => {
    const found = source.columns.find((c) => c.canonicalFieldId === fieldId);
    if (!found) throw new Error(`move condition ${fieldId} has no storage`);
    return `s.${q(found.physicalName)}`;
  };
  const locks = holdsStill(asked);
  const here = `tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()`;
  try {
    if (locks)
      await client.query(
        `SELECT 1 FROM north_star_module.${q(own.physicalTableName)}
          WHERE ${here} AND ${q(own.recordIdentity.column)} = $1
          FOR UPDATE NOWAIT`,
        [given.recordId],
      );
    const { rows } = await client.query<
      R & { readonly id: string; readonly archived: boolean }
    >(
      `SELECT s.${q(source.recordIdentity.column)}::text AS id,
              s.${q(source.archive.archivedAtColumn)} IS NOT NULL AS archived,
              ${columns(source, column)}
         FROM north_star_module.${q(source.physicalTableName)} s
        WHERE ${here} AND ${hangs ?? `s.${q(link.relationColumn.physicalName)} = $1`}
          ${only ? `AND (${only.sql})` : ''}
        ORDER BY s.${q(source.recordIdentity.column)}
        ${locks ? 'FOR SHARE NOWAIT' : ''}`,
      [given.recordId, ...(only ? [only.value] : [])],
    );
    return rows.filter((row) => !row.archived);
  } catch (error) {
    if ((error as { code?: unknown }).code === '55P03')
      throw busy(given.subject);
    throw error;
  }
}

/** PARTS-BY-SECTION-1: the records of which a live line names this one. */
function throughLines(
  storage: Storage,
  {
    throughLines: by,
  }: Extract<CompiledMoveCondition, { kind: 'linkedHereIn' }>,
  source: Storage['entities'][number],
  link: Storage['relations'][number],
): string | undefined {
  if (!by) return undefined;
  const line = storage.entities.find((e) => e.entityId === by.lineEntityId);
  const parent = storage.relations.find(
    (r) => r.relationId === by.parentRelationId,
  );
  if (!line || !parent)
    throw new Error(`move condition ${link.relationId} has no storage`);
  return `EXISTS (SELECT 1 FROM north_star_module.${q(line.physicalTableName)} l
             WHERE l.tenant_id = s.tenant_id AND l.environment_id = s.environment_id
               AND l.${q(parent.relationColumn.physicalName)} = s.${q(source.recordIdentity.column)}
               AND l.${q(link.relationColumn.physicalName)} = $1
               AND l.${q(line.archive.archivedAtColumn)} IS NULL)`;
}

/**
 * Every record that links here is in one of the wanted stages.
 *
 * It looks first and holds nothing: one that is open answers at once, however
 * many there are. Only when none is does a move that refuses hold them still
 * (`hangingOn`) and look again: the live ones, and the archived ones that are
 * not over, so that none of those is brought back meanwhile. If these are more
 * than one action may hold, one brought back counts as brought back afterwards.
 * An archived one that is over changes no answer and is never held.
 */
const linkedHereFact: Answer<'linkedHereIn'> = async (asked) => {
  const { client, storage, given, condition, names } = asked;
  const source = storage.entities.find(
    (e) => e.entityId === condition.sourceEntityId,
  );
  const link = storage.relations.find(
    (r) =>
      r.relationId === condition.relationId &&
      r.sourceEntityId ===
        (condition.throughLines?.lineEntityId ?? condition.sourceEntityId) &&
      r.targetEntityId === given.entityId,
  );
  const stage = source?.columns.find(
    (c) => c.canonicalFieldId === condition.sourceStateFieldId,
  );
  if (!source || !link || !stage)
    throw new Error(`move condition ${condition.relationId} has no storage`);
  const hangs = throughLines(storage, condition, source, link);
  const state = `s.${q(stage.physicalName)}::text`;
  const company = source.legalEntity
    ? `s.${q(source.legalEntity.column)}::text`
    : 'NULL::text';
  const live = `s.${q(source.archive.archivedAtColumn)} IS NULL`;
  const open = `COALESCE(${state} <> ALL($2::text[]), true)`;
  const from = `FROM north_star_module.${q(source.physicalTableName)} s
        WHERE s.tenant_id = north_star_internal.trusted_tenant_id()
          AND s.environment_id = north_star_internal.trusted_environment_id()
          AND ${hangs ?? `s.${q(link.relationColumn.physicalName)} = $1`}`;
  // OWN-NAMES-1: who sees only their own of them is told no others' and no
  // number that counts them.
  const onlyTheirs = names.onlyTheirs(condition.sourceEntityId);
  const say = (
    seen: FactValue['records'] | null,
    unmet: number | null = 0,
  ): FactAnswer => {
    const stage = (id: string) => names.state(condition.sourceEntityId, id);
    const sentence = MOVE_CONDITION_SENTENCES.linkedHere(
      given.subject,
      names.type(condition.sourceEntityId),
      condition.stateIds.map(stage),
      seen &&
        seen.map(({ title, stateId }) => ({ title, state: stage(stateId!) })),
      seen && unmet !== null ? unmet - seen.length : unmet,
    );
    return seen
      ? tells(sentence, condition.sourceEntityId, unmet, seen)
      : hidden(sentence);
  };
  /** Why it does not hold as the records are now, and how many there are. */
  const look = async () => {
    const { rows } = await client.query<{
      live: number;
      unmet: number;
      buried: number;
      elsewhere: boolean;
      elsewhere_unmet: boolean;
    }>(
      `SELECT count(*) FILTER (WHERE ${live})::int AS live,
              count(*) FILTER (WHERE ${live} AND ${open})::int AS unmet,
              count(*) FILTER (WHERE NOT ${live} AND ${open})::int AS buried,
              COALESCE(bool_or(${company} IS DISTINCT FROM $3::text) FILTER (WHERE ${live}), false) AS elsewhere,
              COALESCE(bool_or(${company} IS DISTINCT FROM $3::text) FILTER (WHERE ${live} AND ${open}), false) AS elsewhere_unmet
         ${from}`,
      [given.recordId, condition.stateIds, given.company],
    );
    const found = rows[0]!;
    const may = names.mayRead(condition.readQueryId);
    const told = async () => {
      if (!found.unmet && (found.live || condition.whenNone)) return null;
      if (!may || found.elsewhere_unmet) return say(null);
      const { rows: first } = await client.query<{ id: string; state: string }>(
        `SELECT s.${q(source.recordIdentity.column)}::text AS id, ${state} AS state
           ${from} AND ${live} AND ${open}
          ORDER BY s.${q(source.recordIdentity.column)}
          LIMIT ${String(onlyTheirs ? MAX_LINKED_HERE : 3)}`,
        [given.recordId, condition.stateIds],
      );
      const of = condition.sourceEntityId;
      const named = await names.told(
        first.map(({ id }) => ({ entityId: of, recordId: id })),
      );
      const theirs = first.flatMap(({ id, state: stateId }) => {
        const may = named(of, id);
        return may ? [{ recordId: id, title: may.title, stateId }] : [];
      });
      if (first.length && !theirs.length) return say(null);
      return say(
        theirs.slice(0, 3),
        theirs.length === first.length &&
          !(onlyTheirs && found.unmet > first.length)
          ? found.unmet
          : null,
      );
    };
    return { ...found, may: may && !found.elsewhere, told: await told() };
  };
  const before = await look();
  if (before.told || condition.otherwise !== 'refuse') return before.told;
  if (before.live > MAX_LINKED_HERE)
    return before.may && !onlyTheirs
      ? tells(
          MOVE_CONDITION_SENTENCES.linkedHereMany(
            given.subject,
            names.type(condition.sourceEntityId),
            before.live,
            MAX_LINKED_HERE,
          ),
          condition.sourceEntityId,
          before.live,
        )
      : say(null);
  if (asked.looks) return null;
  const held = await hangingOn(
    asked,
    condition.relationId,
    condition.sourceEntityId,
    () => 'NULL::text AS held',
    {
      sql:
        before.live + before.buried > MAX_LINKED_HERE
          ? `${live} AND $2::text[] IS NOT NULL`
          : `${live} OR ${open}`,
      value: condition.stateIds,
    },
    hangs,
  );
  const now = await look();
  // One added between the look and the lock is there now, and not yet held.
  if (!now.told && now.live !== held.length) throw busy(given.subject);
  return now.told;
};

/** Nothing is left to count on any line, by the one reader of what remains. */
const countedFact: Answer<'countedInFull'> = async (asked) => {
  const { client, given, condition, names } = asked;
  const lines = await hangingOn<{ number: string | null }>(
    asked,
    condition.relationId,
    condition.lineEntityId,
    (_of, column) =>
      `${condition.numberFieldId ? `${column(condition.numberFieldId)}::text` : 'NULL::text'} AS number`,
  );
  const may = condition.readQueryIds.every(names.mayRead);
  if (!lines.length)
    return may
      ? tells(
          MOVE_CONDITION_SENTENCES.countedNone(
            given.subject,
            condition.countedBy,
          ),
          condition.lineEntityId,
          0,
        )
      : hidden(MOVE_CONDITION_SENTENCES.countUnknown(given.subject, false));
  // Asked once for all lines of the record: revision 0 (migration 0267).
  const { rows } = await asRuntime(client, () =>
    client.query<{
      answer: Record<string, { remaining: string; unit: string } | null> | null;
    }>('SELECT platform.progress_remaining($1,$2,$3,$4,$5,0) AS answer', [
      given.releaseId,
      given.view.pointer.fence,
      condition.remainingQueryId,
      given.company,
      given.recordId,
    ]),
  );
  const answers = rows[0]!.answer;
  const counted = lines.map((line, index) => ({
    number: line.number ?? String(index + 1),
    left: answers?.[line.id] ?? null,
  }));
  // Not known is never "nothing left".
  const unknown = counted.filter((line) => line.left === null);
  if (unknown.length) {
    const sentence = MOVE_CONDITION_SENTENCES.countUnknown(
      given.subject,
      may,
      answers ? unknown.map((line) => line.number) : [],
    );
    return may ? tells(sentence, condition.lineEntityId) : hidden(sentence);
  }
  const open = counted.flatMap(({ number, left }) =>
    left!.remaining === '0' || left!.remaining.startsWith('-')
      ? []
      : [{ number, remaining: left!.remaining, unit: left!.unit }],
  );
  if (!open.length) return null;
  return may
    ? tells(
        MOVE_CONDITION_SENTENCES.counted(
          given.subject,
          condition.countedBy,
          open.sort((a, b) => Number(a.number) - Number(b.number)),
        ),
        condition.lineEntityId,
        open.length,
      )
    : hidden(MOVE_CONDITION_SENTENCES.countUnknown(given.subject, false));
};

/** FORM-GAPS-1: a text of this record, read from the row as the move leaves
 * it. Blanks and characters nobody sees are no text. CHANGE-ACT: or any other
 * value, or a link; what the action asked for is on the row by then. */
const textFact: Answer<'textGiven'> = async ({
  client,
  storage,
  given,
  condition,
}) =>
  // A link that is asked for and may stay empty.
  condition.otherwise === 'warn' ||
  (await isGiven(client, storage, given, condition))
    ? null
    : tells(
        MOVE_CONDITION_SENTENCES[condition.asked ? 'valueAsked' : 'textGiven'](
          given.subject,
          condition.fieldLabel,
        ),
        given.entityId,
      );
export async function isGiven(
  client: PoolClient,
  storage: Storage,
  given: Pick<FactSubject, 'entityId' | 'recordId' | 'company'>,
  condition: Extract<CompiledMoveCondition, { kind: 'textGiven' }>,
): Promise<boolean> {
  const own = storage.entities.find((e) => e.entityId === given.entityId);
  const column = condition.link
    ? storage.relations.find((one) => one.relationId === condition.fieldId)
        ?.relationColumn
    : own?.columns.find((c) => c.canonicalFieldId === condition.fieldId);
  if (!own || !column)
    throw new Error(`move condition ${condition.fieldId} has no storage`);
  const { rows } = await client.query<{ given: string | null }>(
    `SELECT s.${q(column.physicalName)}::text AS given
       FROM north_star_module.${q(own.physicalTableName)} s
      WHERE s.tenant_id = north_star_internal.trusted_tenant_id()
        AND s.environment_id = north_star_internal.trusted_environment_id()
        AND s.${q(own.recordIdentity.column)} = $1
        ${own.legalEntity ? `AND s.${q(own.legalEntity.column)}=$2` : ''}`,
    own.legalEntity ? [given.recordId, given.company] : [given.recordId],
  );
  const stands = rows.length === 1 ? rows[0]!.given : null;
  return condition.value ? stands !== null : showsText(stands);
}

/** The reader of what remains is granted to the runtime login, not to the role
 * a record is written in; that role is taken up again before the next write. */
export async function asRuntime<T>(
  client: PoolClient,
  run: () => Promise<T>,
): Promise<T> {
  await client.query('RESET ROLE');
  const result = await run();
  await client.query('SET LOCAL ROLE north_star_module_runtime');
  return result;
}

/** One answer for each fact of `RECORD_FACTS`; the compiler asks for it. */
export const RECORD_FACT_ANSWERS: { readonly [K in Kind]: Answer<K> } = {
  linkedIn: linkedFact,
  notBooked: bookedFact,
  linesIn: linesFact,
  partsTaken: partsFact,
  clocksStopped: clocksFact,
  linkedHereIn: linkedHereFact,
  linkedHas: (asked) => linkedHasFact(asked),
  countedInFull: countedFact,
  textGiven: textFact,
  wordsAgreed: (asked) => wordsAgreedFact(asked),
  hasLine: hasLineFact,
  bankMatched: bankMatchedFact,
  noOther: (asked) => noOtherFact(asked),
  // CLOSE-LIST-1.
  listEmpty: (asked) => listEmptyFact(asked),
  unchangedFor: (asked) => fieldChangedFact(asked),
  partsBack: partsOutFact,
  partsBilled: partsOutFact,
  creditLimit: creditLimitFact,
  billsPaid: (asked) => billsPaidFact(asked),
  planHolds: async (asked) => {
    const holds = holdsStill(asked);
    try {
      return await planHoldsFact(
        asked,
        holds
          ? async (plan) =>
              (
                await hangingOn(
                  asked,
                  plan.tripRelationId,
                  plan.entityId,
                  () => 'true AS here',
                )
              ).map(({ id }) => id)
          : null,
      );
    } catch (error) {
      if (holds && (error as { code?: unknown }).code === '55P03')
        throw busy(asked.given.subject);
      throw error;
    }
  },
  linkedActive: (asked) => linkedActiveFact(asked),
  linksAgree: (asked) => linksAgreeFact(asked),
};
