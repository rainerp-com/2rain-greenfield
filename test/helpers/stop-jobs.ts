/**
 * RENT-STOPS-1 (test cases only, no business word in code): two jobs that go
 * by the stop of a hire. A Fetch is needed from the stop on and for no other
 * day; a Visit is planned for the last day of the hire until it stops.
 */
import {
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  act,
  button,
  date,
  id,
  life,
  link,
  type,
  type Json,
} from './record-follows-fixture.js';

const job = (label: string, of: string): Json[] => {
  const local = label.toLowerCase();
  return [
    type(label, [date('Day')]),
    life(
      local,
      [
        { label: 'Planned' },
        { label: 'Under way' },
        { label: 'Done', role: 'success' },
        { label: 'Not needed' },
      ],
      [
        { label: 'Start', from: 'Planned', to: 'Under way' },
        { label: 'Finish', from: 'Under way', to: 'Done' },
        { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
        { label: 'Plan again', from: 'Not needed', to: 'Planned' },
      ],
    ),
    link(local, 'Hire', of),
  ];
};
export const stopRule = (of: string, made: string, extra: Json): Json => ({
  kind: 'declareFollower',
  entity: id('entity', of),
  madeBy: id('operation', `${of}_${made}_generate`),
  dateTo: id('field', `${made}_day`),
  callOff: [act(made, 'call_off')],
  takeUp: act(made, 'plan_again'),
  ...extra,
});
export const parsed = (chain: readonly Json[]): CustomizationPatch[] =>
  chain.map((patch) => {
    const read = parseCustomizationPatch(patch);
    if (read.status !== 'parsed') throw new Error(JSON.stringify(read));
    return read.patch;
  });
/** RENT-STOPS-1: a Fetch that goes by the stop, whose Start also says that the
 * driver has the thing on the truck. */
export const fetchJob = (
  of: string,
  slot: string,
  collected: string,
): CustomizationPatch[] =>
  parsed([
    ...job('Fetch', of),
    button('Plan fetch', of, 'fetch', undefined, {}, 'hire'),
    stopRule(of, 'fetch', { stopOf: slot }),
    {
      kind: 'addLinkedStep',
      entity: id('entity', 'fetch'),
      action: 'Start',
      link: id('relation', 'fetch_hire'),
      operation: collected,
    },
  ]);
/** `of`: the record that books, `slot`: its role. */
export const stopJobs = (of: string, slot: string): CustomizationPatch[] =>
  parsed([
    ...job('Fetch', of),
    button('Plan fetch', of, 'fetch', undefined, {}, 'hire'),
    stopRule(of, 'fetch', { stopOf: slot }),
    ...job('Visit', of),
    button(
      'Plan visit',
      of,
      'visit',
      [`${of}_ends_at`, 'visit_day'],
      {},
      'hire',
      true,
    ),
    stopRule(of, 'visit', {
      stopOf: slot,
      dateFrom: id('field', `${of}_ends_at`),
    }),
  ]);
