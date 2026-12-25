/**
 * RHYTHM-CUSTOMER-1: how often one record is billed under a price rule that
 * lets the record or its customer say it. The rule is
 * `canonical-model/billing-rhythm.ts`; the database reads who says what
 * (`billing_rhythm_said`, migration 0327): the customer as they stood when the
 * record was agreed, the record and the one it belongs to as they stand. This
 * is the one place that says "as the customer says": the review asks it before
 * it reads anything of a plan's schedule, so Generate, the page, a list, the
 * units of one order and the daily run cannot differ.
 *
 * It locks nothing. What the record says is held by the record's own revision,
 * and what its customer said when it was agreed cannot change any more.
 */
import type { Pool } from 'pg';

import {
  readRhythm,
  rhythmWords,
  type RhythmFields,
  type RhythmSay,
  type RhythmValues,
} from '../../canonical-model/src/billing-rhythm.js';
import {
  withRhythm,
  type AuthoredBillingPlan,
} from '../../canonical-model/src/billing.js';
import { BillingReviewRefusal } from '../../canonical-model/src/billing-evidence.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { pageBatchedRead, rowRead } from './charge-page.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { withTrustedRequestRead } from './request-context.js';
import { mayRead } from './supplied-line-words.js';

/** The answer that counts for one record, and whose it is. */
export interface RhythmSaid {
  readonly answer: RhythmSay;
  readonly by: RhythmFields;
}
interface SaidRow {
  readonly record: string;
  readonly customer: string;
  readonly says: readonly RhythmValues[];
}
const keyOf = (record: string, customer: string) => `${record} ${customer}`;

/** The first of the records asked that says something; null: the company. */
export function firstToSay(
  rhythm: {
    readonly records: readonly RhythmFields[];
    readonly customer: RhythmFields;
  },
  says: readonly RhythmValues[],
): RhythmSaid | null {
  const asked = [...rhythm.records, rhythm.customer];
  if (says.length !== asked.length)
    throw new Error('A rhythm was not read of everybody asked');
  for (const [at, by] of asked.entries()) {
    const read = readRhythm(says[at]!);
    if (read.status === 'refused')
      throw new BillingReviewRefusal(
        'billing.rhythmUnclear',
        'A record says two things about how often it is billed, or none that holds',
        `The ${by.name} ${read.why}.`,
      );
    if (read.status === 'said') return { answer: read.answer, by };
  }
  return null;
}

/** The plan as this record is billed under it. A plan nobody but the company
 * answers for is the very same object, and nothing is read. */
export async function planByRhythm<P extends AuthoredBillingPlan>(
  pool: Pool,
  view: RequestRuntimeView,
  plan: P,
  /** The canonical text of its pricing plan, as the terms are asked by. */
  pricing: string,
  of: {
    readonly company: string;
    readonly recordId: string;
    readonly customerId: string;
  },
): Promise<{ readonly plan: P; readonly said: RhythmSaid | null }> {
  const rhythm = plan.bindings?.rhythm;
  if (!rhythm) return { plan, said: null };
  const key = keyOf(of.recordId, of.customerId);
  const read = (keys: readonly string[]) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const pairs = keys.map((one) => one.split(' '));
        const { rows } = await client.query<SaidRow>(
          'SELECT record::text, customer::text, says FROM platform.billing_rhythm_said($1,$2,$3,$4,$5)',
          [
            view.release.releaseId,
            of.company,
            pricing,
            pairs.map(([record]) => record),
            pairs.map(([, customer]) => customer),
          ],
        );
        return new Map(
          rows.map((row) => [keyOf(row.record, row.customer), row.says]),
        );
      },
    );
  const scope = `billing-rhythm:${view.requestId}:${view.release.releaseId}:${of.company}:${pricing}`;
  const says = await rowRead(`${scope}:${key}`, () =>
    pageBatchedRead<readonly RhythmValues[]>(scope, key, read, async () =>
      (await read([key])).get(key)!,
    ),
  );
  const said = firstToSay(rhythm, says);
  return { plan: said ? withRhythm(plan, said.answer) : plan, said };
}

/** Whether a person may read where an answer stands. */
export const mayReadRhythm = async (
  view: RequestRuntimeView,
  queries: object,
  company: string,
  by: RhythmFields,
): Promise<boolean> =>
  'previewEligibility' in queries &&
  mayRead(
    view,
    queries as Pick<SemanticQueryGateway, 'previewEligibility'>,
    company,
    // Asked by its record type alone.
    { entityId: by.entityId } as Parameters<typeof mayRead>[3],
    [by.daysFieldId, by.dayFieldId, by.doneFieldId],
  );

/** "Billed every 28 days, as the Customer says." Without the right to read who
 * said it, only how often. */
export const rhythmSaidWords = (
  { answer, by }: RhythmSaid,
  mayRead: boolean,
): string =>
  `Billed ${rhythmWords(answer)}${mayRead ? `, as the ${by.name} says` : ''}.`;
