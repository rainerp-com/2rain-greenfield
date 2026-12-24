/**
 * HIRE-CORRECT-1: what a corrected hand-over or return means for charges that
 * are stored already. What was billed and credited for one booking belongs to
 * that booking; what of a credit is owed again is worked out here, to the cent,
 * and a person bills it.
 */
import { createHash } from 'node:crypto';

import type { PoolClient } from 'pg';

import {
  BookingOwnerLiveSchema,
  type BookingCorrected,
} from '../../canonical-model/src/booking-binding-schema.js';
import {
  billingEvidenceQuery,
  type BillingPlan,
} from '../../canonical-model/src/billing.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  creditedOnLines,
  type CreditReads,
  type DatedCredit,
} from './billing-credited.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  OpenItemStorage,
  type OpenItemIssueBinding,
} from './open-item-capability-executor.js';

type View = Parameters<SemanticQueryGateway['invoke']>[0];

/** The last use as a correction left it, or as it is recorded now. */
type Priced = {
  readonly booked: { readonly start: string; readonly end: string };
  readonly use?: { readonly start: string; readonly end: string };
};
export interface CorrectedUse {
  /** Every hand-over of the role was taken back. */
  readonly undone: boolean;
  /** What was billed before this change of the record was for another booking,
   * whose every hand-over was taken back. */
  readonly since: string | undefined;
  readonly states: BookingCorrected['states'];
  /** The booking that stands, and whether its unit is still out. */
  readonly booked: { readonly start: string; readonly end: string } | undefined;
  readonly out: boolean;
}

/**
 * How the use a rule bills by was put right since it was recorded, under the
 * same read that rule makes of it; null where the owner does not let it be
 * corrected, and nothing is asked there.
 */
export async function correctedUse(
  {
    view,
    queryGateway,
    company,
    recordId,
  }: {
    readonly view: View;
    readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
    readonly company: string;
    readonly recordId: string;
  },
  plan: { readonly bindings?: BillingPlan['bindings'] | undefined },
): Promise<CorrectedUse | null> {
  const source = billingEvidenceQuery(plan.bindings?.arrearsSource);
  if (
    !source ||
    !parsePinnedOperationCatalog(view.projections.operation.payload).some(
      (op) =>
        op.lifecycle === 'active' &&
        'booking' in op &&
        op.booking?.slotId === source.subjectId &&
        op.booking.operation === 'correctActuals' &&
        op.booking.records === undefined,
    )
  )
    return null;
  const query = registeredSemanticQueryFromPinnedView(view, source.queryId);
  const field =
    query && 'readModel' in query
      ? query.readModel?.resultFields.usage
      : undefined;
  if (!query || !field) return null;
  const { records } = await queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: query.queryId,
    arguments: {
      recordId,
      usage: { live: true },
      ...(query.legalEntityScope && {
        [query.legalEntityScope.operand.parameterId]:
          query.legalEntityScope.cardinality === 'exactlyOne'
            ? company
            : [company],
      }),
    },
  });
  const answer = BookingOwnerLiveSchema.parse(records[0]?.values[field]);
  const ofRole = <T extends { readonly slotId: string }>(
    rows: readonly T[] | undefined,
  ) => rows?.find((row) => row.slotId === source.subjectId);
  const [told, last] = [ofRole(answer.corrected), ofRole(answer.corrections)];
  return {
    undone: answer.undone?.includes(source.subjectId) ?? false,
    since: told?.since,
    states: told?.states ?? [],
    booked: last && {
      start: iso(last.agreed.start),
      end: iso(last.agreed.end),
    },
    out: last?.returned === null,
  };
}
const iso = (instant: string) => new Date(instant).toISOString();

interface BilledLine {
  readonly lineId: string;
  readonly cents: string;
  readonly fence: { readonly cursor: string };
}

/**
 * What of the credits given was asked for by the corrections, in cents. At
 * each correction too much stood billed by some amount: credits given from then
 * until the next one are for that, up to it. Whatever else was credited, before or beyond, was
 * for another reason and is never asked back.
 */
export async function creditedForCorrections(
  states: CorrectedUse['states'],
  lines: readonly Pick<BilledLine, 'cents' | 'fence'>[],
  credits: readonly DatedCredit[],
  priceOf: (state: CorrectedUse['states'][number]) => Promise<bigint>,
): Promise<bigint> {
  const between = (from: number, until: number) =>
    credits.reduce(
      (sum, one) =>
        Date.parse(one.at) >= from && Date.parse(one.at) < until
          ? sum + one.cents
          : sum,
      0n,
    );
  let given = 0n;
  for (const [k, state] of states.entries()) {
    const at = Date.parse(state.at);
    const next = states[k + 1];
    const billed = lines.reduce(
      (sum, line) =>
        BigInt(line.fence.cursor) < BigInt(state.cursor)
          ? sum + BigInt(line.cents)
          : sum,
      0n,
    );
    const over =
      billed -
      between(-Infinity, at) -
      (state.never ? 0n : await priceOf(state));
    const now = between(at, next ? Date.parse(next.at) : Infinity);
    if (over > 0n) given += now < over ? now : over;
  }
  return given;
}

/** The same for the lines of one rule, with the notes read; `priceOf` is the
 * whole price of the service by the review and calculation that bill. */
export async function creditsAskedFor(
  told: CorrectedUse | null,
  standing: readonly BilledLine[],
  notesOn: (lineIds: readonly string[]) => Promise<readonly DatedCredit[]>,
  priceOf: (dates: Priced) => Promise<bigint>,
): Promise<bigint> {
  const booked = told?.booked;
  if (!booked || !told.states.length || !standing.length) return 0n;
  const credits = await notesOn(standing.map((l) => l.lineId));
  if (!credits.length) return 0n;
  return creditedForCorrections(
    told.states,
    standing,
    credits,
    ({ start, end, at }) =>
      // One still out then had cost what it ran until then.
      priceOf({ booked, use: { start: iso(start), end: iso(end ?? at) } }),
  );
}

/** The mark that ties an invoice line made by hand to a record and the rule
 * that bills it. */
export const handMark = (recordId: string, planId: string) =>
  createHash('sha256')
    .update(JSON.stringify([recordId, planId]))
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();

/** What stands issued on lines made by hand that carry its mark, less
 * what credits took back of them. */
export async function billedByHand(
  client: PoolClient,
  reads: CreditReads,
  issue: OpenItemIssueBinding,
  mark: string,
  counterparties: readonly string[],
): Promise<bigint> {
  const { item } = issue;
  if (!item.lines || !counterparties.length) return 0n;
  const target = new OpenItemStorage(reads.storage).item(item);
  const { open, partiallySettled, settled } = item.states;
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ line_id: string; cents: string }>(
      `SELECT l.record_id::text AS line_id, round(l.${target.lines!.amount}*100)::text AS cents
         FROM ${target.table} h JOIN ${target.lines!.table} l
           ON (l.tenant_id,l.environment_id,l.${target.lines!.parent})=(h.tenant_id,h.environment_id,h.record_id)
        WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${target.company}=$3
          AND h.${target.counterparty}=ANY($4::uuid[]) AND h.${target.column(item.stateFieldId)}=ANY($5)
          AND h.archived_at IS NULL AND l.archived_at IS NULL
          AND strpos(upper(to_jsonb(l)::text),$6)>0`,
      [
        reads.scope.tenantId,
        reads.scope.environmentId,
        reads.scope.company,
        [...counterparties],
        [open, partiallySettled, settled],
        mark,
      ],
    ),
  );
  if (!rows.length) return 0n;
  const supplied = new Set(
    (
      await client.query<{ line_id: string }>(
        'SELECT line_id::text FROM platform.open_item_supplied_state($1)',
        [rows.map((row) => row.line_id)],
      )
    ).rows.map((row) => row.line_id),
  );
  const own = rows.filter((row) => !supplied.has(row.line_id));
  const back = await creditedOnLines(
    client,
    reads.storage,
    reads.operations,
    reads.scope,
    item.entityId,
    own.map((row) => row.line_id),
  );
  return own.reduce((sum, row) => sum + BigInt(row.cents), 0n) - back;
}
