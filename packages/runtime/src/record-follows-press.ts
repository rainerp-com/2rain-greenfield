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
import { dateWrite } from '../../canonical-model/src/copied-moment.js';
import {
  withArticle,
  type BoundFollower,
} from '../../canonical-model/src/record-follower.js';
import {
  dayWords,
  fetchedAlready,
  FOLLOW_DEEDS_CAP,
  followAct,
  followChanged,
  followDigest,
  FOLLOWS_BUSY,
  FOLLOWS_UNREAD,
  followSentence,
  followTodo,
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
import { operationFaultOf } from './operation-fault.js';
import type { ImmutableJsonValue } from './request-runtime-view.js';

/**
 * What a press does to the record itself, as far as the records below it are
 * concerned: a stage, its values, or all of it (archived, restored, made).
 */
export type FollowChange =
  | { readonly kind: 'stage'; readonly from: string; readonly to: string }
  | { readonly kind: 'values' }
  | { readonly kind: 'lines' };
export interface FollowRecord {
  readonly entityId: string;
  readonly recordId: string;
  /** Absent: anything about it, so every record below it is looked at. */
  readonly change?: FollowChange | undefined;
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
      readonly units?: FollowReach['units'];
      readonly entries: readonly BoundFollower[];
      /** START-UNDO-1: records an earlier press made, which this one calls
       * off: the keys under which they book and make others, too. */
      readonly made?: readonly FollowRecord[];
      /** SHOP-PLAN-2: the edits confirmed together, the press itself among
       * them: the stock and the key of each is taken before any record. */
      readonly edits?: readonly {
        readonly operationId: string;
        readonly idempotencyKey: string;
        readonly record: FollowRecord;
      }[];
      /** LINES-MOVE-1: lines that go to another record: the stock they ask for,
       * held or not, is locked before any row. */
      readonly moves?: readonly FollowRecord[];
      /** And the type of the record made for them: its number is taken before
       * any row. */
      readonly opens?: string | undefined;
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
  /** Runs the press: a line of a record that is removed is not held by its
   * followers here, for `pressed` calls them off with it, or refuses. */
  removing?<T>(work: () => Promise<T>): Promise<T>;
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
  /** EXCHANGE-ASKS-1: the stock a press on a booking moves, as reviewed. */
  readonly units?: readonly {
    readonly itemId: string;
    readonly fromLocationId: string;
    readonly toLocationId: string;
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
  /** Every record that steps of this press opened. */
  opened?(result: R): readonly FollowRecord[];
  may(view: V, operationId: string, company: string): Promise<boolean>;
  /** Whether the person may read this record, and so its name. */
  mayRead(
    view: V,
    operationId: string,
    record: FollowRecord,
    company: string,
  ): Promise<boolean>;
  /** Whether the person may read any record of the type this action reads. */
  mayReadType?(view: V, operationId: string, company: string): Promise<boolean>;
  key(pressKey: string, part: string): string;
}

interface Run {
  readonly lines: FollowLine[];
  /** One the person may not see belongs to it, or more: they read no number. */
  unseen?: true;
}
/** All the person reads. What they may not see stands last, and once, so not
 * even its place among the others tells of it. */
const read = ({ lines, unseen }: Run): readonly FollowLine[] =>
  unseen
    ? [
        ...lines,
        {
          operationId: '',
          sourceId: null,
          act: 'unseen',
          followerId: null,
          day: null,
          text: unseenFollower(true),
        },
      ]
    : lines;

const DONE: Readonly<Record<FollowDeed, string>> = {
  make: 'made',
  move: 'moved',
  takeUp: 'taken up again',
  callOff: 'called off',
};

const editOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':operation.')}_update`;

/** The first records after a press: those it changed, those that stood before,
 * and those it made, with the records whose lines they are. */
async function sourcesAfter<V, R extends FollowResult>(
  { host, entries, opened }: FollowDoors<V, R>,
  view: V,
  reach: FollowReach,
  before: readonly FoundSource[],
  result: R,
): Promise<readonly FoundSource[]> {
  const makes = [
    ...new Set(
      entries.flatMap(({ sourceEntityId, lineOf, aboveEntityId }) => [
        sourceEntityId,
        ...(lineOf ? [lineOf.entityId] : []),
        ...(aboveEntityId ? [aboveEntityId] : []),
      ]),
    ),
  ];
  return host.sources(view, entries, [
    ...reach.records,
    ...before.map(({ entry, source }) => ({
      entityId: entry.sourceEntityId,
      recordId: source.recordId,
    })),
    ...(reach.makes.length ? await host.made(view, makes, reach.makes) : []),
    ...(result.opened ? [result.opened] : []),
    ...(opened?.(result) ?? []),
  ]);
}

/** What follows from the difference for one first record; null for nothing,
 * `unseen` where the person may not see a record that belongs to it. */
async function judged<V, R extends FollowResult>(
  doors: FollowDoors<V, R>,
  view: V,
  before: readonly FoundSource[],
  { entry, source }: FoundSource,
) {
  const was = before.find(
    (one) =>
      one.entry.operationId === entry.operationId &&
      one.source.recordId === source.recordId,
  )?.source;
  if (!followChanged(entry, was, source)) return null;
  const followers = await doors.host.followers(view, entry, source);
  // Of a record the person may not see they read no name, day, stage or number,
  // and not whether anything is to do with it either.
  let seen = true;
  for (const { recordId } of followers)
    seen =
      seen &&
      (await doors.mayRead(
        view,
        entry.updateOperationId,
        { entityId: entry.entityId, recordId },
        source.company,
      ));
  if (!seen) return 'unseen' as const;
  const act = followAct(entry, was, source, followers);
  if (!act || fetchedAlready(source, act)) return null;
  // Without any right on that type they do not learn either that there is none
  // yet: the same words as where one stands that they may not see.
  if (
    act.act === 'make' &&
    doors.mayReadType &&
    !(await doors.may(view, entry.operationId, source.company)) &&
    !(await doors.mayReadType(view, entry.updateOperationId, source.company))
  )
    return 'unseen' as const;
  const follower = 'follower' in act ? act.follower : null;
  const sourceSeen = await doors.mayRead(
    view,
    editOf(entry.sourceEntityId),
    { entityId: entry.sourceEntityId, recordId: source.recordId },
    source.company,
  );
  return {
    was,
    act,
    follower,
    names: {
      source: sourceSeen ? source.title : null,
      follower: follower ? follower.title : null,
    },
    day: sourceSeen ? source.day : null,
  };
}

/**
 * RENT-STOPS-1: the button of a rule that goes by a stop, pressed by hand. It
 * copies no day out of a booking, so what it made gets the day in the same
 * commit, by its own Edit, as when the rule makes one.
 */
async function dayOfOwnStop<V, R extends FollowResult>(
  doors: FollowDoors<V, R>,
  view: V,
  request: FollowRequest,
  run: Run,
): Promise<void> {
  const { host, entries } = doors;
  const own = entries.filter(
    (entry) =>
      entry.operationId === request.operationId &&
      entry.date?.stopOf !== undefined,
  );
  const recordId = (request.input as { readonly recordId?: unknown } | null)
    ?.recordId;
  if (!own.length || typeof recordId !== 'string') return;
  for (const { entry, source } of await host.sources(view, own, [
    { entityId: own[0]!.sourceEntityId, recordId },
  ])) {
    if (!source.dayOfStop) continue;
    const made = (await host.followers(view, entry, source)).find(
      (one) => !one.calledOff && !one.started,
    );
    if (!made || made.day === source.day) continue;
    if (!(await doors.may(view, entry.updateOperationId, source.company)))
      throw new RecordFollowsRefusal(
        withoutRightWords(entry, 'move', source.day, false),
      );
    const date: FollowRequest = {
      operationId: entry.updateOperationId,
      idempotencyKey: doors.key(
        request.idempotencyKey,
        `${entry.operationId}:${source.recordId}:ownDate`,
      ),
      input: {
        recordId: made.recordId,
        expectedRevision: made.revision,
        patch: {
          [entry.date!.to]: dateWrite(source.day),
        } as ImmutableJsonValue,
      },
    };
    const done = await host.asPart(view, date.idempotencyKey, (child) =>
      pressed(doors, child, date, run, () =>
        doors.deed(child, date, source.company),
      ),
    );
    if (done.outcome !== 'succeeded')
      throw new RecordFollowsRefusal(
        `The ${entry.label} could not be planned for ${dayWords(source.day!)}. Nothing was saved.`,
      );
    // Where the rule made it, that sentence names the day already.
    if (
      run.lines.some(
        (line) =>
          line.operationId === entry.operationId &&
          line.sourceId === source.recordId,
      )
    )
      continue;
    run.lines.push({
      operationId: entry.operationId,
      sourceId: source.recordId,
      act: 'todo',
      followerId: null,
      day: source.day,
      text: `The ${entry.label} is planned for ${dayWords(source.day!)}, the day the charge stops.`,
    });
  }
}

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
  const result = await (host.removing ? host.removing(press) : press());
  if (result.outcome !== 'succeeded') return result;
  const after = await sourcesAfter(doors, view, reach, before, result);
  if (!only) await dayOfOwnStop(doors, view, request, run);
  for (const found of after) {
    const { entry, source } = found;
    const judgement = await judged(doors, view, before, found);
    if (!judgement) continue;
    if (judgement === 'unseen') {
      // The same whether it would move, stay or be called off.
      if (entry.withoutRight !== 'goOn')
        throw new RecordFollowsRefusal(unseenFollower(false));
      run.unseen = true;
      continue;
    }
    const { was, act, follower, names, day } = judgement;
    // RENT-STOPS-1: the job in which this very press is done stays, unsaid.
    if (
      act.act === 'leave' &&
      reach.records.some(({ recordId }) => recordId === follower?.recordId)
    )
      continue;
    const say = (told: FollowLine['act'], text: string) =>
      run.lines.push({
        operationId: entry.operationId,
        sourceId: was ? source.recordId : null,
        act: told,
        followerId: follower?.recordId ?? null,
        day,
        text,
      });
    const deed = act.act in DONE ? (act.act as FollowDeed) : null;
    // RENT-STOPS-1: a button copies no day out of a booking, so what it makes
    // gets the day of the stop by its own Edit, as one that is taken up does.
    const redated =
      !!entry.date &&
      (deed === 'takeUp'
        ? follower?.day !== source.day
        : deed === 'make' && entry.date.stopOf !== undefined);
    if (deed) {
      const needs = {
        make: [
          entry.operationId,
          ...(redated ? [entry.updateOperationId] : []),
        ],
        move: [entry.updateOperationId],
        takeUp: [
          entry.takeUpOperationId!,
          ...(redated ? [entry.updateOperationId] : []),
        ],
        callOff: [follower?.callOff ?? ''],
      }[deed];
      let may = true;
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
    say(act.act, followSentence(entry, { day }, act, names, was?.day));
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
      const patch = entry.date && {
        [entry.date.to]: dateWrite(source.day) as ImmutableJsonValue,
      };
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
        const now = (await host.followers(view, entry, source)).find((one) =>
          follower ? one.recordId === follower.recordId : !one.calledOff,
        );
        const it = now ?? follower;
        if (!it) throw new Error(`follows: ${entry.operationId} made nothing`);
        if (it.day !== source.day)
          await part(
            'date',
            entry.updateOperationId,
            it.recordId,
            it.revision,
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
  // A part of a larger commit that would call one off is refused by its caller.
  if (!(only && run.lines.some(changes)))
    for (const found of after) await heldByFollowers(doors, view, found, run);
  return result;
}

/** SEVERAL-UNITS-1 beside this: a line that is removed takes with it what
 * followed it. Where one of them stays, whatever the reason, so does the line. */
async function heldByFollowers<V, R extends FollowResult>(
  doors: FollowDoors<V, R>,
  view: V,
  { entry, source }: FoundSource,
  run: Run,
): Promise<void> {
  if (!source.gone || !entry.lineOf) return;
  // RECORD-FOLLOWS-2: whatever names the line holds it, not only what this
  // rule's own button made: the removal lets go of that link as a whole.
  const whole: BoundFollower = { ...entry, apart: undefined };
  const standing = (await doors.host.followers(view, whole, source)).filter(
    ({ calledOff }) => !calledOff,
  );
  if (!standing.length) return;
  for (const { recordId } of standing)
    if (
      !(await doors.mayRead(
        view,
        entry.updateOperationId,
        { entityId: entry.entityId, recordId },
        source.company,
      ))
    )
      throw new RecordFollowsRefusal(unseenFollower(false));
  const why = run.lines
    .filter(
      (one) =>
        one.operationId === entry.operationId &&
        one.sourceId === source.recordId,
    )
    .map(({ text }) => text);
  throw new RecordFollowsRefusal(
    `${[...why, `${withArticle(entry.label, true)} that belongs to this ${entry.sourceLabel} stays, so the ${entry.sourceLabel} is not removed`].join(' ')}. Nothing was saved. Call it off on its own page first.`,
  );
}

/** Another person's lock won, and all of it was undone. A fault that names the
 * database's own limits (`sqlState`) is not tried again. */
const passing = (error: unknown): boolean =>
  operationFaultOf(error) === 'passing' &&
  !(error as { readonly sqlState?: unknown }).sqlState;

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
  /** The locks, the press, its followers, held against what was read. */
  const whole = async () => {
    const run: Run = { lines: [] };
    const { records, named, steps, units } = doors.reach(view, request);
    const opened = await host.open(view, {
      operationId: request.operationId,
      idempotencyKey: request.idempotencyKey,
      company,
      records,
      named,
      steps,
      ...(units ? { units } : {}),
      entries: reachedEntries,
    });
    if (opened === 'done')
      return { result: await doors.press(view), lines: [] };
    const result = await pressed(doors, view, request, run, () =>
      doors.press(view),
    );
    const lines = read(run);
    if (result.outcome !== 'succeeded' || yes.ask) return { result, lines };
    const changed = lines.some(changes);
    if (changed && yes.channel !== 'UI')
      throw new RecordFollowsRefusal(readItWords(lines, yes.channel));
    heldAgainst(lines, yes);
    return { result, lines };
  };
  if (host.inside(view)) {
    // LINK-SET-LATER S3: unless that page did, and says what was read there.
    if (yes.read !== undefined) return whole();
    const run: Run = { lines: [] };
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
    return { result, lines: read(run) };
  }
  const once = () => host.together(view, attemptId, yes.ask === true, whole);
  return triedTwice(once);
}

/** Another person's lock won: it is tried once more, as a save alone is. */
async function triedTwice<T>(once: () => Promise<T>): Promise<T> {
  try {
    return await once();
  } catch (error) {
    if (!passing(error)) throw error;
  }
  try {
    return await once();
  } catch (error) {
    throw passing(error) ? new RecordFollowsRefusal(FOLLOWS_BUSY) : error;
  }
}

/** Without a yes to what would change, or with another than was read, a press
 * on a page asks. */
function heldAgainst(lines: readonly FollowLine[], yes: FollowYes): void {
  // What is only left alone needs no yes; it is said with the result.
  if (
    yes.read === undefined
      ? lines.some(changes)
      : !lines.length || yes.read !== followDigest(lines)
  )
    throw new RecordFollowsReview(lines, yes.read !== undefined);
}

/**
 * SHOP-PLAN-2: several edits one person confirmed together, with all that
 * follows each of them: one commit, or nothing at all. Each edit goes through
 * its own ordinary door, under a request of its own.
 */
export function pressAllWithFollowers<V, R extends FollowResult>(
  doors: FollowDoors<V, R>,
  view: V,
  requests: readonly FollowRequest[],
  company: string,
  attemptId: string,
  yes: FollowYes,
  /** Told before each edit, so that a refusal can name its record. */
  begins: (request: FollowRequest) => void,
): Promise<{
  readonly results: readonly R[];
  readonly lines: readonly FollowLine[];
}> {
  const { host } = doors;
  return triedTwice(() =>
    host.together(view, attemptId, yes.ask === true, async () => {
      const run: Run = { lines: [] };
      const reached = requests.map((request) => doors.reach(view, request));
      const opened = await host.open(view, {
        operationId: requests[0]!.operationId,
        idempotencyKey: requests[0]!.idempotencyKey,
        company,
        records: reached.flatMap(({ records }) => records),
        named: reached.flatMap(({ named }) => named),
        steps: [],
        entries: doors.entries,
        edits: requests.flatMap(({ operationId, idempotencyKey }, n) =>
          reached[n]!.records.slice(0, 1).map((record) => ({
            operationId,
            idempotencyKey,
            record,
          })),
        ),
      });
      const results: R[] = [];
      for (const request of requests) {
        begins(request);
        const result = await host.asPart(
          view,
          request.idempotencyKey,
          (own) => {
            const press = () => doors.deed(own, request, company);
            // Sent again: each edit answers with its own receipt.
            return opened === 'done'
              ? press()
              : pressed(doors, own, request, run, press);
          },
        );
        if (result.outcome !== 'succeeded')
          throw new RecordFollowsRefusal(
            'One of them could not be changed. Nothing was saved.',
          );
        results.push(result);
      }
      const lines = read(run);
      if (opened !== 'done' && !yes.ask) heldAgainst(lines, yes);
      return { results, lines };
    }),
  );
}

/**
 * A press that posts to the books or the stock. Its yes is bound to the figures
 * it posts, and its commit is the ledger's own, so nothing else is done in it:
 * the person reads with the result what is left for them to do. It never stops
 * the press, whatever it finds.
 */
export async function tellAfterPosting<V, R extends FollowResult>(
  doors: FollowDoors<V, R>,
  view: V,
  request: FollowRequest,
): Promise<{ readonly result: R; readonly lines: readonly FollowLine[] }> {
  const { host, entries } = doors;
  const reach = doors.reach(view, request);
  const line = (text: string, operationId = ''): FollowLine => ({
    operationId,
    sourceId: null,
    act: 'todo',
    followerId: null,
    day: null,
    text,
  });
  // Inside a larger commit a fault of the database has ended all of it.
  const orUnread = <T>(error: unknown, unread: T): T => {
    if (host.inside(view) && !(error instanceof RecordFollowsRefusal))
      throw error;
    return unread;
  };
  const before = await host
    .sources(view, entries, reach.records)
    .catch((error: unknown) => orUnread(error, null));
  const result = await doors.press(view);
  if (result.outcome !== 'succeeded') return { result, lines: [] };
  if (!before) return { result, lines: [line(FOLLOWS_UNREAD)] };
  try {
    const run: Run = { lines: [] };
    for (const found of await sourcesAfter(
      doors,
      view,
      reach,
      before,
      result,
    )) {
      const judgement = await judged(doors, view, before, found);
      if (judgement === 'unseen') run.unseen = true;
      if (!judgement || judgement === 'unseen') continue;
      const { act, day, names, was } = judgement;
      run.lines.push(
        line(
          followTodo(found.entry, act, day, names) ??
            followSentence(found.entry, { day }, act, names, was?.day),
          found.entry.operationId,
        ),
      );
    }
    return { result, lines: read(run) };
  } catch (error) {
    return orUnread(error, { result, lines: [line(FOLLOWS_UNREAD)] });
  }
}
