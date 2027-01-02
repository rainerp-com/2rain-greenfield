/**
 * STOP-1: what a proven fault stops and what it does not, without a database: the
 * designs of the earlier packets with the switch on and off, what stood before, an
 * answer nobody has, and the order in which a transaction asks. Made-up types only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { SETUP_CHECK_TOLD } from '../../apps/api/src/staff-setup-check.js';
import { describeRefusal } from '../../apps/api/src/staff-decisions.js';
import {
  renderCustomizeScreen,
  setupFindingsPanel,
} from '../../apps/web/src/customize-screen.js';
import {
  checkedSetUp,
  SETUP_WORDS,
  setupSentences,
  setupStopWords,
  toldChange,
  toldDesign,
  toldTo,
  type ToldSetUp,
} from '../../packages/canonical-model/src/config-told.js';
import {
  CustomizationServiceRefusal,
  staffReviewRequestSentence,
} from '../../packages/postgres-provider/src/customization-service.js';
import { customizationTargets } from '../../packages/customization/src/targets.js';
import type { SetUpChecker } from '../../packages/postgres-provider/src/setup-check.js';
import {
  askingSetUp,
  nobodyKnewAtTheStorage,
  SETUP_FAULT_STOPS,
  setUpStop,
  setUpStopNow,
  SetUpFaultRefusal,
  SetUpNotAskedYet,
  type SetUpStop,
  type StoredDesign,
} from '../../packages/postgres-provider/src/setup-stop.js';
import { hireBase } from '../helpers/company-rule-fixture.js';
import { FAULTS } from '../helpers/config-faults.js';
import {
  designOf,
  entity,
  link,
  MADE_UP,
  operation,
  relation,
  stages,
  type,
} from '../helpers/config-made-up.js';
import { FOURTH } from '../helpers/config-reader-four.js';
import { WRONG } from '../helpers/config-wrong.js';

const stored = (design: unknown): StoredDesign => ({
  digest: JSON.stringify(design),
  design: new Uint8Array(Buffer.from(JSON.stringify(design))),
});
/** The one check, here and not in a thread. */
const here: SetUpChecker = async (_digest, design) => ({
  is: 'checked',
  design: checkedSetUp(
    JSON.parse(Buffer.from(await design()).toString('utf8')),
  ),
});
const stop = setUpStop(here);
const empty = stored(hireBase());

const SCOPE = { tenantId: 'a company', environmentId: 'its place' };
/** Releases as they are stored, by their own IDs. */
const shelf = (
  all: Readonly<Record<string, StoredDesign & { readonly ours?: true }>>,
) => {
  const asked: unknown[][] = [];
  return {
    asked,
    client: {
      query: (_sql: string, values: unknown[]) => {
        asked.push(values);
        return Promise.resolve({
          rows: (values[2] as string[]).flatMap((id) =>
            all[id]
              ? [
                  {
                    release_id: id,
                    digest: all[id].digest,
                    design: all[id].design,
                    theirs: !all[id].ours,
                  },
                ]
              : [],
          ),
        });
      },
    } as never,
  };
};

// ---------------------------------------------------------------- the switches
test('the switch is off, and it is never on where nobody reads what was found', () => {
  assert.equal(SETUP_FAULT_STOPS, false);
  assert.equal(setUpStopNow(), null);
  assert.ok(!SETUP_FAULT_STOPS || SETUP_CHECK_TOLD);
});

// ------------------------------------------------- the designs of the packets
/** The list of the first reader, by what somebody meets who works there. `stops`: what
 * does not fit is proven from the design alone. `goes`: it is right, it is only good
 * to know, nobody can tell, or it hangs on who works there. `refused`: Customize
 * takes it from nobody, so there is nothing to stop. */
const READER: Readonly<Record<string, 'stops' | 'goes' | 'refused'>> = {
  'photo-after-three': 'refused',
  'photo-no-box-says-so': 'goes',
  // Who may add one hangs on the people.
  'photo-nobody-may-add': 'goes',
  'reason-hidden-from-who-gives-it': 'refused',
  'when-then-no-star': 'stops',
  'must-on-the-linked-record': 'goes',
  'no-other-in-a-locked-stage': 'stops',
  'links-that-never-agree-again': 'goes',
  'demanded-and-refused': 'goes',
  'approver-is-the-only-asker': 'goes',
  'button-into-a-check': 'stops',
  'approver-left': 'goes',
  'approver-in-other-company': 'goes',
  'always-no-beside-approval': 'goes',
  'answer-that-sticks': 'stops',
  'number-that-sticks': 'stops',
  'step-behind-a-check': 'stops',
  'step-needs-a-yes': 'stops',
  'approval-on-a-shared-record': 'stops',
  'link-to-what-it-cannot-open': 'goes',
  'button-onto-what-it-cannot-make': 'goes',
  'acts-on-what-it-cannot-open': 'goes',
  'workflow-too-early': 'stops',
  'workflow-needs-a-yes': 'stops',
  'workflow-makes-without-a-must': 'goes',
  'longer-than-the-box': 'stops',
  'a-part-nobody-stated': 'goes',
  'two-lines-of-approvers': 'stops',
  'archived-target': 'goes',
};
/** With the switch on, and with it off: then it goes as it ever did, unread. */
const both = async (design: unknown) => {
  const faults = await stop.brought(empty, stored(design));
  assert.ok(faults, 'the check answered');
  const { client, asked } = shelf({ live: empty, next: stored(design) });
  await askingSetUp(
    null,
    async (ask) => await ask?.(client, SCOPE, 'live', 'next'),
  );
  assert.deepEqual(asked, []);
  return { on: faults.length > 0, faults };
};

test('each design of the first reader has its answer in the table', () => {
  assert.deepEqual(
    WRONG.map(({ key }) => key).sort(),
    Object.keys(READER).sort(),
  );
});
for (const { key, design } of WRONG)
  test(`the reader: ${key} ${READER[key]!}`, async () => {
    if (READER[key] === 'refused') {
      assert.throws(design);
      return;
    }
    const { on, faults } = await both(design());
    assert.equal(on, READER[key] === 'stops', JSON.stringify(faults));
  });

/** Faults that hang on who works there, or that are no proven ones. */
const NOT_STOPPED: ReadonlySet<string> = new Set([
  'two records wait for each other',
  'a company of one person, and an approval by another',
  'a button needs what its form does not ask for',
  'own code reads a field that may stay empty',
  'an action taken from everybody who had it',
  'two workflows start each other',
]);
for (const { name, design } of FAULTS)
  test(`a fault on purpose: ${name}`, async () => {
    const { on, faults } = await both(design());
    assert.equal(on, !NOT_STOPPED.has(name), JSON.stringify(faults));
    for (const { says, cure } of faults) {
      const said = setupStopWords.refused(faults);
      if (says !== faults[0]!.says) continue;
      assert.ok(said.includes(says) && said.includes(cure), said);
    }
  });
for (const { name, patches } of MADE_UP)
  test(`what works goes live: ${name}`, async () => {
    assert.deepEqual((await both(designOf(patches()))).faults, []);
  });

/** The fourth reader's, each beside its twin. U11: the right one is a fault too, by
 * the ruling on a line that may be missing and that nobody is told of. */
const FOURTH_STOPS: ReadonlySet<string> = new Set([
  ...['U02 wrong', 'U04 wrong', 'U05 wrong', 'U09 wrong'],
  ...['U11 wrong', 'U11 right', 'V02 wrong', 'V05 wrong'],
]);
for (const one of FOURTH)
  for (const twin of ['wrong', 'right'] as const)
    test(`the fourth reader: ${one.key}, the ${twin} one`, async () => {
      const [design] = one[twin]!() as readonly [unknown];
      const { on, faults } = await both(design);
      assert.equal(
        on,
        FOURTH_STOPS.has(`${one.key.slice(0, 3)} ${twin}`),
        JSON.stringify(faults),
      );
    });

test('what we ship has no fault of its own, so no company is stopped by ours', () => {
  const ours = toldDesign(checkedSetUp(hireBase()));
  assert.ok(ours.state === 'checked');
  assert.deepEqual(ours.stood, []);
});

// ---------------------------------------------------- what stood, and what came
const LAMPS = [
  type('Lamp', [{ label: 'Oil', type: 'number' }]),
  stages('lamp', ['Dark', 'Lit', 'Light']),
  type('Wick', [{ label: 'Length', type: 'number' }]),
  link('wick', 'Lamp', 'lamp'),
  stages('wick', ['Whole', 'Trimmed', 'Trim'], ['Whole', 'Spent', 'Snuff']),
];
const lights = (action: string) => ({
  kind: 'addLinkedStep',
  entity: entity('wick'),
  action,
  link: relation('wick_lamp'),
  operation: operation('lamp_action_light'),
});
const calm = stored(designOf(LAMPS));
const faulty = stored(designOf([...LAMPS, lights('Trim')]));

test('a fault that was live before stops no other change, and a second one stops', async () => {
  assert.equal((await stop.brought(calm, faulty))?.length, 1);
  // Something else on top of it, on the very type and beside it.
  for (const more of [
    type('Snuffer'),
    {
      kind: 'addField',
      entity: entity('wick'),
      field: { label: 'Colour', type: 'text' },
    },
  ])
    assert.deepEqual(
      await stop.brought(
        faulty,
        stored(designOf([...LAMPS, lights('Trim'), more])),
      ),
      [],
    );
  // The same mistake at another action is a fault of this change.
  const twice = stored(designOf([...LAMPS, lights('Trim'), lights('Snuff')]));
  const second = await stop.brought(faulty, twice);
  assert.equal(second?.length, 1, JSON.stringify(second));
  assert.match(second[0]!.says, /“Snuff”/u);
  // Whoever takes the first one off goes on.
  assert.deepEqual(await stop.brought(faulty, calm), []);
  assert.deepEqual(await stop.brought(faulty, faulty), []);
});

test('what nobody knows stops nothing, and no turn is no answer', async () => {
  const good = { is: 'checked', design: checkedSetUp(hireBase()) } as const;
  const bad = {
    is: 'checked',
    design: checkedSetUp(designOf([...LAMPS, lights('Trim')])),
  } as const;
  type Said = Awaited<ReturnType<SetUpChecker>>;
  const answering = (...all: readonly Said[]) => {
    const left = [...all];
    let asked = 0;
    const check: SetUpChecker = (digest) => {
      asked += 1;
      return Promise.resolve(
        digest === 'before' ? good : (left.shift() ?? all.at(-1)!),
      );
    };
    return { stop: setUpStop(check), asked: () => asked };
  };
  const [before, after] = ['before', 'after'].map((digest) => ({
    digest,
    design: new Uint8Array(),
  })) as [StoredDesign, StoredDesign];
  const ask = (of: SetUpStop, waitMs?: number) =>
    of.brought(before, after, waitMs);
  assert.equal(await ask(answering({ is: 'tooLong' }).stop), null);
  assert.equal(await ask(answering({ is: 'broke' }).stop), null);
  // A break by chance is asked once more, and a turn is waited for.
  const again = answering({ is: 'broke' }, { is: 'busy' }, bad);
  assert.equal((await ask(again.stop))?.length, 1);
  assert.equal(again.asked(), 4);
  await assert.rejects(ask(answering({ is: 'busy' }).stop, 700), (error) => {
    assert.ok(error instanceof SetUpNotAskedYet);
    return true;
  });
  await assert.rejects(ask(answering({ is: 'notInTime' }).stop), {
    code: 'CUSTOMIZE_SETUP_CHECK_BUSY',
  });
});

// ------------------------------------------- on the transaction that decides
test('the check is made outside the transaction, which then runs again from its start', async () => {
  const { client, asked } = shelf({ live: calm, next: faulty });
  const order: string[] = [];
  const counting: SetUpStop = {
    brought: (before, after) => {
      order.push('checked');
      return stop.brought(before, after);
    },
  };
  await assert.rejects(
    askingSetUp(counting, async (ask) => {
      order.push('begin');
      try {
        await ask?.(client, SCOPE, 'live', 'next');
        order.push('switched');
      } finally {
        order.push('end');
      }
    }),
    (error) => {
      assert.ok(error instanceof SetUpFaultRefusal);
      assert.match(
        error.faults[0]!.says,
        /“Trim”: “Lamp” has to be filled in/u,
      );
      // It is kept, and read by people who may not see all of it.
      assert.doesNotMatch(error.message, /Lamp|Wick|Trim/u);
      assert.match(error.message, /Nothing was switched on/u);
      assert.match(error.message, /“Does it fit together\?”/u);
      return true;
    },
  );
  assert.deepEqual(order, ['begin', 'end', 'checked', 'begin', 'end']);
  assert.equal(asked.length, 2, 'the designs are read on each transaction');
});

test('another design is live by the second time: it is asked of that one', async () => {
  // Both changes are right alone: one lets Trim light the lamp, the other one lets
  // the lamp stay away. The second transaction meets the other one live.
  const must = [...LAMPS];
  must[3] = link('wick', 'Lamp', 'lamp', true);
  const strict = stored(designOf([...must, lights('Trim')]));
  const strictBefore = stored(designOf(must));
  const { client } = shelf({ first: strictBefore, second: calm, next: faulty });
  assert.deepEqual(await stop.brought(strictBefore, strict), []);
  const lives = ['first', 'second', 'second'];
  const pairs: string[] = [];
  const seen: SetUpStop = {
    brought: (before, after) => {
      pairs.push(before === undefined ? '' : before.digest);
      // What was true of the first pair is not taken for the second.
      return before.digest === strictBefore.digest
        ? Promise.resolve([])
        : stop.brought(before, after);
    },
  };
  await assert.rejects(
    askingSetUp(
      seen,
      async (ask) => await ask?.(client, SCOPE, lives.shift()!, 'next'),
    ),
    SetUpFaultRefusal,
  );
  assert.deepEqual(pairs, [strictBefore.digest, calm.digest]);
});

test('what nobody could check before the storage was altered passes the switch, and nothing else does', async () => {
  const other = stored(designOf([...LAMPS, lights('Snuff')]));
  const { client } = shelf({ live: calm, next: faulty, other });
  const switched = (
    target: string,
    scope = SCOPE,
    attemptId = 'the approved attempt',
  ) =>
    askingSetUp(
      stop,
      async (ask) => await ask?.(client, scope, 'live', target),
      attemptId,
    );
  await assert.rejects(switched('next'), SetUpFaultRefusal);
  nobodyKnewAtTheStorage(SCOPE, 'the approved attempt', calm, faulty);
  await switched('next');
  await assert.rejects(switched('other'), SetUpFaultRefusal);
  await assert.rejects(
    switched('next', SCOPE, 'another approved attempt'),
    SetUpFaultRefusal,
    'another activation attempt was let through',
  );
  await assert.rejects(
    switched('next', { ...SCOPE, tenantId: 'another company' }),
    SetUpFaultRefusal,
    'another tenant was let through',
  );
  await assert.rejects(
    switched('next', { ...SCOPE, environmentId: 'another place' }),
    SetUpFaultRefusal,
    'another environment was let through',
  );
  await assert.rejects(
    askingSetUp(
      stop,
      async (ask) => await ask?.(client, SCOPE, 'live', 'next'),
    ),
    SetUpFaultRefusal,
    'a staff approval was let through',
  );
});

test('with the switch off nothing is read; what we ship is never asked', async () => {
  const off = shelf({});
  let runs = 0;
  assert.equal(
    await askingSetUp(null, async (ask) => {
      runs += 1;
      await ask?.(off.client, SCOPE, 'live', 'next');
      return 'live';
    }),
    'live',
  );
  assert.deepEqual([runs, off.asked], [1, []]);
  const never: SetUpStop = {
    brought: () => assert.fail('it was checked'),
  };
  const ours = shelf({ live: calm, next: { ...faulty, ours: true } });
  await askingSetUp(
    never,
    async (ask) => await ask?.(ours.client, SCOPE, 'live', 'next'),
  );
  // A design that is not there is an error, and no way through.
  await assert.rejects(
    askingSetUp(
      stop,
      async (ask) => await ask?.(off.client, SCOPE, 'live', 'next'),
    ),
    /not there/u,
  );
});

// ------------------------------------------------------------------ the words
const brought = toldChange(
  checkedSetUp(designOf(LAMPS)),
  checkedSetUp(designOf([...LAMPS, lights('Trim')])),
);
const stops: ToldSetUp = { ...brought, stops: { hidden: 0 } };
const nowhere = () => undefined;

test('with the switch on the panel says what is in the way, and without it that nothing is', () => {
  assert.match(
    setupFindingsPanel(brought, nowhere),
    /This is a warning, and it stops nothing\./u,
  );
  const on = setupFindingsPanel(stops, nowhere);
  assert.match(on, /data-setup-stops="1"/u);
  assert.match(on, /has to be put right before it can be approved/u);
  assert.doesNotMatch(on, /a warning/u);
  const live = setupFindingsPanel(
    {
      ...toldDesign(checkedSetUp(designOf([...LAMPS, lights('Trim')]))),
      stops: { hidden: 0 },
    },
    nowhere,
    true,
  );
  assert.match(live, /data-setup-stops="0"/u);
  assert.match(live, /keeps no change from going live/u);
  for (const state of ['notInTime', 'notChecked'] as const) {
    assert.ok(
      setupFindingsPanel({ state }, nowhere).includes(SETUP_WORDS[state]),
    );
    assert.ok(
      setupFindingsPanel({ state, stops: { hidden: 0 } }, nowhere).includes(
        setupStopWords[state],
      ),
    );
  }
  assert.match(setupSentences(brought).join(' '), /stops nothing/u);
  assert.match(setupSentences(stops).join(' '), /before this can be approved/u);
});

test('of what somebody may not see it says that it is in the way, and no name', () => {
  const seen = toldTo(stops, () => true);
  assert.ok(seen.state === 'checked');
  assert.deepEqual([seen.brings, seen.stops], [[], { hidden: 1 }]);
  const html = setupFindingsPanel(seen, nowhere);
  assert.match(html, /data-setup-stops="1"/u);
  assert.match(html, /about something you may not see/u);
  assert.doesNotMatch(html, /Lamp|Wick|Trim/u);
  assert.doesNotMatch(setupSentences(seen).join(' '), /Lamp|Wick|Trim/u);
  // Without the switch nothing of it is there.
  assert.ok(!('stops' in toldTo(brought, () => true)));
});

test('linked hints keep both record identities so only readable advice is shown', () => {
  const design = [
    type('Boat'),
    stages('boat', ['Moored', 'At sea', 'Cast off']),
    type('Trip'),
    link('trip', 'Boat', 'boat', true),
    stages('trip', ['Planned', 'Out', 'Leave']),
    {
      kind: 'addLinkedStep',
      entity: entity('trip'),
      action: 'Leave',
      link: relation('trip_boat'),
      operation: operation('boat_action_cast_off'),
    },
    type('Lamp'),
    stages('lamp', ['Dark', 'Lit', 'Light']),
  ];
  const said = toldChange(
    checkedSetUp(designOf(design)),
    checkedSetUp(
      designOf([
        ...design,
        { kind: 'requireApproval', entity: entity('boat'), action: 'Cast off' },
        { kind: 'requireApproval', entity: entity('lamp'), action: 'Light' },
      ]),
    ),
  );
  const linked = ({ says }: { readonly says: string }) =>
    /“Leave” also does “Cast off”/u.test(says);
  const own =
    (name: string) =>
    ({ says }: { readonly says: string }) =>
      says.startsWith(`“${name}”:`);
  const hint = said.hints.find(linked);
  assert.ok(hint, 'the linked refusal hint is missing');
  assert.ok(hint.about.includes(entity('trip')), 'the caller type is missing');
  assert.ok(hint.about.includes(entity('boat')), 'the linked type is missing');
  assert.ok(said.hints.some(own('Cast off')));
  assert.ok(said.hints.some(own('Light')));
  for (const type of ['trip', 'boat']) {
    const visible = toldTo(said, (item) =>
      JSON.stringify(item).includes(entity(type)),
    );
    assert.ok(visible.state === 'checked');
    assert.ok(!visible.hints.some(linked), 'a linked hint was not hidden');
    assert.ok(visible.hints.some(own('Light')), 'readable advice was hidden');
    assert.equal(visible.hints.some(own('Cast off')), type === 'trip');
  }
});

test('the page offers no yes that would be refused, and a refusal shows the page', async () => {
  const drafted = {
    status: 'drafted',
    patchId: '11111111-1111-4111-8111-111111111111',
    renderedDiff: 'Trim lights the lamp.',
  };
  const offered = customizationTargets(hireBase() as never);
  const page = async (said: ToldSetUp, form: Record<string, string>) =>
    (
      await renderCustomizeScreen(
        {
          status: () => assert.fail('the overview'),
          targets: () => Promise.resolve(offered),
          draft: () => Promise.resolve(drafted),
          reviewChange: () => Promise.resolve(drafted),
          setupFindings: () => Promise.resolve(said),
          approve: () =>
            Promise.reject(
              new CustomizationServiceRefusal(
                'CUSTOMIZE_SETUP_FAULT',
                setupStopWords.refused(brought.brings),
              ),
            ),
        } as never,
        '/?customize',
        { patchId: drafted.patchId, ...form },
        '',
      )
    ).html;
  const review = { action: 'reviewChange' };
  const yes = /data-customize-action="approve"/u;
  assert.match(await page(brought, review), yes);
  assert.doesNotMatch(await page(stops, review), yes);
  assert.match(
    await page({ ...stops, brings: [] } as ToldSetUp, review),
    yes,
    'nothing is in the way',
  );
  const refused = await page(stops, { action: 'approve' });
  assert.match(refused, /data-customize-refusal="CUSTOMIZE_SETUP_FAULT"/u);
  assert.match(refused, /data-setup-findings="checked"/u);
  assert.match(refused, /“Trim”: “Lamp” has to be filled in/u);
});

test('in the real sign-in the worker waits for a turn, and says a fault in words', () => {
  const busy = describeRefusal(new SetUpNotAskedYet());
  assert.equal(busy.status, 'WAITING');
  assert.match(busy.owner, /the approval stays usable/u);
  const fault = describeRefusal(
    new CustomizationServiceRefusal(
      'CUSTOMIZE_SETUP_FAULT',
      new SetUpFaultRefusal(brought.brings).message,
    ),
  );
  assert.equal(fault.status, 'REFUSED');
  assert.match(fault.owner, /Open it in Customize/u);
  const line = staffReviewRequestSentence({
    status: 'REFUSED',
    refusalCode: 'INTERNAL',
    refusalDetail: 'CUSTOMIZE_SETUP_FAULT',
    reviewerAvailable: true,
  } as never);
  assert.match(line, /it brings something that does not fit/u);
  // Behind “because”, for a new version of ours.
  assert.match(
    `could not be put up, because ${setupStopWords.refusedVersion(1)}.`,
    /because with what you have now it would bring one thing that does not fit\. .*first\.$/su,
  );
});
