/**
 * DEMAND-1, was it right: each expected number whose week or month is over,
 * against what came. The number that counted when that time began is judged: it
 * is worked out again from the stored records of the writes, so one that was
 * kept, changed or archived afterwards says nothing of it.
 */
import type { Pool } from 'pg';

import {
  countedAt,
  mostShort,
  timeAfter,
  timeOf,
  TIMES_A_YEAR,
  type NumberHistory,
  type NumberMaker,
  type NumberWrite,
} from '../../canonical-model/src/expected-need.js';
import type { ExpectedNumbers } from '../../canonical-model/src/expected-design.js';
import {
  exactDecimal,
  exactUnits,
} from '../../canonical-model/src/buying-orders.js';
import { dayAfter } from '../../canonical-model/src/enough.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import {
  readHistories,
  readPast,
  readReal,
  runningTime,
  thingsOf,
  type ExpectedQueries,
} from './expected-read.js';
import { moduleRead } from './stock-numbers-read.js';

export interface JudgedNumber {
  readonly thing: string;
  readonly from: string;
  readonly recordId: string;
  readonly likely: string;
  readonly came: string;
  /** What came less what was expected. */
  readonly miss: bigint;
  readonly maker: NumberMaker;
  readonly method: string | null;
}
export interface JudgedThing {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
  readonly leadDays: number | null;
  readonly numbers: readonly JudgedNumber[];
  /** The most that a spare amount would have had to cover. */
  readonly short: string;
}
/** At most a year back: what was expected before says little of today. */
export async function readJudged(
  pool: Pool,
  queries: ExpectedQueries,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
  company: string,
  instant: Date,
): Promise<ReadonlyMap<string, JudgedThing>> {
  const { every } = numbers;
  const running = await runningTime(pool, view, company, numbers, instant);
  const froms = Array.from({ length: TIMES_A_YEAR[every] }, (_, at) =>
    timeAfter(running.from, every, at - TIMES_A_YEAR[every]),
  );
  const back = (day: string) =>
    Math.round((Date.parse(day) - Date.parse(running.today)) / 86_400_000);
  const starts = await moduleRead(pool, view, (client) =>
    readCompanyCivilDays(client, company, instant, froms.map(back)),
  );
  const times = froms.map((from) => ({
    from,
    began: new Date(starts.get(back(from))!.start),
  }));
  const things = await thingsOf(
    pool,
    view,
    target,
    numbers.thingEntityId,
    company,
  );
  const units = new Map([...things].map(([id, { unit }]) => [id, unit]));
  const histories = await readHistories(pool, view, target, numbers, company);
  // What the numbers stand for, where orders are named; else their own past.
  const came = new Map<string, bigint>();
  const add = (thing: string, from: string, quantity: string) => {
    const key = `${thing} ${from}`;
    came.set(key, (came.get(key) ?? 0n) + exactUnits(quantity));
  };
  const uncounted = new Set<string>();
  if (numbers.eats.length || numbers.everything) {
    const read = await readReal(
      pool,
      queries,
      view,
      target,
      numbers,
      company,
      running,
      units,
      times,
    );
    for (const id of read.uncounted.keys()) uncounted.add(id);
    for (const { itemId, day, quantity, makes, written } of read.real) {
      const lead = makes === undefined ? 0 : things.get(makes)?.leadDays;
      // Its parts are needed when the making starts, as the plan has it; written
      // after that, or without a day, they are of the time it was written in.
      const start =
        day === null || lead === null || lead === undefined
          ? null
          : timeOf(dayAfter(day, -lead), every);
      const on =
        start === null || (written && written > start) ? written : start;
      if (on && on < running.from) add(itemId, on, quantity);
    }
  } else
    for (const [thing, past] of await readPast(
      pool,
      queries,
      view,
      target,
      numbers,
      company,
      running.from,
      units,
    )) {
      if (past.uncounted !== null) uncounted.add(thing);
      for (const [from, sum] of past.sums)
        add(thing, from, sum.startsWith('-') ? '0' : sum);
    }
  const found = new Map<string, JudgedThing>();
  for (const [thing, own] of histories) {
    const known = things.get(thing);
    if (!known || uncounted.has(thing)) continue;
    const judged = times.map(({ from, began }): JudgedNumber | null => {
      const one = countedAt(own, every, thing, from, began.toISOString());
      if (!one) return null;
      const real = came.get(`${thing} ${from}`) ?? 0n;
      return {
        thing,
        from,
        recordId: one.recordId,
        likely: exactDecimal(exactUnits(one.likely)),
        came: exactDecimal(real),
        miss: real - exactUnits(one.likely),
        maker: one.maker,
        method: one.method,
      };
    });
    const all = judged.filter((one) => one !== null);
    if (!all.length) continue;
    // Goods are on the way for so many weeks or months, begun ones too.
    const days = every === 'week' ? 7 : 28;
    found.set(thing, {
      id: thing,
      ...known,
      numbers: all,
      short: exactDecimal(
        mostShort(
          judged.map((one) => one?.miss ?? null),
          Math.ceil((known.leadDays ?? 0) / days),
        ),
      ),
    });
  }
  return found;
}
export type { NumberHistory, NumberWrite };
