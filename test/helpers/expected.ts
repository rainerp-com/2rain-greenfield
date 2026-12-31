import {
  MADE_PLAN_SOURCE,
  TO_ORDER_SOURCE,
  WHAT_IF_SOURCE,
} from '../../packages/canonical-model/src/buying-needs-source.js';
import { expectedSourceIds } from '../../packages/canonical-model/src/expected-source.js';
import type { SemanticQueryGateway } from '../../packages/runtime/src/semantic-query-gateway.js';
import { withEnough } from './enough.js';
import { NEEDED_ON, SALE, withPlan } from './made-plan.js';
import { readyList } from './source-lists.js';
import {
  changed,
  entity,
  field,
  ns,
  relation,
  type Json,
} from './part-for-record-designs.js';

/**
 * DEMAND-1: a company that says what is likely to come. Its past stands on a
 * list it made this morning, "Kiln firings", its numbers on "Kiln outlook". No
 * code names either; the names are test cases only.
 */
export const OUTLOOK = 'custom_kiln_outlook';
export const FIRINGS = 'custom_kiln_firings';
export const outlook = (local: string) => field(`${OUTLOOK}_${local}`);
export const firing = (local: string) => field(`${FIRINGS}_${local}`);
export const OUTLOOK_THING = relation(`${OUTLOOK}_what`);
export const FIRING_THING = relation(`${FIRINGS}_what`);

/** Both record types, in one set. */
export const KILN_LISTS = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Kiln outlook',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'From', type: 'date' },
        { label: 'Up to', type: 'date' },
        { label: 'Maybe', type: 'decimal', scale: 2 },
        { label: 'At least', type: 'decimal', scale: 2 },
        { label: 'At most', type: 'decimal', scale: 2 },
        { label: 'Pieces', type: 'number' },
        { label: 'Because', type: 'text' },
        { label: 'How', type: 'text' },
      ],
    },
    {
      kind: 'addLink',
      entity: entity(OUTLOOK),
      label: 'What',
      target: entity('item'),
    },
    {
      kind: 'addRecordType',
      label: 'Kiln firings',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Fired', type: 'date' },
        { label: 'So many', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      entity: entity(FIRINGS),
      label: 'What',
      target: entity('item'),
    },
  ],
};
export const EXPECTED = Object.freeze({
  kind: 'declareExpectedNeed' as const,
  entity: entity(OUTLOOK),
  expecting: 'fromPast' as const,
  every: 'week' as const,
  ahead: '12',
  thing: OUTLOOK_THING,
  day: outlook('from'),
  until: outlook('up_to'),
  likely: outlook('maybe'),
  low: outlook('at_least'),
  high: outlook('at_most'),
  reason: outlook('because'),
  madeBy: outlook('how'),
  past: FIRING_THING,
  pastAmount: firing('so_many'),
  pastDay: firing('fired'),
  eats: [entity(SALE)],
  eatsNot: ['draft', 'cancelled'].map((one) => `${ns}state.${SALE}_${one}`),
  standsFor: 'orders' as const,
});
export { NEEDED_ON, SALE };
/** Both lists beside everything the plan stands on, and nothing expected yet. */
export const beforeExpected = (from: Json = withEnough()): Json =>
  changed(from, KILN_LISTS);
export const withExpected = (from?: Json): Json =>
  changed(beforeExpected(from), EXPECTED);
/** The plan and what is expected, in a company that said nothing of what is
 * enough: no use, no spare, no packs; with every list over them. */
export function expectedAlone(change: unknown = EXPECTED): Json {
  const ids = expectedSourceIds(entity(OUTLOOK));
  return [TO_ORDER_SOURCE, MADE_PLAN_SOURCE, ids.things, ids.times].reduce(
    (now, source) => changed(now, readyList(source)(now)),
    changed(beforeExpected(withPlan()), change),
  );
}

/** What if: plans on a record type of the company's own, "Kiln dreams". */
export const DREAMS = 'custom_kiln_dreams';
export const DREAM = relation(`${OUTLOOK}_dream`);
export const DREAM_LISTS = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Kiln dreams',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: entity(OUTLOOK),
      label: 'Dream',
      target: entity(DREAMS),
    },
  ],
};
export const TRYING = Object.freeze({ ...EXPECTED, triedIn: DREAM });
/** The plan for made parts, the numbers and the plans they are tried in. */
export function withDreams(): Json {
  const ids = expectedSourceIds(entity(OUTLOOK));
  return [MADE_PLAN_SOURCE, TO_ORDER_SOURCE, WHAT_IF_SOURCE, ids.plans].reduce(
    (now, source) => changed(now, readyList(source)(now)),
    changed(changed(beforeExpected(withPlan()), DREAM_LISTS), TRYING),
  );
}

/** What `work` reads as somebody from whom this one field is hidden: answered
 * as the gateway answers for a role that may not see it. Customize refuses such
 * a role while a page names the field, so an engine is asked alone. */
export async function oneFieldHidden<T>(
  gateway: Pick<SemanticQueryGateway, 'previewWithheldFields'>,
  fieldId: string,
  work: () => Promise<T>,
): Promise<T> {
  const ask = gateway.previewWithheldFields.bind(gateway);
  gateway.previewWithheldFields = async (...asked) =>
    new Set([...(await ask(...asked)), fieldId]);
  try {
    return await work();
  } finally {
    gateway.previewWithheldFields = ask;
  }
}
