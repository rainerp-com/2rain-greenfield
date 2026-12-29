import { AsyncLocalStorage } from 'node:async_hooks';

import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { withinTime } from '../../../packages/runtime/src/request-deadline.js';

/** MENU-COUNT-1: a number beside an entry of the menu, as it is written. */
export interface MenuCountShown {
  /** What stands there. */
  readonly text: string;
  /** The whole number, on hover and for a screen reader. */
  readonly full: string;
}
export type MenuCountsShown = Readonly<Record<string, MenuCountShown>>;

/** More than this is written "99+". */
const MOST_WRITTEN = 99;

/** The words of a counted card; null where nothing is to stand there. */
export function menuCountShown(
  card: {
    readonly value: string | null;
    readonly note?: string;
    readonly partly?: true;
  },
  zero: boolean,
): MenuCountShown | null {
  const count = Number(card.value ?? Number.NaN);
  if (!Number.isSafeInteger(count) || (count === 0 && !zero)) return null;
  const more = count > MOST_WRITTEN;
  return {
    text: `${String(more ? MOST_WRITTEN : count)}${more || card.partly ? '+' : ''}`,
    full: `${String(count)}${card.note ? `. ${card.note}` : ''}`,
  };
}

/** Numbers this young are shown again and not asked again. */
export const MENU_COUNTS_YOUNG_MS = 20_000;
/** How many sign-ins are remembered; the oldest goes first. */
const MOST_SESSIONS = 5_000;

/** The numbers of a menu and how long ago they were asked. */
export interface KeptMenuCounts {
  readonly age: number;
  readonly counts: MenuCountsShown;
}
interface Person {
  /** Moves with each press: what was being counted meanwhile is not kept. */
  presses: number;
  kept?: {
    readonly for: string;
    readonly at: number;
    readonly counts: MenuCountsShown;
  };
}

/**
 * The numbers each person was last shown, so that going from page to page asks
 * for none. One set for each person, for one sign-in, company, design and state
 * of the rights: any other of these finds nothing, and what was kept goes.
 * Whatever a person presses, in any window, takes it away too.
 */
export class MenuCountMemory {
  readonly #people = new Map<string, Person>();
  readonly #sessions = new Map<string, string>();
  constructor(private readonly now: () => number = () => performance.now()) {}

  static #person = (view: RequestRuntimeView) =>
    JSON.stringify([view.tenantId, view.environmentId, view.principalId]);
  static #for = (
    view: RequestRuntimeView,
    session: string,
    company: string | null,
  ) =>
    JSON.stringify([
      session,
      company,
      view.release.contentHash,
      view.pointer.fence,
      view.entryPolicyVersion,
    ]);

  #of(view: RequestRuntimeView, session: string): Person {
    const key = MenuCountMemory.#person(view);
    this.#sessions.delete(session);
    this.#sessions.set(session, key);
    if (this.#sessions.size > MOST_SESSIONS) {
      const [oldest, whose] = this.#sessions.entries().next().value!;
      this.#sessions.delete(oldest);
      this.#people.delete(whose);
    }
    let person = this.#people.get(key);
    if (!person) this.#people.set(key, (person = { presses: 0 }));
    return person;
  }

  /** What may be shown at once, or null when it has to be asked. */
  recall(
    view: RequestRuntimeView,
    session: string,
    company: string | null,
  ): KeptMenuCounts | null {
    const person = this.#of(view, session);
    const { kept } = person;
    if (!kept) return null;
    const age = this.now() - kept.at;
    if (
      kept.for !== MenuCountMemory.#for(view, session, company) ||
      age >= MENU_COUNTS_YOUNG_MS
    ) {
      delete person.kept;
      return null;
    }
    return { age: Math.round(age), counts: kept.counts };
  }

  /** Numbers are being asked for; the answer is handed to what this returns. */
  asking(
    view: RequestRuntimeView,
    session: string,
    company: string | null,
  ): (counts: MenuCountsShown) => void {
    const person = this.#of(view, session);
    const { presses } = person;
    // As old as the moment before the first of them was asked.
    const at = this.now();
    return (counts) => {
      if (person.presses === presses)
        person.kept = {
          for: MenuCountMemory.#for(view, session, company),
          at,
          counts,
        };
    };
  }

  /** The person of this sign-in pressed something. */
  pressed(session: string): void {
    const person = this.#people.get(this.#sessions.get(session) ?? '');
    if (!person) return;
    person.presses += 1;
    delete person.kept;
  }
}

/** One for the program, as the companies people chose last are. */
export const menuCountMemory = new MenuCountMemory();
/** The sign-in a request came with, for whatever page it draws. */
export const menuSession = new AsyncLocalStorage<string>();
export const sessionNow = (): string => menuSession.getStore() ?? '';

/**
 * How many menus the whole program counts at once, for all people together,
 * each one number after the other. One: with two of them a save beside twenty
 * people took half as long again (MENU-COUNT-1, record). The numbers wait.
 */
const MENUS_AT_ONCE = 1;
/** The longest one number may take; without it the entry stands alone. */
const MENU_COUNT_MS = 2_000;
/** The longest one menu may take, so that a slow one holds up nobody long. */
const MENU_MS = 6_000;
/** The longest a menu waits for its turn; then it stays without numbers. */
const TURN_MS = 60_000;
/** The longest one menu stands back for presses, for all its numbers together. */
const STAND_BACK_MS = 300;

/** So many pieces of work at a time, in the order they came. */
export class Turns {
  #running = 0;
  readonly #waiting: (() => void)[] = [];
  constructor(private readonly atOnce: number) {}

  /** The work, or null when it is not wanted any more once its turn comes. */
  async take<T>(
    wanted: () => boolean,
    work: () => Promise<T>,
  ): Promise<T | null> {
    if (this.#running >= this.atOnce)
      await new Promise<void>((go) => this.#waiting.push(go));
    else this.#running += 1;
    try {
      return wanted() ? await work() : null;
    } finally {
      const next = this.#waiting.shift();
      if (next) next();
      else this.#running -= 1;
    }
  }
}
const menus = new Turns(MENUS_AT_ONCE);

/**
 * What a request is to the menu, said by the route that answers it. `press`:
 * the person did something. `streamed`: they did, and the answer stays open
 * while it is worked out. `none`: the page asked by itself.
 */
export type PressKind = 'press' | 'streamed' | 'none';

/** How many presses are being answered now, without those that stream. */
let pressing = 0;
/** A press of this sign-in, until `end` is called: the numbers of its menu are
 * asked anew, and whatever is still to be counted lets it go first. One that
 * streams can stay open as long as a page does, so nothing waits for it. */
export function pressBegins(
  session: string,
  kind: Exclude<PressKind, 'none'>,
): () => void {
  const runs = kind === 'press' ? 1 : 0;
  pressing += runs;
  menuCountMemory.pressed(session);
  let ended = false;
  return () => {
    menuCountMemory.pressed(session);
    if (!ended) pressing -= runs;
    ended = true;
  };
}
/** Lets running presses go first, for so long; how long it did. */
async function standBack(longest: number): Promise<number> {
  const from = performance.now();
  while (pressing > 0 && performance.now() - from < longest)
    await new Promise((next) => setTimeout(next, 10));
  return performance.now() - from;
}

/** One counting: with its bound, and null instead of a fault. */
export type CountOne = <T>(work: () => Promise<T>) => Promise<T | null>;

/** The numbers of one menu when its turn comes; null when that was too late,
 * or `gone` says that nobody waits for them any more. */
export function menuInTurn<T>(
  gone: () => boolean,
  menu: (one: CountOne) => Promise<T>,
): Promise<T | null> {
  const until = performance.now() + TURN_MS;
  return menus.take(
    () => !gone() && performance.now() < until,
    () => {
      const end = performance.now() + MENU_MS;
      let stoodBack = 0;
      return menu(async (work) => {
        stoodBack += await standBack(STAND_BACK_MS - stoodBack);
        const left = Math.min(MENU_COUNT_MS, end - performance.now());
        return gone() || left <= 0
          ? null
          : withinTime(left, work).catch(() => null);
      });
    },
  );
}
