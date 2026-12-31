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
/** Whose menu a page shows, sent with the question for its numbers. */
export const MENU_OF_HEADER = 'x-rain-menu-of';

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
  /** What is being counted now, by whom it is for and the presses before it. */
  readonly asked: Map<string, Asked>;
}
interface Asked {
  readonly answer: Promise<KeptMenuCounts>;
  /** Each page that waits for it, and whether it is gone. */
  readonly pages: (() => boolean)[];
}

/**
 * The numbers each person was last shown, so that going from page to page asks
 * for none. One set for each person, for one sign-in, place, design and state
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
    /** Where the menu stands: `menuStandsIn`. */
    place: string | null,
  ) =>
    JSON.stringify([
      session,
      place,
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
    if (!person)
      this.#people.set(key, (person = { presses: 0, asked: new Map() }));
    return person;
  }

  /** What may be shown at once, or null when it has to be asked. */
  recall(
    view: RequestRuntimeView,
    session: string,
    place: string | null,
  ): KeptMenuCounts | null {
    const person = this.#of(view, session);
    const { kept } = person;
    if (!kept) return null;
    const age = this.now() - kept.at;
    if (
      kept.for !== MenuCountMemory.#for(view, session, place) ||
      age >= MENU_COUNTS_YOUNG_MS
    ) {
      delete person.kept;
      return null;
    }
    return { age: Math.round(age), counts: kept.counts };
  }

  /**
   * The numbers: those kept, else those being counted already for a page this
   * person had open before, else counted now. A person who goes from page to
   * page keeps their place that way: what was begun is finished and kept, unless
   * they press something and no page waits for it any more.
   */
  async ask(
    view: RequestRuntimeView,
    session: string,
    place: string | null,
    gone: () => boolean,
    count: (
      gone: () => boolean,
      begins: () => void,
    ) => Promise<MenuCountsShown>,
  ): Promise<KeptMenuCounts> {
    const kept = this.recall(view, session, place);
    if (kept) return kept;
    const person = this.#of(view, session);
    const { presses } = person;
    const whose = MenuCountMemory.#for(view, session, place);
    const key = JSON.stringify([whose, presses]);
    const running = person.asked.get(key);
    if (running) {
      running.pages.push(gone);
      return running.answer;
    }
    const pages = [gone];
    const counted = async () => {
      // As old as the moment before the first of them was counted.
      let at: number | undefined;
      const counts = await count(
        () => person.presses !== presses && pages.every((one) => one()),
        () => (at ??= this.now()),
      );
      if (at === undefined) return { age: 0, counts };
      if (person.presses === presses) person.kept = { for: whose, at, counts };
      return { age: Math.round(this.now() - at), counts };
    };
    const answer = counted().finally(() => person.asked.delete(key));
    person.asked.set(key, { answer, pages });
    return answer;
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

/** The longest one number may take; without it the entry stands alone. */
const MENU_COUNT_MS = 2_000;
/** The longest one menu may count, so that a slow one holds up nobody long. */
const MENU_MS = 6_000;
/** Once a menu has counted this long, the menus that have not go before it. */
const QUICK_MS = 1_000;
/** This long after it was asked, a menu gets no further turn. */
const TURN_MS = 60_000;
/** The longest one menu stands back for presses, for all its numbers together. */
const STAND_BACK_MS = 300;

/** One counting: with its bound, and null instead of a fault. */
export type CountOne = <T>(work: () => Promise<T>) => Promise<T | null>;
interface Waiting {
  /** The place of its menu in the order they were asked. */
  readonly place: number;
  readonly quick: () => boolean;
  readonly wanted: () => boolean;
  readonly go: (turn: boolean) => void;
}

/**
 * MENU-COUNT-1: the program counts one number at a time, for all people
 * together. More at once made a save beside twenty people take half as long
 * again (record): the numbers wait, not the save.
 *
 * Whose number is next is asked anew after each. Menus go in the order they
 * were asked, but one that has counted for a second lets those go first that
 * have not: people with slow lists wait for each other, and nobody for them.
 */
export class MenuTurns {
  #counting = false;
  #choosing = false;
  #menus = 0;
  #pressing = 0;
  readonly #waiting = new Set<Waiting>();
  constructor(
    private readonly now: () => number = () => performance.now(),
    private readonly pause: () => Promise<unknown> = () =>
      new Promise((next) => setTimeout(next, 10)),
  ) {}

  /** A press is being answered, until what this returns is called. */
  pressBegins(): () => void {
    this.#pressing += 1;
    let ended = false;
    return () => {
      if (!ended) this.#pressing -= 1;
      ended = true;
    };
  }

  /** The numbers of one menu, each in its turn; none any more once `gone` says
   * that nobody waits for them. `begins` is called before each is counted. */
  menu<T>(
    gone: () => boolean,
    begins: () => void,
    menu: (one: CountOne) => Promise<T>,
  ): Promise<T> {
    const place = this.#menus++;
    const until = this.now() + TURN_MS;
    let counted = 0;
    let stoodBack = 0;
    const waiting = {
      place,
      quick: () => counted < QUICK_MS,
      wanted: () => !gone() && counted < MENU_MS && this.now() < until,
    };
    return menu(async (work) => {
      if (!(await this.#turn(waiting))) return null;
      let from = this.now();
      while (
        this.#pressing > 0 &&
        stoodBack + this.now() - from < STAND_BACK_MS
      )
        await this.pause();
      stoodBack += this.now() - from;
      from = this.now();
      try {
        begins();
        return await withinTime(
          Math.min(MENU_COUNT_MS, MENU_MS - counted),
          work,
        );
      } catch {
        return null;
      } finally {
        counted += this.now() - from;
        this.#counting = false;
        this.#choose();
      }
    });
  }

  #turn(waiting: Omit<Waiting, 'go'>): Promise<boolean> {
    return new Promise((go) => {
      this.#waiting.add({ ...waiting, go });
      this.#choose();
    });
  }

  /** A moment later, so that the menu that just counted is asked as well. */
  #choose(): void {
    if (this.#choosing) return;
    this.#choosing = true;
    setImmediate(() => {
      this.#choosing = false;
      for (const one of this.#waiting)
        if (!one.wanted()) {
          this.#waiting.delete(one);
          one.go(false);
        }
      if (this.#counting) return;
      const next = [...this.#waiting].sort(
        (a, b) => Number(b.quick()) - Number(a.quick()) || a.place - b.place,
      )[0];
      if (!next) return;
      this.#waiting.delete(next);
      this.#counting = true;
      next.go(true);
    });
  }
}
export const menuTurns = new MenuTurns();

/**
 * What a request is to the menu, said by the route that answers it. `press`:
 * the person did something. `streamed`: they did, and the answer stays open
 * while it is worked out. `none`: the page asked by itself.
 */
export type PressKind = 'press' | 'streamed' | 'none';
/** What the script of a door asks for by itself: while a page is open it looks
 * at its talks every few seconds. */
const BY_ITSELF: readonly (string | null)[] = [
  null,
  'list',
  'chats',
  'watch',
  'older',
  'history',
  'latest',
  'tasks',
  'employees',
];
/** MENU-COUNT-1: whether somebody pressed, by what is asked of a door. The
 * answer to `ask` stays open while it is worked out. */
export const pressOfDoor = (what: string | null): PressKind =>
  what === 'ask' ? 'streamed' : BY_ITSELF.includes(what) ? 'none' : 'press';

/** A press of this sign-in, until what this returns is called: the numbers of
 * its menu are asked anew, and whatever is still to be counted lets it go
 * first. One that streams can stay open as long as a page does, so nothing
 * waits for it. */
export function pressBegins(
  session: string,
  kind: Exclude<PressKind, 'none'>,
  memory = menuCountMemory,
  turns = menuTurns,
): () => void {
  const answered = kind === 'press' ? turns.pressBegins() : undefined;
  memory.pressed(session);
  return () => {
    memory.pressed(session);
    answered?.();
  };
}
