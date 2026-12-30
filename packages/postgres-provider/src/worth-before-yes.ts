/**
 * CURRENCY-1: THE RATE A PERSON READ IS THE RATE THAT IS BOOKED, or nothing is, and they are
 * asked anew. One reading of what an amount is worth at home, for every press that says it
 * before the yes, and the comparison behind the locks: inside the transaction that books,
 * after the entry is written, because its writer keeps every rate of the company as it is
 * until the end. A comparison before that transaction proves nothing: a rate typed in between
 * lands exactly there.
 */
import type { Pool, PoolClient } from 'pg';

import {
  worthChanged,
  worthWords,
  type CurrencyWorth,
} from '../../canonical-model/src/currency-words.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { TickFiguresChanged } from '../../runtime/src/tick-engine.js';
import {
  commitConfirmedSteps,
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';

/** What would have been booked is not what was read. Nothing was booked. */
export class WorthChanged extends TickFiguresChanged {
  readonly sentence: string;
  constructor(now: readonly string[]) {
    super('what is booked is worth something else than was read');
    this.sentence = worthChanged(now);
  }
}
/** Throws where the words that were read are not those of what is booked. */
export function requireWorthRead(
  read: readonly string[],
  now: readonly string[],
): void {
  if (JSON.stringify(read) !== JSON.stringify(now))
    throw new WorthChanged(
      now.length ? now : ['It is in the money of the books.'],
    );
}

export interface Abroad {
  readonly company: string;
  readonly currency: string;
  readonly day: string;
  /** A decimal without a sign. */
  readonly amount: string;
  /** The operation that books it, whose right also opens this; else that of a journal. */
  readonly operationId?: string;
}
export async function worthOn(
  client: PoolClient,
  { company, currency, day, amount, operationId }: Abroad,
): Promise<CurrencyWorth | null> {
  return (
    await client.query<{ told: CurrencyWorth | null }>(
      'SELECT platform.currency_worth_read($1,$2,$3,$4,$5) AS told',
      [company, currency, day, amount, operationId ?? null],
    )
  ).rows[0]!.told;
}
/** With the rate it takes that day; null in the money of the books. */
export const worthAtHome = (
  pool: Pool,
  view: RequestRuntimeView,
  asked: Abroad,
): Promise<CurrencyWorth | null> =>
  withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client) => worthOn(client, asked),
  );
export const wordsAtHome = (
  currency: string,
  worth: CurrencyWorth | null,
): readonly string[] => (worth ? [worthWords(currency, worth)] : []);

/** A press of one operation that says a worth before its yes: done, then compared, all in one
 * transaction. */
export function pressAtWorth<T>(
  pool: Pool,
  view: RequestRuntimeView,
  requestKey: string,
  asked: Abroad,
  read: CurrencyWorth,
  press: (child: RequestRuntimeView) => Promise<T>,
): Promise<T> {
  const context = trustedContextForRequestRuntimeView(view);
  return commitConfirmedSteps(pool, context, requestKey, async () => {
    const done = await withConfirmedStepRequest(
      view,
      openedRecordKey(requestKey, 'press request'),
      press,
    );
    await withRecordWrite(pool, context, async (client) =>
      requireWorthRead(
        wordsAtHome(asked.currency, read),
        wordsAtHome(asked.currency, await worthOn(client, asked)),
      ),
    );
    return done;
  });
}
