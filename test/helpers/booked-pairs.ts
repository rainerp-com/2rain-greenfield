/**
 * RECORD-FOLLOWS-2: the rental order of the three-in-one company with one list
 * of jobs: one for the day it starts, one for the day it ends, both followed
 * from the two dates its booking takes, which have a time.
 */
import {
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { RENTAL } from './hire-correct-world.js';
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

const ORDER = RENTAL.replace(/^custom_/u, '');
export const JOB = 'ride';
const option = (name: string) => id('option', `${JOB}_direction_${name}`);
const made = (as = '') => id('operation', `${ORDER}_${JOB}${as}_generate`);
const rule = (madeBy: string, from: string): Json => ({
  kind: 'declareFollower',
  entity: id('entity', ORDER),
  madeBy,
  dateFrom: id('field', `${ORDER}_${from}`),
  dateTo: id('field', `${JOB}_day`),
  stages: [id('state', `${ORDER}_agreed`)],
  callOff: [act(JOB, 'call_off')],
  takeUp: act(JOB, 'plan_again'),
});
export const bookedPairs = (): CustomizationPatch[] =>
  [
    type('Ride', [
      { label: 'Direction', type: 'choice', options: ['Out', 'Back'] },
      date('Day'),
    ]),
    life(
      JOB,
      [{ label: 'Planned' }, { label: 'Under way' }, { label: 'Not needed' }],
      [
        { label: 'Start', from: 'Planned', to: 'Under way' },
        { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
        { label: 'Plan again', from: 'Not needed', to: 'Planned' },
      ],
    ),
    link(JOB, 'Order', ORDER),
    button(
      'Plan ride out',
      ORDER,
      JOB,
      [`${ORDER}_starts_at`, `${JOB}_day`],
      {},
      'order',
      true,
    ),
    button(
      'Plan ride back',
      ORDER,
      JOB,
      [`${ORDER}_ends_at`, `${JOB}_day`],
      {
        mark: {
          field: id('field', `${JOB}_direction`),
          option: option('back'),
          first: option('out'),
        },
      },
      'order',
      true,
    ),
    rule(made(), 'starts_at'),
    rule(made(`_as_custom_${JOB}_direction_back`), 'ends_at'),
  ].map((patch) => {
    const parsed = parseCustomizationPatch(patch);
    if (parsed.status !== 'parsed') throw new Error(JSON.stringify(parsed));
    return parsed.patch;
  });
