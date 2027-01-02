/**
 * PICK-2: one button for every way that a press can be taken back, on made-up
 * types of a market. What each press makes can be called off from both stages in
 * which it may stand, can be named by a slip, and has a button of its own.
 */
import { copied, makes, state } from './config-flow.js';
import {
  entity,
  field,
  lines,
  link,
  operation,
  relation,
  stages,
  type,
} from './config-made-up.js';

const text = (label: string, required = false) => ({
  ...{ label, type: 'text', required },
});
/** What a press makes: written, perhaps signed, and called off from either. */
export const ends = (owner: string) => {
  const { transitions, ...more } = stages(
    owner,
    ['Written', 'Signed', 'Sign'],
    ['Written', 'Off', 'Call off'],
    ['Signed', 'Off', 'Tear up'],
  );
  return {
    ...more,
    transitions: transitions.map((one) => ({
      ...one,
      ...(one.to === 'Off' ? { cancels: true } : {}),
    })),
  };
};
export const undoes = (
  source: string,
  label: string,
  press: string,
  back?: string,
) => ({
  ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label },
  source: entity(source),
  target: {
    ...{ kind: 'takeBack', press: operation(press) },
    ...(back ? { back: operation(back) } : {}),
  },
});
const local = (press: string) => `${press}_generate`;

/** What is pressed on a market, what it makes, and the button that undoes it. */
export interface UndoWay {
  readonly name: string;
  readonly undoes: 'button' | 'buttonForLinked' | 'action';
  /** The local name of what is pressed, and of the button that takes it back. */
  readonly press: string;
  readonly undo: string;
  /** The type that it makes, and its link back. */
  readonly made: string;
}
const undoOf = (press: string) =>
  local(`market_undo_${press.replace(/^market_/u, 'market_')}`);
const way = (
  name: string,
  undoes: UndoWay['undoes'],
  press: string,
  made: string,
): UndoWay => ({ name, undoes, press, undo: undoOf(press), made });
export const UNDO_WAYS: readonly UndoWay[] = [
  way('one, with its lines', 'button', local('market_list'), 'list'),
  way('one of each line', 'button', local('market_booth'), 'booth'),
  way(
    'one of each that links here',
    'buttonForLinked',
    local('market_letter'),
    'letter',
  ),
  way('by the steps of an action', 'action', 'market_action_open', 'key'),
];
/** The button that is a step of the action, pressed by itself as well. */
export const STEP_WAY: UndoWay = way(
  'the step by itself',
  'button',
  local('market_key'),
  'key',
);
const MADE = ['list', 'booth', 'letter', 'key'];

export const undoDesign = (): readonly unknown[] => [
  type('Market', [text('Town')]),
  lines('market', 'Plots', [text('Plot'), text('Side')]),
  stages(
    'market',
    ['Planned', 'Running', 'Open'],
    ['Running', 'Planned', 'Not yet'],
    ['Running', 'Over', 'Close'],
  ),
  type('Seller', [text('Trade')]),
  link('seller', 'Market', 'market'),
  stages('seller', ['Asked', 'Coming', 'Say yes']),
  ...MADE.flatMap((made) => [
    type(
      made.replace(/^./u, (one) => one.toUpperCase()),
      [text('Town'), text('Plot')],
    ),
    link(made, 'Of', made === 'letter' ? 'seller' : 'market'),
    lines(made, 'Notes', [text('Plot'), text('Side')]),
    ends(made),
    // What names one, and what a button makes of one.
    type(`Slip ${made}`),
    link(`slip_${made}`, 'About', made),
    makes(
      ...([made, 'Copy it', `slip_${made}`, 'about'] as const),
      copied(made, `slip_${made}`, [['name', 'name']]),
      { repeat: 'once' },
    ),
  ]),
  makes(
    ...(['market', 'List them', 'list', 'of'] as const),
    copied('market', 'list', [
      ['name', 'name'],
      ['town', 'town'],
    ]),
    {
      repeat: 'once',
      lines: {
        from: relation('market_lines_parent'),
        to: relation('list_lines_parent'),
        map: copied('market_lines', 'list_lines', [
          ['plot', 'plot'],
          ['side', 'side'],
        ]),
      },
    },
  ),
  makes(
    ...(['market', 'Hand out', 'booth', 'of'] as const),
    [
      ...copied('market', 'booth', [['name', 'name']]),
      ...copied('market_lines', 'booth', [['plot', 'plot']]),
    ],
    {
      repeat: 'once',
      perLine: { relation: relation('market_lines_parent') },
    },
  ),
  makes(
    ...(['market', 'Write to all', 'letter', 'of'] as const),
    copied('seller', 'letter', [['name', 'name']]),
    {
      repeat: 'once',
      perLinked: {
        link: relation('seller_market'),
        states: [state('seller_coming')],
      },
    },
  ),
  makes(
    ...(['market', 'Cut a key', 'key', 'of'] as const),
    copied('market', 'key', [
      ['name', 'name'],
      ['town', 'town'],
    ]),
    { repeat: 'once' },
  ),
  {
    ...{ kind: 'addLinkedStep', entity: entity('market'), action: 'Open' },
    operation: operation(local('market_key')),
  },
  ...UNDO_WAYS.map(({ press }, n) =>
    undoes(
      ...(['market', `Undo ${String(n + 1)}`, press] as const),
      press === 'market_action_open' ? 'market_action_not_yet' : undefined,
    ),
  ),
  undoes('market', 'Undo the step', STEP_WAY.press),
];
/** The town of a market is carried into what is made of it. */
export const TOWN = field('market_town');
