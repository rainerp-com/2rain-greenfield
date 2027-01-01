/**
 * BOOKS-START-1: the runner of a ready-made set (`ready-set.ts`). It asks, keeps
 * the answers, works out what they come to, takes one yes and does the acts one
 * after the other, and takes all of it back. It knows no set, act or engine by
 * name: each act is the half that is registered for its kind (`step-engines.ts`),
 * with its own right, its own review and its own single-use grant.
 *
 * Before the yes every act is REHEARSED: read and done in one transaction that is
 * then undone, so that whatever would refuse is known, also where one act rests
 * on another. The yes keeps what each act said. Each act is then done in a
 * transaction of its own, in which the database first lets that one step through
 * (`ready_set_go`), the act is read again and has to say the same, and only then
 * writes. Whether it is done is told by the act's own receipt.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import {
  canonicalize,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { whoActs } from '@north-star/runtime';
import {
  actsForSets,
  againOf,
  answersKept,
  askedOf,
  backOf,
  keptBy,
  LEFT_OUT,
  LIST_GIVEN,
  listOfKey,
  missingKey,
  nothingGoes,
  plannedSteps,
  postsList,
  READY_SET_STEPS,
  readySetProblem,
  readySetsOf,
  setActLabel,
  setIn,
  staysWith,
  type ReadySet,
  type SetActKind,
  type SetAnswers,
  type SetHere,
  type SetList,
  type SetListGiven,
} from '../../canonical-model/src/ready-set.js';
import { rowStepOf, rowStepsOf } from '../../canonical-model/src/row-step.js';
import {
  fileImportDeclarations,
  importIdOf,
} from '../../canonical-model/src/file-import.js';
import {
  buttonEntry,
  catalogueActId,
  STEP_CATALOG,
  stepEffects,
  type StepAsk,
  type StepEngineKind,
} from '../../canonical-model/src/step-catalog.js';
import {
  FileImportUnavailable,
  type FileImportFile,
  type FileImportPageOffered,
  type FileImportState,
} from '../../runtime/src/record-file-import.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { readySetSentence } from '../../runtime/src/ready-set-words.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import type { SourceAny, SourceRowsOfRecord } from './engine-source-list.js';
import type {
  FileListDone,
  FileListGiven,
  FileListGoes,
  FileListHere,
  FileListMoves,
  FileLists,
  FileListSeen,
  FileListStands,
} from './file-import-lists.js';
import { anyRecord } from './record-choices.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  triedInRehearsal,
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  plainSentence,
  wrongAnswer,
  type StepComing,
  type StepEngines,
  type StepListReview,
  type StepPart,
  type StepStood,
  type StepThing,
} from './step-engines.js';

/** One press goes on for so long, and then the page goes on by itself. */
const ONE_PRESS_MS = 8_000;
/** So many rows of a list are looked through for what it proposes. */
const MOST_PROPOSED = 1_000;

/** The pages of "Records from a file" a release has in a company. */
export type FilePages = (
  view: RequestRuntimeView,
  company: string,
) => readonly FileImportPageOffered[];
/** The list of a step, and what it came to when it was agreed to. */
type KeptList = SetListGiven & {
  /** Its rows are acts on the company, of which some may stay. */
  readonly act?: true;
  readonly seen?: Pick<FileListSeen, 'mark' | 'records' | 'moves' | 'on'>;
  /** What of it was in already: this step brings the rest. */
  readonly there?: readonly FileListMoves[];
};
/** One step as the yes keeps it. */
interface KeptStep {
  readonly key: string;
  readonly label: string;
  readonly act: SetActKind;
  readonly answers: SetAnswers;
  readonly list?: KeptList;
  readonly review?: StepListReview;
  readonly operation: string;
  /** The right of the act: whoever reads this step later is asked for it too,
   * also when the act is no longer in the set. */
  readonly p: string;
  readonly r: string;
  /** Of everything the act said before the yes. Empty: it is one that takes back
   * and cannot be tried while the lists that go before it stand, so it is held
   * to nothing but its own answers. */
  readonly digest: string;
  /** What the act said, for whoever reads it again. */
  readonly parts: readonly StepPart[];
  readonly request: string;
}
/** An act as the release has it: its operation, and the right that asks. */
type Pressed = Pick<KeptStep, 'operation' | 'p' | 'r'>;
type Wanted = Pick<KeptStep, 'key' | 'label' | 'act' | 'answers' | 'list'> & {
  /** The step it takes back. */
  readonly undoes?: KeptStep;
};
/** One step of taking back: the act that undoes, or why it stays. */
type BackStep = { readonly undoes: KeptStep; readonly key: string } & (
  Omit<KeptStep, 'key'> | { readonly label: string; readonly stays: string }
);
type PlannedStep = (KeptStep | BackStep) & { readonly done: boolean };
interface Stored {
  readonly missing: readonly string[];
  readonly begun: boolean;
  readonly passed: boolean;
  readonly run?: {
    readonly runId: string;
    readonly revision: number;
    readonly state: 'open' | 'agreed' | 'back';
    readonly answers: SetAnswers;
    readonly digest: string | null;
    readonly mine: boolean;
    readonly by: string | null;
    readonly begunBy: string | null;
    readonly begunAt: string;
    readonly plan: readonly PlannedStep[];
    readonly standing: readonly KeptStep[];
    readonly stop: { readonly key: string; readonly said: string } | null;
  };
}

export interface ReadySetStepShown {
  readonly key: string;
  readonly label: string;
  /** What the act really does, in the platform's words. */
  readonly does: string;
  readonly effects: readonly string[];
  readonly parts: readonly StepPart[];
  readonly state:
    | 'todo'
    | 'done'
    | 'left'
    | 'stays'
    | 'refused'
    | 'unread'
    /** What it would make is here already, just as it says. */
    | 'there';
  /** Why it stays, or cannot be done. */
  readonly why?: string;
  /** How it is taken back later, or that it is not. */
  readonly back?: string;
}
/** A page that a list can be given by. */
export interface ReadySetListShown {
  readonly key: string;
  readonly stepId: string;
  readonly title: string;
  readonly href: string;
}
export interface ReadySetShown {
  readonly set: ReadySet;
  readonly lists: readonly ReadySetListShown[];
  /** The version that was read; 0 while nobody has begun. */
  readonly revision: number;
  readonly answers: SetAnswers;
  readonly begun?: { readonly by: string | null; readonly at: string };
  readonly state:
    | 'asking'
    /** Agreed to, by this person or by somebody else, and not all done. */
    | 'doing'
    | 'done'
    | 'takingBack'
    | 'takenBack';
  /** The yes that is being carried out is this person's. */
  readonly mine: boolean;
  readonly by: string | null;
  /** Once all is done: null when it can be done once more, or the act that is
   * done once for a company. */
  readonly onceBy?: string | null;
  readonly steps: readonly ReadySetStepShown[];
  readonly stop: string | null;
}
export interface ReadySetReview {
  readonly shown: ReadySetShown;
  readonly answers: SetAnswers;
  readonly steps: readonly ReadySetStepShown[];
  /** What stands in the way, by question or step; then there is no yes. */
  readonly problems: readonly string[];
  /** The lists whose pages ask something first, by the key of their step. */
  readonly asks: Readonly<Record<string, FileImportState>>;
  readonly digest: string;
}
export type ReadySetAnswer<T> =
  | T
  | {
      readonly kind: 'refused';
      readonly sentence: string;
      /** Only "Go on" finds out what became of it. */
      readonly goOn?: true;
    }
  /** Only some of the rights: which acts are missing, and nothing else. */
  | {
      readonly kind: 'lacks';
      readonly label: string;
      readonly acts: readonly string[];
      readonly begun: boolean;
      /** This person said "Not for me". */
      readonly passed: boolean;
    };
export interface ReadySetOffered {
  readonly setId: string;
  readonly label: string;
  readonly says: string;
  /** Acts this person has no right to; then they cannot begin. */
  readonly lacks: readonly string[];
  /** Why nobody can begin it here just now. */
  readonly held?: string;
  readonly begun: boolean;
}

export interface ReadySetGateway {
  /** What Today offers this person in this company, and how many sets they may
   * do here, also those that are not offered. */
  today(
    view: RequestRuntimeView,
    company: string,
  ): Promise<{
    readonly offers: readonly ReadySetOffered[];
    readonly all: number;
  }>;
  /** Every set this person may do in this company. */
  all(
    view: RequestRuntimeView,
    company: string,
  ): Promise<
    readonly {
      readonly setId: string;
      readonly label: string;
      readonly about: string;
    }[]
  >;
  open(
    view: RequestRuntimeView,
    company: string,
    setId: string,
  ): Promise<ReadySetAnswer<ReadySetShown> | null>;
  /** Keeps the answers; null as answers: "Not for me", which one of the rights
   * is enough for. */
  keep(
    view: RequestRuntimeView,
    at: ReadySetAt,
    answers: SetAnswers | null,
  ): Promise<ReadySetAnswer<ReadySetShown> | null>;
  /** All that the answers come to, or all that taking back comes to. */
  review(
    view: RequestRuntimeView,
    at: ReadySetAt,
    way: 'do' | 'back',
    /** Changed answers for what is left, where the set was agreed to before. */
    answers?: SetAnswers,
  ): Promise<ReadySetAnswer<ReadySetReview> | null>;
  /** The one yes to exactly that; it then goes on as `goOn`. */
  yes(
    view: RequestRuntimeView,
    at: ReadySetAt,
    way: 'do' | 'back',
    digest: string,
    answers?: SetAnswers,
  ): Promise<ReadySetAnswer<ReadySetShown> | null>;
  goOn(
    view: RequestRuntimeView,
    at: ReadySetAt,
  ): Promise<ReadySetAnswer<ReadySetShown> | null>;
  /** What was said of a list on its page, for the page to go on with; null where
   * this person has no such list here. */
  list(
    view: RequestRuntimeView,
    company: string,
    setId: string,
    listKey: string,
  ): Promise<{
    readonly label: string;
    readonly revision: number;
    readonly given: FileListGiven | null;
  } | null>;
  /** A file with what its page was told of it, taken as the list of a step. Its
   * page is shown again where it asks something, also what only the steps before
   * it make known; else it is kept with the answers. A set that was agreed to
   * keeps nothing: then the answers come back for a new review. */
  giveList(
    view: RequestRuntimeView,
    at: ReadySetAt,
    listKey: string,
    file: FileListGiven,
  ): Promise<ReadySetAnswer<
    | { readonly page: FileImportState }
    | {
        readonly answers: SetAnswers;
        readonly revision: number;
        readonly saved: boolean;
      }
  > | null>;
  /** Puts away what was begun, while nothing of it is done; then the set is as
   * it was before that. */
  putAway(
    view: RequestRuntimeView,
    at: ReadySetAt,
  ): Promise<ReadySetAnswer<ReadySetShown> | null>;
}
export interface ReadySetAt {
  readonly company: string;
  readonly setId: string;
  /** The version this person read. */
  readonly revision: number;
}

const some = (all: readonly string[]) =>
  `${all.slice(0, 6).join(' ')}${all.length > 6 ? ` And ${String(all.length - 6)} more.` : ''}`;
/** What a list's page kept of it; null where it is no such thing. */
const givenOf = (text: string | undefined): FileListGiven | null => {
  if (!text) return null;
  try {
    const { job, name, ...more } = JSON.parse(text) as Partial<
      Omit<FileImportFile, 'bytes'>
    >;
    return typeof job === 'string' && typeof name === 'string'
      ? { ...more, job, name }
      : null;
  } catch {
    return null;
  }
};
const saysChanged = (error: unknown): boolean =>
  error instanceof Error &&
  (error.message.trim() === 'readySet.changed' || saysChanged(error.cause));
/** Why a set that is done is not offered to be done once more. */
export const onceWords = (act: string): string =>
  `This is done once for a company, because of “${act}”.`;
const refused = (sentence: string) => ({ kind: 'refused' as const, sentence });
/** What the database refused, in words; anything else is thrown on. */
const saidBy = (error: unknown) => {
  for (let at: unknown = error; at instanceof Error; at = at.cause) {
    const sentence = readySetSentence(at.message);
    if (sentence) return refused(sentence);
  }
  throw error;
};
/** A COMMIT whose answer was lost comes with the ROLLBACK that failed after it. */
const notKnown = (error: unknown): boolean =>
  error instanceof AggregateError
    ? error.errors.some(notKnown)
    : uncertainFailure(error);
/** Nothing goes back before it. */
const NONE_GOES: FileListGoes = { currencies: new Set(), records: new Set() };
/** Before the key of a step: it is done, and this is what stayed out. */
const NOT_WHOLE = 'done ';
const CHANGES_NOTHING =
  'This is done, as it stands here. What was changed in its answers since does nothing: change it by its own button.';
const LOOK_AGAIN = 'Look at it again: it says how far it is.';
/** What the database refused, in words, or that nobody knows whether it was
 * kept: the answer to its COMMIT was lost. */
const keptOr = (error: unknown, what: string) =>
  notKnown(error)
    ? refused(`It is not known yet whether ${what}. ${LOOK_AGAIN}`)
    : saidBy(error);
const outOfTime = (error: unknown): boolean =>
  error instanceof Error &&
  ((error as { readonly code?: unknown }).code === '57014' ||
    outOfTime(error.cause));
/** Before the yes nothing is ever written, so a wait that ran out or a lost
 * connection is only "not now". */
const notNow = (error: unknown) => {
  if (!notKnown(error)) throw error;
  return refused(
    outOfTime(error)
      ? 'This is too much to be read in one go just now. Leave some of it out and do that afterwards, or look again in a moment; nothing was done.'
      : 'Somebody else is working on the same records just now. Look again in a moment; nothing was done.',
  );
};
const hash = (value: unknown) =>
  createHash('sha256')
    .update(canonicalize(value as never))
    .digest('hex');
/** What an act said, in one text: for a stop, which shows both. */
const inWords = (parts: readonly StepPart[]): string =>
  parts
    .flatMap((part): string[] => {
      const value = (one: unknown): string =>
        typeof one === 'string'
          ? one
          : ((one as { readonly label?: string }).label ?? '');
      switch (part.kind) {
        case 'facts':
          return part.rows.map((one) => `${one.label}: ${value(one.value)}`);
        case 'changes':
          return part.rows.map(
            (one) => `${one.label}: ${value(one.now)} → ${value(one.becomes)}`,
          );
        case 'table':
          return part.rows.map((row) => row.map(value).join(' '));
        case 'totals':
          return part.rows.map(
            (one) => `${one.label}: ${one.currency} ${one.amount}`,
          );
        case 'follows':
          return part.sentences.map(plainSentence);
        case 'withheld':
          return [part.says];
        default:
          return [];
      }
    })
    .join('; ');

/** A step that said something else than before the yes, or was refused. */
class Stopped extends Error {
  constructor(
    readonly key: string,
    readonly sentence: string,
  ) {
    super('readySet.stopped');
  }
}

export function createReadySetGateway(options: {
  readonly pool: Pool;
  readonly engines: StepEngines;
  readonly queryGateway: SemanticQueryGateway;
  readonly rowsOfSource: SourceRowsOfRecord;
  readonly anyOfSource: SourceAny;
  /** Null where no file is brought in as a job. */
  readonly lists?: () => FileLists | null;
  readonly filePages?: FilePages;
  readonly definition: (
    releaseId: string,
  ) => Promise<VersionedNormalizedApplicationPackage>;
  readonly now?: () => number;
}): ReadySetGateway {
  const {
    pool,
    engines,
    queryGateway,
    definition,
    now = () => performance.now(),
  } = options;

  const setsIn = async (view: RequestRuntimeView) => {
    const design = await definition(view.release.releaseId);
    return { design, sets: readySetsOf(design) };
  };
  /** The operation of each of these acts and of what takes it back, as the
   * release has them, and the right it asks. */
  const actsOf = (
    view: RequestRuntimeView,
    design: VersionedNormalizedApplicationPackage,
    acts: Iterable<string>,
    /** What brings lists in, and what takes them back. */
    lists: Iterable<Pick<SetList, 'entityId' | 'page'> & { act?: string }> = [],
  ) => {
    const operations = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const kinds = new Set<StepEngineKind>();
    for (const act of acts) {
      kinds.add(act as StepEngineKind);
      const back = buttonEntry(act)?.inSet?.takenBack;
      if (back && 'act' in back) kinds.add(back.act);
    }
    const found = new Map<string, Pressed>();
    const names = new Map<string, string>();
    const press = (
      key: string,
      operation: (typeof operations)[number] | undefined,
    ) => {
      const right =
        operation &&
        design.permissions.find(
          ({ permissionId }) => permissionId === operation.permissionId,
        );
      if (operation && right)
        found.set(key, {
          operation: operation.operationId,
          p: right.permissionId,
          r: right.resource.targetId,
        });
    };
    for (const kind of kinds) {
      const reviewed = buttonEntry(kind)?.inSet?.reviewedList;
      const asksFor = reviewed?.asksFor ?? buttonEntry(kind)?.button.asksFor;
      names.set(kind, nameOf(kind));
      press(
        kind,
        operations.find(
          ({ lifecycle, effect }) =>
            lifecycle === 'active' &&
            effect.kind === 'registeredCapabilityEffect' &&
            effect.capability.targetId === asksFor,
        ),
      );
      const first = found.get(kind);
      if (first && reviewed)
        found.set(kind, { ...first, operation: catalogueActId(kind) });
    }
    const pages = fileImportDeclarations(design);
    for (const { entityId, page, act } of lists) {
      const own = pages.find(
        (one) => one.entityId === entityId && importIdOf(one) === page,
      );
      const step = own?.step
        ? rowStepOf(design, entityId, own.step.operationId, own.step.kind)
        : // Its page is gone: what was brought in by it can still go back.
          rowStepsOf(design, entityId).find(({ kind }) => kind === act);
      if (!step) continue;
      for (const [key, id] of [
        [listKey({ entityId, page }), step.operationId],
        [listKey({ entityId, page }, true), step.undo],
      ] as const) {
        names.set(key, own?.title ?? step.label);
        press(
          key,
          operations.find(
            ({ lifecycle, operationId }) =>
              lifecycle === 'active' && operationId === id,
          ),
        );
      }
    }
    return { kinds, found, names };
  };
  /** Its operation among those of the set, and that of what takes it back. */
  const listKey = (
    { entityId, page }: Pick<SetListGiven, 'entityId' | 'page'>,
    back = false,
  ) => `${entityId} ${page}${back ? ' back' : ''}`;
  const pressedBy = (step: Pick<Wanted, 'act' | 'list' | 'undoes'>): string =>
    step.list ? listKey(step.list, step.undoes !== undefined) : step.act;
  /** What the acts stand on: nothing of a page, only the company. */
  const thing = (company: string): StepThing => ({
    entityId: null,
    company,
    recordId: null,
    rowId: null,
  });
  const withCompany = (
    act: StepEngineKind,
    company: string,
    answers: SetAnswers,
  ): SetAnswers => {
    const ask = buttonEntry(act)?.button.company?.ask;
    return ask ? { ...answers, [ask]: company } : answers;
  };
  const nameOf = (act: string) => setActLabel(act);

  interface Opened {
    readonly set: SetHere;
    readonly stored: Stored;
    readonly needs: string;
    readonly operations: ReadonlyMap<string, Pressed>;
    /** Why the set as it is today can do nothing. What was done by it can still
     * be read and taken back. */
    readonly cannot: string | null;
    readonly at: {
      readonly view: RequestRuntimeView;
      readonly company: string;
    };
  }
  type Found =
    | Opened
    | Extract<ReadySetAnswer<never>, { kind: 'refused' | 'lacks' }>
    | null;
  /** The set as it is today, and the rights its acts ask. */
  const askedNow = async (view: RequestRuntimeView, setId: string) => {
    const { design, sets } = await setsIn(view);
    const saved = sets.find((one) => one.setId === setId);
    if (!saved) return null;
    const set = setIn(saved, design);
    const asked = set.steps.flatMap(({ act, lists }) => (lists ? [] : [act]));
    const today = actsOf(view, design, asked, set.lists);
    const needs = JSON.stringify(
      [...today.found.values()].map(({ p, r }) => ({ p, r })),
    );
    return { design, set, asked, today, needs };
  };
  /** The set, and how far it is, as far as this person may know it. */
  const find = async (
    view: RequestRuntimeView,
    company: string,
    setId: string,
    /** Also a set that is off and has nothing left: whoever goes on with its
     * taking back learns that it is over. */
    over = false,
  ): Promise<Found> => {
    const now = await askedNow(view, setId);
    if (!now) return null;
    const { design, set, asked, today, needs } = now;
    const stored = await withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ now: Stored | null }>(
            'SELECT platform.ready_set_read($1,$2,$3::jsonb) AS now',
            [company, setId, needs],
          )
        ).rows[0]?.now ?? null,
      'read committed',
    );
    // Nothing of it is this person's; and a set that is off is open only
    // where something of it can still be taken back.
    if (!stored || (set.status === 'retired' && !stored.begun && !over))
      return null;
    // The set may have been changed since: the acts of its last yes count too.
    const did = (stored.run?.plan ?? []).flatMap((one) => [
      ...('act' in one ? [one] : []),
      ...('undoes' in one ? [one.undoes] : []),
    ]);
    const { kinds, found, names } = actsOf(
      view,
      design,
      [...asked, ...did.flatMap(({ act, list }) => (list ? [] : [act]))],
      [
        ...(set.lists ?? []),
        ...did.flatMap(({ act, list }) => (list ? [{ ...list, act }] : [])),
      ],
    );
    const lacking = [...found.keys()].filter((key) =>
      stored.missing.includes(found.get(key)!.p),
    );
    // A right of what was done before, which the set of today does not ask.
    const before = actsOf(view, design, actsForSets()).found;
    const others = stored.missing.flatMap((p) =>
      lacking.some((kind) => found.get(kind)?.p === p)
        ? []
        : [
            [...before].find(([, one]) => one.p === p)?.[0] ??
              'what was done here before',
          ],
    );
    // The act's own whole right too: a role of one company, a hidden record.
    for (const kind of kinds) {
      if (lacking.includes(kind)) continue;
      const engine = engines.of(kind);
      if (buttonEntry(kind)?.inSet?.reviewedList) {
        const types = did.flatMap((one) =>
          one.act === kind ? (one.review?.types ?? []) : [],
        );
        if (
          !found.has(kind) ||
          !(await engine?.reviewedList?.may(view, company, types))
        ) {
          lacking.push(kind);
          continue;
        }
      }
      if (
        found.has(kind) &&
        !(await engine?.may(
          view,
          thing(company),
          withCompany(kind, company, {}),
        ))
      )
        lacking.push(kind);
    }
    // The same of each page of a list, as the page itself asks: the books want
    // rights of their own beside that of the operation.
    for (const { entityId, page, stepId } of set.lists ?? []) {
      const key = listKey({ entityId, page });
      const act = set.steps.find((one) => one.stepId === stepId)!.act;
      const operation = found.get(key)?.operation;
      if (!operation || lacking.includes(key)) continue;
      const engine = engines.of(act as StepEngineKind);
      const at = { ...thing(company), entityId };
      if (
        !engine ||
        !(await engine.may(view, at, { operation })) ||
        (
          await engine.read(
            view,
            at,
            { operation },
            { filled: false, search: {} },
          )
        ).kind === 'refused'
      )
        lacking.push(key);
    }
    if (lacking.length || others.length)
      return {
        kind: 'lacks',
        label: set.label,
        acts: [
          ...new Set(
            [...lacking, ...others].map((one) => names.get(one) ?? nameOf(one)),
          ),
        ],
        begun: stored.begun,
        passed: stored.passed,
      };
    const gone = [...today.kinds].filter((kind) => !found.has(kind));
    const problem =
      set.status === 'active' ? readySetProblem(set, design) : null;
    const cannot = gone.length
      ? `“${set.label}” needs ${gone.map((one) => `“${nameOf(one)}”`).join(' and ')}, and no page of this app has it. Whoever may customize adds it first.`
      : problem
        ? `“${set.label}” cannot be used now. ${problem}`
        : null;
    if (cannot && !stored.run?.standing.length && !(over && !stored.run))
      return refused(cannot);
    return {
      set,
      stored,
      needs,
      operations: found,
      cannot,
      at: { view, company },
    };
  };
  const opened = (found: Found): found is Opened =>
    found !== null && !('kind' in found);

  /** Whether what the act made only goes while nothing uses it. */
  const asksUse = (act: SetActKind | undefined): boolean => {
    const back = act && buttonEntry(act)?.inSet?.takenBack;
    return back !== undefined && 'act' in back && back.unlessUsed === true;
  };
  const actShown = (act: SetActKind) => ({
    // What an act on a list does stands with its list.
    does: buttonEntry(act)?.button.does ?? '',
    effects: stepEffects(STEP_CATALOG[act]),
  });
  /** Until when this one goes, by its act or by the one that keeps it. */
  const untilWhen = (steps: readonly Wanted[], key: string): string => {
    const act = steps.find((one) => one.key === key)?.act;
    const back = act && buttonEntry(act)?.inSet?.takenBack;
    if (back && 'act' in back && back.until) return `, ${back.until}`;
    const by = act && steps.find((one) => keptBy(one.act).includes(act));
    return by ? `, and only when “${by.label}” goes` : '';
  };
  /** How each of these goes back if all of them are done: one that stays may
   * keep another with it, and that is read before the yes. */
  const backWords = (steps: readonly Wanted[]): ReadonlyMap<string, string> =>
    new Map(
      backOf(steps).map(({ key, back }) => [
        key,
        'stays' in back
          ? back.stays
          : steps.find((one) => one.key === key)?.list
            ? 'Taken back before all that was done before it. If anything of it has to stay, all that comes before it stays too.'
            : `Taken back by “${nameOf(back.act)}”${asksUse(steps.find((one) => one.key === key)?.act) ? ', unless it is in use by then' : ''}${untilWhen(steps, key)}.`,
      ]),
    );
  const onceIn = (set: ReadySet): string | null => {
    const act = set.steps.find((one) => buttonEntry(one.act)?.inSet?.once)?.act;
    return act === undefined ? null : nameOf(act);
  };
  const listsShown = ({ set }: Opened, view: RequestRuntimeView, at: string) =>
    (set.lists ?? []).flatMap((one): ReadySetListShown[] => {
      const page = pageOf(view, at, one);
      return page
        ? [
            {
              key: one.key,
              stepId: one.stepId,
              title: one.title,
              href: page.href,
            },
          ]
        : [];
    });
  const pageOf = (
    view: RequestRuntimeView,
    company: string,
    { entityId, page }: Pick<SetListGiven, 'entityId' | 'page'>,
  ) =>
    options
      .filePages?.(view, company)
      .find(
        ({ target }) =>
          target.entityId === entityId &&
          importIdOf({ entityId, id: target.page }) === page,
      );
  const shownOf = (found: Opened): ReadySetShown => {
    const { set, stored, at } = found;
    const { run } = stored;
    const lists = listsShown(found, at.view, at.company);
    if (!run)
      return {
        set,
        lists,
        revision: 0,
        answers: {},
        state: 'asking',
        mine: true,
        by: null,
        steps: [],
        stop: null,
      };
    const goes = backWords(
      run.state === 'agreed' ? (run.plan as readonly KeptStep[]) : [],
    );
    const steps = run.plan.map((one): ReadySetStepShown => {
      if ('stays' in one)
        return {
          key: one.key,
          label: one.label,
          ...actShown(one.undoes.act),
          parts: one.undoes.parts,
          state: 'stays',
          why: one.stays,
        };
      return {
        key: one.key,
        label: one.label,
        ...actShown(one.act),
        parts: one.parts,
        state: one.done ? 'done' : 'todo',
        ...(goes.has(one.key) && { back: goes.get(one.key)! }),
      };
    });
    const next = steps.find(({ state }) => state === 'todo');
    const left = next !== undefined;
    return {
      set,
      lists,
      revision: run.revision,
      answers: run.answers,
      begun: { by: run.begunBy, at: run.begunAt },
      state:
        run.state === 'open'
          ? 'asking'
          : run.state === 'agreed'
            ? left
              ? 'doing'
              : 'done'
            : left
              ? 'takingBack'
              : 'takenBack',
      mine: run.mine,
      by: run.by,
      ...(run.state === 'agreed' && !left && { onceBy: onceIn(set) }),
      steps,
      // A stop is of the step it stands at: one that was got over is told no more.
      // What stayed out of the last one is told for as long as it is done.
      stop:
        run.stop &&
        (next
          ? run.stop.key === next.key
          : run.state === 'agreed' && run.stop.key.startsWith(NOT_WHOLE))
          ? run.stop.said
          : null,
    };
  };

  const go = (
    view: RequestRuntimeView,
    at: ReadySetAt,
    needs: string,
    verb: string,
    body: unknown,
  ) =>
    withRecordWrite(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ revision: number }>(
            'SELECT platform.ready_set_go($1,$2,$3::jsonb,$4,$5,$6::jsonb) AS revision',
            [
              at.company,
              at.setId,
              needs,
              at.revision,
              verb,
              JSON.stringify(body),
            ],
          )
        ).rows[0]!.revision,
    );

  /** Reads one act and does it, inside the transaction that is open. */
  const act = async (
    view: RequestRuntimeView,
    company: string,
    step: Wanted,
    requestKey: string,
    /** What it said before the yes; without it, this is before the yes. */
    agreed?: Pick<KeptStep, 'digest' | 'parts'>,
  ) => {
    const did = await actRead(view, company, step, requestKey, agreed);
    const { undoes } = step;
    // The act holds the lock of what it changed, so nothing begins to use it
    // between this answer and the end of the transaction.
    if (undoes && asksUse(undoes.act)) {
      const engine = engines.of(undoes.act as StepEngineKind);
      const used = engine?.usedBy
        ? await engine.usedBy(
            view,
            thing(company),
            withCompany(undoes.act as StepEngineKind, company, undoes.answers),
          )
        : 'Nobody can say whether it is in use.';
      if (used !== null) throw new Stopped(step.key, used);
    }
    return did;
  };
  const reviewList = async (
    view: RequestRuntimeView,
    company: string,
    step: Pick<Wanted, 'key' | 'act' | 'answers'>,
    requestKey?: string,
  ) => {
    const list = engines.of(step.act as StepEngineKind)?.reviewedList;
    if (!list) throw new Stopped(step.key, 'This list cannot be read here.');
    const seen = await list.read(view, company, step.answers, requestKey);
    if (seen.kind === 'refused')
      throw new Stopped(
        step.key,
        seen.sentence ??
          buttonEntry(step.act)!.button.refusals[seen.reason] ??
          'This list cannot be read here.',
      );
    return seen;
  };

  const actRead = (
    view: RequestRuntimeView,
    company: string,
    step: Wanted,
    requestKey: string,
    agreed?: Pick<KeptStep, 'digest' | 'parts'>,
  ) =>
    withConfirmedStepRequest(view, randomUUID(), async (child) => {
      const engine = engines.of(step.act as StepEngineKind);
      if (!engine)
        throw new Stopped(step.key, 'This act is not here any more.');
      const seen = await engine.read(
        child,
        thing(company),
        withCompany(step.act as StepEngineKind, company, step.answers),
        { filled: true, search: {}, settled: true },
      );
      if (seen.kind !== 'review')
        throw new Stopped(
          step.key,
          seen.kind === 'refused'
            ? (seen.sentence ??
                buttonEntry(step.act)!.button.refusals[seen.reason] ??
                'This cannot be done here.')
            : seen.kind === 'nothing'
              ? seen.says
              : seen.kind === 'ask' && seen.problem
                ? seen.problem
                : 'It asks something more, which this set does not answer.',
        );
      const digest = hash(seen.parts);
      if (agreed?.digest && digest !== agreed.digest)
        throw new Stopped(
          step.key,
          `It is not what was agreed to any more. Agreed: ${inWords(agreed.parts)}. Now: ${inWords(seen.parts)}`,
        );
      const did = await seen.run({
        requestKey,
        proof: seen.proof?.() ?? null,
        stillAgreed: (again) => hash(again) === hash(seen.agreed),
        carry: null,
      });
      if (did.kind === 'refused')
        throw new Stopped(
          step.key,
          did.sentence ??
            buttonEntry(step.act)!.button.refusals[did.reason] ??
            'This cannot be done here.',
        );
      return { digest, parts: seen.parts };
    });

  /** All of them in one transaction that is undone: what each says. One that is
   * refused is undone alone, and `otherwise` says what becomes of it: another
   * way to do it, that it is passed over, or that all ends here. It is told
   * with what the act said first. A step that posts cannot be undone alone
   * (`triedInRehearsal`): then the whole begins again, and knows by now. */
  /** What a step would make may be there already, just as it says: then it is
   * passed over, and that is said in place of why it was refused. */
  const thereAlready = async (
    view: RequestRuntimeView,
    company: string,
    { key, act, answers, list, undoes }: Wanted,
    refusals: Map<string, string>,
  ): Promise<'pass' | null> => {
    if (list || undoes) return null;
    const kind = act as StepEngineKind;
    const there = await engines
      .of(kind)
      ?.standsAlready?.(
        view,
        thing(company),
        withCompany(kind, company, answers),
      );
    if (!there) return null;
    refusals.set(key, there);
    return 'pass';
  };
  /** Asks the lists of this app about the list of a step. */
  const listRead = async <T>(
    view: RequestRuntimeView,
    company: string,
    step: Pick<Wanted, 'key' | 'list'>,
    ask: (lists: FileLists, here: FileListHere) => Promise<T>,
  ): Promise<T> => {
    const { list } = step;
    const lists = options.lists?.();
    const page = list && pageOf(view, company, list);
    if (!lists || !page)
      throw new Stopped(step.key, 'No page of this app takes this list now.');
    try {
      return await ask(lists, {
        target: page.target,
        ...(list.given && { given: givenOf(list.given)! }),
        ...(list.typed && { typed: list.typed }),
        ...(list.there && { there: list.there }),
      });
    } catch (error) {
      if (
        error instanceof FileImportUnavailable ||
        (error as Error).name === 'BulkNotNow'
      )
        throw new Stopped(
          step.key,
          'This list cannot be read. A file is kept for seven days and for the person who gave it, and it takes the right to bring it in. Give it again.',
        );
      throw error;
    }
  };
  const rehearsed = async (
    view: RequestRuntimeView,
    company: string,
    steps: readonly Wanted[],
    otherwise: (step: Wanted) => Wanted | 'pass' | null,
    /** Why this one is not even tried, now that others were passed over. */
    held?: (step: Wanted, passed: ReadonlyMap<string, string>) => string | null,
  ) => {
    const context = trustedContextForRequestRuntimeView(view);
    const other = new Map<string, Wanted | 'pass'>();
    const refusals = new Map<string, string>();
    for (;;) {
      const said = new Map<
        string,
        Pick<KeptStep, 'digest' | 'parts' | 'list' | 'review'>
      >();
      const asks = new Map<string, FileImportState>();
      /** What the lists so far put where; null once one could not be tried. */
      let coming: readonly StepComing[] | null = [];
      /** Where accounts stand once the lists so far are in. */
      const stood: StepStood[] = [];
      let stopped: string | null = null;
      let again = false;
      const done = async () => {
        for (const step of steps)
          for (;;) {
            const why = other.has(step.key) ? null : held?.(step, refusals);
            if (why) {
              refusals.set(step.key, why);
              other.set(step.key, 'pass');
            }
            const way = other.get(step.key) ?? step;
            if (way === 'pass') break;
            const { list } = way;
            const read =
              list && way.undoes
                ? () => listGoes(view, company, way.undoes!, NONE_GOES)
                : list
                  ? async () => {
                      const seen = await listRead(
                        view,
                        company,
                        way,
                        (one, here) =>
                          one.foresee(view, here, coming, true, stood),
                      );
                      if ('asks' in seen) {
                        asks.set(way.key, seen.page);
                        throw new Stopped(way.key, seen.asks);
                      }
                      if (seen.problems.length)
                        throw new Stopped(way.key, seen.problems.join(' '));
                      const { mark, on, records, moves, parts } = seen;
                      stood.push(...seen.stood);
                      coming =
                        seen.untried || !coming
                          ? null
                          : [...coming, ...seen.coming];
                      return {
                        digest: mark,
                        parts,
                        list: {
                          ...list,
                          ...(seen.act && { act: true as const }),
                          seen: { mark, on, records, moves },
                        },
                      };
                    }
                  : () => act(view, company, way, randomUUID());
            // Its rows may be acts, each with a savepoint of its own; the list
            // itself makes nothing, so none is needed around it.
            const posts =
              list !== undefined || buttonEntry(way.act)?.onlyByYes === 'posts';
            try {
              if (buttonEntry(way.act)?.inSet?.reviewedList) {
                // What the earlier steps put here is in this transaction.
                // No receipt or consent is made as part of rehearsal.
                const seen = await withConfirmedStepRequest(
                  view,
                  randomUUID(),
                  (child) => reviewList(child, company, way),
                );
                if (seen.kind === 'nothing') {
                  other.set(step.key, 'pass');
                  refusals.set(step.key, seen.says);
                } else {
                  said.set(step.key, {
                    digest: seen.digest,
                    review: seen.review,
                    parts: seen.parts,
                  });
                  if (coming) coming = [...coming, ...seen.coming];
                }
                break;
              }
              said.set(
                step.key,
                posts
                  ? await read()
                  : await triedInRehearsal(pool, context, read),
              );
              break;
            } catch (error) {
              if (!(error instanceof Stopped)) throw error;
              if (!refusals.has(step.key))
                refusals.set(step.key, error.sentence);
              const next = buttonEntry(way.act)?.inSet?.reviewedList
                ? null
                : other.has(step.key)
                  ? await thereAlready(view, company, step, refusals)
                  : (otherwise(step) ??
                    (await thereAlready(view, company, step, refusals)));
              if (next) other.set(step.key, next);
              else stopped = step.key;
              again = next !== null && posts;
              if (!next || again) throw error;
            }
          }
      };
      if (steps.length)
        try {
          await rehearseConfirmedSteps(pool, context, randomUUID(), done, true);
        } catch (error) {
          if (!(error instanceof Stopped)) throw error;
          if (again) continue;
        }
      return { said, stopped, other, refusals, asks };
    }
  };

  const missingAnswers = (set: ReadySet, answers: SetAnswers) =>
    askedOf(set, answers).flatMap(({ key, question, label }) => {
      const { options, type, required } = question;
      // Only what a step really takes has to be there: a question of a step that
      // is not done now may stay open.
      const value = answers[key] ?? '';
      if (type === 'choice')
        return value
          ? options?.some(({ optionId }) => optionId === value)
            ? []
            : [`Choose “${label}” from the list.`]
          : required
            ? [`Fill in “${label}”.`]
            : [];
      const problem = wrongAnswer(
        {
          id: key,
          label,
          type,
          required: required ?? false,
          starts: 'empty',
        } as StepAsk,
        label,
        value,
      );
      return problem ? [problem] : [];
    });

  interface Proposal {
    readonly review: ReadySetReview;
    readonly plan: readonly (KeptStep | BackStep)[];
  }
  /** The page and kind of a list, for the step that takes it back. */
  const backList = (list: KeptList | undefined) =>
    list
      ? {
          list: {
            entityId: list.entityId,
            page: list.page,
            ...(list.act && { act: true as const }),
          },
        }
      : {};
  /** What is there still of a list, as its own page would take it back. */
  const listGoes = async (
    view: RequestRuntimeView,
    company: string,
    { key, request }: KeptStep,
    goes: FileListGoes,
  ): Promise<
    Pick<KeptStep, 'digest' | 'parts'> & {
      readonly records: readonly string[];
      readonly moves: readonly FileListMoves[];
    }
  > => {
    const now = await options.lists?.()?.stands(view, company, request, goes);
    if (!now || now.stays)
      throw new Stopped(key, now?.stays ?? 'It cannot be taken back here now.');
    const parts: StepPart[] = [
      {
        kind: 'facts',
        rows: [{ label: 'Records', value: String(now.count) }],
      },
      ...(now.moves.length
        ? [
            {
              kind: 'totals' as const,
              rows: now.moves.map(({ currency, total }) => ({
                label: 'Together',
                amount: total,
                currency,
              })),
            },
          ]
        : []),
      { kind: 'follows', sentences: [now.how] },
    ];
    const { records, moves } = now;
    return { digest: hash(parts), parts, records, moves };
  };
  /** What taking back comes to where lists were brought in. Each rests on all
   * that was done before it, so the last goes first. What is behind them cannot
   * be tried while they stand, so its engine is asked what would keep it once
   * they are gone. If one of them has to stay, nothing goes: `blocked` says what
   * and why. Only an account that is used stays by itself, and is named. */
  const backOverLists = async (
    view: RequestRuntimeView,
    found: Opened,
    company: string,
    kept: (step: Wanted, told: Pick<KeptStep, 'digest' | 'parts'>) => KeptStep,
  ): Promise<{
    readonly plan: readonly BackStep[];
    readonly blocked: readonly string[];
  }> => {
    const standing = found.stored.run?.standing ?? [];
    const plan: BackStep[] = [];
    const blocked: {
      readonly key: string;
      readonly label: string;
      readonly why: string;
    }[] = [];
    const goes = { currencies: new Set<string>(), records: new Set<string>() };
    const asked = new Set<string>();
    for (const { key, back } of backOf(standing)) {
      const undoes = standing.find((one) => one.key === key)!;
      const { label, list } = undoes;
      const stay = (stays: string) => plan.push({ key, label, undoes, stays });
      const block = (why: string) => {
        blocked.push({ key, label, why });
        stay(why);
      };
      if ('stays' in back) {
        stay(back.stays);
        continue;
      }
      const wanted: Wanted = {
        key,
        label,
        act: back.act,
        answers: back.answers,
        undoes,
        ...backList(list),
      };
      if (!found.operations.has(pressedBy(wanted))) {
        block(
          `No page of this app has “${nameOf(back.act)}” any more, which would take it back.`,
        );
        continue;
      }
      if (list) {
        try {
          const { records, moves, ...told } = await listGoes(
            view,
            company,
            undoes,
            goes,
          );
          plan.push({ ...kept(wanted, told), undoes });
          for (const id of records) goes.records.add(id);
          if (postsList(undoes))
            for (const { currency } of moves) goes.currencies.add(currency);
        } catch (error) {
          if (!(error instanceof Stopped)) throw error;
          block(error.sentence);
        }
        continue;
      }
      const act = undoes.act as StepEngineKind;
      asked.add(act);
      const why = await engines
        .of(act)
        ?.stays?.(view, thing(company), [], goes.records);
      if (why) {
        block(why);
        continue;
      }
      const used = asksUse(act)
        ? await engines
            .of(act)
            ?.usedBy?.(
              view,
              thing(company),
              withCompany(act, company, undoes.answers),
            )
        : null;
      if (used) stay(used);
      else
        plan.push({
          ...kept(wanted, {
            digest: '',
            parts: [
              answersTold(wanted),
              {
                kind: 'follows',
                sentences: [
                  'The lists go first, and this is read again when its turn comes.',
                ],
              },
            ],
          }),
          undoes,
        });
    }
    // What all lists rest on may have been set by hand, or be no step of this
    // set: it stays then, and what the company booked itself stands on what the
    // lists brought in all the same.
    const first = standing.filter(postsList).at(-1);
    const run = found.stored.run?.runId;
    for (const kind of actsForSets()) {
      if (!first || !run || blocked.length) break;
      if (asked.has(kind)) continue;
      const why = await engines
        .of(kind as StepEngineKind)
        ?.staysUnder?.(view, thing(company), run);
      if (!why) continue;
      const { key, label } = first;
      blocked.push({ key, label, why });
      const at = plan.findIndex((step) => step.key === key);
      plan[at] = { key, label, undoes: first, stays: why };
    }
    const [one] = blocked;
    return {
      plan: one
        ? plan.map(({ key, undoes, ...told }) => ({
            key,
            undoes,
            label: undoes.label,
            stays: 'stays' in told ? told.stays : nothingGoes(one.label),
          }))
        : plan,
      blocked: blocked.map(({ label, why }) => `“${label}”: ${why}`),
    };
  };
  /** What a step is told, where it was not read. */
  const answersTold = (step: Pick<Wanted, 'act' | 'answers'>): StepPart => ({
    kind: 'facts',
    rows: Object.entries(step.answers).flatMap(([id, value]) => {
      const ask = buttonEntry(step.act)?.button.asks.find(
        (one) => one.id === id,
      );
      return ask && value ? [{ label: ask.label, value }] : [];
    }),
  });
  const digestOf = (
    view: RequestRuntimeView,
    at: ReadySetAt,
    way: string,
    answers: SetAnswers,
    plan: Proposal['plan'],
  ) =>
    hash({
      schema: 'northstar.ready-set/v1',
      release: view.release.releaseId,
      company: at.company,
      set: at.setId,
      revision: at.revision,
      way,
      answers,
      plan: plan.map((one) => {
        const { request: _request, ...told } = one as KeptStep;
        void _request;
        return told;
      }),
    });

  /** What a yes would be given to. */
  const proposal = async (
    view: RequestRuntimeView,
    found: Opened,
    at: ReadySetAt,
    way: 'do' | 'back',
    changed?: SetAnswers,
  ): Promise<Proposal> => {
    const { set, stored, operations } = found;
    const shown = shownOf(found);
    const standing = stored.run?.standing ?? [];
    const kept = (
      step: Wanted,
      told: Pick<KeptStep, 'digest' | 'parts' | 'list' | 'review'>,
    ): KeptStep => ({
      ...step,
      ...operations.get(pressedBy(step))!,
      ...told,
      request: randomUUID(),
    });
    if (way === 'back') {
      const over = standing.some(postsList)
        ? await backOverLists(view, found, at.company, kept)
        : null;
      const all = (over ? [] : backOf(standing)).map(({ key, back }) => {
        const undoes = standing.find((one) => one.key === key)!;
        return {
          undoes,
          back:
            'act' in back &&
            !operations.has(pressedBy({ ...undoes, act: back.act, undoes }))
              ? {
                  stays: `No page of this app has “${nameOf(back.act)}” any more, which would take it back.`,
                }
              : back,
        };
      });
      // What somebody changed since, or uses, stays, and it says which and why.
      const { said, refusals } = await rehearsed(
        view,
        at.company,
        all.flatMap(({ undoes, back }) =>
          'stays' in back
            ? []
            : [
                {
                  key: undoes.key,
                  label: undoes.label,
                  ...back,
                  undoes,
                  ...backList(undoes.list),
                },
              ],
        ),
        () => 'pass',
        ({ undoes }, passed) => {
          const by = standing.find(
            ({ key, act }) =>
              passed.has(key) && !!undoes && keptBy(act).includes(undoes.act),
          );
          return by ? staysWith(by.label) : null;
        },
      );
      const wanted = all.map(({ undoes, back }) => ({
        undoes,
        back: refusals.has(undoes.key)
          ? { stays: refusals.get(undoes.key)! }
          : back,
      }));
      const each = wanted.map(({ undoes, back }): BackStep => {
        const { key, label } = undoes;
        return 'stays' in back
          ? { key, label, undoes, stays: back.stays }
          : {
              ...kept(
                { key, label, ...back, undoes, ...backList(undoes.list) },
                said.get(key)!,
              ),
              undoes,
            };
      });
      const plan = over?.plan ?? each;
      return {
        plan,
        review: {
          shown,
          answers: shown.answers,
          asks: {},
          steps: plan.map((one) =>
            'stays' in one
              ? {
                  key: one.key,
                  label: one.label,
                  ...actShown(one.undoes.act),
                  parts: one.undoes.parts,
                  state: 'stays',
                  why: one.stays,
                }
              : {
                  key: one.key,
                  label: one.label,
                  ...actShown(one.act),
                  parts: one.parts,
                  state: 'todo',
                },
          ),
          // Where some of it went already, a yes that the rest stays ends it.
          problems:
            stored.run?.state === 'back' ||
            plan.some((one) => !('stays' in one))
              ? []
              : over?.blocked.length
                ? over.blocked
                : ['Nothing of this can be taken back.'],
          digest: digestOf(view, at, way, shown.answers, plan),
        },
      };
    }
    const answers = answersKept(set, changed ?? shown.answers);
    const all = await withMissing(view, at.company, found, answers);
    const left = new Set(
      all.flatMap(({ key }) => (answers[LEFT_OUT + key] ? [key] : [])),
    );
    const stands = new Map(standing.map((one) => [one.key, one]));
    const wanted = all.filter(({ key }) => !left.has(key) && !stands.has(key));
    // What holds it back may have come since it was begun.
    const held = await heldBackNow(view, at.company, set, standing);
    const problems = [
      ...(held ? [held] : []),
      ...missingAnswers(set, answers),
      ...all
        .filter(
          ({ key, act }) =>
            left.has(key) && buttonEntry(act)?.inSet?.reviewedList,
        )
        .map(
          ({ label }) => `“${label}” must be checked before this can go on.`,
        ),
      ...typedForNothing(set, answers),
      ...(all.length > READY_SET_STEPS
        ? [
            `This comes to ${String(all.length)} steps; ${String(READY_SET_STEPS)} is the most for one yes.`,
          ]
        : wanted.length || standing.length
          ? []
          : ['Nothing is to be done yet.']),
    ];
    // A step whose work is there from before, taken back, is put back instead.
    // Which of them those are nobody asks beforehand: the act says no to the one
    // and yes to the other.
    const read = problems.length
      ? null
      : await rehearsed(view, at.company, wanted, againOf);
    const said = read?.said;
    const stopped = read?.stopped
      ? { key: read.stopped, sentence: read.refusals.get(read.stopped)! }
      : null;
    if (stopped) {
      const step = wanted.find(({ key }) => key === stopped.key);
      problems.push(`“${step?.label ?? ''}”: ${stopped.sentence}`);
    }
    // What is done stands, whatever is answered now and whatever the set is now.
    const before = standing.filter(
      ({ key }) => !all.some((one) => one.key === key),
    );
    const plan: KeptStep[] = [
      ...before,
      ...all.flatMap((step): KeptStep[] => {
        const done = stands.get(step.key);
        const told = said?.get(step.key);
        const other = read?.other.get(step.key);
        return done
          ? [done]
          : left.has(step.key) || !told
            ? []
            : [kept(other && other !== 'pass' ? other : step, told)];
      }),
    ];
    if (!problems.length && !plan.length)
      problems.push('All of this is here already. Nothing is to be done.');
    const goes = backWords([
      ...standing,
      ...all.filter(({ key }) => !left.has(key) && !stands.has(key)),
    ]);
    return {
      plan,
      review: {
        shown,
        answers,
        problems,
        asks: Object.fromEntries(read?.asks ?? []),
        digest: digestOf(view, at, way, answers, plan),
        steps: [...before, ...all].map((step): ReadySetStepShown => {
          const done = stands.get(step.key);
          const told = done ?? said?.get(step.key);
          return {
            key: step.key,
            label: step.label,
            ...actShown(step.act),
            ...(goes.has(step.key) && { back: goes.get(step.key)! }),
            parts: told?.parts ?? [answersTold(step)],
            ...(stopped?.key === step.key && { why: stopped.sentence }),
            ...(read?.other.get(step.key) === 'pass' && {
              why: read.refusals.get(step.key)!,
            }),
            // Its answers were changed after it was done.
            ...(done &&
              ![step, againOf(step)].some(
                (one) =>
                  one &&
                  hash([one.answers, saidOf(one.list)]) ===
                    hash([done.answers, saidOf(done.list)]),
              ) && { why: CHANGES_NOTHING }),
            state: stands.has(step.key)
              ? 'done'
              : left.has(step.key)
                ? 'left'
                : read?.other.get(step.key) === 'pass'
                  ? 'there'
                  : stopped?.key === step.key
                    ? 'refused'
                    : told
                      ? 'todo'
                      : 'unread',
          };
        }),
      },
    };
  };

  /** What was said of a list, without what it came to. */
  const saidOf = (list: SetListGiven | undefined) =>
    list
      ? [list.given ?? null, list.given ? null : (list.typed ?? null)]
      : null;
  /** Amounts that were typed for a list that no page of this app takes. */
  const typedForNothing = (set: SetHere, answers: SetAnswers) =>
    set.steps.flatMap(({ stepId, label, typed }) =>
      typed &&
      !set.lists?.some((one) => one.stepId === stepId) &&
      typed.sides.some((side) =>
        Object.entries(answers).some(
          ([key, value]) =>
            value &&
            key.startsWith(`${typed.each}.`) &&
            key.endsWith(`.${side}`),
        ),
      )
        ? [
            `“${label}”: amounts were typed, and no page of this app brings them in. Leave them out, or ask whoever may customize to add a page of files for it.`,
          ]
        : [],
    );

  /** The steps these answers come to, and beside a list of which a part was
   * taken back one that brings what is missing: what is in of it stays that of
   * the step before, and both go back when the set does. */
  const withMissing = async (
    view: RequestRuntimeView,
    company: string,
    { set, stored: { run } }: Opened,
    answers: SetAnswers,
  ): Promise<readonly Wanted[]> => {
    const lists = options.lists?.();
    const all: Wanted[] = [];
    for (const step of plannedSteps(set, answers)) {
      all.push(step);
      if (!step.list || !lists) continue;
      const own = (run?.standing ?? []).filter(
        ({ key }) => listOfKey(key) === step.key,
      );
      all.push(...own.filter(({ key }) => key !== step.key));
      const asked = (run?.plan ?? []).some(
        (one) =>
          !one.done && one.key !== step.key && listOfKey(one.key) === step.key,
      );
      if (!own.length || (run?.state !== 'back' && !asked)) continue;
      const stand = await Promise.all(
        own.map(({ request }) =>
          lists.stands(view, company, request, NONE_GOES),
        ),
      );
      const [{ count, missing }] = stand as [FileListStands];
      if (
        !missing ||
        count + missing <= stand.reduce((sum, one) => sum + one.count, 0)
      )
        continue;
      all.push({
        ...step,
        key: missingKey(step.key, own.length + 1),
        label: `${step.label}, what is missing`,
        list: { ...step.list, there: stand.flatMap(({ moves }) => moves) },
      });
    }
    return all;
  };

  /** Why nothing can be read or agreed to just now. */
  const notNowFor = async (
    found: Opened,
    at: ReadySetAt,
    way: 'do' | 'back',
  ) => {
    const { run } = found.stored;
    if ((run?.revision ?? 0) !== at.revision)
      return refused(readySetSentence('readySet.changed')!);
    if (way === 'do' && found.cannot) return refused(found.cannot);
    // The database asks the same at the yes, also of somebody else's list.
    for (const one of run?.plan ?? [])
      if (
        'list' in one &&
        one.list &&
        !one.done &&
        (await options.lists?.()?.waits(found.at.view, at.company, one.request))
      )
        return refused(readySetSentence('readySet.listUnderWay')!);
    return null;
  };
  const withPlan = (
    found: Opened,
    more: Partial<NonNullable<Stored['run']>>,
  ): Opened => ({
    ...found,
    stored: {
      ...found.stored,
      ...(found.stored.run && { run: { ...found.stored.run, ...more } }),
    },
  });
  const overNow = (found: Opened): ReadySetShown => ({
    ...shownOf(found),
    state: 'takenBack',
  });

  /** A step with a list under the yes: its job is made and begun under the key of
   * the step, or undone under it, and goes on for as long as this press has. */
  const listDone = (
    view: RequestRuntimeView,
    company: string,
    step: KeptStep & { readonly undoes?: KeptStep },
    enter: () => Promise<unknown>,
    milliseconds: number,
  ): Promise<FileListDone> => {
    const { undoes, list } = step;
    if (undoes) {
      const lists = options.lists?.();
      if (!lists) throw new Stopped(step.key, 'It cannot be taken back here.');
      return lists.takeBack(
        view,
        company,
        undoes.request,
        step.request,
        enter,
        milliseconds,
      );
    }
    return listRead(view, company, step, (lists, here) =>
      lists.bring(view, here, list!.seen!, step.request, enter, milliseconds),
    );
  };

  /** Only a person who is here says yes: no AI employee, no clock, no app. */
  const personHere = (view: RequestRuntimeView) =>
    whoActs(trustedContextForRequestRuntimeView(view)).kind === 'person';

  const gateway: ReadySetGateway = {
    async today(view, company) {
      const { sets } = await setsIn(view);
      const offers: ReadySetOffered[] = [];
      let all = 0;
      for (const { setId, label, status, offered: when } of sets) {
        const found = await find(view, company, setId);
        if (opened(found)) all += 1;
        if (!when || status !== 'active' || !found) continue;
        if ('kind' in found && found.kind === 'refused') continue;
        const { begun, passed } = opened(found) ? found.stored : found;
        if (passed) continue;
        // Once it is done it is only looked for.
        if (opened(found) && begun && shownOf(found).state === 'done') continue;
        if (!begun && !(await hasNone(view, company, when.noneIn))) continue;
        const held =
          !begun && opened(found)
            ? await heldBack(view, company, found.set)
            : null;
        offers.push({
          setId,
          label,
          says: when.says,
          ...(held && { held }),
          lacks: opened(found) ? [] : found.acts,
          begun,
        });
      }
      return { offers, all };
    },
    async all(view, company) {
      const { sets } = await setsIn(view);
      const mine = [];
      for (const { setId, label, about } of sets)
        if (opened(await find(view, company, setId)))
          mine.push({ setId, label, about });
      return mine;
    },
    async open(view, company, setId) {
      const found = await find(view, company, setId);
      return opened(found) ? shownOf(found) : found;
    },
    async keep(view, at, answers) {
      const found = await find(view, at.company, at.setId);
      // "Not for me" is this person's own, also where they lack a right.
      if (!found || ('kind' in found && (answers || found.kind === 'refused')))
        return found;
      if (answers && opened(found) && found.cannot)
        return refused(found.cannot);
      const held =
        answers && opened(found) && !found.stored.begun
          ? await heldBack(view, at.company, found.set)
          : null;
      if (held) return refused(held);
      if (answers && opened(found)) {
        const { onceBy } = shownOf(found);
        if (onceBy) return refused(onceWords(onceBy));
      }
      const needs = (await askedNow(view, at.setId))?.needs;
      const filled =
        answers && opened(found)
          ? await withProposed(
              view,
              at.company,
              found.set,
              answersKept(found.set, answers),
              found.stored.run?.answers ?? {},
            )
          : null;
      if (filled && typeof filled === 'string') return refused(filled);
      try {
        await withRecordWrite(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            client.query(
              'SELECT platform.ready_set_keep($1,$2,$3::jsonb,$4,$5::jsonb)',
              [
                at.company,
                at.setId,
                needs,
                at.revision,
                filled && JSON.stringify(filled),
              ],
            ),
        );
      } catch (error) {
        return keptOr(error, 'this was kept');
      }
      return gateway.open(view, at.company, at.setId);
    },
    async review(view, at, way, answers) {
      const found = await find(view, at.company, at.setId);
      if (!opened(found)) return found;
      const not = await notNowFor(found, at, way);
      if (not) return not;
      try {
        return (await proposal(view, found, at, way, answers)).review;
      } catch (error) {
        return notNow(error);
      }
    },
    async yes(view, at, way, digest, answers) {
      if (!personHere(view))
        return refused(readySetSentence('readySet.onlyAPerson')!);
      const found = await find(view, at.company, at.setId);
      if (!opened(found)) return found;
      const not = await notNowFor(found, at, way);
      if (not) return not;
      const now = await proposal(view, found, at, way, answers).catch(notNow);
      if ('kind' in now) return now;
      const { review, plan } = now;
      if (review.problems.length || review.digest !== digest)
        return refused(
          'Something changed since you read it. Read it again; nothing was done.',
        );
      let revision: number;
      try {
        revision = await go(
          view,
          at,
          found.needs,
          way === 'do' ? 'yes' : 'back',
          { answers: review.answers, plan, digest },
        );
      } catch (error) {
        return keptOr(error, 'your yes was kept. No step was done');
      }
      // Where all of the rest stays, that yes was the end of it.
      if (way === 'back' && plan.every((one) => 'stays' in one))
        return shownOf(
          withPlan(found, {
            state: 'back',
            plan: plan.map((one) => ({ ...one, done: false })),
          }),
        );
      return gateway.goOn(view, { ...at, revision });
    },
    async goOn(view, at) {
      if (!personHere(view))
        return refused(readySetSentence('readySet.onlyAPerson')!);
      const until = now() + ONE_PRESS_MS;
      const notes: string[] = [];
      for (;;) {
        const found = await find(view, at.company, at.setId, true);
        if (!opened(found)) return found;
        const { run } = found.stored;
        // A run is over only when all that goes was taken back: the answer to
        // its last step was lost, or another press was here first.
        if (!run) return overNow(found);
        if (run.revision !== at.revision)
          return refused(readySetSentence('readySet.changed')!);
        const step = run.plan.find(
          (one): one is KeptStep & { readonly done: boolean } =>
            !('stays' in one) && !one.done,
        );
        if (!step || now() > until) return shownOf(found);
        if (run.state === 'agreed' && found.cannot)
          return refused(found.cannot);
        // The yes may be of last week: what holds the set back may have come
        // since.
        if (run.state === 'agreed') {
          const held = await heldBackNow(
            view,
            at.company,
            found.set,
            run.standing,
          );
          if (held) return refused(held);
        }
        try {
          // Its receipt is known by its operation: done by another one, it would
          // be done and never count as done.
          if (
            found.operations.get(pressedBy(step as Wanted))?.operation !==
              step.operation &&
            run.mine
          )
            throw new Stopped(
              step.key,
              'This app does it in another way since that yes. Read what is left again.',
            );
          // Asked before the yes, and again before anything more goes: somebody
          // may have booked something of the company meanwhile.
          if (run.state === 'back' && run.standing.some(postsList)) {
            const { blocked } = await backOverLists(
              view,
              found,
              at.company,
              (wanted, told) => ({ ...step, ...wanted, ...told }),
            );
            if (blocked.length)
              throw new Stopped(
                step.key,
                `Not all of this can go, so nothing ${run.plan.some(({ done }) => done) ? 'more ' : ''}went. ${blocked.join(' ')}`,
              );
          }
          const enter = () =>
            go(view, at, found.needs, 'step', { key: step.key });
          let left: readonly string[] = [];
          const stillClear = async (when: 'started' | 'before') => {
            if (run.state !== 'agreed') return;
            for (const one of found.set.steps) {
              const list = buttonEntry(one.act)?.inSet?.reviewedList;
              if (!list) continue;
              if (when === 'started') {
                if (
                  list.startsWith !== step.act ||
                  run.plan.some(
                    (planned) => 'act' in planned && planned.act === one.act,
                  )
                )
                  continue;
              } else if (!list.before.some((kind) => kind === step.act))
                continue;
              const pending = await reviewList(view, at.company, {
                key: step.key,
                act: one.act as SetActKind,
                answers: {},
              });
              if (pending.kind !== 'nothing')
                throw new Stopped(
                  step.key,
                  `“${one.label}” changed. Review the set again.`,
                );
            }
          };
          await stillClear('before');
          if (step.list) {
            const came = await listDone(
              view,
              at.company,
              step,
              enter,
              Math.max(500, until - now()),
            );
            // It is being done, whatever stopped it before.
            if (came.kind === 'going') return { ...shownOf(found), stop: null };
            if (came.kind === 'stopped') throw new Stopped(step.key, came.why);
            ({ left } = came);
          } else if (buttonEntry(step.act)?.inSet?.reviewedList) {
            // Several transactions can carry out this single agreed step.
            // Each must present the attempt to which the consent is bound.
            const result = await commitConfirmedSteps(
              pool,
              trustedContextForRequestRuntimeView(view),
              step.request,
              async () => {
                await enter();
                return withConfirmedStepRequest(
                  view,
                  randomUUID(),
                  async (child) => {
                    const seen = await reviewList(
                      child,
                      at.company,
                      step,
                      step.request,
                    );
                    if (
                      seen.kind !== 'review' ||
                      seen.digest !== step.digest ||
                      !seen.run
                    ) {
                      const change =
                        seen.kind === 'nothing'
                          ? 'The records are no longer waiting.'
                          : (seen.review.checks.find(
                              (check, i) =>
                                check.digest !== step.review?.checks[i]?.digest,
                            )?.changed ?? 'The list has changed.');
                      throw new Stopped(
                        step.key,
                        `${change} Review the set again.`,
                      );
                    }
                    const did = await seen.run();
                    if (typeof did !== 'string')
                      throw new Stopped(
                        step.key,
                        did.sentence ??
                          buttonEntry(step.act)!.button.refusals[did.reason] ??
                          'This list cannot go on.',
                      );
                    return did;
                  },
                );
              },
            );
            if (result === 'more') continue;
          } else
            await commitConfirmedSteps(
              pool,
              trustedContextForRequestRuntimeView(view),
              randomUUID(),
              async () => {
                await enter();
                await act(view, at.company, step, step.request, step);
                // A list with nothing waiting leaves no receipt. If a record
                // arrived since review, roll back the step that revealed it.
                await stillClear('started');
              },
            );
          // What was the last to go ends the run, and then nothing of it is
          // read any more: this is what it came to.
          const after = withPlan(found, {
            plan: run.plan.map((one) =>
              one.key === step.key ? { ...one, done: true } : one,
            ),
          });
          const shown = shownOf(after);
          // Accounts that are used stay, as was said before that yes.
          if (left.length && step.list?.act && run.state === 'back')
            notes.push(...left);
          else if (left.length) {
            // Whoever gave the yes reads what stayed before anything follows.
            const stop = `“${step.label}” is done, but not whole: ${some(left)}`;
            const next = shown.steps.find(({ state }) => state === 'todo');
            await go(view, at, found.needs, 'stop', {
              key: next?.key ?? NOT_WHOLE + step.key,
              said: stop,
            });
            return { ...shown, stop };
          }
          if (shown.state === 'takenBack')
            return notes.length ? { ...shown, stop: some(notes) } : shown;
        } catch (error) {
          if (!(error instanceof Stopped)) {
            // The same yes was pressed twice at once and the other press was
            // here first: what it did stands, and this one goes on behind it.
            if (saysChanged(error)) {
              const after = await find(view, at.company, at.setId);
              const run = opened(after) ? after.stored.run : undefined;
              if (
                opened(after) &&
                (!run ||
                  (run.revision === at.revision &&
                    run.plan.some((one) => one.key === step.key && one.done)))
              )
                continue;
            }
            // Nobody knows: the same key does it once at most when it goes on.
            if (notKnown(error))
              return {
                ...refused(
                  'It is not known yet whether this step was done. “Go on” finds out; it is done once at most.',
                ),
                goOn: true as const,
              };
            return saidBy(error);
          }
          try {
            await go(view, at, found.needs, 'stop', {
              key: step.key,
              said: `“${step.label}”: ${error.sentence}`,
            });
          } catch (again) {
            return saidBy(again);
          }
          const after = await find(view, at.company, at.setId);
          return opened(after) ? shownOf(after) : after;
        }
      }
    },
    async list(view, company, setId, listKey) {
      const found = await find(view, company, setId);
      if (
        !opened(found) ||
        !found.set.lists?.some(({ key }) => key === listKey)
      )
        return null;
      const { run } = found.stored;
      return {
        label: found.set.label,
        revision: run?.revision ?? 0,
        given: givenOf(run?.answers[LIST_GIVEN + listKey]),
      };
    },
    async giveList(view, at, listKey, file) {
      const found = await find(view, at.company, at.setId);
      if (!opened(found)) return found;
      const list = found.set.lists?.find(({ key }) => key === listKey);
      if (!list) return null;
      const not = await notNowFor(found, at, 'do');
      if (not) return not;
      const given = JSON.stringify(file);
      const { run } = found.stored;
      const answers = answersKept(found.set, {
        ...run?.answers,
        [LIST_GIVEN + listKey]: given,
      });
      if (answers[LIST_GIVEN + listKey] !== given)
        return refused(
          'Too much was said of this list to be kept. Correct its words in the file itself, and give it again.',
        );
      try {
        // What its page asks by itself, and then what is known only once the
        // steps before it were tried.
        const alone = await listRead(
          view,
          at.company,
          { key: listKey, list: { ...list, given } },
          (lists, here) => lists.foresee(view, here, null),
        );
        if ('asks' in alone) return { page: alone.page };
        const { review } = await proposal(view, found, at, 'do', answers);
        const page = review.asks[listKey];
        if (page) return { page };
      } catch (error) {
        if (error instanceof Stopped) return refused(error.sentence);
        return notNow(error);
      }
      if (run && run.state !== 'open')
        return { answers, revision: at.revision, saved: false };
      const kept = await gateway.keep(view, at, answers);
      return !kept || 'kind' in kept
        ? kept
        : { answers: kept.answers, revision: kept.revision, saved: true };
    },
    async putAway(view, at) {
      if (!personHere(view))
        return refused(readySetSentence('readySet.onlyAPerson')!);
      const found = await find(view, at.company, at.setId);
      if (!opened(found)) return found;
      // A list that is coming in is no step that is done yet.
      const not = await notNowFor(found, at, 'back');
      if (not) return not;
      try {
        await go(view, at, found.needs, 'away', {});
      } catch (error) {
        return keptOr(error, 'this was put away');
      }
      return gateway.open(view, at.company, at.setId);
    },
  };
  return Object.freeze(gateway);

  /** The same for a run that was begun. It is not asked again only while
   * something of the run stands AND what the set is there to begin is known to be
   * there: a taking back that was cut off leaves some of its steps standing after
   * the first of them, on which the rest was built, is gone. */
  async function heldBackNow(
    view: RequestRuntimeView,
    company: string,
    set: ReadySet,
    standing: readonly unknown[],
  ): Promise<string | null> {
    if (!set.offered?.unless) return null;
    const begins = set.offered.noneIn;
    if (standing.length && (await hasRow(view, company, begins)) === true)
      return null;
    return heldBack(view, company, set);
  }

  /** Why this set cannot be begun in this company; null where it can. */
  async function heldBack(
    view: RequestRuntimeView,
    company: string,
    { offered }: ReadySet,
  ): Promise<string | null> {
    const unless = offered?.unless;
    if (!unless) return null;
    if (!unless.in.includes(':entity.')) {
      const there = await options.anyOfSource(view, {
        sourceId: unless.in,
        company,
      });
      return there === null
        ? 'It cannot be told just now whether this may be begun here. Look again in a moment.'
        : there
          ? unless.says
          : null;
    }
    return (await hasNone(view, company, unless.in)) ? null : unless.says;
  }

  /** The rows a list proposes for one question, as answers. */
  async function proposed(
    view: RequestRuntimeView,
    company: string,
    question: Extract<ReadySet['questions'][number], { type: 'rows' }>,
    answers: SetAnswers,
  ): Promise<SetAnswers | string> {
    const { sourceId, where, fills } = question.from!;
    const wanted = where && answers[where.answer];
    if (where && !wanted) return {};
    const read = await options.rowsOfSource(view, {
      sourceId,
      company,
      most: MOST_PROPOSED,
    });
    const rows =
      read?.rows.filter(
        ({ values }) => !where || values[where.column] === wanted,
      ) ?? [];
    if (!read || read.more || read.leftOut || rows.length > question.most)
      return `The rows that “${question.label}” proposes cannot be read here, so nothing was saved. Type them, or ask who looks after this app.`;
    return Object.fromEntries(
      rows.flatMap(({ values }, at) =>
        fills.map(({ ask, column }) => [
          `${question.questionId}.${String(at)}.${ask}`,
          values[column] ?? '',
        ]),
      ),
    );
  }
  /** The answers with what the lists propose where nothing was filled in, or
   * where all that stands there was proposed for another answer. */
  async function withProposed(
    view: RequestRuntimeView,
    company: string,
    set: ReadySet,
    answers: SetAnswers,
    before: SetAnswers,
  ): Promise<SetAnswers | string> {
    let all = answers;
    for (const question of set.questions) {
      if (question.type !== 'rows' || !question.from) continue;
      const mine = `${question.questionId}.`;
      const own = Object.entries(all).filter(([key]) => key.startsWith(mine));
      const { where } = question.from;
      if (own.length) {
        if (!where || before[where.answer] === all[where.answer]) continue;
        const then = await proposed(view, company, question, before);
        if (
          typeof then === 'string' ||
          hash(then) !== hash(Object.fromEntries(own))
        )
          continue;
      }
      const now = await proposed(view, company, question, all);
      if (typeof now === 'string') return now;
      all = {
        ...Object.fromEntries(
          Object.entries(all).filter(([key]) => !key.startsWith(mine)),
        ),
        ...now,
      };
    }
    return answersKept(set, all);
  }

  /** Whether a type or a list of an engine has nothing in this company, as far
   * as this person may know; whoever may not know it is offered nothing. */
  async function hasNone(
    view: RequestRuntimeView,
    company: string,
    id: string,
  ): Promise<boolean> {
    return (await hasRow(view, company, id)) === false;
  }

  /** Whether it has a row there; null where that cannot be known. */
  async function hasRow(
    view: RequestRuntimeView,
    company: string,
    id: string,
  ): Promise<boolean | null> {
    try {
      if (id.includes(':entity.'))
        return await anyRecord(queryGateway, view, id, company);
      return await options.anyOfSource(view, { sourceId: id, company });
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError) return null;
      throw error;
    }
  }
}
