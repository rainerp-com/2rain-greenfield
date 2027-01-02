/**
 * PICK-2: one company whose books are opened and filled by hand, for a test that
 * presses an act of the ledger twice: as it is today, and by its choices.
 */
import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import type { ReadLedger } from '../../packages/postgres-provider/src/journal-by-hand-behavior.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease, type Row } from './company-rule-fixture.js';
import { booksOf } from './config-papers-world.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
} from './config-world.js';

export interface BehaviorLedger {
  readonly at: ConfigWorld;
  readonly driver: ConfigDriver;
  readonly books: ReturnType<typeof booksOf>;
  readonly read: ReadLedger;
}
export const withLedger = (
  name: string,
  design: Row,
  work: (ledger: BehaviorLedger) => Promise<void>,
): Promise<void> =>
  withConfigWorld(name, design, hireRelease(design), (at) => {
    const books = booksOf(at);
    return work({
      at,
      books,
      driver: new ConfigDriver(at, design, checkConfig(design), true),
      read: (sql, values) => books.trusted([sql, values]),
    });
  });

/** Another company, whose books began and are kept in other money. Made before
 * the company itself, so that whoever reads without naming it finds this one. */
export const sisterFirst = (
  books: BehaviorLedger['books'],
  sister: string,
): Promise<unknown> =>
  books.trusted(
    ['SELECT north_star_internal.ledger_provision_company($1)', [sister]],
    [
      `UPDATE platform.ledger_companies SET books_start='2020-01-01', home_currency='EUR' WHERE company_id=$1`,
      [sister],
    ],
    ['SELECT north_star_internal.ledger_provision_company($1)', [COMPANY]],
  );

/** A press that was refused, by the code alone. */
export class Refusal extends Error {}
export const codeOf = (said: string): string =>
  /\b(?:ledger|noBillYet|calendar|bank|fixedAsset)\.\w+/u.exec(said)?.[0] ??
  said.split(':')[0]!;
export const refused = (error: unknown): never => {
  const { code, message, cause } = error as Error & { code?: string };
  throw new Refusal(
    codeOf(
      `${String(code)}: ${message} ${cause instanceof Error ? cause.message : ''}`,
    ),
  );
};
/** What came of it: “went”, or the code it was refused by. */
export const outcomeOf = (work: Promise<unknown>): Promise<string> =>
  work.then(
    () => 'went',
    (error: unknown) => {
      if (error instanceof Refusal) return error.message;
      const { code } = error as { code?: unknown };
      if ((error as Error).name === 'BehaviorRefusal') return String(code);
      throw error;
    },
  );

/** The same cases every time: one of some, and mostly the usual one. */
export function seeded(from: number) {
  let seed = from;
  const dice = <T>(some: readonly T[]): T => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return some[Math.floor((seed / 2 ** 32) * some.length)]!;
  };
  return {
    dice,
    /** One in nine is another one than the first. */
    mostly: <T>(usual: T, ...others: readonly T[]): T =>
      dice([0, 0, 0, 0, 0, 0, 0, 0, 1]) ? dice(others) : usual,
  };
}
