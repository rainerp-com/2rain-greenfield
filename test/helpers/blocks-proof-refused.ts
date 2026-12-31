/**
 * BLOCKS-PROOF-1: what the companies of this proof asked Customize for first
 * and were refused, each as its last step. No database. Test cases only (rule
 * 17).
 */
import {
  linkedStepTargets,
  timeEntriesChange,
} from '../../packages/customization/src/index.js';
import { listedSteps } from '../../packages/customization/src/linked-step.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import { bindValidationAggregate } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { companyQueryProblem } from '../../packages/canonical-model/src/company-query.js';
import {
  formRefuses,
  named,
  offeredOn,
  total,
  waits,
  worked,
} from './blocks-proof-parts.js';
import {
  GOODS_STEPS,
  HIRE_STEPS,
  MOVE,
  MOVE_STEPS,
  ORDER,
  PARTNER_STEPS,
  SALE,
  THING,
  noneBefore,
} from './blocks-proof-goods.js';
import { CASK, KIND, LOW, PART, SHOP_STEPS } from './blocks-proof-shop.js';
import { INVOICE, REPAIR } from './proof-hire-stock-steps.js';
import { entity, field, relation, type Json } from './proof-names.js';
import {
  composeSteps,
  link,
  normalized,
  recordType,
  set,
  type Step,
} from './three-in-one-setup.js';

const made = new Map<readonly Step[], Json>();
/** A company with these steps, worked out once. */
const company = (steps: readonly Step[]): Json => {
  const ready = made.get(steps) ?? (composeSteps(steps).authored as Json);
  made.set(steps, ready);
  return ready;
};
/** The sentence one more step of a company is refused with, or 'taken'. */
export function askedOf(steps: readonly Step[], step: Step): string {
  company(steps);
  try {
    composeSteps([...steps, step]);
    return 'taken';
  } catch (error) {
    return (error as Error).message;
  }
}

/** (a) An item that names the item it needs. */
export const itemNeedsItem = () =>
  askedOf([], {
    name: 'An item needs another item',
    draft: () => link(entity('item'), 'Needs', entity('item'), false),
  });
/** (a) That the other line stands on the same order. */
export const sameOrder = () =>
  askedOf(
    PARTNER_STEPS,
    waits(THING, 'Drop', {
      kind: 'linksAgree',
      link: relation(`${THING}_goes_with`),
      theirs: relation(`${THING}_parent`),
      own: relation(`${THING}_parent`),
      saves: true,
    }),
  );
/** (a) A count of the lines whose link is empty. */
export const countsByLink = () =>
  askedOf(PARTNER_STEPS, {
    name: 'Lines without another',
    draft: () =>
      total(ORDER, 'Without another', `${THING}_parent`, null, {
        where: [
          { fieldId: relation(`${THING}_goes_with`), operator: 'absent' },
        ],
      }),
  });
/** (b) The steps an action of a move between two places may take. */
export const stepsOfMove = () =>
  linkedStepTargets(company(GOODS_STEPS)).find(
    ({ entityId }) => entityId === entity(MOVE),
  )?.steps ?? [];
/** (b) That the transfer a move names is posted. */
export const transferPosted = () =>
  askedOf(
    MOVE_STEPS,
    waits(MOVE, 'Send', {
      kind: 'linkedIn',
      link: relation(`${MOVE}_sent_by`),
      states: ['Posted'],
    }),
  );
/** (d), (e) The steps of the stock an action of a sale or a repair is offered,
 * in the words of the form, with the only action each stands on. */
export const stockSteps = () => {
  const targets = linkedStepTargets(company(HIRE_STEPS));
  return [SALE, REPAIR].map((type) => {
    const target = targets.find(({ entityId }) => entityId === entity(type));
    return (target ? listedSteps(target) : [])
      .filter(({ acts }) =>
        ['makeSlip', 'takeStock', 'takeBack'].includes(String(acts)),
      )
      .map((one) => [one.words ?? one.operationLabel, one.onlyAfter ?? []]);
  });
};
/** (d) The same sale, where taking back leads to a stage of its own. */
export const takeBackElsewhere = () => {
  const own: Step = {
    name: 'Taking back to a stage of its own',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(SALE),
      states: [{ label: 'Taken back' }],
      transitions: [
        { label: 'End the sale', from: 'Handed over', to: 'Taken back' },
      ],
    }),
  };
  const steps = [...HIRE_STEPS, own];
  return linkedStepTargets(company(steps))
    .find(({ entityId }) => entityId === entity(SALE))!
    .steps.filter(({ onlyAfter }) => onlyAfter?.includes('End the sale'));
};
/** (d) What of a sale was billed: a figure of the page, and in a rule. */
export function billedInRule() {
  const billed: Step = {
    name: 'Billed so far',
    draft: () =>
      worked(SALE, {
        kind: 'total',
        label: 'Billed so far',
        source: { kind: 'made', entityId: entity(INVOICE) },
        operator: 'count',
      }),
  };
  const steps = [...HIRE_STEPS, billed];
  return {
    shown: askedOf(HIRE_STEPS, billed),
    offered: (offeredOn(company(steps), SALE).totals ?? []).length,
    said: bindValidationAggregate(
      normalized(company(steps)) as never,
      entity(SALE),
      field(`${SALE}_billed_so_far`),
    ),
  };
}
/** (c) Hours that people clocked, asked for in a rule before an action. */
export function clockedInRule() {
  const TRIAL = 'custom_trials';
  const steps: readonly Step[] = [
    {
      name: 'Trials',
      draft: () =>
        set([
          recordType('Trials', [named]),
          {
            kind: 'declareLifecycle',
            entity: entity(TRIAL),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Off' }],
            transitions: [{ label: 'Call off', from: 'Open', to: 'Off' }],
          },
        ]),
    },
    {
      name: 'Clocked',
      draft: (authored) =>
        timeEntriesChange(authored as never, { entityId: entity(TRIAL) }),
    },
    {
      name: 'Hours',
      draft: () =>
        worked(TRIAL, {
          kind: 'total',
          label: 'Hours',
          source: { kind: 'timeEntries' },
          operator: 'sum',
          scale: 2,
        }),
    },
  ];
  return {
    offered: (offeredOn(company(steps), TRIAL).totals ?? []).length,
    said: askedOf(steps, noneBefore(TRIAL, 'call_off', 'hours', 'No.')),
  };
}
/** (i), (k) What the formula form answers to a total of a total. */
export const formulaOf = (type: 'part' | 'cask', typed: string) =>
  formRefuses(company(SHOP_STEPS), type === 'part' ? PART : CASK, typed);
/** (i), (k) What the binder of totals says of one more total. */
export function totalSays(step: Step): string {
  const bound = bindLineTotals(
    normalized(composeSteps([...SHOP_STEPS, step]).authored) as never,
  );
  return bound.status === 'bound' ? 'taken' : bound.message;
}
export const sumOfWorkedOut: Step = {
  name: 'What a cask costs in the end',
  draft: () =>
    total(
      CASK,
      'In the end',
      `${PART}_cask`,
      field(`${PART}_expected_in_the_end`),
    ),
};
export const sumOfSums: Step = {
  name: 'The hours of all casks of a kind',
  draft: () =>
    total(KIND, 'Their hours', `${CASK}_kind`, field(`${CASK}_hours`)),
};
/** (i), (k) A query of the company that reads a total of a record. */
export function queryReadsTotal(): string | null {
  const looksUp = LOW.looksUp!;
  return companyQueryProblem(normalized(company(SHOP_STEPS)), {
    ...LOW,
    looksUp: {
      ...looksUp,
      reads: looksUp.reads.map((read) =>
        read.port === 'quotes'
          ? {
              ...read,
              columns: read.columns.map((column) =>
                column.key === 'hours'
                  ? { key: 'hours', of: field(`${CASK}_hours`), decimals: 2 }
                  : column,
              ),
            }
          : read,
      ),
    },
  } as never);
}
