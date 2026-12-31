import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import {
  isStepNeeds,
  STEP_NEEDS_COLUMNS,
  STEP_NEEDS_PROVIDER,
  stepOfSource,
} from '../../../../packages/canonical-model/src/step-needs-source.js';
import {
  ASKED_WORDS,
  NEED_STATES,
  type StepNeed,
  type StepNeeds,
} from '../../../../packages/canonical-model/src/step-needs.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, notTold, row } from './rows.js';

const ORDER: readonly StepNeed['state'][] = [
  'missing',
  'press',
  'unread',
  'met',
];

/**
 * OUTSIDE-1-A2: what one action still needs of a record. What a person may not
 * see all of is one sentence, the same whether it is met or not and however
 * many there are; what is asked only of others does not stand here.
 */
export function needsAnswer(
  source: string,
  { action, from, stands, needs }: StepNeeds,
): RecordPartAnswer | null {
  if (stands === 'over') return null;
  const seen = ORDER.flatMap((state) =>
    needs.filter((one) => one.state === state),
  );
  const looked = needs.filter((one) => one.state === 'looked');
  return {
    source,
    columns: named(STEP_NEEDS_COLUMNS),
    rows: seen.map(({ key, state, asked, what, sentence }) =>
      row(
        STEP_NEEDS_COLUMNS,
        key,
        [what, NEED_STATES[state], sentence],
        asked === 'yes' ? [] : [ASKED_WORDS[asked]],
      ),
    ),
    say: [
      ...(stands === 'elsewhere'
        ? [`“${action}” starts from ${from}, and this is not there now.`]
        : []),
      ...(looked.length ? [NEED_STATES.looked] : []),
      ...(looked.length === 0 && seen.every((one) => one.state === 'met')
        ? ['Nothing is missing.']
        : []),
    ],
  };
}

registerEngineSourceReader({
  provider: STEP_NEEDS_PROVIDER,
  recordSources: isStepNeeds,
  record: async (at, wants) => {
    const { view, record, company } = at;
    if (record.archived) return [];
    const { operationGateway } = composed(at);
    const steps = (view.engines?.sources ?? []).flatMap((source) => {
      const operationId = stepOfSource(source);
      return isStepNeeds(source.sourceId) &&
        wants(source.sourceId) &&
        operationId !== undefined
        ? [{ source: source.sourceId, operationId }]
        : [];
    });
    if (!steps.length || !operationGateway) return [];
    const told = await operationGateway.whatIsNeeded(
      view,
      { entityId: record.entityId, recordId: record.recordId },
      steps.map(({ operationId }) => operationId),
      company,
    );
    return steps.flatMap(({ source, operationId }) => {
      if (told === null) return [notTold(source, 'withheld')];
      const one = told.find((step) => step.operationId === operationId);
      return (one && needsAnswer(source, one)) ?? [];
    });
  },
});
