/**
 * PARTS-2 PRESS (`docs/execution/packets/PARTS-2-PRESS.md`): what is being done
 * now, for which own companies. The two ways in that every act takes, the
 * operation gateway and the register of the engines of buttons, say it here; and
 * whatever writes underneath asks it in the transaction that writes, once the row
 * of the live version is shared, and once more before that transaction commits.
 * So an act is asked wherever it writes, and no writer keeps a list of parts.
 *
 * Nothing here names a part, a type or a page. While no part has a width there is
 * nothing to ask: no scope is opened and no statement is sent.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import { partsHaveWidth } from '../../canonical-model/src/engine-parts.js';
import type { RequestRuntimeView } from './request-runtime-view.js';

/** `null`: what it changes belongs to no company, so any of the person's counts.
 * `undefined`: whoever writes it has not said yet. */
export type PartCompanies = readonly string[] | null | undefined;

export interface PartPress {
  /** Its operation and, where a button of an engine does it, the entry's kind. */
  readonly acts: readonly string[];
  readonly view: RequestRuntimeView;
  companies: PartCompanies;
  /** Its answer was kept from before, or it is a try-out of a version that is not
   * live: it does nothing now, so nothing is asked. */
  answered: boolean;
  readonly outer: PartPress | undefined;
  /** The acts of the press that it follows by itself, in the same yes. */
  readonly because: readonly string[];
}

/** What one transaction did besides the press that opened it. */
export interface PartLedger {
  readonly presses: Set<PartPress>;
  readonly further: Map<string, PartFurther>;
}
/** A record that was moved or made by a press of something else. */
export interface PartFurther {
  readonly acts: readonly string[];
  readonly company: string | null;
  /** Made, and not pressed: what an act that ends the part makes, may be made. */
  readonly made: boolean;
  readonly by: PartPress;
}

const underWay = new AsyncLocalStorage<PartPress>();
const transaction = new AsyncLocalStorage<PartLedger>();
const following = new AsyncLocalStorage<readonly string[]>();
/** What follows by itself is pressed because of these acts, and by nobody. */
export const becauseOf = <T>(
  acts: readonly string[],
  work: () => Promise<T>,
): Promise<T> => following.run(acts, work);
/** A version that is not live is tried on records of its own: no company does it. */
const tryOut = new AsyncLocalStorage<true>();
export const tryingOut = <T>(work: () => Promise<T>): Promise<T> =>
  tryOut.run(true, work);

export const partPressNow = (): PartPress | undefined => underWay.getStore();
export const partLedgerNow = (): PartLedger | undefined =>
  transaction.getStore();

/** This press and all it stands inside of, the innermost first. */
export function pressesAround(from = underWay.getStore()): PartPress[] {
  const found: PartPress[] = [];
  for (let at = from; at; at = at.outer) found.push(at);
  return found;
}

/** Everything `work` writes is written by these acts. */
export async function duringAct<T>(
  press: Pick<PartPress, 'acts' | 'view'> & {
    readonly companies?: PartCompanies;
  },
  work: () => Promise<T>,
): Promise<T> {
  if (!partsHaveWidth() || tryOut.getStore()) return work();
  const now: PartPress = {
    acts: [...new Set(press.acts)],
    view: press.view,
    companies: press.companies?.length === 0 ? null : press.companies,
    answered: false,
    outer: underWay.getStore(),
    because: following.getStore() ?? [],
  };
  const value = await underWay.run(now, work);
  // It joined a transaction that is still open: that one asks before it commits.
  // A press that was refused wrote nothing there and is not asked again.
  transaction.getStore()?.presses.add(now);
  return value;
}

/** The writer of a record knows its company only once it has read it. */
export function pressIsOf(company: string | null): void {
  const press = underWay.getStore();
  if (press && press.companies === undefined)
    press.companies = company === null ? null : [company];
}
/** The press now under way does nothing by itself: `PartPress.answered`. */
export function pressWasAnswered(): void {
  const press = underWay.getStore();
  if (press) press.answered = true;
}

/** What tells of a refusal is written whatever was refused. */
export const outsideAnyAct = <T>(work: () => Promise<T>): Promise<T> =>
  underWay.getStore() ? underWay.exit(work) : work();

/** Every transaction of a request runs in one; null while nothing is asked. */
export function withPartLedger<T>(
  run: (ledger: PartLedger | null) => Promise<T>,
): Promise<T> {
  if (!partsHaveWidth() || tryOut.getStore()) return run(null);
  const ledger: PartLedger = { presses: new Set(), further: new Map() };
  return transaction.run(ledger, () => run(ledger));
}

/** A press that a part does not let through: nothing was saved. */
export class PartAwayError extends Error {
  override readonly name = 'PartAwayError';
  readonly code = 'MODULE_PART_AWAY' as const;
}
/** Somebody begins or ends a part, or a version goes live, at this very moment. */
export class PartBusyError extends Error {
  override readonly name = 'PartBusyError';
  readonly code = 'MODULE_PART_BUSY' as const;
  readonly retryable = true as const;
  constructor(options?: ErrorOptions) {
    super(
      'The parts of the company are being changed right now. Nothing was saved, press again.',
      options,
    );
  }
}

/** The refusal itself, also where a writer carries it as its own. */
const carried = (error: unknown, code: string): Error | null => {
  for (let at = error, depth = 0; at && depth < 4; depth += 1) {
    if (
      at instanceof Error &&
      (at as { readonly code?: unknown }).code === code
    )
      return at;
    at = (at as { readonly cause?: unknown }).cause;
  }
  return null;
};
/** What a person is told where a part did not let it through, else null. */
export const partAwaySentence = (error: unknown): string | null =>
  carried(error, 'MODULE_PART_AWAY')?.message ?? null;
export const isPartBusy = (error: unknown): boolean =>
  carried(error, 'MODULE_PART_BUSY') !== null;

/** One part that one of the acts is of, in one company. */
export interface PartOfAct {
  readonly act: string;
  readonly part: string;
  readonly label: string;
  /** The act ends something of this part; one that is not said to, starts. */
  readonly finishes: boolean;
  /** `any`: what the act changes belongs to no company. */
  readonly state: string;
}

const AWAY = (label: string) =>
  new PartAwayError(
    `This belongs to “${label}”, which this company does not have.`,
  );
const ENDING = (label: string) =>
  new PartAwayError(
    `“${label}” is ending: nothing new begins. What is open can still be finished.`,
  );
/** The same refusal where the database gave it (`part_required`), or null. */
export function partRefusedInSql(error: unknown): PartAwayError | null {
  const { message, detail } = (error ?? {}) as {
    readonly message?: unknown;
    readonly detail?: unknown;
  };
  return typeof detail !== 'string'
    ? null
    : message === 'part.away'
      ? AWAY(detail)
      : message === 'part.ending'
        ? ENDING(detail)
        : null;
}

/**
 * The one judgement. What is not `there` or `ending` is refused: an answer that
 * nobody knows is never "there". `by`: the acts of the press that made it, for a
 * record that was made and not pressed.
 */
export function partRefusal(
  found: readonly PartOfAct[],
  acts: readonly string[],
  by: readonly string[] = [],
): PartAwayError | null {
  const ends = (part: string) =>
    found.some(
      (one) => one.part === part && one.finishes && by.includes(one.act),
    );
  for (const { act, part, label, finishes, state } of found) {
    if (!acts.includes(act) || state === 'there') continue;
    if (state !== 'ending') return AWAY(label);
    if (!finishes && !ends(part)) return ENDING(label);
  }
  return null;
}
