/**
 * ADOPT-1, slice 2: the papers a company issued before its books began, as one
 * person may know them: which enter together, which stay out and every reason why.
 * The list of them (`books-start-read.ts`) and the act that brings them in
 * (`older-papers-step.ts`) read this one plan. The database works out what is in the
 * way of each paper (`open_item_adopt_plan`); whether this person may see a paper is
 * asked here, as every list asks it. Of one they may not see nothing leaves this file
 * but that there is one. It knows no kind of paper by name.
 */
import type { Pool, PoolClient } from 'pg';

import {
  BOOKS_PART,
  ISSUED_BEFORE_SOURCE,
  OLDER_PAPERS,
  olderPaperTypes,
} from '../../canonical-model/src/books-start-source.js';
import { currencySentence } from '../../canonical-model/src/currency-words.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { restsAsker } from '../../runtime/src/engine-rests.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { readManyRecordLabels } from './many-record-labels.js';
import {
  areOwnRecords,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { openingBillSentence } from './opening-bill-words.js';
import { withRecordRead } from './record-writer-transaction.js';
import { storageOf } from './release-payload.js';

export type Direction = 'receivable' | 'payable';
export interface OlderAccount {
  readonly direction: Direction;
  readonly currency: string;
  readonly control: string;
  readonly against: string;
  /** What one of it is worth at home on that day; null in money of the books. */
  readonly rate: string | null;
  readonly home: string;
  /** Both, as the company calls them. */
  readonly names: Readonly<Record<string, string>>;
}
export interface Tie {
  readonly direction: Direction;
  readonly currency: string;
  readonly papers: string;
  readonly account: string;
}
interface Stored {
  readonly revision: number;
  readonly start: string | null;
  readonly eve: string | null;
  readonly problem: string | null;
  readonly papers: readonly {
    readonly entity: string;
    readonly record: string;
    readonly revision: number;
    readonly number: string | null;
    readonly party: string | null;
    readonly day: string | null;
    readonly currency: string;
    readonly total: string;
    readonly left: string;
    readonly direction: Direction;
    readonly side: 'debit' | 'credit';
    readonly waits: boolean;
    /** The design still says how one of its kind is issued. */
    readonly known: boolean;
  }[];
  readonly whys: readonly { readonly record: string; readonly why: string }[];
  readonly uses: readonly (readonly [string, string])[];
  readonly accounts: readonly (
    | OlderAccount
    | {
        readonly direction: Direction;
        readonly currency: string;
        readonly why: string;
      }
  )[];
  readonly ties: readonly Tie[];
  readonly beside: readonly TypedBalance[];
}
/** What a balance somebody typed holds as owed to the company, or by it. */
export interface TypedBalance {
  readonly entry: number;
  readonly currency: string;
  readonly account: string;
  readonly amount: string;
  readonly owes: boolean;
  /** It was typed after the yes that is gone on with. */
  readonly late: boolean;
}
export type OlderPaper = Omit<
  Stored['papers'][number],
  'waits' | 'known' | 'number'
> & {
  readonly number: string;
  /** Why it stays out, in words; null where it can come in. */
  readonly stays: string | null;
};
type PaperRef = Pick<OlderPaper, 'entity' | 'record'>;

/** A record ID belongs to one type in one company. */
export const olderPaperKey = (company: string, { entity, record }: PaperRef) =>
  JSON.stringify([company, entity, record]);

/** Legacy reasons and payment links contain a record ID alone. Resolve that
 * ID only inside this company's plan, and never guess where two match. */
export function olderPaperIndex(
  company: string,
  papers: readonly PaperRef[],
): ReadonlyMap<string, string> | null {
  const keys = new Map<string, string>();
  for (const paper of papers) {
    if (keys.has(paper.record)) return null;
    keys.set(paper.record, olderPaperKey(company, paper));
  }
  return keys;
}
export interface OlderPapers extends Pick<
  Stored,
  'revision' | 'start' | 'eve' | 'ties' | 'beside'
> {
  /** Why none can come in now, in words. */
  readonly problem: string | null;
  readonly accounts: readonly OlderAccount[];
  /** Every paper this person may see, by its day. */
  readonly papers: readonly OlderPaper[];
  /** Those that come in, group by group. */
  readonly groups: readonly (readonly OlderPaper[])[];
  /** How many there are that this person may not see. */
  readonly unseen: number;
  /** How many come to nothing: 0.00, or all is paid. Only of those they may see. */
  readonly nothing: number;
}

/** As many hold each other's money as one press can lock at once. */
export const MOST_TOGETHER = 250;
const WAYS: Readonly<Record<string, (day: string | null) => string>> = {
  datedInsideTheBooks: (day) =>
    `It is dated ${day ?? 'on no day'}, and only a paper from before the first day of the books comes in this way. While nothing is booked yet, that day can be moved.`,
  nameUnavailable: () =>
    'The customer or supplier on it was removed. Bring that name back first.',
  taxInside: () =>
    'Sales tax is inside. Your accountant has to say how that comes into the books, so it stays out until then.',
  useInOtherCurrency: () =>
    'An older payment in another currency is used on it. Take that use off, bring both in, and put it on again.',
  neverBooked: () => 'Papers of this kind never go into the books.',
  paperUnavailable: () =>
    'You may not issue papers of this kind. Whoever may can bring it in.',
  usedOutside: () =>
    'Money lies between it and a paper that can never come into the books. Take that use off first.',
};
const BROKEN =
  'What is stored of it does not fit together. Ask whoever looks after this app.';
/** Why one paper stays out, by the name the database has for it. */
export function olderPaperWords(why: string, day: string | null): string {
  const [, name = ''] = /^openItemAdopt\.(\w+)/u.exec(why) ?? [];
  return Object.hasOwn(WAYS, name)
    ? WAYS[name]!(day)
    : (openingBillSentence(why) ?? currencySentence(why) ?? BROKEN);
}

/** What this person may see: the condition of their own records by type; a type
 * they may not read at all is not in it. */
export type MayRead = ReadonlyMap<string, readonly OwnRecordsPlan[]>;

/** What a person may read of it, as the list says what it rests on. Null: not even
 * that there is something. `who`: also whom each paper is held to. */
export interface OlderRights {
  readonly mayRead: MayRead;
  readonly who: boolean;
  readonly labels: ReadonlyMap<string, string>;
}
export async function olderRights(
  view: RequestRuntimeView,
  ask: ReturnType<typeof restsAsker>,
): Promise<OlderRights | null> {
  const source = view.engines?.sources.find(
    ({ sourceId }) => sourceId === ISSUED_BEFORE_SOURCE,
  );
  const books = source?.parts.find(({ partId }) => partId === BOOKS_PART);
  if (!source || !books || !(await ask(books.rests))) return null;
  const mayRead = new Map<string, readonly OwnRecordsPlan[]>();
  const types = olderPaperTypes(source);
  for (const { entityId, partId, listQueryId } of types) {
    const { rests } = source.parts.find((one) => one.partId === partId)!;
    const may = await ask(rests);
    if (may) mayRead.set(entityId, may.own.get(listQueryId) ?? []);
  }
  const who = source.columns.find(
    ({ columnId }) => columnId === OLDER_PAPERS.who,
  );
  return {
    mayRead,
    who: who !== undefined && (!who.rests || (await ask(who.rests)) !== null),
    labels: new Map(types.map(({ entityId, label }) => [entityId, label])),
  };
}

/** One request reads it once: its list, the count beside it and its form. */
const read = new WeakMap<
  RequestRuntimeView,
  Map<string, Promise<OlderPapers>>
>();
export function olderPapers(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  mayRead: MayRead,
): Promise<OlderPapers> {
  const known = read.get(view) ?? new Map<string, Promise<OlderPapers>>();
  read.set(view, known);
  const key = JSON.stringify([company, [...mayRead].sort()]);
  const before = known.get(key);
  if (before) return before;
  const now = readPapers(pool, view, company, mayRead);
  known.set(key, now);
  now.catch(() => known.delete(key));
  return now;
}

/** Whom these papers are held to: each name by the read that asks whether this
 * person may open that very record. */
export async function olderNames(
  pool: Pool,
  gateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  company: string,
  papers: readonly Pick<OlderPaper, 'entity' | 'record' | 'party'>[],
): Promise<ReadonlyMap<string, string>> {
  const storage = await storageOf(pool, view);
  const links = new Map(
    parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
      (op) =>
        'openItem' in op && isOpenItemIssue(op.openItem)
          ? [
              [
                op.openItem.item.entityId,
                op.openItem.item.counterpartyRelationId,
              ] as const,
            ]
          : [],
    ),
  );
  const named = new Map<string, string>();
  const byParty = Map.groupBy(
    papers,
    ({ entity }) =>
      storage.relations.find(
        ({ relationId }) => relationId === links.get(entity),
      )?.targetEntityId,
  );
  for (const [entityId, sourcePapers] of byParty) {
    const ids = sourcePapers.flatMap(({ party }) => party ?? []);
    if (!entityId || !ids.length) continue;
    const read = await readManyRecordLabels(
      pool,
      gateway,
      view,
      storage,
      entityId,
      ids,
      company,
    );
    // Each batch reads one target type. Carry its answer back to the
    // exact paper before another target type can use the same party ID.
    for (const paper of sourcePapers) {
      const label = paper.party && read.get(paper.party);
      if (label) named.set(olderPaperKey(company, paper), label);
    }
  }
  return named;
}

export async function readPapers(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  mayRead: MayRead,
): Promise<OlderPapers> {
  const storage = await storageOf(pool, view);
  const { stored, seen } = await withRecordRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) => {
      const { rows } = await client.query<{ plan: Stored }>(
        'SELECT platform.open_item_adopt_plan($1,$2,$3) AS plan',
        [view.release.releaseId, view.pointer.fence, company],
      );
      const stored = rows[0]!.plan;
      const seen = await seenIn(
        client,
        storage,
        company,
        stored.papers,
        mayRead,
      );
      return { stored, seen };
    },
  );
  return known(company, stored, seen);
}

/** Which of these papers this person may see, one by one, as every list of them asks. */
async function seenIn(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  company: string,
  papers: readonly PaperRef[],
  mayRead: MayRead,
): Promise<ReadonlySet<string>> {
  const seen = new Set<string>();
  for (const [entityId, all] of Map.groupBy(papers, ({ entity }) => entity)) {
    const own = mayRead.get(entityId);
    if (!own) continue;
    const ids = all.map(({ record }) => record);
    const mine = own.length
      ? await withModuleRuntimeRole(client, () =>
          areOwnRecords(client, storage, company, entityId, ids, own),
        )
      : ids;
    for (const id of mine)
      seen.add(olderPaperKey(company, { entity: entityId, record: id }));
  }
  return seen;
}
/** The same at a later press: the yes names papers, and a right may be gone since. */
export async function stillSeen(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  papers: readonly PaperRef[],
  mayRead: MayRead,
): Promise<ReadonlySet<string>> {
  const storage = await storageOf(pool, view);
  return withRecordRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client) => seenIn(client, storage, company, papers, mayRead),
  );
}

/** The plan as whoever sees these papers may know it. */
export function known(
  company: string,
  stored: Stored,
  seen: ReadonlySet<string>,
): OlderPapers {
  const key = (paper: PaperRef) => olderPaperKey(company, paper);
  const { revision, start, eve, ties, beside, problem } = stored;
  const waiting = stored.papers.filter(({ waits }) => waits);
  const index = olderPaperIndex(company, stored.papers);
  if (!index)
    return {
      revision,
      start,
      eve,
      problem: BROKEN,
      ties: [],
      beside: [],
      accounts: [],
      papers: [],
      groups: [],
      unseen: waiting.length,
      nothing: 0,
    };
  const accounts = stored.accounts.flatMap((one) =>
    'control' in one ? [one] : [],
  );
  const noAccount = new Map(
    stored.accounts.flatMap((one) =>
      'why' in one ? [[`${one.direction} ${one.currency}`, one.why]] : [],
    ),
  );
  const why = new Map<string, string>();
  for (const one of stored.whys) {
    const id = index.get(one.record);
    if (id !== undefined && !why.has(id)) why.set(id, one.why);
  }
  // Papers that hold each other's money are one group.
  const above = new Map(waiting.map((one) => [key(one), key(one)]));
  const top = (record: string): string => {
    let at = record;
    while (above.get(at) !== at) {
      above.set(at, above.get(above.get(at)!)!);
      at = above.get(at)!;
    }
    return at;
  };
  for (const [source, target] of stored.uses) {
    const one = index.get(source);
    const other = index.get(target);
    if (one && other && above.has(one) && above.has(other))
      above.set(top(one), top(other));
  }

  const papers = new Map<string, OlderPaper>();
  const groups: OlderPaper[][] = [];
  for (const members of Map.groupBy(waiting, (paper) =>
    top(key(paper)),
  ).values()) {
    const hidden = members.filter((paper) => !seen.has(key(paper))).length;
    const own = members.flatMap((one) => {
      if (!seen.has(key(one))) return [];
      const code = one.known
        ? (why.get(key(one)) ??
          noAccount.get(`${one.direction} ${one.currency}`))
        : 'openItemAdopt.neverBooked';
      const { waits: _waits, known: _known, ...paper } = one;
      void _waits;
      void _known;
      return [
        {
          ...paper,
          number: one.number ?? '',
          stays: code === undefined ? null : olderPaperWords(code, one.day),
        },
      ];
    });
    const held = own.filter(({ stays }) => stays !== null);
    const together =
      members.length > MOST_TOGETHER
        ? `More than ${String(MOST_TOGETHER)} papers hold each other’s money, too many to come in at once. Take an older use of a payment off, so that they come apart.`
        : hidden
          ? `It comes in only together with ${String(hidden)} more that you may not see. Ask whoever may see ${hidden === 1 ? 'it' : 'them'}.`
          : held.length
            ? `It comes in only together with ${named(held)}, which ${held.length === 1 ? 'stays' : 'stay'} out.`
            : null;
    const told = own.map((one) => ({ ...one, stays: one.stays ?? together }));
    for (const one of told) papers.set(key(one), one);
    if (together === null)
      groups.push(told.sort((a, b) => (a.record < b.record ? -1 : 1)));
  }
  return {
    revision,
    start,
    eve,
    ties,
    beside,
    accounts,
    problem:
      problem === null
        ? null
        : (openingBillSentence(problem) ??
          `The books refused it: ${problem.split(':')[0]!}`),
    papers: stored.papers.flatMap((paper) => papers.get(key(paper)) ?? []),
    groups,
    unseen: waiting.filter((paper) => !seen.has(key(paper))).length,
    nothing: stored.papers.filter(
      (paper) => !paper.waits && seen.has(key(paper)),
    ).length,
  };
}

const named = (papers: readonly { readonly number: string }[]): string => {
  const [first, second] = papers.map(({ number }) => number || 'a paper');
  return papers.length === 1
    ? first!
    : papers.length === 2
      ? `${first!} and ${second!}`
      : `${first!} and ${String(papers.length - 1)} others`;
};

/** What the papers that are in the books say, and what the account says. */
export const apart = (ties: readonly Tie[]): readonly Tie[] =>
  ties.filter(({ papers, account }) => papers !== account);
