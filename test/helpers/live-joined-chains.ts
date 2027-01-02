/**
 * CHANGE-JOIN-1: twelve chains across the three slices of a change on a live
 * design, each on a made-up record type of its own. Each one ends, comes back,
 * ends again and is stepped back, with records from before and after and with a
 * request that waits for a yes; then our next version goes live behind it, and
 * is stepped back too. What nobody would hear of is looked at every time: a yes
 * counted for something else, a value that is gone, a must that lost its answer.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type pg from 'pg';

import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import { platformLabelVariant } from './customization-upgrade-suite.js';
import {
  act,
  entity,
  id,
  type Json,
  life,
  type,
} from './record-follows-fixture.js';
import { type Company, oneCompany, openedBy } from './taken-back-world.js';

type Values = Readonly<Record<string, string>>;

/** One made-up type on a live company, and what a person does with it. */
function typeOn(company: Company, admin: pg.Pool, name: string) {
  let a = company;
  const of = entity(name);
  const f = (local: string) => id('field', `${name}_${local}`);
  const named = (values: Values) =>
    Object.fromEntries(
      Object.entries(values).map(([key, value]) => [f(key), value]),
    );
  const as = <T>(
    actor: 'buyer' | 'manager',
    run: (
      view: Parameters<Parameters<typeof a.runtime.entry.run<T>>[1]>[0],
    ) => Promise<T>,
  ) =>
    a.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      run,
    );
  const words = (error: Error & { cause?: Error }) =>
    `${error.message} ${error.cause?.message ?? ''}`;
  const ship = async (change: Json, what: string): Promise<string> => {
    await a.ship(change, `${name}: ${what}`);
    return (await a.service.status()).activeChain.at(-1)!.patchId;
  };
  const arguments_ = (values: Values) =>
    Object.keys(values).length ? { arguments: named(values) } : {};
  return {
    /** The company, or the same one on our next version. */
    at: () => a,
    opened: (newer: Company) => {
      a = newer;
    },
    name,
    of,
    f,
    ship,
    /** An earlier change ends, or stands in another form. */
    ends: (patchId: string, what: string, more: Json = {}) =>
      ship({ kind: 'declareLiveChange', of: patchId, ...more }, what),
    tryAdd: (values: Values, relations: Values = {}) =>
      a.invoke(`custom_${name}_create`, {
        recordId: randomUUID(),
        legalEntityId: COMPANY,
        values: named(values),
        relations,
      }),
    add: (values: Values) => a.add({ ...values }, name),
    edit: (recordId: string, values: Values) =>
      a.edit(recordId, { ...values }, name),
    value: async (recordId: string, local: string) =>
      (await a.read(recordId, name)).values[f(local)] ?? null,
    /** An action, pressed by who may ask for a yes to it. */
    press: async (recordId: string, action: string, values: Values = {}) =>
      a.invoke(act(name, action).split('operation.')[1]!, {
        recordId,
        expectedRevision: (await a.read(recordId, name)).revision,
        ...arguments_(values),
      }),
    /** A yes is asked for: `asked`, or the words of the refusal. */
    ask: async (recordId: string, action: string, values: Values = {}) => {
      const { revision } = await a.read(recordId, name);
      return as('buyer', (view) =>
        a.runtime.recordApprovals.submit(
          view,
          act(name, action),
          { recordId, expectedRevision: revision, ...arguments_(values) },
          COMPANY,
        ),
      ).then(() => 'asked', words);
    },
    sayYes: (recordId: string) =>
      as('manager', async (view) => {
        const waiting = (await a.runtime.recordApprovals.worklist(view)).find(
          (one) => one.recordId === recordId,
        );
        assert.ok(waiting, `${name}: nothing waits`);
        assert.equal(
          await a.runtime.recordApprovals.decide(
            view,
            waiting.approvalId,
            'APPROVED',
            'Go ahead',
          ),
          'decided',
        );
      }),
    /** The requests for a yes on a record, oldest first. */
    requests: async (recordId: string) =>
      (
        await admin.query<{ status: string; open: boolean }>(
          `SELECT status, withdrawn_at IS NULL AS open
             FROM platform.record_move_approvals
            WHERE record_id = $1 ORDER BY requested_at`,
          [recordId],
        )
      ).rows.map((one) => `${one.status} ${one.open ? 'open' : 'back'}`),
    /** What whoever asked is told. */
    told: (recordId: string) =>
      as('buyer', (view) =>
        a.runtime.recordApprovals.takenBack!(view, {
          entityId: of,
          recordId,
          companyId: COMPANY,
        }),
      ),
    /** All of the live design that is about this type. */
    own: async (): Promise<string> => {
      const design = await a.design();
      return JSON.stringify(
        Object.entries(design)
          .filter(([, rows]) => Array.isArray(rows))
          .map(([table, rows]) => [
            table,
            (rows as Json[]).filter((row) =>
              new RegExp(`custom_${name}(?![a-z])`, 'u').test(
                JSON.stringify(row),
              ),
            ),
          ]),
        null,
        1,
      );
    },
  };
}
type Type = ReturnType<typeof typeOn>;

interface Ended {
  /** What people find with it, and without it. */
  readonly stands: () => Promise<void>;
  readonly gone: () => Promise<void>;
  /** Whether a request for a yes to “Close” is taken back where it ends. */
  readonly waits: 'back' | 'open';
  /** What is given when a yes is asked for, with it and without it. */
  readonly asks?: readonly [stands: Values, gone: Values];
  /** The two records that wait, where they cannot be made any more. */
  readonly pair?: readonly [string, string];
  /** What a new record has, with it and without it, beside its name. */
  readonly more?: Values;
}
/** What people find at the end, and how a yes is asked for then. */
interface Left {
  readonly gone: () => Promise<void>;
  readonly asks: Values;
}
const two = async (t: Type, more: Values = {}) =>
  [
    await t.add({ name: 'Waits', note: 'n', slip: 's', ...more }),
    await t.add({ name: 'Given', note: 'n', slip: 's', ...more }),
  ] as const;
/** Ended, brought back, ended again and stepped back; then ended for good. */
async function endedAgain(
  t: Type,
  of: string,
  { stands, gone, waits, asks = [{}, {}], more = {}, pair }: Ended,
): Promise<Left> {
  const [waiting, given] = pair ?? (await two(t, more));
  let open = false;
  const asked = async (values: Values) => {
    for (const recordId of [waiting, given])
      assert.equal(await t.ask(recordId, 'close', values), 'asked', t.name);
    await t.sayYes(given);
    open = true;
  };
  /** Nobody's yes is counted for something else, and whoever asked is told. */
  const after = async (what: string, now: Values) => {
    const last = async (recordId: string) =>
      (await t.requests(recordId)).at(-1);
    const [one, other] = [await last(waiting), await last(given)];
    assert.ok(open);
    assert.equal(one, `PENDING ${waits}`, `${t.name}: ${what}`);
    assert.equal(other, `APPROVED ${waits}`, `${t.name}: ${what}`);
    const told = await t.told(waiting);
    assert.equal(told.length, waits === 'back' ? 1 : 0, `${t.name}: ${what}`);
    if (waits === 'back') {
      assert.ok(told[0]!.changed, 'nothing is said of what changed');
      assert.match(
        await t.press(given, 'close', now),
        /APPROVAL/u,
        `${t.name}: a yes of before was used after: ${what}`,
      );
    }
  };
  const anew = waits === 'back';
  await stands();
  await asked(asks[0]);
  const withIt = await t.own();
  const ending = await t.ends(of, 'it ends');
  await after('it ended', asks[1]);
  await gone();
  const without = await t.own();
  assert.notEqual(without, withIt);
  if (anew) await asked(asks[1]);
  await t.ends(ending, 'it is back');
  await after('it is back', asks[0]);
  assert.equal(await t.own(), withIt, `${t.name}: it is back`);
  await stands();
  if (anew) await asked(asks[0]);
  await t.ends(of, 'it ends again');
  await after('it ended again', asks[1]);
  assert.equal(await t.own(), without, `${t.name}: it ended again`);
  await gone();
  if (anew) await asked(asks[1]);
  await t.at().takeBack();
  await after('a step back', asks[0]);
  assert.equal(await t.own(), withIt, `${t.name}: a step back`);
  await stands();
  await t.ends(of, 'it ends for good');
  assert.equal(await t.own(), without, `${t.name}: it ended for good`);
  return { gone, asks: asks[1] };
}

const saved = async (did: Promise<string>, what: string) =>
  assert.equal(await did, 'saved', what);
const refused = async (did: Promise<string>, by: RegExp, what: string) => {
  const said = await did;
  assert.notEqual(said, 'saved', what);
  assert.match(said, by, what);
};
/** A box that is a must is named by its ID at a create, in words elsewhere. */
const lacks = (label: string) =>
  new RegExp(
    `REQUIRED_FIELD_MISSING|“${label}” (?:must|has to) be|Fill in “${label}”`,
    'u',
  );

const asking = (t: Type, asks: string[], must: string[] = []): Json => ({
  kind: 'extendLifecycle',
  entity: t.of,
  states: [],
  transitions: [],
  asking: [
    {
      action: 'Close',
      asks: asks.map(t.f),
      ...(must.length && { mustFill: must.map(t.f) }),
    },
  ],
});
const box = (t: Type, label: string, more: Json = {}): Json => ({
  kind: 'addField',
  entity: t.of,
  field: { label, type: 'text', ...more },
});
/** The box that the type was made with, as a must: the set's second part. */
const noteAs = (more: Json): Json => ({
  label: 'Note',
  type: 'text',
  ...more,
});

/** Each gives what people find at the end, for after our next version. */
type Chain = (
  t: Type,
  base: string,
  typeAs: (note: Json) => Json,
) => Promise<Left>;

export const CHAINS: Readonly<Record<string, Chain>> = {
  // 1. An action asks one more thing and insists on it.
  plim: async (t) => {
    const of = await t.ship(asking(t, ['slip'], ['slip']), 'it asks for Slip');
    const bare = await t.add({ name: 'Bare' });
    return endedAgain(t, of, {
      waits: 'back',
      asks: [{ slip: 's' }, {}],
      stands: async () =>
        refused(t.ask(bare, 'close'), /“Slip”/u, 'a yes without Slip'),
      gone: async () => {
        const one = await t.add({ name: 'Plain' });
        assert.equal(await t.ask(one, 'close'), 'asked');
      },
    });
  },
  // 2. A must of new records, and an action that goes on asking for another box.
  quorn: async (t, base, typeAs) => {
    await t.ship(asking(t, ['slip'], ['slip']), 'it asks for Slip');
    const old = await t.add({ name: 'Old', slip: 's' });
    const of = await t.ends(base, 'Note becomes a must', {
      member: 0,
      instead: typeAs({ required: true }),
      old: 'newOnly',
    });
    return endedAgain(t, of, {
      waits: 'open',
      asks: [{ slip: 's' }, { slip: 's' }],
      stands: async () => {
        await refused(t.tryAdd({ name: 'New' }), lacks('Note'), 'a new one');
        await saved(t.edit(old, { name: 'Old still' }), 'an old one');
      },
      gone: async () => saved(t.tryAdd({ name: 'New' }), 'a new one'),
    });
  },
  // 3. A must that an old record is asked for when it is edited.
  druff: async (t, base, typeAs) => {
    const old = await t.add({ name: 'Old' });
    const of = await t.ends(base, 'Note becomes a must', {
      member: 0,
      instead: typeAs({ required: true }),
      old: 'whenEdited',
    });
    await t.ship(box(t, 'Later'), 'a later box');
    return endedAgain(t, of, {
      waits: 'open',
      stands: async () =>
        refused(t.edit(old, { name: 'x' }), lacks('Note'), 'an old one'),
      gone: async () => saved(t.edit(old, { name: 'y' }), 'an old one'),
    });
  },
  // 4. A link that is a must of new records, beside a must on a box.
  snell: async (t, base, typeAs) => {
    await t.ends(base, 'Note becomes a must', {
      member: 0,
      instead: typeAs({ required: true }),
      old: 'newOnly',
    });
    const pair = await two(t);
    const old = await t.add({ name: 'Old', note: 'n' });
    await t.ship(type('Crate', []), 'another type');
    const crate = await t.at().add({ name: 'One' }, 'crate');
    const of = await t.ship(
      {
        kind: 'addLink',
        entity: t.of,
        label: 'Next',
        target: entity('crate'),
        required: true,
        olderRecords: 'newOnly',
      },
      'a link that is a must',
    );
    const next = id('relation', `${t.name}_next`);
    return endedAgain(t, of, {
      waits: 'open',
      pair,
      stands: async () => {
        const made = { name: 'New', note: 'n' };
        await refused(
          t.tryAdd(made),
          /RELATION_MISSING|next/iu,
          'a new one without its link',
        );
        await saved(t.tryAdd(made, { [next]: crate }), 'a new one');
        await saved(t.edit(old, { name: 'Old still' }), 'an old one');
      },
      gone: async () => {
        await saved(t.tryAdd({ name: 'New', note: 'n' }), 'a new one');
        // The other must is as it was.
        await refused(t.tryAdd({ name: 'New' }), lacks('Note'), 'without Note');
      },
    });
  },
  // 5. A check on the action, of a box that it asks for.
  trosk: async (t) => {
    await t.ship(asking(t, ['slip']), 'it asks for Slip');
    const of = await t.ship(
      {
        kind: 'guardMove',
        entity: t.of,
        action: 'Close',
        requires: { kind: 'textGiven', field: t.f('slip') },
      },
      'a check',
    );
    const bare = await t.add({ name: 'Bare' });
    return endedAgain(t, of, {
      waits: 'back',
      asks: [{ slip: 's' }, { slip: 's' }],
      stands: async () =>
        refused(t.ask(bare, 'close'), /Slip/u, 'a yes without Slip'),
      gone: async () => {
        const one = await t.add({ name: 'Plain' });
        assert.equal(await t.ask(one, 'close'), 'asked');
      },
    });
  },
  // 6. An action ends with its own yes while somebody waits for that yes.
  fresk: async (t) => {
    const burn = { label: 'Burn', from: 'Open', to: 'Closed' };
    const set = await t.ship(
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'extendLifecycle',
            entity: t.of,
            states: [],
            transitions: [burn],
          },
          { kind: 'requireApproval', entity: t.of, action: 'Burn' },
        ],
      },
      'an action that needs a yes',
    );
    const [waiting, given] = await two(t);
    const withIt = await t.own();
    for (const one of [waiting, given])
      assert.equal(await t.ask(one, 'burn'), 'asked');
    await t.sayYes(given);
    const ended = async () => {
      assert.match((await t.requests(waiting)).at(-1)!, / back$/u);
      assert.match((await t.requests(given)).at(-1)!, / back$/u);
      const [told] = await t.told(waiting);
      assert.ok(told, 'whoever asked is told nothing');
      assert.equal(told.changed, undefined);
      assert.match(await t.press(given, 'burn'), /no operation|not/iu);
      assert.equal(await t.value(given, 'slip'), 's');
    };
    const ending = await t.ends(set, 'the action ends');
    await ended();
    const without = await t.own();
    await t.ends(ending, 'the action is back');
    assert.equal(await t.own(), withIt);
    await refused(t.press(given, 'burn'), /APPROVAL/u, 'the yes of before');
    assert.equal(await t.ask(given, 'burn'), 'asked');
    await t.sayYes(given);
    await t.ends(set, 'the action ends again');
    await ended();
    assert.equal(await t.own(), without);
    await t.at().takeBack();
    assert.equal(await t.own(), withIt);
    await refused(t.press(given, 'burn'), /APPROVAL/u, 'the yes of before');
    await t.ends(set, 'the action ends for good');
    return {
      asks: {},
      gone: async () => {
        const one = await t.add({ name: 'Plain' });
        assert.notEqual(await t.press(one, 'burn'), 'saved');
      },
    };
  },
  // 7. The word in another form: one more thing, and another one is the must.
  glorp: async (t) => {
    const first = await t.ship(
      asking(t, ['note'], ['note']),
      'it asks for Note',
    );
    const of = await t.ends(first, 'it asks for both', {
      instead: asking(t, ['note', 'slip'], ['slip']),
    });
    const [noted, slipped] = [
      await t.add({ name: 'Noted', note: 'n' }),
      await t.add({ name: 'Slipped', slip: 's' }),
    ];
    return endedAgain(t, of, {
      waits: 'back',
      asks: [{ slip: 's' }, { note: 'n' }],
      stands: async () =>
        refused(t.ask(noted, 'close'), /“Slip”/u, 'a yes without Slip'),
      gone: async () =>
        refused(t.ask(slipped, 'close'), /“Note”/u, 'a yes without Note'),
    });
  },
  // 8. Every record is said to have it: counted, filled in, and then it is so.
  wemble: async (t, base, typeAs) => {
    const old = await t.add({ name: 'Old' });
    const every = {
      member: 0,
      instead: typeAs({ required: true }),
      old: 'every',
    };
    const before = await t.own();
    const full = await t.at().draft({
      kind: 'declareLiveChange',
      of: base,
      ...every,
    });
    assert.match(full, /^[0-9a-f-]{36}$/u, full);
    await t.at().service.approve(full);
    await assert.rejects(
      t.at().service.activate(full),
      /1 record of “Wemble” has nothing in “Note”/u,
    );
    assert.equal(await t.own(), before);
    await saved(t.edit(old, { note: 'n' }), 'filled in');
    await t.at().publish(full, 'every one has it');
    const of = (await t.at().service.status()).activeChain.at(-1)!.patchId;
    await refused(t.tryAdd({ name: 'New' }), lacks('Note'), 'a new one');
    const withIt = await t.own();
    const ending = await t.ends(of, 'no must any more');
    assert.equal(await t.own(), before);
    await saved(t.tryAdd({ name: 'Since' }), 'one made since');
    // It is counted again, and the other answer is open.
    const back = await t.at().draft({ kind: 'declareLiveChange', of: ending });
    assert.match(back, /^[0-9a-f-]{36}$/u, back);
    await t.at().service.approve(back);
    await assert.rejects(
      t.at().service.activate(back),
      /1 record of “Wemble” has nothing in “Note”/u,
    );
    await t.ends(ending, 'a must of new ones', { old: 'newOnly' });
    await refused(t.tryAdd({ name: 'New' }), lacks('Note'), 'a new one');
    assert.notEqual(await t.own(), withIt);
    await t.at().takeBack();
    assert.equal(await t.own(), before);
    return {
      asks: {},
      gone: async () => saved(t.tryAdd({ name: 'New' }), 'a new one'),
    };
  },
  // 9. A box and the question that stands on it: one after the other, and back.
  crint: async (t) => {
    const weight = await t.ship(box(t, 'Weight'), 'a box');
    const asks = await t.ship(asking(t, ['weight'], ['weight']), 'it asks');
    const one = await t.add({ name: 'One', weight: 'heavy' });
    const withBoth = await t.own();
    assert.equal(await t.ask(one, 'close'), 'asked');
    const together = await t
      .at()
      .draft({ kind: 'declareLiveChange', of: weight });
    assert.match(together, /^[0-9a-f-]{36}$/u);
    assert.deepEqual((await t.at().recorded(together)).with, [
      { of: asks, member: 0 },
    ]);
    // The combined draft itself changes neither the record nor the waiting request.
    assert.deepEqual(await t.requests(one), ['PENDING open']);
    assert.equal(await t.value(one, 'weight'), 'heavy');
    const noQuestion = await t.ends(asks, 'the question ends');
    assert.deepEqual(await t.requests(one), ['PENDING back']);
    const noBox = await t.ends(weight, 'the box ends');
    const without = await t.own();
    assert.equal(await t.value(one, 'weight'), null);
    assert.notEqual(
      await t
        .at()
        .draft({ kind: 'declareLiveChange', of: noQuestion })
        .then((said) => (/^[0-9a-f-]{36}$/u.test(said) ? 'drafted' : said)),
      'drafted',
      'the question came back without its box',
    );
    await t.ends(noBox, 'the box is back');
    assert.equal(await t.value(one, 'weight'), 'heavy');
    await t.ends(noQuestion, 'the question is back');
    assert.equal(await t.own(), withBoth);
    const bare = await t.add({ name: 'Bare' });
    await refused(t.ask(bare, 'close'), /“Weight”/u, 'a yes without it');
    await t.ends(asks, 'the question ends again');
    await t.ends(weight, 'the box ends again');
    assert.equal(await t.own(), without);
    await t.at().takeBack();
    assert.equal(await t.value(one, 'weight'), 'heavy');
    await t.ends(weight, 'the box ends for good');
    return {
      asks: {},
      gone: async () => {
        assert.equal(await t.value(one, 'weight'), null);
        assert.notEqual(await t.edit(one, { weight: 'x' }), 'saved');
      },
    };
  },
  // 10. A rule ends on a box that is a must of older ones when they are edited.
  yarfle: async (t, base, typeAs) => {
    const old = await t.add({ name: 'Old' });
    await t.ends(base, 'Note becomes a must', {
      member: 0,
      instead: typeAs({ required: true }),
      old: 'whenEdited',
    });
    const target = (await t.at().service.targets()).validationTargets!.find(
      ({ entityId }) => entityId === t.of,
    )!;
    const of = await t.ship(
      literalValidationDraft(target, {
        fieldId: t.f('note'),
        check: 'maximumLength',
        limit: '3',
        message: 'Too long.',
      }) as unknown as Json,
      'a rule',
    );
    return endedAgain(t, of, {
      waits: 'open',
      stands: async () =>
        refused(t.edit(old, { note: 'much too' }), /Too long/u, 'a long one'),
      gone: async () => {
        const one = await t.add({ name: 'One', note: 'much too long' });
        await refused(t.edit(one, { note: '' }), lacks('Note'), 'emptied');
      },
    });
  },
  // 11. A set of two slices at once: a new must, and the action that wants it.
  bluvet: async (t) => {
    const pair = await two(t);
    const set = await t.ship(
      {
        kind: 'changeSet',
        patches: [
          box(t, 'Weight', { required: true, olderRecords: 'newOnly' }),
          asking(t, ['weight'], ['weight']),
        ],
      },
      'a must that the action wants too',
    );
    return endedAgain(t, set, {
      waits: 'back',
      pair,
      asks: [{ weight: 'w' }, {}],
      stands: async () => {
        await refused(t.tryAdd({ name: 'New' }), lacks('Weight'), 'a new one');
        await refused(t.ask(pair[0], 'close'), /“Weight”/u, 'a yes');
        await saved(t.edit(pair[1], { name: 'Given still' }), 'an old one');
      },
      gone: async () => saved(t.tryAdd({ name: 'New' }), 'a new one'),
    });
  },
  // 12. A stage with its way on, which asks for a box; records stand at it.
  nembo: async (t) => {
    const of = await t.ship(
      {
        kind: 'extendLifecycle',
        entity: t.of,
        states: [{ label: 'Paused' }],
        transitions: [
          { label: 'Pause', from: 'Open', to: 'Paused' },
          {
            label: 'Go on',
            from: 'Paused',
            to: 'Open',
            asks: [t.f('slip')],
            mustFill: [t.f('slip')],
          },
        ],
      },
      'a stage',
    );
    const paused = async () => {
      const one = await t.add({ name: 'Paused' });
      await saved(t.press(one, 'pause'), 'paused');
      return one;
    };
    const standing = [await paused(), await paused(), await paused()];
    return endedAgain(t, of, {
      waits: 'open',
      stands: async () => {
        await refused(t.press(await paused(), 'go_on'), /“Slip”/u, 'go on');
      },
      gone: async () => {
        const fresh = await t.add({ name: 'Fresh' });
        assert.notEqual(await t.press(fresh, 'pause'), 'saved');
        // The way on stays, and goes on asking.
        const one = standing.pop();
        if (!one) return;
        await refused(t.press(one, 'go_on'), /“Slip”/u, 'go on');
        await saved(t.press(one, 'go_on', { slip: 's' }), 'go on');
      },
    });
  },
};

/** Some of them on one company, and then our next version on top of all. */
export const runChains = (name: string, which: readonly string[]) =>
  oneCompany(name, async (a, admin) => {
    const left: { readonly t: Type; readonly end: Left; waits: string }[] = [];
    for (const local of which) {
      const t = typeOn(a, admin, local);
      const label = local.charAt(0).toUpperCase() + local.slice(1);
      const typeAs = (note: Json): Json => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          noteAs(note),
          { label: 'Slip', type: 'text' },
        ],
      });
      const base = await t.ship(
        {
          kind: 'changeSet',
          patches: [
            typeAs({}),
            life(
              local,
              [{ label: 'Open' }, { label: 'Closed' }],
              [
                { label: 'Close', from: 'Open', to: 'Closed' },
                { label: 'Reopen', from: 'Closed', to: 'Open' },
              ],
            ),
            { kind: 'requireApproval', entity: t.of, action: 'Close' },
          ],
        },
        'the record type',
      );
      const end = await CHAINS[local]!(t, base, typeAs);
      const waits = await t.add({ name: 'Last', note: 'n', slip: 's' });
      left.push({ t, end, waits });
      console.log(`# ${local}: ended, back, ended again and stepped back`);
    }
    // Asked last, for every later go-live of another chain is one for all.
    for (const { t, end, waits } of left)
      assert.equal(await t.ask(waits, 'close', end.asks), 'asked');
    const before = await Promise.all(left.map(({ t }) => t.own()));
    const as = async (what: string) => {
      for (const [at, { t, end, waits }] of left.entries()) {
        assert.equal(await t.own(), before[at], `${t.name}: ${what}`);
        assert.deepEqual(
          await t.requests(waits),
          ['PENDING open'],
          `${t.name}: ${what}`,
        );
        await end.gone();
      }
    };
    await as('as it ended');
    const newer = await openedBy(
      a,
      platformLabelVariant('Stock number').envelope,
    );
    try {
      const { upgrade } = newer;
      assert.ok(upgrade?.status === 'drafted', JSON.stringify(upgrade));
      await newer.publish(upgrade.upgradeId, 'the upgrade');
      for (const { t } of left) t.opened(newer);
      await as('on our next version');
      await newer.takeBack();
    } finally {
      await newer.close();
    }
    for (const { t } of left) t.opened(a);
    await as('stepped back from our next version');
  });
