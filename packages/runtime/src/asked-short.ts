/**
 * ASKED-SHORT-1: what a press asked for and was not to be had, said by whichever
 * engine refuses it, right before it throws. An engine knows nothing of who
 * listens, and says it whether or not anybody does; whoever listens reads this
 * alone and knows no engine. Outside a press that is listened to (a preview, a
 * rehearsal, a check before going live) it is dropped.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import type { RequestRuntimeView } from './request-runtime-view.js';

/** One thing, kind or amount that somebody asked for. */
export interface AskedShort {
  /** The record it was asked on: its type and its ID. */
  readonly asking: { readonly entityId: string; readonly recordId: string };
  /** The thing or kind; or the booking that asks for more or other hours. */
  readonly thing?: { readonly entityId: string; readonly recordId: string };
  readonly booking?: string;
  /** The line of that record it was asked for, where the engine goes by lines. */
  readonly line?: { readonly entityId: string; readonly recordId: string };
  readonly place?: { readonly entityId: string; readonly recordId: string };
  /** From when until when, as the instants or company times that were asked. */
  readonly hours?: {
    readonly from: string;
    readonly until: string;
    /** Which one, where the clocks go back and a time comes twice. */
    readonly fromOffset?: number;
    readonly untilOffset?: number;
  };
  /** Exact decimals, each left out where the engine did not say or count it. */
  readonly asked?: string;
  readonly short?: string;
  /** What it is counted in; left out where things are counted by the piece. */
  readonly unit?: string;
}

/** Keeps asks: begins, and is done at once. `pressedOn`: the record of a press. */
export interface AskedShortGateway {
  keep(
    view: RequestRuntimeView,
    asks: readonly AskedShort[],
    pressedOn?: string,
  ): void;
}

interface Listening {
  readonly said: { readonly ask: AskedShort; readonly words: string }[];
}
const listening = new AsyncLocalStorage<Listening>();

/** Says it, and hands the refusal back to be thrown. */
export function toldShort<T extends Error>(
  refusal: T,
  ...asks: readonly AskedShort[]
): T {
  const press = listening.getStore();
  if (press)
    for (const ask of asks) press.said.push({ ask, words: refusal.message });
  return refusal;
}

/** The refusal a press ended with, and whatever it was wrapped around. */
const wordsOf = (error: unknown): string => {
  const words: string[] = [];
  for (let at = error; at instanceof Error && words.length < 8; at = at.cause)
    words.push(at.message);
  return words.join('\n');
};

/**
 * Runs a press; where it is refused because something was not to be had, `then`
 * is told what. A shortage that the press got over, or that is not why it ended,
 * is not told. The refusal itself passes unchanged, and `then` cannot stop it.
 * A press inside another one is heard by the outer one alone.
 */
export async function hearingShort<T>(
  press: () => Promise<T>,
  then: (asks: readonly AskedShort[]) => void,
): Promise<T> {
  if (listening.getStore()) return press();
  const heard: Listening = { said: [] };
  try {
    return await listening.run(heard, press);
  } catch (error) {
    try {
      const why = wordsOf(error);
      const asks = heard.said.filter(({ words }) => why.includes(words));
      if (asks.length) then(asks.map(({ ask }) => ask));
    } catch {
      // What was asked for is a help; the refusal is what the person needs.
    }
    throw error;
  }
}
