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
  againOf,
  answersKept,
  askedOf,
  backOf,
  LEFT_OUT,
  plannedSteps,
  READY_SET_STEPS,
  readySetProblem,
  readySetsOf,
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
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import { anyRecord } from './record-choices.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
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

/** One step as the yes keeps it. */
interface KeptStep {
  readonly key: string;
  readonly label: string;
  readonly act: StepEngineKind;
  readonly answers: SetAnswers;
  readonly operation: string;
  /** Of everything the act said before the yes. */
  readonly digest: string;
  /** What the act said, for whoever reads it again. */
  readonly parts: readonly StepPart[];
  readonly request: string;
}
type Wanted = Pick<KeptStep, 'key' | 'label' | 'act' | 'answers'>;
/** One step of taking back: the act that undoes, or why it stays. */
type BackStep = { readonly undoes: KeptStep; readonly key: string } & (
  Omit<KeptStep, 'key'> | { readonly label: string; readonly stays: string }
);
interface Stored {
  readonly missing: readonly string[];
  readonly begun: boolean;
  readonly passed?: boolean;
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
    readonly plan: readonly ((KeptStep | BackStep) & {
      readonly done: boolean;
    })[];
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
  | { readonly kind: 'refused'; readonly sentence: string }
  /** Only some of the rights: which acts are missing, and nothing else. */
  | {
      readonly kind: 'lacks';
      readonly label: string;
      readonly acts: readonly string[];
      readonly begun: boolean;
    };
export interface ReadySetOffered {
  readonly setId: string;
  readonly label: string;
  readonly says: string;
  /** Acts this person has no right to; then they cannot begin. */
  readonly lacks: readonly string[];
  readonly begun: boolean;
}

export interface ReadySetGateway {
  /** What Today offers this person in this company. */
  offered(
    view: RequestRuntimeView,
    company: string,
  ): Promise<readonly ReadySetOffered[]>;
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
  /** Keeps the answers; null as answers: "Not for me". */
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
}
export interface ReadySetAt {
  readonly company: string;
  readonly setId: string;
  /** The version this person read. */
  readonly revision: number;
}

const SENTENCES: Readonly<Record<string, string>> = {
  'readySet.changed':
    'Somebody went on with this since you looked. Read it again; nothing of yours was done.',
  'readySet.agreed':
    'This was agreed to already, so its answers cannot be saved any more. Read it again.',
  'readySet.notAllowed': 'You do not have every right this needs.',
  'readySet.notYourYes':
    'Somebody else gave the yes to this. Read all of it and give your own to what is left.',
  'readySet.onlyAPerson':
    'Only a person can say yes to this. An assistant can fill it in.',
  'readySet.tooLong': 'These answers are too long to be kept.',
};
const saysChanged = (error: unknown): boolean =>
  error instanceof Error &&
  (error.message.trim() === 'readySet.changed' || saysChanged(error.cause));
const refused = (sentence: string) => ({ kind: 'refused' as const, sentence });
/** What the database refused, in words; anything else is thrown on. */
const saidBy = (error: unknown) => {
  for (let at: unknown = error; at instanceof Error; at = at.cause) {
    const sentence = SENTENCES[at.message.trim()];
    if (sentence) return refused(sentence);
  }
  throw error;
};
/** Before the yes nothing is ever written, so a wait that ran out or a lost
 * connection is only "not now". */
const notNow = (error: unknown) => {
  if (!uncertainFailure(error)) throw error;
  return refused(
    'Somebody else is working on the same records just now. Look again in a moment; nothing was done.',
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
  /** The operation of each act of the release, and the right it asks. */
  const actsOf = (
    view: RequestRuntimeView,
    design: VersionedNormalizedApplicationPackage,
    set: ReadySet,
  ) => {
    const operations = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const kinds = new Set<StepEngineKind>();
    for (const { act } of set.steps) {
      kinds.add(act as StepEngineKind);
      const back = buttonEntry(act)?.inSet?.takenBack;
      if (back && 'act' in back) kinds.add(back.act);
    }
    const found = new Map<
      StepEngineKind,
      { readonly operation: string; readonly p: string; readonly r: string }
    >();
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
    readonly operations: ReadonlyMap<
      StepEngineKind,
      { readonly operation: string }
    >;
  }
  type Found =
    | Opened
    | Extract<ReadySetAnswer<never>, { kind: 'refused' | 'lacks' }>
    | null;
  /** The set, and how far it is, as far as this person may know it. */
  const find = async (
    view: RequestRuntimeView,
    company: string,
    setId: string,
  ): Promise<Found> => {
    const { design, sets } = await setsIn(view);
    const set = sets.find((one) => one.setId === setId);
    if (!set) return null;
    const { kinds, found } = actsOf(view, design, set);
    const needs = JSON.stringify(
      [...found.values()].map(({ p, r }) => ({ p, r })),
    );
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
    if (!stored || (set.status === 'retired' && !stored.begun)) return null;
    const lacking = [...kinds].filter((kind) => {
      const at = found.get(kind);
      return at && stored.missing.includes(at.p);
    });
    // The act's own whole right too: a role of one company, a hidden record.
    for (const kind of found.keys())
      if (
        !lacking.includes(kind) &&
        !(await engines
          .of(kind)
          ?.may(view, thing(company), withCompany(kind, company, {})))
      )
        lacking.push(kind);
    if (lacking.length)
      return {
        kind: 'lacks',
        label: set.label,
        acts: lacking.map(nameOf),
        begun: stored.begun,
      };
    const gone = [...kinds].filter((kind) => !found.has(kind));
    if (gone.length)
      return refused(
        `“${set.label}” needs ${gone.map((one) => `“${nameOf(one)}”`).join(' and ')}, and no page of this app has it. Whoever may customize adds it first.`,
      );
    const problem = readySetProblem(set, design);
    if (problem && set.status === 'active')
      return refused(`“${set.label}” cannot be used now. ${problem}`);
    return { set, stored, needs, operations: found };
  };
  const opened = (found: Found): found is Opened =>
    found !== null && !('kind' in found);

  const actShown = (act: StepEngineKind) => {
    const entry = buttonEntry(act)!;
    return { does: entry.button.does, effects: stepEffects(entry) };
  };
  /** How each of these goes back if all of them are done: one that stays may
   * keep another with it, and that is read before the yes. */
  const backWords = (steps: readonly Wanted[]): ReadonlyMap<string, string> =>
    new Map(
      backOf(steps).map(({ key, back }) => [
        key,
        'stays' in back ? back.stays : `Taken back by “${nameOf(back.act)}”.`,
      ]),
    );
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
  const act = (
    view: RequestRuntimeView,
    company: string,
    step: Wanted,
    requestKey: string,
    /** What it said before the yes; without it, this is before the yes. */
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
        { filled: true, search: {} },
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

  /** All of them in one transaction that is undone: what each says, up to the
   * first that would be refused. */
  const rehearsed = async (
    view: RequestRuntimeView,
    company: string,
    steps: readonly Wanted[],
  ) => {
    const said = new Map<string, Pick<KeptStep, 'digest' | 'parts'>>();
    let stopped: Stopped | null = null;
    if (steps.length)
      try {
        await rehearseConfirmedSteps(
          pool,
          trustedContextForRequestRuntimeView(view),
          randomUUID(),
          async () => {
            for (const step of steps)
              said.set(step.key, await act(view, company, step, randomUUID()));
          },
          true,
        );
      } catch (error) {
        if (!(error instanceof Stopped)) throw error;
        stopped = error;
      }
    return { said, stopped };
  };

  /** The same, where a step whose work is there from before, taken back, is put
   * back instead. Which of them those are nobody asks beforehand: the act says no
   * to the one and yes to the other. */
  const rehearsedAgain = async (
    view: RequestRuntimeView,
    company: string,
    wanted: readonly Wanted[],
  ) => {
    let steps = wanted;
    /** What the plain act said of each step that was tried the other way. */
    const first = new Map<string, string>();
    for (;;) {
      const { said, stopped } = await rehearsed(view, company, steps);
      const plain = wanted.find(({ key }) => key === stopped?.key);
      const other = plain && againOf(plain);
      if (!stopped || !plain || !other || first.has(stopped.key))
        return {
          said,
          steps,
          // Told as the plain act tells it, whichever was tried last.
          stopped:
            stopped && plain && other && first.has(stopped.key)
              ? new Stopped(stopped.key, first.get(stopped.key)!)
              : stopped,
        };
      first.set(stopped.key, stopped.sentence);
      steps = steps.map((one) => (one.key === stopped.key ? other : one));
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
      operation: operations.get(step.act)!.operation,
      ...told,
      request: randomUUID(),
    });
    if (way === 'back') {
      let stays = new Map<string, string>();
      for (;;) {
        const wanted = backOf(standing).map(({ key, back }) => ({
          undoes: standing.find((one) => one.key === key)!,
          back: stays.has(key) ? { stays: stays.get(key)! } : back,
        }));
        const steps = wanted.flatMap(({ undoes, back }) =>
          'stays' in back
            ? []
            : [{ key: undoes.key, label: undoes.label, ...back }],
        );
        const { said, stopped } = await rehearsed(view, at.company, steps);
        // What somebody changed since stays, and it says which and why.
        if (stopped) {
          stays = new Map(stays).set(stopped.key, stopped.sentence);
          continue;
        }
        const plan = wanted.map(({ undoes, back }): BackStep => {
          const { key, label } = undoes;
          return 'stays' in back
            ? { key, label, undoes, stays: back.stays }
            : {
                ...kept({ key, label, ...back }, said.get(key)!),
                undoes,
              };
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
            problems: plan.some((one) => !('stays' in one))
              ? []
              : ['Nothing of this can be taken back.'],
            digest: digestOf(view, at, way, shown.answers, plan),
          },
        };
      }
    }
    const answers = answersKept(set, changed ?? shown.answers);
    const all = plannedSteps(set, answers);
    const left = new Set(
      all.flatMap(({ key }) => (answers[LEFT_OUT + key] ? [key] : [])),
    );
    const stands = new Map(standing.map((one) => [one.key, one]));
    const wanted = all.filter(({ key }) => !left.has(key) && !stands.has(key));
    const problems = [
      ...missingAnswers(set, answers),
      ...(all.length > READY_SET_STEPS
        ? [
            `This comes to ${String(all.length)} steps; ${String(READY_SET_STEPS)} is the most for one yes.`,
          ]
        : wanted.length || standing.length
          ? []
          : ['Nothing is to be done yet.']),
    ];
    const {
      said,
      stopped,
      steps: taken,
    } = problems.length
      ? { said: new Map<string, never>(), stopped: null, steps: wanted }
      : await rehearsedAgain(view, at.company, wanted);
    if (stopped) {
      const step = wanted.find(({ key }) => key === stopped.key);
      problems.push(`“${step?.label ?? ''}”: ${stopped.sentence}`);
    }
    const plan: KeptStep[] = [
      // What is done stands, whatever is answered now.
      ...standing.filter(({ key }) => !all.some((one) => one.key === key)),
      ...all.flatMap((step): KeptStep[] => {
        const done = stands.get(step.key);
        const told = said.get(step.key);
        return done
          ? [done]
          : left.has(step.key) || !told
            ? []
            : [
                kept(
                  taken.find(({ key }) => key === step.key)!,
                  told,
                ),
              ];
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
        steps: all.map((step): ReadySetStepShown => {
          const told = stands.get(step.key) ?? said.get(step.key);
          return {
            key: step.key,
            label: step.label,
            ...actShown(step.act),
            ...(goes.has(step.key) && { back: goes.get(step.key)! }),
            parts: told?.parts ?? [
              {
                kind: 'facts',
                rows: Object.entries(step.answers).flatMap(([id, value]) => {
                  const ask = buttonEntry(step.act)!.button.asks.find(
                    (one) => one.id === id,
                  );
                  return ask && value ? [{ label: ask.label, value }] : [];
                }),
              },
            ],
            ...(stopped?.key === step.key && { why: stopped.sentence }),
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

  /** Only a person who is here says yes. */
  const personHere = (view: RequestRuntimeView) => {
    const context = trustedContextForRequestRuntimeView(view);
    return !agentDelegationOf(context) && !standingAuthorityOf(context);
  };

  const gateway: ReadySetGateway = {
    async offered(view, company) {
      const { sets } = await setsIn(view);
      const offered: ReadySetOffered[] = [];
      for (const { setId, label, status, offered: when } of sets) {
        if (!when || status !== 'active') continue;
        const found = await find(view, company, setId);
        if (!found || ('kind' in found && found.kind === 'refused')) continue;
        const begun = opened(found) ? found.stored.begun : found.begun;
        if (opened(found) && found.stored.passed) continue;
        // Once it is done, or taken back, it is only looked for.
        if (
          opened(found) &&
          begun &&
          ['done', 'takenBack'].includes(shownOf(found).state)
        )
          continue;
        if (!begun && !(await hasNone(view, company, when.noneIn))) continue;
        offered.push({
          setId,
          label,
          says: when.says,
          lacks: opened(found) ? [] : found.acts,
          begun,
        });
      }
      return offered;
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
      if (!opened(found)) return found;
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
                found.needs,
                at.revision,
                answers && JSON.stringify(answersKept(found.set, answers)),
              ],
            ),
        );
      } catch (error) {
        return saidBy(error);
      }
      return gateway.open(view, at.company, at.setId);
    },
    async review(view, at, way, answers) {
      const found = await find(view, at.company, at.setId);
      if (!opened(found)) return found;
      if ((found.stored.run?.revision ?? 0) !== at.revision)
        return refused(SENTENCES['readySet.changed']!);
      try {
        return (await proposal(view, found, at, way, answers)).review;
      } catch (error) {
        return notNow(error);
      }
    },
    async yes(view, at, way, digest, answers) {
      if (!personHere(view)) return refused(SENTENCES['readySet.onlyAPerson']!);
      const found = await find(view, at.company, at.setId);
      if (!opened(found)) return found;
      if ((found.stored.run?.revision ?? 0) !== at.revision)
        return refused(SENTENCES['readySet.changed']!);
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
        return saidBy(error);
      }
      return gateway.goOn(view, { ...at, revision });
    },
    async goOn(view, at) {
      if (!personHere(view)) return refused(SENTENCES['readySet.onlyAPerson']!);
      const until = now() + ONE_PRESS_MS;
      for (;;) {
        const found = await find(view, at.company, at.setId);
        if (!opened(found)) return found;
        const { run } = found.stored;
        if (!run || run.revision !== at.revision)
          return refused(SENTENCES['readySet.changed']!);
        const step = run.plan.find(
          (one): one is KeptStep & { readonly done: boolean } =>
            !('stays' in one) && !one.done,
        );
        if (!step) {
          if (run.state !== 'back') return shownOf(found);
          const shown = shownOf(found);
          try {
            await go(view, at, found.needs, 'end', {});
          } catch (error) {
            return saidBy(error);
          }
          return shown;
        }
        if (now() > until) return shownOf(found);
        try {
          await commitConfirmedSteps(
            pool,
            trustedContextForRequestRuntimeView(view),
            randomUUID(),
            async () => {
              await go(view, at, found.needs, 'step', { key: step.key });
              await act(view, at.company, step, step.request, step);
            },
          );
        } catch (error) {
          if (!(error instanceof Stopped)) {
            // The same yes was pressed twice at once and the other press was
            // here first: what it did stands, and this one goes on behind it.
            if (saysChanged(error)) {
              const after = await find(view, at.company, at.setId);
              const run = opened(after) ? after.stored.run : undefined;
              if (
                run?.revision === at.revision &&
                run.plan.some(
                  (one) => one.key === step.key && 'done' in one && one.done,
                )
              )
                continue;
            }
            // Nobody knows: the same key does it once at most when it goes on.
            if (uncertainFailure(error))
              return refused(
                'It is not known yet whether this step was done. “Go on” finds out; it is done once at most.',
              );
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
  };
  return Object.freeze(gateway);

  /** Whether a type or a list of an engine has nothing in this company, as far
   * as this person may know; whoever may not know it is offered nothing. */
  async function hasNone(
    view: RequestRuntimeView,
    company: string,
    id: string,
  ): Promise<boolean> {
    try {
      if (id.includes(':entity.'))
        return (await anyRecord(queryGateway, view, id, company)) === false;
      const rows = await options.rowsOfSource(view, {
        sourceId: id,
        company,
        most: 1,
      });
      return rows !== null && !rows.leftOut && rows.rows.length === 0;
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError) return false;
      throw error;
    }
  }
}
