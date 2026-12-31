/**
 * CHECK-JOIN-1: a made-up mill whose action writes a slip and sends it off in one
 * press. What it writes so never stands in its first stage, and what the second
 * step asks is asked of the slip that was just made. No code names these types.
 */
import type { Row } from './company-rule-fixture.js';
import {
  button,
  designOf,
  entity,
  field,
  lines,
  link,
  operation,
  stages,
  type,
  waits,
} from './config-made-up.js';

const step = (does: string, more: Row = {}): Row => ({
  ...{ kind: 'addLinkedStep', entity: entity('sack'), action: 'Grind' },
  operation: operation(does),
  ...more,
});
/** `told`: a sack says where its flour goes from the first day. Otherwise that
 * may stay empty, and once it is weighed nobody can fill it in: the slip that is
 * made then cannot be sent, and the whole press is refused. `settled`: the same
 * press settles the slip too, a third step on what it made. */
export const mill = (told = true, settled = false): Row =>
  designOf([
    type('Slip', [{ label: 'Goes to', type: 'text' }]),
    stages('slip', ['Written', 'Sent', 'Send'], ['Sent', 'Settled', 'Settle']),
    waits('slip', 'Send', { kind: 'textGiven', field: field('slip_goes_to') }),
    type('Sack', [{ label: 'Goes to', type: 'text', required: told }]),
    {
      ...stages(
        'sack',
        ['Full', 'Weighed', 'Weigh'],
        ['Weighed', 'Ground', 'Grind'],
      ),
      states: [
        { label: 'Full' },
        { label: 'Weighed', locked: true },
        { label: 'Ground' },
      ],
    },
    link('slip', 'Sack', 'sack'),
    button('sack', 'Write a slip', 'slip', 'sack', [
      ['name', 'name'],
      ['goes_to', 'goes_to'],
    ]),
    step('sack_slip_generate'),
    ...['send', ...(settled ? ['settle'] : [])].map((one) =>
      step(`slip_action_${one}`, { madeBy: operation('sack_slip_generate') }),
    ),
  ]);
/** Reels that a loom gets set up, or that somebody makes by hand; and marks that
 * people put on a reel. */
export const reel = (): Row =>
  designOf([
    type('Reel'),
    stages(
      'reel',
      ['New', 'Wound', 'Wind'],
      ['Wound', 'Dry', 'Dry it'],
      ['Dry', 'Gone', 'Undo it'],
    ),
    lines('reel', 'Marks', [{ label: 'Mark', type: 'text', required: true }]),
    type('Loom'),
    link('reel', 'Loom', 'loom'),
    button('loom', 'Set up a reel', 'reel', 'loom', [['name', 'name']]),
  ]);
export const SET_UP = operation('loom_reel_generate');
