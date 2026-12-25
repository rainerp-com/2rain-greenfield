/**
 * RECORD-FOLLOWS-1: one press of a person and all it does to the records that
 * follow, in one commit. The press itself and each deed go through the
 * ordinary door of their own operation, with that person's own right; here
 * is only the order: read, press, read again, do, and hold it against what
 * the person said yes to. A follower may be followed itself, so a deed is
 * pressed the same way.
 */
import type {
  CompiledLinkedStep,
  ReviewedStep,
} from '../../canonical-model/src/linked-step.js';
import type { BoundFollower } from '../../canonical-model/src/record-follower.js';
import {
  dayWords,
  FOLLOW_DEEDS_CAP,
  followAct,
  followDigest,
  followSentence,
  readItWords,
  RecordFollowsRefusal,
  RecordFollowsReview,
  unseenFollower,
  withoutRightWords,
  type FollowDeed,
  type Follower,
  type FollowLine,
  type FollowSource,
} from './record-follows.js';
import type { ImmutableJsonValue } from './request-runtime-view.js';

export interface FollowRecord {
  readonly entityId: string;
  readonly recordId: string;
}
export interface FoundSource {
  readonly entry: BoundFollower;
  readonly source: FollowSource;
}

/** The reads and the transaction, for one request (`V`, its view). */
export interface FollowHost<V> {
  /** Release verification runs each operation by itself, on a release nobody
   * uses yet: the button and the actions a follower needs are each run there. */
  readonly verifying: () => boolean;
  /** Whether this request is a part of somebody else's commit already. */
  inside(view: V): boolean;
  /** One commit, all or nothing; `undo`: the same, undone at its end. */
  together<T>(
    view: V,
    attemptId: string,
    undo: boolean,
    work: () => Promise<T>,
  ): Promise<T>;
  /** A deed under a request of its own, in the same commit. */
  asPart<T>(
    view: V,
    requestId: string,
    run: (part: V) => Promise<T>,
  ): Promise<T>;
  /**
   * Takes, in the one order, every lock the press and its deeds may need.
   * `done`: this very press was carried out before.
   */
  open(
    view: V,
    press: {
      readonly operationId: string;
      readonly idempotencyKey: string;
      readonly company: string | null;
      readonly records: readonly FollowRecord[];
      /** What it links to: a stage up there may decide here. */
      readonly named: readonly FollowRecord[];
      readonly steps: FollowReach['steps'];
      readonly entries: readonly BoundFollower[];
    },
  ): Promise<'new' | 'done'>;
  /** The first records these records are, or are above of. */
  sources(
    view: V,
    entries: readonly BoundFollower[],
    records: readonly FollowRecord[],
  ): Promise<readonly FoundSource[]>;
  followers(
    view: V,
    entry: BoundFollower,
    source: FollowSource,
  ): Promise<readonly Follower[]>;
  /** The records a button made under these request keys. */
  made(
    view: V,
    entityIds: readonly string[],
    keys: readonly string[],
  ): Promise<readonly FollowRecord[]>;
}

/** What one operation changes: which records, and which keys make new ones. */
export interface FollowReach {
  readonly records: readonly FollowRecord[];
  readonly named: readonly FollowRecord[];
  readonly makes: readonly string[];
  /** The steps the action itself does, whose locks come with these. */
  readonly steps: readonly {
    readonly compiled: CompiledLinkedStep;
    readonly reviewed: ReviewedStep;
  }[];
}
export interface FollowResult {
  readonly outcome: string;
  readonly capabilityResult?: ImmutableJsonValue | undefined;
  readonly opened?: FollowRecord | undefined;
}
export interface FollowRequest {
  readonly operationId: string;
  readonly idempotencyKey: string;
  readonly input: ImmutableJsonValue;
}

/** What the gateway lends: its own doors and questions. */
export interface FollowDoors<V, R extends FollowResult> {
  readonly host: FollowHost<V>;
  readonly entries: readonly BoundFollower[];
  reach(view: V, request: FollowRequest): FollowReach;
  /** The press as it always was. */
  press(view: V): Promise<R>;
  /** One operation of the person, confirmed by their one yes. */
  deed(view: V, request: FollowRequest, company: string): Promise<R>;
  may(view: V, operationId: string, company: string): Promise<boolean>;
  /** Whether the person may read this record, and so its name. */
  mayRead(
    view: V,
    operationId: string,
    record: FollowRecord,
    company: string,
  ): Promise<boolean>;
  key(pressKey: string, part: string): string;
}

interface Run {
  readonly lines: FollowLine[];
}

const DONE: Readonly<Record<FollowDeed, string>> = {
  make: 'made',
  move: 'moved',
  takeUp: 'taken up again',
  callOff: 'called off',
};

const editOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':operation.')}_update`;

/** Reads before and after one press, and does to the followers what follows
 * from the difference. `only`: says what it would do, and does nothing. */
async function pressed<V, R extends FollowResult>(
  doors: FollowDoors<V, R>,
  view: V,
  request: FollowRequest,
  run: Run,
  press: () => Promise<R>,
  only = false,
): Promise<R> {
  const { host, entries } = doors;
  const reach = doors.reach(view, request);
  const before = await host.sources(view, entries, reach.records);
  const result = await press();
  if (result.outcome !== 'succeeded') return result;
  const makes = [
    ...new Set(entries.map(({ sourceEntityId }) => sourceEntityId)),
  ];
  const after = await host.sources(view, entries, [
    ...reach.records,
    ...(reach.makes.length ? await host.made(view, makes, reach.makes) : []),
    ...(result.opened ? [result.opened] : []),
  ]);
  for (const { entry, source } of after) {
    const was = before.find(
      (one) =>
        one.entry.operationId === entry.operationId &&
        one.source.recordId === source.recordId,
    )?.source;
    const followers = await host.followers(view, entry, source);
    const act = followAct(entry, was, source, followers);
    if (!act) continue;
    const record = {
      entityId: entry.sourceEntityId,
      recordId: source.recordId,
    };
    const follower = 'follower' in act ? act.follower : null;
    const shows = (operationId: string, one: FollowRecord) =>
      doors.mayRead(view, operationId, one, source.company);
    const sourceSeen = await shows(editOf(entry.sourceEntityId), record);
    // Of a record the person may not see they read no name, day or number.
    let seen = true;
    if (act.act !== 'make')
      for (const { recordId } of follower ? [follower] : followers)
        seen =
          seen &&
          (await shows(entry.updateOperationId, {
            entityId: entry.entityId,
            recordId,
          }));
    const names = {
      source: sourceSeen ? source.title : null,
      follower: seen && follower ? follower.title : null,
    };
    const day = sourceSeen ? source.day : null;
    const say = (told: FollowLine['act'], text: string) =>
      run.lines.push({
        operationId: entry.operationId,
        sourceId: was ? source.recordId : null,
        act: told,
        followerId: seen ? (follower?.recordId ?? null) : null,
        day,
        text,
      });
    const deed = act.act in DONE ? (act.act as FollowDeed) : null;
    const redated =
      deed === 'takeUp' && !!entry.date && follower?.day !== source.day;
    if (deed) {
      const needs = {
        make: [entry.operationId],
        move: [entry.updateOperationId],
        takeUp: [
          entry.takeUpOperationId!,
          ...(redated ? [entry.updateOperationId] : []),
        ],
        callOff: [follower?.callOff ?? ''],
      }[deed];
      // What they may not see they may not change either.
      let may = seen;
      for (const id of needs)
        may = may && (await doors.may(view, id, source.company));
      if (!may) {
        const goesOn = entry.withoutRight === 'goOn';
        const words = withoutRightWords(entry, deed, day, goesOn);
        if (!goesOn) throw new RecordFollowsRefusal(words);
        say('noRight', words);
        continue;
      }
    }
    if (deed && run.lines.filter(changes).length >= FOLLOW_DEEDS_CAP)
      throw new RecordFollowsRefusal(
        `One press changes at most ${String(FOLLOW_DEEDS_CAP)} records that follow, and this one would change more. Nothing was saved. Do it for some of the lines first.`,
      );
    say(
      act.act,
      seen
        ? followSentence(entry, { day }, act, names, was?.day)
        : unseenFollower(entry),
    );
    if (!deed || only) continue;
    const part = async (
      name: string,
      operationId: string,
      recordId: string,
      expectedRevision: number,
      patch?: Readonly<Record<string, ImmutableJsonValue>>,
    ) => {
      const own: FollowRequest = {
        operationId,
        idempotencyKey: doors.key(
          request.idempotencyKey,
          `${entry.operationId}:${source.recordId}:${name}`,
        ),
        input: { recordId, expectedRevision, ...(patch ? { patch } : {}) },
      };
      const done = await host.asPart(view, own.idempotencyKey, (child) =>
        pressed(doors, child, own, run, () =>
          doors.deed(child, own, source.company),
        ),
      );
      if (done.outcome !== 'succeeded')
        throw new RecordFollowsRefusal(
          `The ${entry.label} could not be changed. Nothing was saved.`,
        );
    };
    try {
      const patch = entry.date && { [entry.date.to]: source.day };
      if (deed === 'make')
        await part('make', entry.operationId, source.recordId, source.revision);
      else if (deed === 'move')
        await part(
          'move',
          entry.updateOperationId,
          follower!.recordId,
          follower!.revision,
          patch,
        );
      else
        await part(
          deed,
          (deed === 'takeUp' ? entry.takeUpOperationId : follower!.callOff)!,
          follower!.recordId,
          follower!.revision,
        );
      if (redated) {
        const now = (await host.followers(view, entry, source)).find(
          ({ recordId }) => recordId === follower!.recordId,
        );
        await part(
          'date',
          entry.updateOperationId,
          follower!.recordId,
          now?.revision ?? follower!.revision,
          patch,
        );
      }
    } catch (error) {
      if (
        error instanceof RecordFollowsRefusal ||
        error instanceof RecordFollowsReview ||
        passing(error)
      )
        throw error;
      const it = names.follower
        ? `${entry.label} “${names.follower}”`
        : `The ${entry.label}`;
      throw new RecordFollowsRefusal(
        `${it}${day ? ` for ${dayWords(day)}` : ''} could not be ${DONE[deed]}, so nothing was saved.`,
        error,
      );
    }
  }
  return result;
}

/** Another person's lock won: the whole press is tried again, or said so. */
const passing = (error: unknown): boolean => {
  const { code, providerMetadata } = (error ?? {}) as {
    readonly code?: unknown;
    readonly providerMetadata?: { readonly sqlstate?: unknown };
  };
  return [code, providerMetadata?.sqlstate].some(
    (state) => state === '40P01' || state === '55P03' || state === '40001',
  );
};

/** Each entry these records can reach, and those of its follower's own. */
export function entriesReached(
  entries: readonly BoundFollower[],
  entityIds: readonly string[],
): readonly BoundFollower[] {
  const found = new Set<BoundFollower>();
  const from = new Set(entityIds);
  let size = -1;
  while (size !== found.size) {
    size = found.size;
    for (const entry of entries)
      if (
        from.has(entry.sourceEntityId) ||
        from.has(entry.lineOf?.entityId ?? '') ||
        from.has(entry.aboveEntityId ?? '')
      ) {
        found.add(entry);
        from.add(entry.entityId);
      }
  }
  return [...found];
}

export interface FollowYes {
  /** `ask`: do nothing, and tell what would be done. */
  readonly ask?: true;
  /** What the person read before they confirmed. */
  readonly read?: string | undefined;
  /** Only a person on a page can read it and say yes. */
  readonly channel: string;
}

/** Whether a line changes a record, or only says that one stays. */
const changes = ({ act }: FollowLine): boolean => act in DONE;

/** The press, its followers and the yes: one commit, or nothing at all. */
export async function pressWithFollowers<V, R extends FollowResult>(
  doors: FollowDoors<V, R>,
  view: V,
  request: FollowRequest,
  company: string | null,
  reachedEntries: readonly BoundFollower[],
  attemptId: string,
  yes: FollowYes,
): Promise<{ readonly result: R; readonly lines: readonly FollowLine[] }> {
  const { host } = doors;
  const run: Run = { lines: [] };
  if (host.inside(view)) {
    // A part of a larger commit: its own page did not show this.
    const result = await pressed(
      doors,
      view,
      request,
      run,
      () => doors.press(view),
      true,
    );
    if (run.lines.some(changes))
      throw new RecordFollowsRefusal(readItWords(run.lines, yes.channel));
    return { result, lines: run.lines };
  }
  return host.together(view, attemptId, yes.ask === true, async () => {
    const { records, named, steps } = doors.reach(view, request);
    const opened = await host.open(view, {
      operationId: request.operationId,
      idempotencyKey: request.idempotencyKey,
      company,
      records,
      named,
      steps,
      entries: reachedEntries,
    });
    if (opened === 'done')
      return { result: await doors.press(view), lines: [] };
    const result = await pressed(doors, view, request, run, () =>
      doors.press(view),
    );
    const { lines } = run;
    if (result.outcome !== 'succeeded' || yes.ask) return { result, lines };
    const changed = lines.some(changes);
    if (changed && yes.channel !== 'UI')
      throw new RecordFollowsRefusal(readItWords(lines, yes.channel));
    // What is only left alone needs no yes; it is said with the result.
    if (
      yes.read === undefined
        ? changed
        : !lines.length || yes.read !== followDigest(lines)
    )
      throw new RecordFollowsReview(lines, yes.read !== undefined);
    return { result, lines };
  });
}
