/**
 * CURE-1: the server's side of a look for a fix, without a database: what was found
 * on a copy is tried as a draft and checked once more before it is told, the answer
 * is kept for whoever asked, and nobody waits longer than they said.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkedSetUp,
  faultKey,
  isFault,
} from '../../packages/canonical-model/src/config-told.js';
import {
  CURE_GOES,
  isCuresFound,
  type FoundCure,
  type ToldCures,
} from '../../packages/customization/src/config-cure-told.js';
import type { Change } from '../../packages/customization/src/config-cure.js';
import {
  setUpCures,
  type CureAsked,
  type Tried,
} from '../../packages/postgres-provider/src/setup-cures.js';
import { curesPanel } from '../../apps/web/src/customize-screen.js';
import {
  curesAddress,
  curesAsked,
} from '../../apps/web/src/setup-cures-page.js';
import {
  designOf,
  entity,
  link,
  operation,
  relation,
  stages,
  type,
} from '../helpers/config-made-up.js';

const CALM = [
  type('Lamp'),
  stages('lamp', ['Dark', 'Lit', 'Light']),
  type('Wick'),
  link('wick', 'Lamp', 'lamp'),
  stages('wick', ['Whole', 'Trimmed', 'Trim']),
];
const TRIM_LIGHTS = {
  kind: 'addLinkedStep',
  entity: entity('wick'),
  action: 'Trim',
  link: relation('wick_lamp'),
  operation: operation('lamp_action_light'),
};
const bytes = (design: unknown) =>
  new Uint8Array(Buffer.from(JSON.stringify(design)));
const calm = bytes(designOf(CALM));
const faulty = bytes(designOf([...CALM, TRIM_LIGHTS]));
const read = (design: Uint8Array) =>
  checkedSetUp(JSON.parse(Buffer.from(design).toString('utf8')));
const fault = faultKey(read(faulty).findings.find(isFault)!);
const cure = (name: string, more: Partial<FoundCure> = {}): FoundCure => ({
  id: name.padEnd(64, '0').replaceAll(/[^0-9a-f]/gu, 'a'),
  says: `${name}.`,
  goes: 'with',
  change: { kind: name },
  changes: {
    ...{ drops: [], reaches: [], opens: [], money: [], returns: [] },
    ...{ closes: [], touches: ['the page “Wick” is changed'] },
  },
  ...more,
});

function world(
  found: readonly FoundCure[],
  tries: (change: Change) => Promise<Tried | null>,
  more: Partial<CureAsked> = {},
) {
  const broke: string[] = [];
  const runs: unknown[] = [];
  const cures = setUpCures({
    check: (_digest, design) =>
      design().then((one) => ({ is: 'checked', design: read(one) })),
    digest: (design) => String(design.length),
    broke: (error) => broke.push(String(error)),
    run: (job) => {
      runs.push(job.worked);
      return Promise.resolve(
        job.worked.length
          ? { is: 'found', cures: found, cut: false }
          : { is: 'wants', wants: [{ kind: 'declareLiveChange', of: 'x' }] },
      );
    },
  });
  const asked: CureAsked = {
    key: 'one',
    job: () =>
      Promise.resolve({
        ...{ live: faulty, chain: [], origins: [], standing: [], pending: [] },
        fault,
      }),
    work: () => Promise.resolve({ refused: 'not today' }),
    may: () => true,
    tries,
    told: () => Promise.resolve(faulty),
    ...more,
  };
  return { ask: (wait = 60_000) => cures(asked, wait), broke, runs };
}
const namesOf = (said: { readonly state: string }) =>
  (said as Extract<ToldCures, { state: 'found' }>).cures.map(
    ({ says }) => says,
  );

test('only what an ordinary draft would take, and what the check finds good in it, is told', async () => {
  const { ask, broke, runs } = world(
    [cure('good'), cure('refused'), cure('still'), cure('closed')],
    ({ kind }) =>
      Promise.resolve(
        kind === 'refused'
          ? { refused: 'The compiler does not take it.' }
          : { design: kind === 'still' ? faulty : calm },
      ),
    { may: ({ kind }) => kind !== 'closed' },
  );
  const said = await ask();
  assert.ok(said.state === 'found');
  assert.deepEqual(namesOf(said), ['good.']);
  assert.equal(said.cut, true, 'that there is another way is said');
  assert.match(broke.join(), /is refused: The compiler does not take it/u);
  // One round asked for what is live, the next one had it.
  assert.equal(runs.length, 2);
  assert.deepEqual(runs[1], [
    [
      JSON.stringify({ kind: 'declareLiveChange', of: 'x' }),
      { refused: 'not today' },
    ],
  ]);
  assert.equal(await ask(0), said, 'the answer is kept');
});

test('a fix that brings something new once it is drafted is not told', async () => {
  const { ask } = world(
    [cure('first', { goes: 'first' })],
    () => Promise.resolve({ design: faulty }),
    {
      // What is live is calm, and the fault that was asked about is another.
      job: () =>
        Promise.resolve({
          ...{ live: calm, chain: [], origins: [], standing: [] },
          ...{ pending: [TRIM_LIGHTS], fault: 'when|another|fault|here' },
        }),
    },
  );
  const said = await ask();
  assert.ok(said.state === 'found');
  assert.deepEqual(said.cures, [], 'it brings the fault, and is told');
});

test('nobody waits longer than they said, and what broke is looked for again', async () => {
  let finish: (tried: Tried) => void = () => undefined;
  const slow = world(
    [cure('good')],
    () => new Promise((resolve) => (finish = resolve)),
  );
  assert.deepEqual(await slow.ask(1), { state: 'looking' });
  const waiting = slow.ask();
  await new Promise((resolve) => setTimeout(resolve, 50));
  finish({ design: calm });
  assert.deepEqual(namesOf(await waiting), ['good.']);

  let times = 0;
  const breaks = world([cure('good')], () => {
    times += 1;
    return times === 1
      ? Promise.reject(new Error('it broke'))
      : Promise.resolve({ design: calm });
  });
  assert.deepEqual(await breaks.ask(), { state: 'notLooked' });
  await breaks.ask();
  assert.deepEqual(namesOf(await breaks.ask()), ['good.']);

  const full = world([cure('good')], () => Promise.resolve(null));
  assert.deepEqual(await full.ask(), { state: 'busy' });
  const gone = world([], () => Promise.resolve(null), {
    job: () => Promise.resolve(null),
  });
  assert.deepEqual(await gone.ask(), { state: 'gone' });
});

test('the page says all that a fix changes before its button, and who is asked what', () => {
  const asked = { patchId: null, fault: 'when|x|a|b' };
  const url = new URL(curesAddress(null, asked.fault), 'http://x');
  assert.deepEqual(
    curesAsked(url.searchParams.get('of'), url.searchParams.get('fault')),
    asked,
  );
  assert.equal(curesAsked('somebody', 'x'), null);
  assert.equal(curesAsked('live', ''), null);
  const press = (fields: Readonly<Record<string, string>>) =>
    `<button>${JSON.stringify(fields).replaceAll('"', '')}</button>`;
  const round = cure('round', {
    goes: 'first',
    changes: {
      ...cure('x').changes,
      reaches: ['“Go” brings Trip to “Out” without <this>'],
    },
  });
  assert.ok(isCuresFound({ is: 'found', cut: false, cures: [round] }));
  const html = curesPanel(
    { state: 'found', fault: 'It sticks.', cures: [round], cut: true },
    { ...asked, patchId: '00000000-0000-4000-8000-000000000000' },
    press,
  );
  const order = [
    'It sticks.',
    'without &lt;this&gt;.</li>',
    'The page “Wick” is changed.</li>',
    CURE_GOES.first,
    'without &lt;this&gt;. Write it as a draft all the same?',
    '<button>',
  ].map((part) => html.indexOf(part));
  assert.ok(!order.includes(-1), JSON.stringify(order));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
  assert.match(html, /There may be other ways, which are not shown here/u);
  assert.match(
    curesPanel(
      { state: 'found', fault: 'It sticks.', cures: [], cut: false },
      asked,
      press,
    ),
    /No fix is known for this/u,
  );
  for (const state of ['looking', 'notLooked', 'busy', 'gone'] as const)
    assert.ok(!curesPanel({ state }, asked, press).includes('<button>'));
});
