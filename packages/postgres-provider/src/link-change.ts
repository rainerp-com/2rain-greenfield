/**
 * LINK-SET-LATER slice 3: the one change of a link a request carries. The page
 * of the record sets it around the operation gateway's own call, so the write
 * keeps its right, its confirmation and its history, and no other door reaches
 * it: the assistant, an import, an automation or a plain call finds none and
 * is refused (`docs/design-notes/LINK-SET-LATER.md`, B3).
 *
 * The same write is run twice. The first time it is taken back whole, always,
 * and only what it did is kept: that is what a person reads. The second time,
 * after the yes, it must do exactly that again, or it is taken back too.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import { canonicalizeAndHash } from '@north-star/canonical-model';
import type { FoundRest } from './link-rests.js';

/** One value the change writes, as the history keeps it. */
export interface LinkedValueChange {
  readonly entityId: string;
  readonly recordId: string;
  readonly fieldId: string;
  readonly oldState: unknown;
  readonly newState: unknown;
}
export interface LinkChangeDone {
  readonly company: string | null;
  readonly from: string | null;
  readonly changes: readonly LinkedValueChange[];
  /** Approvals asked for or given, and not used yet. */
  readonly waits: number;
  /** Open customer links that stop. */
  readonly stops: number;
}
interface Asked {
  readonly operationId: string;
  readonly recordId: string;
  readonly target: string | null;
}
export interface LinkChange extends Asked {
  /** Null: only looked at. Otherwise what the person said yes to. */
  readonly agreed: string | null;
  /** What the write found on the way; it stands also when it is taken back. */
  found: {
    from?: string | null;
    waits?: number;
    stops?: number;
    rests?: readonly FoundRest[];
  };
  done?: LinkChangeDone;
}

const changing = new AsyncLocalStorage<LinkChange>();
export const runLinkChange = <T>(change: LinkChange, run: () => Promise<T>) =>
  changing.run(change, run);

export function activeLinkChange(write: Asked): LinkChange | undefined {
  const change = changing.getStore();
  return change?.operationId === write.operationId &&
    change.recordId === write.recordId.toLowerCase() &&
    change.target === (write.target?.toLowerCase() ?? null)
    ? change
    : undefined;
}

/** Thrown to take a look back: nothing of it is ever committed. */
export class LinkChangeLookedAt extends Error {
  constructor() {
    super('a change of a link was looked at and taken back');
    this.name = 'LinkChangeLookedAt';
  }
}

/** A saved address gets a mark of its own at each write; it says nothing. */
const told = (value: unknown): unknown => {
  if (typeof value === 'string' && value.startsWith('{')) {
    try {
      return told(JSON.parse(value));
    } catch {
      return value;
    }
  }
  if (Array.isArray(value)) return value.map(told);
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => key !== 'revision')
          .map(([key, one]) => [key, told(one)]),
      )
    : value;
};

/** Everything a yes is given to, also what this person may not see. */
export const linkChangeDigest = (
  asked: Asked & { readonly expectedRevision: number },
  done: LinkChangeDone,
): string =>
  canonicalizeAndHash({
    schema: 'northstar.link-change/v1',
    operationId: asked.operationId,
    recordId: asked.recordId,
    revision: asked.expectedRevision,
    from: done.from,
    to: asked.target,
    waits: done.waits,
    stops: done.stops,
    changes: done.changes
      .map((one) => [
        `${one.recordId} ${one.fieldId}`,
        told(one.oldState),
        told(one.newState),
      ])
      .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)) as never,
  }).contentHash;

/**
 * At the end of the write, in its transaction. A look ends here; a yes goes on
 * only when the write did what was read.
 */
export function settleLinkChange(
  change: LinkChange,
  expectedRevision: number,
  company: string | null,
  changes: readonly LinkedValueChange[],
  moved: () => Error,
): void {
  change.done = {
    company,
    from: change.found.from ?? null,
    waits: change.found.waits ?? 0,
    stops: change.found.stops ?? 0,
    changes,
  };
  if (change.agreed === null) throw new LinkChangeLookedAt();
  if (
    linkChangeDigest({ ...change, expectedRevision }, change.done) !==
    change.agreed
  )
    throw moved();
}
