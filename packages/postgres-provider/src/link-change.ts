/**
 * LINK-SET-LATER slice 3: the one change of a link a request carries. The page
 * of the record sets it around the operation gateway's own call, so the write
 * keeps its right, its confirmation and its history, and no other door reaches
 * it: the assistant, an import, an automation or a plain call finds none and
 * is refused (`docs/design-notes/LINK-SET-LATER.md`, B3).
 *
 * The same write is run twice. The first time in a rehearsal, which no commit
 * can follow, and only what it did is kept: that is what a person reads. The
 * second time, after the yes, it must do exactly that again, or it is undone.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { canonicalizeAndHash } from '@north-star/canonical-model';
import type { CountedWork } from './credit-limit-kept.js';
import type { FoundRest } from './link-rests.js';

/** The row a change leaves in its own document when the papers of a record
 * were made for somebody else: no customer's link shows them again (0353). */
export const PAPERS_ENDED = 'paper.ended';

/** One value the change writes, as the history keeps it. */
export interface LinkedValueChange {
  readonly entityId: string;
  readonly recordId: string;
  readonly fieldId: string;
  readonly oldState: unknown;
  readonly newState: unknown;
}
export interface LinkChangeDone {
  readonly from: string | null;
  readonly changes: readonly LinkedValueChange[];
  /** Approvals asked for or given, and not used yet. */
  readonly waits: number;
  /** An approval that was used brought it to its stage, and stays. */
  readonly agreed: boolean;
  /** Open customer links that stop. */
  readonly stops: number;
  /** Papers that no customer's link shows any more. */
  readonly papers: number;
}
interface Asked {
  readonly operationId: string;
  readonly recordId: string;
  readonly target: string | null;
}
export interface LinkChange extends Asked {
  /** Only looked at: refused anywhere but in a rehearsal. */
  readonly look: boolean;
  /** What stood in the way. */
  rests?: readonly FoundRest[];
  /** What the write found on the way. */
  found?: Omit<LinkChangeDone, 'changes'>;
  /** While the values follow, no limit is asked: it is asked once, of what
   * will stand, against what the record counted for before. */
  following?: boolean;
  counted?: readonly CountedWork[];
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
/** Whether what is written now only follows a link that is being changed. */
export const followingLinkChange = (): boolean =>
  changing.getStore()?.following === true;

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
const digestOf = (changes: readonly LinkChange[], revision: number): string =>
  canonicalizeAndHash({
    schema: 'northstar.link-change/v2',
    revision,
    links: changes.map(({ operationId, recordId, target, done }) => ({
      operationId,
      recordId,
      from: done!.from,
      to: target,
      waits: done!.waits,
      agreed: done!.agreed,
      stops: done!.stops,
      papers: done!.papers,
      changes: done!.changes
        .map((one) => [
          `${one.recordId} ${one.fieldId}`,
          told(one.oldState),
          told(one.newState),
        ])
        .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)) as never,
    })),
  }).contentHash;

/** Of this server alone. After a restart a page that was read before it is
 * read again. */
const secret = randomBytes(32);
const SEAL_MS = 60 * 60 * 1000;
const SEAL = /^(\d{13})\.([A-Za-z0-9_-]{43})$/u;
const sealed = (person: string, at: string, digest: string) =>
  createHmac('sha256', secret)
    .update(JSON.stringify(['northstar.link-change/v2', person, at, digest]))
    .digest('base64url');

/**
 * What the page carries of it: nobody can work out from it what is hidden, nor
 * see whether two looks found the same (B6). It names who looked and when.
 */
export function sealLinkChange(
  person: string,
  changes: readonly LinkChange[],
  revision: number,
): string {
  const at = String(Date.now());
  return `${at}.${sealed(person, at, digestOf(changes, revision))}`;
}
/** Whether the write did what this person read. */
export function agreedLinkChange(
  person: string,
  changes: readonly LinkChange[],
  revision: number,
  seal: string,
): boolean {
  const parts = SEAL.exec(seal);
  if (!parts || changes.some(({ done }) => !done)) return false;
  const age = Date.now() - Number(parts[1]);
  return (
    age >= 0 &&
    age <= SEAL_MS &&
    timingSafeEqual(
      Buffer.from(parts[2]!),
      Buffer.from(sealed(person, parts[1]!, digestOf(changes, revision))),
    )
  );
}

/** CHANGE-ACT: a link set because an action asked for it (`fillAskedLink`). It
 * only fills in an empty one, so nothing was made, sent or signed for another
 * record that stood there, and the values that start from it were empty. */
export async function fillAskedLink<T>(
  link: {
    readonly operationId: string;
    readonly recordId: string;
    readonly target: string;
  },
  run: () => Promise<T>,
): Promise<T | 'there' | 'other'> {
  const change: LinkChange = {
    operationId: link.operationId,
    recordId: link.recordId.toLowerCase(),
    target: link.target.toLowerCase(),
    look: false,
  };
  let done: T;
  try {
    done = await runLinkChange(change, run);
  } catch (error) {
    const unchanged = (function has(one: unknown): boolean {
      const { code, cause } = (one ?? {}) as {
        readonly code?: unknown;
        readonly cause?: unknown;
      };
      return code === 'MODULE_LINK_SET_UNCHANGED' || (!!cause && has(cause));
    })(error);
    if (unchanged) return 'there';
    throw error;
  }
  return change.found?.from ? 'other' : done;
}
