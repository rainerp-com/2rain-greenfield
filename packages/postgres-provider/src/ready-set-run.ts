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
import { agentDelegationOf, standingAuthorityOf } from '@north-star/runtime';
import {
  actsForSets,
  againOf,
  answersKept,
  askedOf,
  backOf,
  keptBy,
  LEFT_OUT,
  plannedSteps,
  READY_SET_STEPS,
  readySetProblem,
  readySetsOf,
  staysWith,
  type ReadySet,
  type SetAnswers,
} from '../../canonical-model/src/ready-set.js';
import {
  buttonEntry,
  stepEffects,
  type StepAsk,
  type StepEngineKind,
} from '../../canonical-model/src/step-catalog.js';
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
import type { SourceRowsOfRecord } from './engine-source-list.js';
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
  type StepEngines,
  type StepPart,
  type StepThing,
} from './step-engines.js';

/** One press goes on for so long, and then the page goes on by itself. */
const ONE_PRESS_MS = 8_000;
/** So many rows of a list are looked through for what it proposes. */
const MOST_PROPOSED = 1_000;

/** One step as the yes keeps it. */
interface KeptStep {
  readonly key: string;
  readonly label: string;
  readonly act: StepEngineKind;
  readonly answers: SetAnswers;
  readonly operation: string;
  /** The right of the act: whoever reads this step later is asked for it too,
   * also when the act is no longer in the set. */
  readonly p: string;
  readonly r: string;
  /** Of everything the act said before the yes. */
  readonly digest: string;
  /** What the act said, for whoever reads it again. */
  readonly parts: readonly StepPart[];
  readonly request: string;
}
/** An act as the release has it: its operation, and the right that asks. */
type Pressed = Pick<KeptStep, 'operation' | 'p' | 'r'>;
type Wanted = Pick<KeptStep, 'key' | 'label' | 'act' | 'answers'> & {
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
  readonly state: 'todo' | 'done' | 'left' | 'stays' | 'refused' | 'unread';
  /** Why it stays, or cannot be done. */
  readonly why?: string;
  /** How it is taken back later, or that it is not. */
  readonly back?: string;
}
export interface ReadySetShown {
  readonly set: ReadySet;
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
    const found = new Map<StepEngineKind, Pressed>();
    for (const kind of kinds) {
      const asksFor = buttonEntry(kind)?.button.asksFor;
      const operation = operations.find(
        ({ lifecycle, effect }) =>
          lifecycle === 'active' &&
          effect.kind === 'registeredCapabilityEffect' &&
          effect.capability.targetId === asksFor,
      );
      const right =
        operation &&
        design.permissions.find(
          ({ permissionId }) => permissionId === operation.permissionId,
        );
      if (operation && right)
        found.set(kind, {
          operation: operation.operationId,
          p: right.permissionId,
          r: right.resource.targetId,
        });
    }
    return { kinds, found };
  };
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
  const nameOf = (act: StepEngineKind) => buttonEntry(act)?.button.label ?? act;

  interface Opened {
    readonly set: ReadySet;
    readonly stored: Stored;
    readonly needs: string;
    readonly operations: ReadonlyMap<StepEngineKind, Pressed>;
    /** Why the set as it is today can do nothing. What was done by it can still
     * be read and taken back. */
    readonly cannot: string | null;
  }
  type Found =
    | Opened
    | Extract<ReadySetAnswer<never>, { kind: 'refused' | 'lacks' }>
    | null;
  /** The set as it is today, and the rights its acts ask. */
  const askedNow = async (view: RequestRuntimeView, setId: string) => {
    const { design, sets } = await setsIn(view);
    const set = sets.find((one) => one.setId === setId);
    if (!set) return null;
    const asked = set.steps.map(({ act }) => act);
    const today = actsOf(view, design, asked);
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
    const { kinds, found } = actsOf(view, design, [
      ...asked,
      ...(stored.run?.plan ?? []).flatMap((one) => [
        ...('act' in one ? [one.act] : []),
        ...('undoes' in one ? [one.undoes.act] : []),
      ]),
    ]);
    const lacking = [...kinds].filter((kind) => {
      const at = found.get(kind);
      return at && stored.missing.includes(at.p);
    });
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
    for (const kind of found.keys())
      if (
        !lacking.includes(kind) &&
        !(await engines
          .of(kind)
          ?.may(view, thing(company), withCompany(kind, company, {})))
      )
        lacking.push(kind);
    if (lacking.length || others.length)
      return {
        kind: 'lacks',
        label: set.label,
        acts: [
          ...new Set(
            [...lacking, ...others].map((one) => nameOf(one as StepEngineKind)),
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
    return { set, stored, needs, operations: found, cannot };
  };
  const opened = (found: Found): found is Opened =>
    found !== null && !('kind' in found);

  /** Whether what the act made only goes while nothing uses it. */
  const asksUse = (act: StepEngineKind | undefined): boolean => {
    const back = act && buttonEntry(act)?.inSet?.takenBack;
    return back !== undefined && 'act' in back && back.unlessUsed === true;
  };
  const actShown = (act: StepEngineKind) => {
    const entry = buttonEntry(act);
    return {
      does: entry?.button.does ?? '',
      effects: entry ? stepEffects(entry) : [],
    };
  };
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
          : `Taken back by “${nameOf(back.act)}”${asksUse(steps.find((one) => one.key === key)?.act) ? ', unless it is in use by then' : ''}${untilWhen(steps, key)}.`,
      ]),
    );
  const onceIn = (set: ReadySet): string | null => {
    const act = set.steps.find((one) => buttonEntry(one.act)?.inSet?.once)?.act;
    return act === undefined ? null : nameOf(act as StepEngineKind);
  };
  const shownOf = ({ set, stored }: Opened): ReadySetShown => {
    const { run } = stored;
    if (!run)
      return {
        set,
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
    const left = steps.some(({ state }) => state === 'todo');
    return {
      set,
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
      stop: left ? (run.stop?.said ?? null) : null,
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
      const engine = engines.of(undoes.act);
      const used = engine?.usedBy
        ? await engine.usedBy(
            view,
            thing(company),
            withCompany(undoes.act, company, undoes.answers),
          )
        : 'Nobody can say whether it is in use.';
      if (used !== null) throw new Stopped(step.key, used);
    }
    return did;
  };
  const actRead = (
    view: RequestRuntimeView,
    company: string,
    step: Wanted,
    requestKey: string,
    agreed?: Pick<KeptStep, 'digest' | 'parts'>,
  ) =>
    withConfirmedStepRequest(view, randomUUID(), async (child) => {
      const engine = engines.of(step.act);
      if (!engine)
        throw new Stopped(step.key, 'This act is not here any more.');
      const seen = await engine.read(
        child,
        thing(company),
        withCompany(step.act, company, step.answers),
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
      if (agreed && digest !== agreed.digest)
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
      const said = new Map<string, Pick<KeptStep, 'digest' | 'parts'>>();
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
            const read = () => act(view, company, way, randomUUID());
            const posts = buttonEntry(way.act)?.onlyByYes === 'posts';
            try {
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
              const next = other.has(step.key) ? null : otherwise(step);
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
      return { said, stopped, other, refusals };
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
    const kept = (step: Wanted, told: Pick<KeptStep, 'digest' | 'parts'>) => ({
      ...step,
      ...operations.get(step.act)!,
      ...told,
      request: randomUUID(),
    });
    if (way === 'back') {
      const all = backOf(standing).map(({ key, back }) => ({
        undoes: standing.find((one) => one.key === key)!,
        back:
          'act' in back && !operations.has(back.act)
            ? {
                stays: `No page of this app has “${nameOf(back.act)}” any more, which would take it back.`,
              }
            : back,
      }));
      // What somebody changed since, or uses, stays, and it says which and why.
      const { said, refusals } = await rehearsed(
        view,
        at.company,
        all.flatMap(({ undoes, back }) =>
          'stays' in back
            ? []
            : [{ key: undoes.key, label: undoes.label, ...back, undoes }],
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
      const plan = wanted.map(({ undoes, back }): BackStep => {
        const { key, label } = undoes;
        return 'stays' in back
          ? { key, label, undoes, stays: back.stays }
          : { ...kept({ key, label, ...back }, said.get(key)!), undoes };
      });
      return {
        plan,
        review: {
          shown,
          answers: shown.answers,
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
              : ['Nothing of this can be taken back.'],
          digest: digestOf(view, at, way, shown.answers, plan),
        },
      };
    }
    const answers = answersKept(set, changed ?? shown.answers);
    const all = plannedSteps(set, answers);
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
        digest: digestOf(view, at, way, answers, plan),
        steps: [...before, ...all].map((step): ReadySetStepShown => {
          const done = stands.get(step.key);
          const told = done ?? said?.get(step.key);
          return {
            key: step.key,
            label: step.label,
            ...actShown(step.act),
            ...(goes.has(step.key) && { back: goes.get(step.key)! }),
            parts: told?.parts ?? [
              {
                kind: 'facts',
                rows: Object.entries(step.answers).flatMap(([id, value]) => {
                  const ask = buttonEntry(step.act)?.button.asks.find(
                    (one) => one.id === id,
                  );
                  return ask && value ? [{ label: ask.label, value }] : [];
                }),
              },
            ],
            ...(stopped?.key === step.key && { why: stopped.sentence }),
            // Its answers were changed after it was done.
            ...(done &&
              ![step, againOf(step)].some(
                (one) => one && hash(one.answers) === hash(done.answers),
              ) && { why: CHANGES_NOTHING }),
            state: stands.has(step.key)
              ? 'done'
              : left.has(step.key)
                ? 'left'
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

  /** Why nothing can be read or agreed to just now. */
  const notNowFor = (found: Opened, at: ReadySetAt, way: 'do' | 'back') =>
    (found.stored.run?.revision ?? 0) !== at.revision
      ? refused(readySetSentence('readySet.changed')!)
      : way === 'do' && found.cannot
        ? refused(found.cannot)
        : null;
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

  /** Only a person who is here says yes. */
  const personHere = (view: RequestRuntimeView) => {
    const context = trustedContextForRequestRuntimeView(view);
    return !agentDelegationOf(context) && !standingAuthorityOf(context);
  };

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
      const not = notNowFor(found, at, way);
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
      const not = notNowFor(found, at, way);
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
            found.operations.get(step.act)?.operation !== step.operation &&
            run.mine
          )
            throw new Stopped(
              step.key,
              'This app does it in another way since that yes. Read what is left again.',
            );
          await commitConfirmedSteps(
            pool,
            trustedContextForRequestRuntimeView(view),
            randomUUID(),
            async () => {
              await go(view, at, found.needs, 'step', { key: step.key });
              await act(view, at.company, step, step.request, step);
            },
          );
          // What was the last to go ends the run, and then nothing of it is
          // read any more: this is what it came to.
          const after = withPlan(found, {
            plan: run.plan.map((one) =>
              one.key === step.key ? { ...one, done: true } : one,
            ),
          });
          if (shownOf(after).state === 'takenBack') return shownOf(after);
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
    async putAway(view, at) {
      if (!personHere(view))
        return refused(readySetSentence('readySet.onlyAPerson')!);
      const found = await find(view, at.company, at.setId);
      if (!opened(found)) return found;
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
      const read = await options.rowsOfSource(view, {
        sourceId: unless.in,
        company,
        most: 1,
      });
      if (!read || read.leftOut)
        return 'It cannot be told just now whether this may be begun here. Look again in a moment.';
      return read.rows.length ? unless.says : null;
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
      const rows = await options.rowsOfSource(view, {
        sourceId: id,
        company,
        most: 1,
      });
      if (rows?.rows.length) return true;
      return !rows || rows.leftOut ? null : false;
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError) return null;
      throw error;
    }
  }
}
