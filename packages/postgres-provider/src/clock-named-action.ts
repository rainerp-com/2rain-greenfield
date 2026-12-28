/**
 * CLOCKS-1 behind the catalogue since BUTTON-ACTS-2: a person says what they do
 * on a record, a record of the work is made without a price, and their own
 * clock starts on it. Clock in does all of it in one commit, by its own rules
 * (`#invokeClockIn`), each part with this person's rights.
 */
import {
  billsHoursOf,
  clockOperations,
  NAMED_WORK_CHARGE,
} from '../../canonical-model/src/clock-starts.js';
import { overStagesOf } from '../../canonical-model/src/clock-stages.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { timeClockSentence } from '../../runtime/src/time-words.js';
import { designWords } from './design-words.js';
import { readRecordLabels } from './record-labels.js';
import type {
  FormReceipts,
  StepAnswers,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';
import { stepRecord } from './step-record.js';

export function clockInNamedEngine(options: {
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
  readonly receipts: FormReceipts;
}): StepEngine {
  const { operationGateway, mediation, queryGateway } = options;

  /** What may be named on records of this type, each by its own Clock in. */
  const rulesOf = (view: RequestRuntimeView, entityId: string) =>
    clockOperations({
      operations: parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ),
    }).flatMap(({ operationId, clock }) =>
      clock.named?.parentEntityId === entityId
        ? [
            {
              ...clock.named,
              operationId,
              entityId: clock.entityId,
              stages: clock.stages ?? [],
            },
          ]
        : [],
    );
  type Rule = ReturnType<typeof rulesOf>[number];
  const may = async (
    view: RequestRuntimeView,
    rule: Rule,
    company: string | null,
  ) =>
    (await operationGateway.previewTaskEligibility(
      view,
      [rule.operationId, rule.createOperationId],
      company,
    )) === 'eligible';

  /** What this person may name here now: not where the work is over, or where
   * the owner lets no clock start. */
  const standing = async (view: RequestRuntimeView, thing: StepThing) => {
    const rules: Rule[] = [];
    for (const rule of rulesOf(view, thing.entityId!))
      if (await may(view, rule, thing.company)) rules.push(rule);
    if (!rules.length) return [];
    const record = await stepRecord(queryGateway, view, thing);
    if (!record) return null;
    const { surfaces } = view.projections.surface.payload as {
      readonly surfaces?: unknown;
    };
    const over = overStagesOf(
      parsePinnedOperationCatalog(view.projections.operation.payload),
      surfaces,
      thing.entityId!,
    );
    const isAt = (one: {
      readonly stateFieldId: string;
      readonly stateIds: readonly string[];
    }) => one.stateIds.includes(String(record.values[one.stateFieldId]));
    return over && isAt(over)
      ? []
      : rules.filter(({ stages }) => {
          const chosen = stages.find((one) => one.entityId === thing.entityId);
          return !chosen || isAt(chosen);
        });
  };

  return Object.freeze({
    kind: 'clockInNamed',
    may: async (
      view: RequestRuntimeView,
      thing: StepThing,
      answers: StepAnswers,
    ) => {
      for (const rule of rulesOf(view, thing.entityId!))
        if (
          (!answers.type || answers.type === rule.entityId) &&
          (await may(view, rule, thing.company))
        )
          return true;
      return false;
    },
    there: async (view: RequestRuntimeView, thing: StepThing) =>
      (await standing(view, thing))?.length ? {} : null,
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
      answers: StepAnswers,
      { filled }: { readonly filled: boolean },
    ): ReturnType<StepEngine['read']> {
      const rules = await standing(view, thing);
      if (!rules) return { kind: 'refused', reason: 'notFound' };
      const rule = answers.type
        ? rules.find((one) => one.entityId === answers.type)
        : rules.length === 1
          ? rules[0]
          : undefined;
      if (!rules.length || (answers.type && !rule))
        return { kind: 'refused', reason: 'stateRefused' };
      const { documentGenerations } = view.projections.surface.payload as {
        readonly documentGenerations?: unknown;
      };
      const typeOf = (one: Rule) => designWords(view, one.entityId).own;
      const text = (answers.text ?? '').trim();
      const about: StepPart = {
        kind: 'facts',
        rows: [
          {
            label: designWords(view, thing.entityId!).own,
            value: {
              entityId: thing.entityId!,
              recordId: thing.recordId!,
              label: (
                await readRecordLabels(
                  queryGateway,
                  view,
                  thing.entityId!,
                  [thing.recordId!],
                  thing.company ?? '',
                  true,
                )
              ).get(thing.recordId!)!,
            },
          },
          { label: 'Whose clock', value: 'yours' },
        ],
      };
      const charge = (one: Rule) =>
        `It is added to ${typeOf(one)} without a price: ${NAMED_WORK_CHARGE[billsHoursOf(documentGenerations, one.entityId) ? 'hours' : 'none']}.`;
      if (!filled || !rule || !text)
        return {
          kind: 'ask',
          parts: [about],
          starts: rules.length === 1 ? { type: rules[0]!.entityId } : {},
          choices: {
            type: rules.map((one) => ({
              id: one.entityId,
              label: typeOf(one),
            })),
          },
          hints: [
            'For work that is not written down here yet.',
            ...(rule ? [charge(rule)] : []),
          ],
          problem: !filled
            ? null
            : rule
              ? timeClockSentence('timeClock.workUnnamed', { name: null })
              : 'Say what it is added to.',
        };
      return {
        kind: 'review',
        parts: [
          about,
          {
            kind: 'follows',
            sentences: [
              `“${text}” is written down here. ${charge(rule)}`,
              'Your clock starts on it when you say yes, not before.',
            ],
          },
        ],
        agreed: { type: rule.entityId, text },
        // The clock's writer asks the stage and every other clock of this
        // person under its own locks.
        locks: null,
        run: async ({ requestKey }): Promise<StepDone | StepRefused> => {
          try {
            const done = await operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: rule.operationId,
                input: { named: { on: thing.recordId!, text } },
                idempotencyKey: requestKey,
                confirmationGrant: null,
              },
              mediation.issueInvocation(view, 'UI', thing.company ?? undefined),
            );
            return done.outcome === 'succeeded'
              ? {
                  kind: 'done',
                  says: [`You are clocked in on “${text}” now.`],
                }
              : { kind: 'refused', reason: 'unavailable' };
          } catch (error) {
            const said = error instanceof Error ? error.message : '';
            const sentence = /^(?:timeClock|worker)\.[A-Za-z]+$/u.test(said)
              ? timeClockSentence(said, { name: null })
              : (error as { code?: unknown }).code ===
                  'SEMANTIC_OPERATION_INPUT_INVALID'
                ? said
                : null;
            if (sentence) return { kind: 'refused', reason: 'said', sentence };
            throw error;
          }
        },
      };
    },
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ): Promise<StepDone | null> => {
      const clocks = rulesOf(view, thing.entityId!).map(
        ({ operationId }) => operationId,
      );
      return clocks.length && (await options.receipts(view, clocks, requestKey))
        ? { kind: 'done', says: ['You were clocked in on it.'] }
        : null;
    },
  });
}
