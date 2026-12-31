/**
 * CODE-FLOW-1, the engine half of the four answers to a company's own workflow
 * (`STEP_CATALOG`): Say yes, Say no, Stop this run, Let it go on. The general
 * form and review draw them; this file only turns what `workflow-answers.ts`
 * worked out into the general parts. It says no figure of its own: what the act
 * does is the act's own run, read through the person's own reads.
 */
import {
  readWorkflowTrace,
  runMarks,
  workflowPicture,
} from '../../canonical-model/src/workflow-picture.js';
import {
  flowBranchWords,
  type FlowBranch,
} from '../../canonical-model/src/workflow-flow.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import { begunForGone, runEnd } from '../../canonical-model/src/run-ends.js';
import { canonicalize } from '@north-star/canonical-model';

import { isEngineAct } from '../../canonical-model/src/prepared-acts.js';
import { entryOfActId } from '../../canonical-model/src/step-catalog.js';
import { askedValues } from './act-asks.js';
import type {
  PreparedActGateway,
  PreparedStated,
} from './prepared-act-gateway.js';
import {
  GOES_ON_SIGNED,
  GOING_ON_SIGNED,
  PROGRAMS_SIGNED,
} from './programs-here.js';
import { CASH_ASK } from './workflow-answers.js';
import { isAsked } from './workflow-asked.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { designWords } from './design-words.js';
import {
  fieldLabel,
  linkLabel,
  optionLabel,
  surfacesOf,
} from './page-labels.js';
import { UNOPENABLE_RECORD } from './record-labels.js';
import type {
  StepAnswers,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepRecord,
  StepThing,
  StepValue,
} from './step-engines.js';
import type {
  FlowAnswered,
  FlowEngineAct,
  FlowMoved,
  FlowLines,
  FlowNames,
  FlowProposalShown,
  FlowRecordNamed,
  FlowRunTold,
  FlowStep,
  WorkflowAnswers,
} from './workflow-answers.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
export const wordsOf = (id: string) => {
  const local = id
    .replace(/^.*:[a-z_]+\./u, '')
    .replace(/^custom_/u, '')
    .replaceAll('_', ' ');
  return local.charAt(0).toUpperCase() + local.slice(1);
};
/** What the pages call a record type. */
export const typeWords = (
  view: RequestRuntimeView,
  recordTypeId: string,
): string => {
  const page = surfacesOf(view).find(
    ({ surfaceId }) =>
      surfaceId === `${recordTypeId.replace(':entity.', ':surface.')}_detail`,
  );
  return typeof page?.label === 'string'
    ? page.label.replace(/\s+(?:detail|form|list)$/iu, '')
    : wordsOf(recordTypeId);
};
/** What an act's own button says. */
export const actLabel = (view: RequestRuntimeView, act: string): string =>
  entryOfActId(act)?.button.label ??
  (
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (one) => one.operationId === act,
    ) as (RegisteredOperationDefinition & { label?: string }) | undefined
  )?.label ??
  wordsOf(act);

const definitionOfAct = (view: RequestRuntimeView, act: string) =>
  parsePinnedOperationCatalog(view.projections.operation.payload).find(
    (one) => one.operationId === act,
  );

/** Why a run stopped, in words. */
export const stopWords = (reason: string | null): string | null =>
  reason === null ? null : runEnd(reason).words;

/** One step of a run in words: what it read, made, asked or waited for. */
export function stepWords(
  view: RequestRuntimeView,
  run: FlowRunTold,
  step: FlowStep,
): string {
  const type = (id: string) => typeWords(view, id);
  const act = () => `“${actLabel(view, step.id ?? '')}”`;
  const proposal = (ticket: number) => {
    const asked = run.steps.find(({ cursor }) => cursor === ticket);
    return `“${actLabel(view, asked?.id ?? '')}”`;
  };
  const says = step.says ? ` It says: ${step.says}` : '';
  switch (step.kind) {
    case 'query':
      return `It read ${wordsOf(step.id ?? '').replace(/ (?:get|list|resolve|search)$/u, '')}.`;
    case 'operation':
      return step.finished
        ? `It made a record: ${act()}.`
        : `It began to make a record: ${act()}.`;
    case 'propose':
      return `It proposed ${act()}${step.about ? ` on ${type(step.about.recordTypeId)}` : ''}.${says}`;
    case 'requestApproval':
      return `It asked for a yes to ${act()}.${says}`;
    case 'withdraw':
      return `It took back ${proposal(step.ticket ?? -1)}, unless that was answered.`;
    case 'waitFor': {
      if (!step.branches)
        return `It ${step.met === null ? 'waits' : 'waited'}. What for is not shown to you.`;
      const branches = step.branches.map((branch: FlowBranch) =>
        flowBranchWords(branch, type, proposal),
      );
      return step.met === null
        ? `It waits for ${branches.join(', or for ')}.`
        : `It waited, and first came ${branches[step.met] ?? 'an answer'}.`;
    }
    case 'sleep':
      if (step.milliseconds === null)
        return 'It waited. How long is not shown to you.';
      return `It waited ${flowBranchWords({ milliseconds: step.milliseconds }, type, proposal).replace(/ to pass$/u, '')}.`;
    case 'readPaper':
      return step.finished ? 'It read a file.' : 'It began to read a file.';
    default:
      return 'It looked at the time.';
  }
}

const shown = (view: RequestRuntimeView, value: ImmutableJsonValue): string =>
  value === null || value === ''
    ? 'empty'
    : typeof value === 'boolean'
      ? value
        ? 'yes'
        : 'no'
      : typeof value === 'string'
        ? /:(?:state|option)\./u.test(value)
          ? (optionLabel(view, value) ?? wordsOf(value))
          : value
        : typeof value === 'number'
          ? String(value)
          : 'not shown here';
const NO_BOX_HERE =
  'The act asks for something that cannot be filled in here. Do it on the page of its record. Nothing was done.';
const ANSWERED: Readonly<Record<FlowAnswered['answer'], string>> = {
  done: 'It is done.',
  agreed: 'It was answered with yes. The workflow does it itself.',
  declined: 'It was answered with no. Nothing was done.',
  withdrawn: 'The workflow has taken it back. Nothing was done.',
  lapsed: 'It can no longer be answered: its run has ended. Nothing was done.',
};
/** The same of what an app asks. */
const APP_ANSWERED: Partial<typeof ANSWERED> = {
  withdrawn: 'The app has taken it back. Nothing was done.',
  lapsed:
    'It can no longer be answered: the app is off, its key was ended, it may not ask it any more, asked it more than 30 days ago, or the act was changed. Nothing was done.',
};
const answeredWords = (
  answer: FlowAnswered['answer'],
  { app }: Pick<FlowProposalShown, 'app'>,
): string => (app && APP_ANSWERED[answer]) ?? ANSWERED[answer];

export function workflowEngines(
  answers: WorkflowAnswers,
  prepared: Pick<PreparedActGateway, 'asks' | 'read'>,
): readonly StepEngine[] {
  const named = async (
    view: RequestRuntimeView,
    record: FlowRecordNamed,
    company: string,
  ): Promise<StepRecord> => ({
    entityId: record.recordTypeId,
    recordId: record.recordId,
    label:
      (await answers.title(view, record, company)) ??
      typeWords(view, record.recordTypeId),
  });
  /** What a field or a link is called. */
  const called = (view: RequestRuntimeView, type: string, id: string) =>
    id.includes(':relation.')
      ? linkLabel(view, type, id)
      : (fieldLabel(view, id) ?? wordsOf(id));
  /** What stands in it: of another record its name, never its ID alone. */
  const standsIn = (
    view: RequestRuntimeView,
    names: FlowNames | undefined,
    id: string,
    value: ImmutableJsonValue,
  ): StepValue => {
    const named = typeof value === 'string' ? names?.[id]?.[value] : undefined;
    if (named)
      return named.label === null
        ? UNOPENABLE_RECORD
        : {
            entityId: named.recordTypeId,
            recordId: named.recordId,
            label: named.label,
          };
    return names && typeof value === 'string' && UUID.test(value)
      ? `${value} (an ID; your design does not say of what)`
      : shown(view, value);
  };
  const fields = (
    view: RequestRuntimeView,
    type: string,
    changes: readonly {
      readonly fieldId: string;
      readonly was: ImmutableJsonValue;
      readonly becomes: ImmutableJsonValue;
    }[],
    names?: FlowNames,
  ) =>
    changes.map(({ fieldId, was, becomes }) => ({
      label: called(view, type, fieldId),
      now: standsIn(view, names, fieldId, was),
      becomes: standsIn(view, names, fieldId, becomes),
    }));
  const refused = (
    reason: string,
    more: Partial<StepRefused> = {},
  ): StepRefused => ({ kind: 'refused', reason, ...more });
  /** What stands before an act can be read, or null. */
  const standing = async (
    view: RequestRuntimeView,
    found: Awaited<ReturnType<WorkflowAnswers['read']>>,
  ): Promise<StepRefused | { kind: 'nothing'; says: string } | null> => {
    if (!found) return refused('notFound');
    switch (found.status) {
      case 'answered':
        return {
          kind: 'nothing',
          says: answeredWords(found.answer, found.proposal),
        };
      case 'withheld':
        return refused(
          'withheld',
          found.unopenable && {
            sentence: `It names a record that you cannot open: ${found.unopenable
              .map((id) =>
                called(view, found.proposal.record?.recordTypeId ?? '', id),
              )
              .join(
                ', ',
              )}. So you cannot answer it with yes. Ask somebody who may open it.`,
          },
        );
      case 'gone':
        return refused('gone', {
          wayOut: await named(view, found.record, found.proposal.company),
        });
      case 'refused':
        // A payment in another currency than its account's: how much the bank shows
        // for it has a box on the paper's own page only.
        if (
          found.error instanceof Error &&
          found.error.message.startsWith('ledger.cashMovedNeeded:')
        )
          return refused('refused', { sentence: NO_BOX_HERE });
        throw found.error;
      case 'engine':
      case 'review':
        return null;
    }
  };
  /** Who asks, and since when. */
  const askedBy = ({ app, workflowId, proposedAt }: FlowProposalShown) =>
    app
      ? [
          { label: 'Asked by the app', value: app.name },
          { label: 'Made by', value: app.madeBy },
          {
            label: 'Since',
            value: `${proposedAt.slice(0, 16).replace('T', ' ')} (UTC)`,
          },
        ]
      : [{ label: 'Prepared by the workflow', value: workflowId }];
  const onWhat = async (view: RequestRuntimeView, one: FlowProposalShown) =>
    !one.record
      ? 'No record: the clock started it, or an email'
      : one.isNew
        ? `A new record: ${typeWords(view, one.record.recordTypeId)}`
        : await named(view, one.record, one.company);
  /** What an app wrote stands apart, after all that is ours. */
  const appSaid = ({ app, says }: FlowProposalShown): StepPart[] => {
    if (!app) return [];
    return [
      {
        kind: 'follows',
        sentences: [
          '2rain does not look after this app. The values are the ones it sent; what they come to is worked out by 2rain.',
        ],
      },
      ...(app.words === 'told'
        ? [
            {
              kind: 'facts' as const,
              rows: [{ label: `${app.name} writes`, value: says! }],
            },
          ]
        : app.words === 'withheld'
          ? [
              {
                kind: 'withheld' as const,
                says: 'The app wrote something with it. It may read more of these lists than you, so its words are not shown to you.',
              },
            ]
          : []),
    ];
  };
  const saidOf = (text: string | null): StepPart =>
    text === null
      ? {
          kind: 'withheld',
          says: 'What the workflow says rests on something that is not shown to you.',
        }
      : {
          kind: 'facts',
          rows: [{ label: 'The workflow says', value: text }],
        };

  /** The lines of what an act makes, with what their own pages show of them. */
  const linesOf = (
    view: RequestRuntimeView,
    names: FlowNames | undefined,
    { recordTypeId, relationId, rows, more }: FlowLines,
  ): StepPart => {
    const words = designWords(view, recordTypeId);
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))]
      .filter((id) => id !== relationId)
      .filter((id) => rows.some((row) => (row[id] ?? '') !== ''))
      .filter((id) => words.shows(relationId, id) !== false);
    return {
      kind: 'table',
      title: more
        ? `Its lines: more than ${String(rows.length)}. These are the first of them.`
        : `Its lines: ${String(rows.length)}`,
      columns: columns.map((id) => ({ label: words.column(relationId, id) })),
      rows: rows.map((row) =>
        columns.map((id) => {
          const said = standsIn(view, names, id, row[id] ?? '');
          return typeof said === 'string' ? words.value(id, said) : said;
        }),
      ),
    };
  };
  /** What a question is about, in its review. */
  const proposalOf = async (view: RequestRuntimeView, thing: StepThing) =>
    thing.rowId && UUID.test(thing.rowId.split('.')[0]!)
      ? answers.told(view, thing.rowId)
      : null;
  const runOf = async (view: RequestRuntimeView, thing: StepThing) => {
    const run = thing.rowId?.split('.')[0] ?? '';
    return UUID.test(run)
      ? ((await answers.runs(view, { run })).runs[0] ?? null)
      : null;
  };
  const failedOf = async (view: RequestRuntimeView, thing: StepThing) =>
    UUID.test(thing.rowId ?? '')
      ? ((await answers.runs(view, { run: thing.rowId!, failed: true }))
          .runs[0] ?? null)
      : null;
  /** What a form did is told only to who did it, and only of this proposal. */
  const didOf =
    (answer: FlowAnswered['answer']) =>
    async (
      view: RequestRuntimeView,
      thing: StepThing,
    ): Promise<StepDone | null> => {
      const told = await proposalOf(view, thing);
      if (told?.answered?.answer !== answer || !told.mine) return null;
      return {
        kind: 'done',
        says: [ANSWERED[answer]],
        ...(told.answered.made && {
          made: [await named(view, told.answered.made, told.shown.company)],
        }),
      };
    };

  /** What stands before the act itself: who asks, what it says, and what was
   * changed since: that comes before what would be done. */
  const before = async (
    view: RequestRuntimeView,
    proposal: FlowProposalShown,
    moved: readonly FlowMoved[],
  ): Promise<StepPart[]> => {
    const parts: StepPart[] = [
      {
        kind: 'facts',
        rows: [
          { label: 'What', value: actLabel(view, proposal.act) },
          { label: 'On', value: await onWhat(view, proposal) },
          ...askedBy(proposal),
          {
            label: 'Who does it',
            value: proposal.asked
              ? 'The workflow itself, after your yes'
              : 'You, by your own press',
          },
        ],
      },
      ...(proposal.app ? [] : [saidOf(proposal.says)]),
    ];
    // STANDING-YES-1: it could have gone by itself, and why it did not.
    const why = await answers.whyAsked(view, proposal.proposalId);
    if (why)
      parts.push({
        kind: 'follows',
        sentences: [
          `A standing yes covers this act, and yet a person is asked: ${why}`,
        ],
      });
    for (const { record, changes, names } of moved) {
      const label = (await named(view, record, proposal.company)).label;
      parts.push({
        kind: 'follows',
        sentences: [
          `${label} was changed since this was ${proposal.app ? 'asked' : 'prepared'}.`,
        ],
      });
      if (changes.length)
        parts.push({
          kind: 'changes',
          rows: fields(view, record.recordTypeId, changes, names),
        });
    }
    return parts;
  };
  /** STANDING-YES-1: the act behind a row, where an engine does it. */
  const engineOf = async (view: RequestRuntimeView, thing: StepThing) => {
    if (!UUID.test(thing.rowId ?? '')) return null;
    const told = await answers.told(view, thing.rowId!);
    if (!told || told.answered || !isEngineAct(told.shown.act)) return null;
    const found = await answers.read(view, thing.rowId!);
    return found?.status === 'engine' ? found : null;
  };
  /** What the program filled in and nobody changed, and what it had no say in. */
  const statedBy = (
    { app }: FlowProposalShown,
    { stated, dropped }: PreparedStated,
  ): StepPart[] => {
    const who = app ? app.name : 'the workflow';
    return [
      ...(stated.length
        ? [
            {
              kind: 'facts' as const,
              rows: stated.map(({ label, value }) => ({
                label: `Stated by ${who}: ${label}`,
                value,
              })),
            },
          ]
        : []),
      ...(dropped.length
        ? [
            {
              kind: 'follows' as const,
              sentences: dropped.map(
                (label) =>
                  `${who.charAt(0).toUpperCase()}${who.slice(1)} had stated another value for “${label}”. That is not filled in here, so it was left out.`,
              ),
            },
          ]
        : []),
    ];
  };
  const readEngine = async (
    view: RequestRuntimeView,
    { answers: given, digest, moved, proposal }: FlowEngineAct,
    typed: StepAnswers,
    at: Parameters<StepEngine['read']>[3],
  ): ReturnType<StepEngine['read']> => {
    const on: StepThing = {
      entityId: proposal.record!.recordTypeId,
      recordId: proposal.record!.recordId,
      company: proposal.company,
      rowId: null,
    };
    const seen = await prepared.read(view, proposal.act, on, given, typed, {
      ...at,
      // The key it is done under, once for its whole life.
      requestKey: proposal.proposalId,
    });
    if (seen.kind === 'refused' || seen.kind === 'nothing') return seen;
    const parts = [
      ...(await before(view, proposal, moved)),
      ...statedBy(proposal, seen),
      ...seen.parts,
    ];
    if (seen.kind === 'ask') return { ...seen, parts };
    const agreed = canonicalize({ agreed: seen.agreed } as never);
    return {
      kind: 'review',
      parts,
      agreed: { digest, act: seen.agreed, answers: seen.answers },
      ...(seen.money && { money: seen.money }),
      ...(seen.proof && { proof: seen.proof }),
      locks: null,
      run: async (yes) => {
        const said = await answers.press(
          view,
          proposal.proposalId,
          digest,
          (requestKey) =>
            seen.run({
              ...yes,
              requestKey,
              // The engine compares what it reads again under its own locks.
              stillAgreed: (again) =>
                canonicalize({ agreed: again } as never) === agreed,
            }),
        );
        if (said?.status === 'pressed')
          return {
            ...said.done,
            says: [
              `Done: ${actLabel(view, proposal.act)}. The workflow goes on.`,
              ...said.done.says,
            ],
          };
        if (said?.status === 'refusedByAct')
          return refused('refused', {
            sentence:
              said.refused.sentence ??
              entryOfActId(proposal.act)?.button.refusals[
                said.refused.reason
              ] ??
              'The act cannot be done now. Nothing was done.',
          });
        if (said?.status === 'closed') return refused('closed');
        const stands = await standing(view, said as never);
        return stands?.kind === 'nothing'
          ? refused('refused', { sentence: stands.says })
          : (stands ?? refused('changed'));
      },
    };
  };

  /** What the act behind a row asks; `null`: something without a box here. */
  const asksOf = async (view: RequestRuntimeView, thing: StepThing) =>
    UUID.test(thing.rowId ?? '') ? answers.asks(view, thing.rowId!) : [];

  /** A step that a workflow does itself, where that takes a passkey. */
  const decidedElsewhere = async (
    view: RequestRuntimeView,
    thing: StepThing,
  ) =>
    isAsked(thing.rowId ?? '') &&
    (await answers.here(view)).signs &&
    (await proposalOf(view, thing))?.answered === null
      ? refused('refused', { sentence: PROGRAMS_SIGNED })
      : null;

  const sayYes: StepEngine = {
    kind: 'sayYes',
    // Without a row yet: whoever is told of a row holds its right.
    may: async (view, thing) =>
      thing.rowId === null || (await proposalOf(view, thing)) !== null,
    did: async (view, thing) =>
      (await didOf('done')(view, thing)) ?? didOf('agreed')(view, thing),
    asks: async (view, thing) => {
      const engine = await engineOf(view, thing);
      return engine
        ? prepared.asks(engine.proposal.act, engine.answers)
        : ((await asksOf(view, thing)) ?? []).map(({ ask }) => ask);
    },
    async read(view, thing, typed, at) {
      const { filled } = at;
      const signed = await decidedElsewhere(view, thing);
      if (signed) return signed;
      const engine = await engineOf(view, thing);
      if (engine) return readEngine(view, engine, typed, at);
      const asks = await asksOf(view, thing);
      if (asks === null)
        return refused('refused', {
          sentence: NO_BOX_HERE,
        });
      const told = asks.length ? await proposalOf(view, thing) : null;
      // It was there a moment ago: a right went away, or it was taken back.
      if (asks.length && !told) return refused('notFound');
      const account = asks.find(({ fieldId }) => fieldId === CASH_ASK);
      const cash = account && (typed[CASH_ASK] ?? '');
      const given =
        filled && account && !account.choices?.some(({ id }) => id === cash)
          ? { at: CASH_ASK, says: 'Choose the cash account it moves.' }
          : askedValues(
              told ? definitionOfAct(view, told.shown.act) : undefined,
              asks.filter((one) => one !== account),
              typed,
            );
      if (told && (!filled || 'says' in given)) {
        const { shown: proposal } = told;
        return {
          kind: 'ask',
          parts: [
            {
              kind: 'facts',
              rows: [
                { label: 'What', value: actLabel(view, proposal.act) },
                { label: 'On', value: await onWhat(view, proposal) },
                ...askedBy(proposal),
              ],
            },
            ...(proposal.app ? appSaid(proposal) : [saidOf(proposal.says)]),
          ],
          starts: {},
          choices: Object.fromEntries(
            asks.flatMap(({ ask, choices }) =>
              choices ? [[ask.id, choices]] : [],
            ),
          ),
          hints: [
            'The act asks this of whoever does it. Neither a workflow nor an app fills it in.',
          ],
          problem: filled && 'says' in given ? given.says : null,
          ...(filled && 'says' in given && { problemAt: given.at }),
        };
      }
      const values = 'values' in given ? given.values : {};
      const found = await answers.read(view, thing.rowId ?? '', values, cash);
      const stop = await standing(view, found);
      if (stop || found?.status !== 'review') return stop!;
      const { proposal, does, moved, digest, revision } = found;
      const parts = await before(view, proposal, moved);
      if (does.warnings)
        parts.push({ kind: 'follows', sentences: does.warnings });
      if (does.figures)
        parts.push({
          kind: 'table',
          title: does.figures.title,
          columns: does.figures.columns.map((label) => ({ label })),
          rows: does.figures.rows,
        });
      if (does.changes.length)
        parts.push({
          kind: 'changes',
          rows: fields(
            view,
            // Without a record nothing of one changes.
            proposal.record?.recordTypeId ?? '',
            does.changes,
            does.names,
          ),
        });
      // The words before a move that books say it already, where there are any.
      if (
        does.worth &&
        !does.warnings?.some((one) => one.includes(does.worth!))
      )
        parts.push({ kind: 'follows', sentences: [does.worth] });
      for (const { recordTypeId, values, links, lines } of does.makes) {
        parts.push({
          kind: 'table',
          title: `It makes: ${typeWords(view, recordTypeId)}`,
          columns: [{ label: 'What' }, { label: 'Value' }],
          // What it is linked to comes first.
          rows: Object.entries({ ...links, ...values })
            .filter(([, value]) => value !== null && value !== '')
            .map(([id, value]) => [
              called(view, recordTypeId, id),
              standsIn(view, does.names, id, value),
            ]),
        });
        for (const of of lines ?? []) parts.push(linesOf(view, does.names, of));
      }
      parts.push(...appSaid(proposal));
      return {
        kind: 'review',
        parts,
        // The act's own reading, its entry's contract and what it rests on.
        agreed: { digest },
        ...(proposal.record &&
          revision !== null &&
          !proposal.asked && {
            ordinary: {
              operationId: proposal.act,
              entityId: proposal.record.recordTypeId,
              recordId: proposal.record.recordId,
              company: proposal.company,
              revision,
            },
          }),
        // The run and the proposal first, then what the act itself locks: they
        // are taken by the act's own transaction, which nobody else joins.
        locks: null,
        run: async () => {
          const said = await answers.yes(
            view,
            proposal.proposalId,
            digest,
            values,
            cash,
          );
          if (
            said?.status === 'answered' &&
            (said.answer === 'done' || said.answer === 'agreed')
          )
            return {
              kind: 'done',
              says:
                'now' in said
                  ? [
                      proposal.asked
                        ? `Yes to: ${actLabel(view, proposal.act)}. The workflow does it now.`
                        : `Done: ${actLabel(view, proposal.act)}. ${proposal.app ? `${proposal.app.name} can read that it is done.` : 'The workflow goes on.'}`,
                    ]
                  : [
                      'Somebody else did it a moment ago. Nothing was done a second time.',
                    ],
              ...(said.made && {
                made: [await named(view, said.made, proposal.company)],
              }),
            };
          if (said?.status === 'changed') return refused('changed');
          if (said?.status === 'closed') return refused('closed');
          const stands = await standing(view, said as never);
          return stands?.kind === 'nothing'
            ? refused('refused', { sentence: stands.says })
            : (stands ?? refused('changed'));
        },
      };
    },
  };

  const sayNo: StepEngine = {
    kind: 'sayNo',
    may: sayYes.may,
    did: didOf('declined'),
    async read(view, thing, given, { filled }) {
      const signed = await decidedElsewhere(view, thing);
      if (signed) return signed;
      const told = await proposalOf(view, thing);
      if (!told) return refused('notFound');
      if (told.answered)
        return {
          kind: 'nothing',
          says: answeredWords(told.answered.answer, told.shown),
        };
      const { shown: proposal } = told;
      const parts: StepPart[] = [
        {
          kind: 'facts',
          rows: [
            { label: 'What', value: actLabel(view, proposal.act) },
            { label: 'On', value: await onWhat(view, proposal) },
            ...askedBy(proposal),
          ],
        },
        ...(proposal.app ? appSaid(proposal) : [saidOf(proposal.says)]),
      ];
      if (!filled) return { kind: 'ask', parts, starts: {}, problem: null };
      const reason = given.reason ?? '';
      return {
        kind: 'review',
        parts: [
          ...parts,
          {
            kind: 'follows',
            sentences: [
              proposal.app
                ? 'Nothing is done. The app reads that it was declined, not by whom and not why.'
                : 'Nothing is done. The workflow is told no and goes on with that.',
              ...(!reason
                ? []
                : proposal.asked
                  ? ['A reason is not kept for this question.']
                  : [`Your reason: ${reason}`]),
            ],
          },
        ],
        agreed: { proposal: proposal.proposalId, reason },
        locks: null,
        run: async () => {
          const said = await answers.no(view, proposal.proposalId, reason);
          if (said?.status === 'closed') return refused('closed');
          return said?.status === 'answered'
            ? said.answer === 'declined'
              ? { kind: 'done', says: [ANSWERED.declined] }
              : refused('refused', {
                  sentence: answeredWords(said.answer, proposal),
                })
            : refused('changed');
        },
      };
    },
  };

  /** The run as it stands, in the general parts. */
  const runParts = async (
    view: RequestRuntimeView,
    run: FlowRunTold,
  ): Promise<StepPart[]> => [
    {
      kind: 'facts',
      rows: [
        { label: 'Workflow', value: run.workflowId },
        {
          label: 'Started by',
          value: run.record
            ? await named(view, run.record, run.company)
            : run.kept
              ? 'A record that is not shown to you'
              : run.byMail
                ? 'An email'
                : 'The clock',
        },
        ...(run.clock?.late
          ? [
              {
                label: 'It came late',
                value: 'The server was down at its time',
              },
            ]
          : []),
        ...(stopWords(run.reason)
          ? [{ label: 'It stands still', value: stopWords(run.reason)! }]
          : []),
        ...(run.gone !== null && stopWords(run.reason)
          ? [{ label: 'It cannot go on', value: begunForGone(run.gone) }]
          : []),
      ],
    },
    {
      kind: 'follows',
      title: 'What it did',
      sentences: run.steps.map((step) => stepWords(view, run, step)),
    },
    ...(await pictureOf(view, run)),
  ];
  /** The picture of the version it runs in, with its own steps marked on it,
   * where each of them fits one place of the program. */
  const pictureOf = async (
    view: RequestRuntimeView,
    run: FlowRunTold,
  ): Promise<StepPart[]> => {
    const trace = readWorkflowTrace(await answers.drawn(view, run));
    if (!trace) return [];
    const marks = runMarks(trace, run.steps);
    return [
      {
        kind: 'picture',
        title: 'The whole workflow',
        says: marks
          ? null
          : 'This run is not marked on it: the program does the same thing in more than one place, so nobody can say which of them it was. What it did stands above, in order.',
        picture: workflowPicture(
          trace,
          {
            label: (id) => actLabel(view, id),
            starts: run.clock
              ? 'The clock starts it.'
              : run.byFile
                ? 'A file that is handed in starts it.'
                : run.byMail
                  ? 'An email starts it.'
                  : 'A record starts it.',
          },
          marks,
        ),
      },
    ];
  };
  const onRun = (
    kind: 'stopRun' | 'tryAgain',
    there: (run: FlowRunTold) => boolean,
    act: (view: RequestRuntimeView, runId: string) => Promise<boolean>,
    done: string,
    nothing: string,
  ): StepEngine => ({
    kind,
    may: async (view, thing) =>
      thing.rowId === null
        ? answers.mayStop(view)
        : (await runOf(view, thing))?.mayStop === true,
    // A run that no longer can says so: there is nothing to do twice.
    did: () => Promise.resolve(null),
    async read(view, thing) {
      const run = await runOf(view, thing);
      if (!run) return refused('notFound');
      if (!there(run)) return { kind: 'nothing', says: nothing };
      if (kind === 'tryAgain' && (await answers.here(view)).signs)
        return refused('refused', { sentence: GOING_ON_SIGNED });
      return {
        kind: 'review',
        parts: await runParts(view, run),
        agreed: {
          run: run.runId,
          status: run.status,
          reason: run.reason,
          steps: run.steps.map(({ cursor, answer, finished }) => [
            cursor,
            answer,
            finished,
          ]),
        },
        locks: null,
        run: async () =>
          (await act(view, run.runId))
            ? { kind: 'done', says: [done] }
            : refused('changed'),
      };
    },
  });

  /** START-1: on the list of what failed, for whose run it is as well. */
  const answerFailed: StepEngine = {
    kind: 'answerFailed',
    may: async (view, thing) =>
      thing.rowId === null || (await failedOf(view, thing)) !== null,
    did: () => Promise.resolve(null),
    async read(view, thing, given, { filled }) {
      const run = await failedOf(view, thing);
      if (!run) return refused('notFound');
      const can = [
        ...(run.mayGoOn
          ? [{ id: 'goOn', label: 'Let it go on from the step that failed' }]
          : []),
        { id: 'putAway', label: 'Put it away: it goes on no more' },
      ];
      const what = can.find(({ id }) => id === given.what)?.id;
      const parts = [
        ...(await runParts(view, run)),
        ...(run.goesOnSigned
          ? [{ kind: 'follows' as const, sentences: [GOES_ON_SIGNED] }]
          : []),
      ];
      if (!filled || !what)
        return {
          kind: 'ask',
          parts,
          starts: { what: can[0]!.id },
          choices: { what: can },
          problem: filled ? 'Choose what should happen.' : null,
        };
      const says =
        what === 'goOn'
          ? 'It goes on where it stood. What it did before is not done again.'
          : 'It is put away. What it did stays, and it is told no longer.';
      return {
        kind: 'review',
        parts: [...parts, { kind: 'follows', sentences: [says] }],
        agreed: {
          run: run.runId,
          status: run.status,
          reason: run.reason,
          what,
          steps: run.steps.map(({ cursor, finished }) => [cursor, finished]),
        },
        locks: null,
        run: async () =>
          (await (what === 'goOn' ? answers.tryAgain : answers.stop)(
            view,
            run.runId,
          ))
            ? { kind: 'done', says: [says] }
            : refused('changed'),
      };
    },
  };

  return [
    sayYes,
    sayNo,
    answerFailed,
    onRun(
      'stopRun',
      ({ status }) =>
        ['RUNNABLE', 'WAITING', 'CAPACITY_WAIT', 'SUSPENDED'].includes(status),
      answers.stop,
      'It is stopped. What it did stays, and what it still proposed can no longer be answered.',
      'This run has ended already.',
    ),
    onRun(
      'tryAgain',
      ({ status, reason, gone }) =>
        status === 'SUSPENDED' &&
        reason === 'stale-release-pin' &&
        gone === null,
      answers.tryAgain,
      'It goes on where it stood. What it still proposes can be answered again.',
      'This run did not stop because of a changed design, or whose clock began it is not in this company any more, so there is nothing to let go on.',
    ),
  ];
}
