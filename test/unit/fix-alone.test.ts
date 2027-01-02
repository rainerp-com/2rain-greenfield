/**
 * STOP-FIXES-1: which fix may go into a change that somebody saves without being asked.
 * One does, for a record type that the change itself makes. Everything beside it is
 * asked, each for a reason of its own. Made-up types only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { withSmallFixes } from '../../apps/web/src/setup-fixes.js';
import {
  isFault,
  toldChange,
  checkedSetUp,
} from '../../packages/canonical-model/src/config-told.js';
import {
  applyChange,
  askedOf,
  cureOf,
  type Change,
} from '../../packages/customization/src/config-cure.js';
import {
  asSentAgain,
  type FoundCure,
} from '../../packages/customization/src/config-cure-told.js';
import {
  FIX_KINDS,
  goesInAlone,
  SMALL_FIXES_GO_IN,
  type FixAsked,
  type FixKind,
} from '../../packages/customization/src/fix-alone.js';
import { authoredOfStored } from '../../packages/customization/src/stored-design.js';
import { customizationTargets } from '../../packages/customization/src/targets.js';
import { OPEN_FAULTS, type OpenFault } from '../helpers/config-cure-faults.js';
import { openTrial, storedBytes } from '../helpers/config-cure-run.js';
import { hireBase } from '../helpers/company-rule-fixture.js';

type Row = Record<string, unknown>;
const STAR = 'the star on a box of a record type that the change itself makes';

/** Every fix for every fault of a change that is open, as it is asked. Also those
 * that change stages, which CURE-1 offers nobody. */
function fixesOf(one: OpenFault): readonly FixAsked[] {
  const trial = openTrial(one);
  const asked = askedOf(trial);
  return asked.report.findings
    .filter(isFault)
    .flatMap((fault) => cureOf(trial, fault, { stages: true }, asked).cures)
    .map((cure) => {
      const without = storedBytes(asked.made.design as Row);
      // One that is no change beside the open one is asked whatever it makes.
      const made = applyChange(
        { design: trial.live, chain: trial.chain ?? [] },
        cure.change,
        trial.origins,
      );
      return {
        live: storedBytes(trial.live as Row),
        sent: trial.pending[0]!,
        without,
        with: 'design' in made ? storedBytes(made.design as Row) : without,
        cure: {
          id: cure.says,
          says: cure.says,
          goes: cure.goes,
          change: asSentAgain(cure.change),
          changes: cure.changes,
        },
      };
    });
}
/** Customize takes this one from nobody, so there is no change to fix. */
const REFUSED = 'two types that each have to be there first';
const all = OPEN_FAULTS.filter(({ name }) => name !== REFUSED).map((one) => ({
  one,
  fixes: fixesOf(one),
}));
const star = all[0]!.fixes.find((fix) => goesInAlone(fix))!;
const copy = <T>(value: T): T => structuredClone(value);
const design = (stored: Uint8Array): Row =>
  JSON.parse(Buffer.from(stored).toString('utf8')) as Row;
const rows = (of: Row, name: string) => of[name] as Row[];
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const stagesOf = (stored: Uint8Array) => {
  const of = authoredOfStored(stored);
  return [of.stateMachines, of.operations];
};
/** A kind that says it touches nothing and takes whatever it is given. */
const ANYTHING: FixKind = {
  ...FIX_KINDS[0]!,
  kind: 'anything',
  is: () => true,
  differs: () => true,
};

test('the switch is off', () => {
  assert.equal(SMALL_FIXES_GO_IN, false);
});

test('of all fixes for changes that are open one goes in, and the rest is asked', () => {
  const said = all.flatMap(({ one, fixes }) =>
    fixes.map(
      (fix) =>
        `${goesInAlone(fix) ? 'in' : 'asked'}: ${one.name}: ${fix.cure.says}`,
    ),
  );
  assert.ok(said.length >= 10, `only ${String(said.length)} fixes`);
  const ofStages = all
    .flatMap(({ fixes }) => fixes)
    .filter((fix) => !same(stagesOf(fix.without), stagesOf(fix.with)));
  assert.ok(ofStages.length, 'no fix here changes a stage');
  for (const fix of ofStages) {
    assert.equal(goesInAlone(fix), null, fix.cure.says);
    assert.equal(goesInAlone(fix, [ANYTHING]), null, fix.cure.says);
  }
  assert.deepEqual(
    said.filter((line) => line.startsWith('in: ')),
    [
      'in: a step over a link that may stay empty, in one set: “Boat” has to be filled in when somebody makes a Trip.',
    ],
    said.join('\n'),
  );
  const in_ = goesInAlone(star)!;
  assert.equal(in_.kind, STAR);
  // Whoever asks looks up whether that type ever had records.
  assert.deepEqual(
    in_.asNew.map((id) => id.split('.').at(-1)),
    ['custom_trip'],
  );
});

test('each line of the list says of everything that it does not touch it', () => {
  assert.deepEqual(
    FIX_KINDS.map(({ kind }) => kind),
    [STAR],
  );
  for (const one of FIX_KINDS)
    for (const what of [
      'money',
      'stock',
      'right',
      'company',
      'stored',
    ] as const) {
      assert.equal(one[what], false);
      // One that leaves it out counts as one that touches it.
      const silent = Object.fromEntries(
        Object.entries(one).filter(([key]) => key !== what),
      ) as unknown as FixKind;
      assert.equal(goesInAlone(star, [silent]), null, what);
    }
  assert.equal(goesInAlone(star, []), null, 'a kind that is not on the list');
});

test('what a fix says of itself has it asked', () => {
  for (const what of [
    'drops',
    'reaches',
    'opens',
    'money',
    'returns',
  ] as const) {
    const fix = copy(star);
    (fix.cure.changes as unknown as Record<string, string[]>)[what] = [
      'something',
    ];
    assert.equal(goesInAlone(fix), null, what);
  }
  for (const goes of ['first', 'instead'] as const)
    assert.equal(
      goesInAlone({
        ...star,
        cure: { ...star.cure, goes: goes as FoundCure['goes'] },
      }),
      null,
      goes,
    );
});

test('what a fix closes is asked, unless nobody works with it yet', () => {
  assert.ok(star.cure.changes.closes.length, 'a star closes an empty box');
  const [kind] = FIX_KINDS;
  assert.equal(
    goesInAlone(star, [
      Object.fromEntries(
        Object.entries(kind!).filter(([key]) => key !== 'closes'),
      ) as unknown as FixKind,
    ]),
    null,
  );
});

test('a record type that is live is not new, whatever the change says', () => {
  // The Trip went live in the meantime, as it was sent.
  assert.equal(goesInAlone({ ...star, live: star.without }), null);
});

/** The design with the fix, and something beside it. */
const beside = (
  change: (of: Row) => void,
  kinds?: readonly FixKind[],
): ReturnType<typeof goesInAlone> => {
  const made = copy(authoredOfStored(star.with)) as Row;
  change(made);
  return goesInAlone({ ...star, with: storedBytes(made) }, kinds);
};

test('no kind goes into the stages of a record, whatever it says of itself', () => {
  const last = (of: Row, name: string) => rows(of, name).at(-1)!;
  assert.equal(
    beside((of) => (last(of, 'entities').label = 'Journey'), [ANYTHING])?.kind,
    'anything',
  );
  assert.equal(
    beside(
      (of) => ((last(of, 'stateMachines').states as Row[])[0]!.label = 'Begun'),
      [ANYTHING],
    ),
    null,
    'a stage',
  );
  assert.equal(
    beside((of) => (last(of, 'operations').label = 'Go'), [ANYTHING]),
    null,
    'an action',
  );
});

test('any other difference between the two designs has it asked', () => {
  assert.equal(beside(() => undefined)?.kind, STAR, 'without one it goes in');
  const last = (of: Row, name: string) => rows(of, name).at(-1)!;
  const others: Record<string, (of: Row) => unknown> = {
    'a label': (of: Row) => (last(of, 'entities').label = 'Journey'),
    'a stage': (of: Row) =>
      ((last(of, 'stateMachines').states as Row[])[0]!.label = 'Begun'),
    'an action': (of: Row) => (last(of, 'operations').label = 'Go'),
    'a role that went': (of: Row) => rows(of, 'staffRoles').pop(),
    'a role that came': (of: Row) =>
      rows(of, 'staffRoles').push({
        ...copy(last(of, 'staffRoles')),
        roleKey: 'another',
      }),
    'a right': (of: Row) =>
      (last(of, 'staffRoles').applicationPermissions as string[]).pop(),
    'a star on a box that is live': (of: Row) =>
      (rows(of, 'fields').find(
        ({ presence, entity }) =>
          presence === 'optional' &&
          !JSON.stringify(entity).includes('custom_'),
      )!.presence = 'required'),
  };
  for (const [what, change] of Object.entries(others))
    assert.equal(beside(change), null, what);
});

test('a change that says more than the star has it asked', () => {
  const set = (change: (patches: Row[]) => void) => {
    // Copied alone: what was sent stays as it was.
    const fix = { ...star, cure: copy(star.cure) } as unknown as {
      cure: { change: { patches: Row[] } };
    };
    change(fix.cure.change.patches);
    return goesInAlone(fix as unknown as FixAsked);
  };
  const link = (patches: Row[]) =>
    patches.find(({ kind }) => kind === 'addLink')!;
  assert.equal(link(star.cure.change.patches as Row[]).required, true);
  assert.equal(set(() => undefined)?.kind, STAR);
  const others: Record<string, (all: Row[]) => unknown> = {
    'another name': (all: Row[]) => (link(all).label = 'Ship'),
    'another name beside it': (all: Row[]) => (all[0]!.label = 'Ship'),
    'one change less': (all: Row[]) => all.pop(),
    'one change more': (all: Row[]) => all.push(copy(all[0]!)),
    'no star at all': (all: Row[]) => (link(all).required = undefined),
    'a star that it takes': (all: Row[]) => (link(all).required = false),
    'another order': (all: Row[]) => all.reverse(),
  };
  for (const [what, change] of Object.entries(others))
    assert.equal(set(change), null, what);
});

// --------------------------------------------------------- where it is written in
const SENT = '11111111-1111-4111-8111-111111111111';
const FIXED = '22222222-2222-4222-8222-222222222222';
const told = (stored: Uint8Array) =>
  toldChange(checkedSetUp(hireBase()), checkedSetUp(design(stored)));
/** A server where the change as it was sent has one fault, and with the fix none. */
const server = (more: Row = {}) => {
  const drafts: Change[] = [];
  return {
    drafts,
    service: {
      smallFixes: true,
      setupFindings: (patchId: string) =>
        Promise.resolve(told(patchId === SENT ? star.without : star.with)),
      smallFix: (patchId: string) =>
        Promise.resolve(patchId === SENT ? star.cure : null),
      targets: () => Promise.resolve(customizationTargets(hireBase() as never)),
      draft: (change: Change) => {
        drafts.push(change);
        return Promise.resolve({
          status: 'drafted',
          patchId: drafts.length === 1 && more.first !== FIXED ? SENT : FIXED,
          renderedDiff: 'Trips.',
        });
      },
      ...more,
    },
  };
};
const saved: { readonly status: string; readonly patchId: string } = {
  status: 'drafted',
  patchId: SENT,
};
const put = (of: ReturnType<typeof server>, waitMs?: number) =>
  withSmallFixes(
    of.service as never,
    saved,
    (change) => {
      of.drafts.push(change);
      return Promise.resolve({ status: 'drafted', patchId: FIXED });
    },
    undefined,
    waitMs,
  );

test('the fix goes into the change, as another draft, and the first one stays', async () => {
  const on = server();
  const { outcome, went } = await put(on);
  assert.equal(outcome.patchId, FIXED);
  assert.deepEqual(
    went.map(({ says }) => says),
    [star.cure.says],
  );
  assert.deepEqual(on.drafts, [star.cure.change]);
});

test('with the switch off nothing is asked and nothing is written', async () => {
  const off = server({
    smallFixes: false,
    setupFindings: () => assert.fail('it was checked'),
    smallFix: () => assert.fail('a fix was looked for'),
  });
  assert.deepEqual(await put(off), { outcome: saved, went: [] });
  assert.deepEqual(off.drafts, []);
});

test('whatever breaks on the way, the change stands as it was saved', async () => {
  const quiet = console.error;
  console.error = () => undefined;
  try {
    for (const more of [
      { smallFix: () => Promise.reject(new Error('Trip')) },
      { smallFix: () => Promise.resolve(null) },
      { setupFindings: () => Promise.resolve({ state: 'notInTime' }) },
      { setupFindings: () => Promise.resolve(null) },
    ])
      assert.deepEqual(await put(server(more), 50), {
        outcome: saved,
        went: [],
      });
    const refused = await withSmallFixes(server().service as never, saved, () =>
      Promise.resolve({ status: 'refused' }),
    );
    assert.deepEqual(refused, { outcome: saved, went: [] });
  } finally {
    console.error = quiet;
  }
});

test('a check that is late is waited for, and all of it has one end', async () => {
  let looks = 0;
  const late = server({
    setupFindings: (patchId: string) =>
      Promise.resolve(
        looks++ < 3
          ? { state: 'notInTime' }
          : told(patchId === SENT ? star.without : star.with),
      ),
  });
  assert.equal((await put(late)).went.length, 1);
  // Each fix is given what is left of the one time, and not a time of its own.
  const given: number[] = [];
  const faulty = told(star.without);
  const slow = server({
    setupFindings: () => Promise.resolve(faulty),
    smallFix: async (...all: unknown[]) => {
      given.push(all[3] as number);
      await new Promise((resolve) => setTimeout(resolve, 60));
      return star.cure;
    },
  });
  assert.equal((await put(slow, 100)).went.length, 2);
  assert.ok(given[0]! <= 100 && given[1]! <= 45, String(given));
});

test('a fault that stays for ever is given three fixes and no more', async () => {
  const on = server({
    setupFindings: () => Promise.resolve(told(star.without)),
    smallFix: () => Promise.resolve(star.cure),
  });
  assert.equal((await put(on)).went.length, 3);
});

test('the page says in one line what went in, and opens the change without it', async () => {
  const page = async (of: ReturnType<typeof server>, form: Row) =>
    (
      await renderCustomizeScreen(
        of.service as never,
        '/?customize',
        form as never,
        '',
      )
    ).html;
  const form = { action: 'draft', kind: 'addRecordType', label: 'Trip' };
  const html = await page(server(), form);
  assert.match(html, /data-small-fixes="1"/u);
  assert.match(
    html,
    /A small fix went in with your change, without being asked: “Boat” has to be filled in when somebody makes a Trip\. Nothing is live yet\./u,
  );
  assert.match(html, /Open your change without it/u);
  assert.match(html, new RegExp(`data-patch-id="${FIXED}"`, 'u'));
  assert.match(html, new RegExp(`name="patchId" value="${SENT}"`, 'u'));
  // Off: the change as it was sent, and no word of a fix.
  const off = await page(server({ smallFixes: false }), form);
  assert.doesNotMatch(off, /small fix|data-small-fixes/u);
  assert.match(off, new RegExp(`data-patch-id="${SENT}"`, 'u'));
});
