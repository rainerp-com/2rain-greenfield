import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import {
  billingEvidenceQuery,
  BILLING_LINE_WORDS_LIMIT,
  type AuthoredBillingPlan,
} from '../../canonical-model/src/billing.js';
import { BillingReviewRefusal } from '../../canonical-model/src/billing-evidence.js';
import { billedWithin } from '../../canonical-model/src/billing-family.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { readEach } from './charge-page.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { nameOf } from './priced-names.js';
import { nameFieldOf } from './time-clock.js';

/**
 * SEVERAL-UNITS-1: the lines one Generate charges bills together with their
 * record. Each line is reviewed, covered and fenced as a record of its own is
 * (`reviewChargeBinding`); here stands only what belongs to them together:
 * which lines there are, what each is called, which of them is left out
 * without holding up the others, and what each invoice line says.
 */
type BilledEntity = StorageTargetPayloadV1['entities'][number];

/** The most lines of one record that are billed together. One call locks all
 * their bookings, which the database takes 128 of. */
export const MOST_LINES = 120;
/** More lines than that are refused in words, never cut. */
export const tooManyLines = (label = 'lines') =>
  `This record has more than ${String(MOST_LINES)} ${label} that are billed together. Put the rest on a record of their own.`;

export interface LineTable {
  readonly entity: BilledEntity;
  /** The column of a line that names its record. */
  readonly parent: string;
}

/** The line table a plan drafted with its record bills. */
export function lineTableOf(
  storage: StorageTargetPayloadV1,
  plan: Pick<AuthoredBillingPlan, 'bindings'>,
): (LineTable & { readonly recordEntityId: string }) | undefined {
  const within = billedWithin(plan);
  const relation = storage.relations.find(
    (r) => r.relationId === within?.relationId,
  );
  const entity = storage.entities.find(
    (e) => e.entityId === relation?.sourceEntityId,
  );
  return relation && entity?.legalEntity
    ? {
        entity,
        parent: relation.relationColumn.physicalName,
        recordEntityId: relation.targetEntityId,
      }
    : undefined;
}

export interface BilledLine {
  readonly record: string;
  readonly recordId: string;
  readonly revision: number;
  readonly archived: boolean;
  /** Its own name; its place when it has none. */
  readonly name: string;
}

/** The lines of some records, each record's by ID: the order they are locked
 * in. Removed ones too: a draft may still carry their charges. */
export async function billedLines(
  client: PoolClient,
  view: RequestRuntimeView,
  { entity, parent }: LineTable,
  scope: {
    readonly tenantId: string;
    readonly environmentId: string;
    readonly company: string;
  },
  records: readonly string[],
): Promise<readonly BilledLine[]> {
  const named = nameFieldOf(view, entity.entityId);
  const column = (fieldId: string | null) =>
    entity.columns.find((c) => c.canonicalFieldId === fieldId)?.physicalName;
  const name = column(named);
  const number = column(
    `${entity.entityId.replace(':entity.', ':field.')}_line_number`,
  );
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{
      record: string;
      record_id: string;
      revision: string;
      archived: boolean;
      name: string | null;
      number: string | null;
    }>(
      `SELECT ${identifier(parent)}::text AS record, record_id::text, revision::text, archived_at IS NOT NULL AS archived,
              ${name ? `${identifier(name)}::text` : 'NULL'} AS name, ${number ? `${identifier(number)}::text` : 'NULL'} AS number
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${identifier(entity.legalEntity!.column)}=$3
          AND ${identifier(parent)} = ANY($4::uuid[])
        ORDER BY ${identifier(parent)}, record_id`,
      [scope.tenantId, scope.environmentId, scope.company, [...records]],
    ),
  );
  return rows.map((row) => ({
    record: row.record,
    recordId: row.record_id,
    revision: Number(row.revision),
    archived: row.archived,
    name:
      row.name?.trim() ||
      (row.number ? `line ${row.number}` : 'a line without a name'),
  }));
}

interface UsedUnit {
  readonly record: string;
  readonly unit_type: string;
  readonly unit: string;
}
/** The things handed over for some lines, each line's in the order they went
 * out; a line without one was not handed over. */
export const usedUnits = async (
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  generate: string,
  lines: readonly Pick<BilledLine, 'recordId'>[],
): Promise<readonly UsedUnit[]> =>
  lines.length
    ? (
        await client.query<UsedUnit>(
          'SELECT record::text, unit_type, unit::text FROM platform.billing_used_units($1,$2,$3,$4)',
          [
            view.release.releaseId,
            company,
            generate,
            lines.map(({ recordId }) => recordId),
          ],
        )
      ).rows
    : [];

/** What the lines are called on a page and on an invoice: a line's own name
 * and the things that were handed over for it, in that order ("Unit 1, P-1",
 * and after an exchange "Unit 1, P-1, then P-3"). A thing the person may not
 * read is not named. Never asked while a read of its own is open. */
export async function lineNames(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  company: string,
  lines: readonly Pick<BilledLine, 'recordId' | 'name'>[],
  units: readonly UsedUnit[],
): Promise<ReadonlyMap<string, string>> {
  const used = new Map<string, string[]>();
  const typeOf = new Map<string, string>();
  for (const { unit, unit_type } of units)
    if (!typeOf.has(unit)) typeOf.set(unit, unit_type);
  const known = await readEach([...typeOf.keys()], async (unit) => {
    const queryId = pinnedRecordReadQuery(view, typeOf.get(unit)!)?.queryId;
    const nameFieldId = nameFieldOf(view, typeOf.get(unit)!);
    return queryId && nameFieldId
      ? nameOf(view, gateway, { queryId, nameFieldId }, unit, company)
      : null;
  });
  for (const { record, unit } of units) {
    const name = known.get(unit);
    if (name) used.set(record, [...(used.get(record) ?? []), name]);
  }
  return new Map(
    lines.map(({ recordId, name }) => {
      const [first, ...then] = (used.get(recordId) ?? []).filter(
        (one, k, all) => one !== all[k - 1],
      );
      return [
        recordId,
        [
          name,
          ...(first && first !== name ? [first] : []),
          ...then.map((one) => `then ${one}`),
        ].join(', '),
      ];
    }),
  );
}

/** "1 to 4 June 2027", in the days of the rule's own zone. */
export function periodInWords(
  zone: string,
  line: { readonly periodStart: string; readonly periodEnd: string },
): string {
  const parts = (at: string) => {
    const found = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).formatToParts(new Date(at));
    const of = (type: string) => found.find((p) => p.type === type)!.value;
    return [of('day'), of('month'), of('year')] as const;
  };
  const [from, to] = [parts(line.periodStart), parts(line.periodEnd)];
  const end = to.join(' ');
  if (from.join() === to.join()) return end;
  const start =
    from[2] !== to[2]
      ? from.join(' ')
      : from[1] !== to[1]
        ? from.slice(0, 2).join(' ')
        : from[0];
  return `${start} to ${end}`;
}

/** What an invoice line of a unit says: which one, when, and then as many
 * whole sentences of why it costs that as there is room for. */
export function unitWords(
  name: string,
  period: string,
  reason: string | undefined,
): string {
  // The period is never cut off; a name that long is.
  const room = BILLING_LINE_WORDS_LIMIT - period.length - 3;
  const lead = `${name.length > room ? `${name.slice(0, room - 1)}…` : name}, ${period}`;
  let words = lead;
  for (const sentence of reason?.match(/[^.]+(?:\.(?!\s|$)[^.]*)*(?:\.|$)/gu) ??
    []) {
    const more = `${words}${words === lead ? '. ' : ' '}${sentence.trim()}`;
    if (more.length > BILLING_LINE_WORDS_LIMIT) break;
    words = more;
  }
  return words;
}

/** Why a line whose rule bills a hand-over has nothing due. */
export const NOT_HANDED_OVER = 'It is not handed over yet.';
export const billsUse = (plan: Pick<AuthoredBillingPlan, 'bindings'>) =>
  billingEvidenceQuery(plan.bindings?.arrearsSource) !== undefined;

const NOT_BEGUN_ERROR =
  'Billing requires one identifiable actual engagement in its subject: none has use';
export const hasNotBegun = (error: unknown): boolean =>
  error instanceof Error && error.message === NOT_BEGUN_ERROR;

/**
 * Why a line is left out while the others are billed, or null: then whatever
 * is wrong with it stops the whole press. The list is short and closed: its
 * time has not begun and nothing of it is billed, its hand-over was taken back
 * or it was back before its start, or it is in a stage that is not billed.
 */
export function leftOutWhy(
  error: unknown,
  stopped: string | null,
  stillIssued: boolean,
): string | null {
  if (stopped !== null) return stopped;
  if (
    error instanceof BillingReviewRefusal &&
    ['billing.returnedBeforeStart', 'billing.neverHandedOver'].includes(
      error.code,
    )
  )
    return error.sentence ?? 'There is nothing to charge for it.';
  return hasNotBegun(error) && !stillIssued ? NOT_HANDED_OVER : null;
}
