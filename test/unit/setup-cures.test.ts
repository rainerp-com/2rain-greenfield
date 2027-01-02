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
  toldChange,
} from '../../packages/canonical-model/src/config-told.js';
import {
  CURE_GOES,
  cureWork,
  draftsRead,
  isCuresFound,
  type FoundCure,
  type ToldCures,
} from '../../packages/customization/src/config-cure-told.js';
import type { Change } from '../../packages/customization/src/config-cure.js';
import { authoredOfStored } from '../../packages/customization/src/stored-design.js';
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
import type { Row } from '../helpers/company-rule-fixture.js';
import { storedBytes } from '../helpers/config-cure-run.js';
import {
  code,
  designOf,
  entity,
  field,
  link,
  operation,
  relation,
  stages,
  type,
  wickPrice,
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
const bytes = (design: Row) => new Uint8Array(storedBytes(design));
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
  allMs?: number,
) {
  const broke: string[] = [];
  const runs: unknown[] = [];
  const cures = setUpCures({
    ...(allMs !== undefined && { allMs }),
    check: (_digest, design) =>
      design().then((one) => ({ is: 'checked', design: read(one) })),
    digest: (design) => String(design.length),
    broke: (error) => broke.push(String(error)),
    run: (job) => {
      // The drafts are read as the thread reads them.
      if ('drafted' in job) return Promise.resolve(cureWork(job));
      runs.push(job.worked);
      return Promise.resolve(
        job.worked.length
          ? { is: 'found', cures: found, cut: false }
          : { is: 'wants', wants: [{ kind: 'declareLiveChange', of: 'x' }] },
      );
    },
  });
  const asked: CureAsked = {
    who: 'somebody',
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
  return {
    ask: (wait = 60_000, other: Partial<CureAsked> = {}) =>
      cures({ ...asked, ...other }, wait),
    ...{ broke, runs },
  };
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
          ? { refused: 'NOT_TAKEN' }
          : { design: kind === 'still' ? faulty : calm },
      ),
    { may: ({ kind }) => kind !== 'closed' },
  );
  const said = await ask();
  assert.ok(said.state === 'found');
  assert.deepEqual(namesOf(said), ['good.']);
  assert.equal(said.cut, true, 'that there is another way is said');
  assert.match(broke.join(), /is refused: NOT_TAKEN/u);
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

test('a draft that makes another type uncheckable is not offered', async () => {
  const lens = type('Lens', [
    { label: 'Hours', type: 'number', required: true },
    { label: 'Length', type: 'number' },
  ]);
  const before = bytes(designOf([...CALM, lens, TRIM_LIGHTS]));
  const calculation = code(
    wickPrice(
      { logicBlockId: 'lens-length', label: 'Lens length' },
      {
        entityId: entity('lens'),
        inputs: [{ port: 'hours', fieldId: field('lens_hours') }],
        sets: [
          { port: 'length', fieldId: field('lens_length'), when: 'always' },
        ],
      },
    ),
  );
  // The simulated server draft has put the original fault right, but made a
  // calculation of its own on another type. The authored check cannot know it.
  const after = bytes(designOf([...CALM, lens, calculation]));
  const authoredCheck = (design: Uint8Array) =>
    checkedSetUp(authoredOfStored(design));
  const compared = toldChange(authoredCheck(before), authoredCheck(after));
  assert.deepEqual(compared.brings, [], 'no new proven fault');
  assert.ok(
    compared.cannotFollow.some(({ typeId }) => typeId === entity('lens')),
    'the server draft really makes a previously checked type unknown',
  );
  assert.ok(
    !authoredCheck(after).findings.some(
      (one) => isFault(one) && faultKey(one) === fault,
    ),
    'the original fault was put right',
  );
  const offeredFrom = (live: Uint8Array) =>
    world([cure('one')], () => Promise.resolve({ design: after }), {
      job: () =>
        Promise.resolve({
          live,
          chain: [],
          origins: [],
          standing: [],
          pending: [],
          fault,
        }),
      told: () => Promise.resolve(live),
    }).ask();
  const said = await offeredFrom(before);
  assert.ok(said.state === 'found');
  assert.deepEqual(said.cures, [], 'a newly uncheckable cure was offered');
  // A type which the check did not follow already is not a new problem.
  const knownBefore = bytes(
    designOf([...CALM, lens, calculation, TRIM_LIGHTS]),
  );
  const same = await offeredFrom(knownBefore);
  assert.ok(same.state === 'found');
  assert.deepEqual(namesOf(same), ['one.']);
});

test('the actual draft of a new-only link remains checkable and offered', () => {
  const withSpare = (required: boolean) =>
    bytes(
      designOf([
        ...CALM,
        {
          kind: 'changeSet',
          patches: [
            {
              ...link('wick', 'Spare', 'lamp'),
              ...(required && { required: true, olderRecords: 'newOnly' }),
            },
            { ...TRIM_LIGHTS, link: relation('wick_spare') },
          ],
        },
      ]),
    );
  const told = withSpare(false);
  const design = withSpare(true);
  const says = 'Spare is required for new Wicks.';
  const said = draftsRead({
    live: calm,
    told,
    drafted: [{ cure: cure('new-only', { says }), design }],
  });
  assert.equal(
    said.cures[0]?.says,
    says,
    'the safe new-only link was not offered',
  );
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

test('what is told is what the draft changes, and a draft that breaks a rule is not told', async () => {
  const good = world([cure('good')], () => Promise.resolve({ design: calm }));
  const said = await good.ask();
  assert.ok(said.state === 'found');
  // The step that the fix takes off stands in the draft, and in no word of `cure`.
  assert.match(said.cures[0]!.changes.drops.join(' '), /no longer does/u);
  assert.notEqual(said.cures[0]!.id, cure('good').id);
  // The same where it goes live first: it is held against what is live.
  const first = world(
    [cure('first', { goes: 'first' })],
    () => Promise.resolve({ design: calm }),
    {
      job: () =>
        Promise.resolve({
          ...{ live: calm, chain: [], origins: [], standing: [], fault },
          pending: [TRIM_LIGHTS],
        }),
    },
  );
  const alone = await first.ask();
  assert.ok(alone.state === 'found');
  assert.deepEqual(alone.cures[0]!.changes, cure('first').changes);
  const less = world([cure('less')], () =>
    Promise.resolve({ design: bytes(designOf(CALM.slice(0, 2))) }),
  );
  const nothing = await less.ask();
  assert.ok(nothing.state === 'found');
  assert.deepEqual(nothing.cures, [], 'a type that is live is gone');
  assert.equal(nothing.cut, true);
});

test('more good fixes than are shown: that there are others is said', async () => {
  const many = world(
    ['a', 'b', 'c', 'd'].map((name) => cure(name)),
    () => Promise.resolve({ design: calm }),
  );
  const said = await many.ask();
  assert.ok(said.state === 'found');
  assert.deepEqual([said.cures.length, said.cut], [3, true]);
});

test('what is live moves under it: that says nothing of the fix, and is not kept', async () => {
  let moved = true;
  const { ask, broke } = world([cure('good')], () =>
    Promise.resolve(
      moved ? { refused: 'MOVED', moved: true } : { design: calm },
    ),
  );
  assert.deepEqual(await ask(), { state: 'busy' });
  assert.deepEqual(broke, []);
  moved = false;
  assert.deepEqual(namesOf(await ask()), ['good.']);
});

test('one person has one look at a time, and the others have theirs', async () => {
  let finish: (tried: Tried) => void = () => undefined;
  const { ask } = world(
    [cure('good')],
    () => new Promise((resolve) => (finish = resolve)),
  );
  assert.deepEqual(await ask(1), { state: 'looking' });
  assert.deepEqual(await ask(1), { state: 'looking' }, 'the same once more');
  assert.deepEqual(await ask(1, { key: 'two' }), { state: 'busy' });
  const other = ask(60_000, {
    ...{ key: 'three', who: 'another' },
    tries: () => Promise.resolve({ design: calm }),
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  finish({ design: calm });
  assert.deepEqual(namesOf(await other), ['good.']);
});

test('a look that never ends gives the next one its turn', async () => {
  const { ask, broke } = world(
    [cure('good')],
    () => new Promise(() => undefined),
    {},
    3_000,
  );
  assert.deepEqual(await ask(1), { state: 'looking' });
  const other = await ask(60_000, {
    ...{ key: 'two', who: 'another' },
    tries: () => Promise.resolve({ design: calm }),
  });
  assert.deepEqual(namesOf(other), ['good.']);
  assert.match(broke.join(), /took too long/u);
});

test('what took long and came to nothing is not begun anew by asking again', async (t) => {
  let now = 1_000;
  t.mock.method(performance, 'now', () => now);
  let times = 0;
  const { ask } = world([cure('good')], () => {
    times += 1;
    now += 60_000;
    return Promise.reject(new Error('it was ended'));
  });
  for (let asked = 0; asked < 3; asked += 1)
    assert.deepEqual(await ask(), { state: 'notLooked' });
  assert.equal(times, 1);
  now += 700_000;
  await ask();
  await ask();
  assert.equal(times, 2, 'later it is');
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
