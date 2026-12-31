/**
 * CODE-ROOM-1: who gets the next room. A save or a press holds a row and a
 * connection while it waits, so some places are kept for it: a page and what
 * runs with nobody waiting never take the last ones of the server, nor the last
 * one of their company. Among those who wait a save goes first, and turns go
 * round between companies.
 */
import type { RoomRank } from './company-code-place.js';

export interface PlaceLimits {
  readonly places: number;
  readonly ofCompany: number;
  /** Places that only a save or a press takes. */
  readonly kept: number;
  readonly keptOfCompany: number;
  /** How many of one company may wait, of each rank. */
  readonly waiting: number;
}
interface Waiter {
  readonly company: string;
  readonly rank: RoomRank;
  readonly grant: () => void;
}

export class RoomPlaces {
  readonly #taken = new Map<string, number>();
  readonly #waiters: Waiter[] = [];
  readonly #served = new Map<string, number>();
  #running = 0;
  #turn = 0;
  constructor(readonly limits: PlaceLimits) {}

  get running(): number {
    return this.#running;
  }
  get waiting(): number {
    return this.#waiters.length;
  }

  #free({ company, rank }: Pick<Waiter, 'company' | 'rank'>): boolean {
    const { places, ofCompany, kept, keptOfCompany } = this.limits;
    const first = rank === 'save';
    return (
      this.#running < places - (first ? 0 : kept) &&
      (this.#taken.get(company) ?? 0) < ofCompany - (first ? 0 : keptOfCompany)
    );
  }

  #take(company: string): () => void {
    this.#running += 1;
    this.#taken.set(company, (this.#taken.get(company) ?? 0) + 1);
    this.#served.delete(company);
    this.#served.set(company, (this.#turn += 1));
    // Only the order of the latest matters; the map does not grow for ever.
    if (this.#served.size > 1_000)
      this.#served.delete(this.#served.keys().next().value!);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.#running -= 1;
      const left = this.#taken.get(company)! - 1;
      if (left) this.#taken.set(company, left);
      else this.#taken.delete(company);
      this.#wake();
    };
  }

  #wake(): void {
    const after = ({ company, rank }: Waiter) =>
      (rank === 'save' ? 0 : 1e15) + (this.#served.get(company) ?? 0);
    const next = this.#waiters
      .filter((one) => this.#free(one))
      .sort((a, b) => after(a) - after(b))[0];
    if (!next) return;
    this.#waiters.splice(this.#waiters.indexOf(next), 1);
    next.grant();
  }

  /** A function that gives the place back, or null when none came in time. */
  take(
    company: string,
    rank: RoomRank,
    waitMs: number,
    /** Told how to take back the waiting of one that went away. */
    onLeave: (leave: () => void) => void = () => undefined,
  ): Promise<(() => void) | null> {
    const like = (one: Waiter) => one.company === company && one.rank === rank;
    if (this.#free({ company, rank }) && !this.#waiters.some(like))
      return Promise.resolve(this.#take(company));
    if (waitMs <= 0 || this.#waiters.filter(like).length >= this.limits.waiting)
      return Promise.resolve(null);
    return new Promise((resolve) => {
      const waiter: Waiter = {
        company,
        rank,
        grant: () => {
          clearTimeout(late);
          resolve(this.#take(company));
        },
      };
      const leave = () => {
        clearTimeout(late);
        const at = this.#waiters.indexOf(waiter);
        if (at >= 0) this.#waiters.splice(at, 1);
        resolve(null);
      };
      const late = setTimeout(leave, waitMs);
      this.#waiters.push(waiter);
      onLeave(leave);
    });
  }
}
