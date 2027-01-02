/**
 * SAY-FLOW-CURE: what the first statements left out, pressed: lines that go into
 * a new record, who has to be able to read what a check looks at, and for each
 * fault that a statement tells a cure, set live by Customize, after which the
 * button goes. By hand, on made-up types.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { describe } from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import {
  brewer,
  chest,
  cleaner,
  FAULTS,
  finishOnly,
  framer,
  inWords,
  joiner,
  meansOff,
  movers,
  movesOf,
  nowhere,
  sealed,
  shed,
  shedRoles,
  UNDOES,
} from '../helpers/config-flow-cure.js';
import { eachLinked } from '../helpers/config-flow.js';
import {
  designOf,
  field,
  operation,
  relation,
  role,
} from '../helpers/config-made-up.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';

type Values = Record<string, string>;
const named = (values: Values, of: string, id: typeof field) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [id(`${of}_${key}`), value]),
  );
type Desk = ReturnType<typeof deskOf>;
function deskOf(
  world: Parameters<Parameters<typeof withConfigWorld>[3]>[0],
  design: Row,
  t: { diagnostic: (words: string) => void },
  no: string[],
) {
  const report = checkConfig(design, {
    companies: [{ name: 'north', setUp: [CALENDAR.id] }],
  });
  const driver = new ConfigDriver(world, design, report, true);
  const words = (who: string | null) =>
    who === null ? 'the owner' : `somebody with the role “${who}”`;
  const run = (who: string | null) => world.people.get(words(who))!;
  const revisionOf = async (type: string, id: string) =>
    (await world.world.read(`custom_${type}`, id)).revision;
  const desk = {
    ...{ world, driver },
    /** What was said, against what it had to be: it went, or these words. */
    met(what: string, said: string, is: RegExp | null) {
      t.diagnostic(`${what}: ${said.slice(0, 260)}`);
      if (is === null ? said !== 'succeeded' : !is.test(said))
        no.push(`${what}: ${said}`);
    },
    /** Whether the check names this person among those who can do this act. */
    named(what: string, act: string, who: string, is: boolean) {
      const one = report.can.find(
        ({ act: { actId } }) => actId === operation(act),
      );
      if ((one?.by.includes(words(who)) ?? false) !== is)
        no.push(`${what}: the check ${is ? 'forgets' : 'names'} ${who}`);
    },
    /** Of a new record, or of a line of one: its ID, and what was said. */
    async tries(
      type: string,
      values: Values,
      links: Values = {},
      who: string | null = null,
    ) {
      const recordId = randomUUID();
      const said = await driver.invoke(
        run(who),
        operation(`${type}_create`),
        {
          ...{ recordId, legalEntityId: COMPANY },
          values: named(
            { ...(links.parent ? {} : { name: 'A name' }), ...values },
            type,
            field,
          ),
          relations: named(links, type, relation),
        },
        false,
      );
      return { recordId, said };
    },
    async make(
      type: string,
      values: Values = {},
      links: Values = {},
    ): Promise<string> {
      const { recordId, said } = await desk.tries(type, values, links);
      assert.equal(said, 'succeeded', `${type} ${JSON.stringify(values)}`);
      return recordId;
    },
    makeBy: async (
      who: string,
      type: string,
      values: Values,
      links: Values = {},
    ) => (await desk.tries(type, values, links, who)).said,
    press: async (
      type: string,
      act: string,
      id: string,
      who: string | null = null,
    ) =>
      driver.invoke(
        run(who),
        operation(act),
        { recordId: id, expectedRevision: await revisionOf(type, id) },
        false,
      ),
    edit: async (who: string, type: string, id: string, values: Values) =>
      driver.invoke(
        run(who),
        operation(`${type}_update`),
        {
          ...{ recordId: id, expectedRevision: await revisionOf(type, id) },
          patch: named(values, type, field),
        },
        false,
      ),
    /** Read first, with whatever a person says, then a yes to that. */
    async reads(
      who: string | null,
      type: string,
      local: string,
      id: string,
      answers: Values,
      /** Its page asks for the answers before it reads. */
      chosen = false,
    ) {
      const act = operation(local);
      const revision = await revisionOf(type, id);
      const shown = await run(who)((view) =>
        world.runtime.operationGateway.previewTaskStep(view, act, {
          ...{ recordId: id, expectedRevision: revision, company: COMPANY },
          ...(chosen ? { answers } : {}),
        }),
      ).catch((error: unknown) => String((error as Error).message));
      if (typeof shown === 'string') return shown;
      if (shown?.kind !== 'preview') return String(shown?.message);
      return driver.invoke(
        run(who),
        act,
        {
          ...{ recordId: id, expectedRevision: revision, arguments: answers },
          ...shown.carries,
        },
        false,
      );
    },
    move: (who: string | null, of: string, id: string, answers: Values) =>
      desk.reads(who, of, `${movesOf(of)}_generate`, id, answers, true),
    /** One of these, with so many books in it. */
    async books(
      of: string,
      many: number,
      values: Values = {},
    ): Promise<{ id: string; all: string[] }> {
      const id = await desk.make(of, values);
      const all: string[] = [];
      for (let n = 1; n <= many; n += 1)
        all.push(
          await desk.make(
            `${of}_lines`,
            { line_number: String(n), title: 'A book' },
            { parent: id },
          ),
        );
      return { id, all };
    },
  };
  return desk;
}
const at = (
  name: string,
  patches: () => readonly unknown[],
  work: (desk: Desk) => Promise<void>,
) =>
  test(name, { timeout: 500_000 }, async (t) => {
    const design: Row = designOf(patches());
    const no: string[] = [];
    await withConfigWorld(
      `flow-cure-${name.replaceAll(/\W+/gu, '-').toLowerCase()}`,
      design,
      hireRelease(design),
      (world) => work(deskOf(world, design, t, no)),
    );
    assert.deepEqual(no, []);
  });

const MUST = /MODULE_REQUIRED_(?:FIELD|RELATION)_MISSING/u;
const EMPTY = /leaves something empty/u;
const THERE = /is there only while/u;
/** Sets live the cure of the faults with this button, each change by itself. */
const cure = async ({ world }: Desk, ...buttons: readonly string[]) => {
  const all = FAULTS.flatMap((one) =>
    buttons.includes(one.button) && !('anew' in one.cure) ? one.cure : [],
  );
  for (const one of new Map(all.map((it) => [JSON.stringify(it), it])).values())
    await world.publish(one);
};
/** Each fault of the check is one of the application, and its cure works: links
 * and boxes of the record itself, and a new record that lines go into. */
const ofItself = async (desk: Desk) => {
  const { make, press, met, move, books, world } = desk;
  const SLIP = 'bench_job_bench_slip_generate';
  const kind = await make('wood_kind');
  const bench = async (links: Values) => {
    const id = await make('bench_job', { many: '2' }, links);
    await press('bench_job', 'bench_job_action_begin', id);
    return id;
  };
  const [full, bare] = [await bench({ makes: kind }), await bench({})];
  const finish = (id: string) => press('bench_job', SLIP, id);
  met('a line from an empty box', await finish(bare), EMPTY);
  await world.publish(finishOnly('empty'));
  met('its condition wants it empty', await finish(full), THERE);
  met('and then it is empty', await finish(bare), EMPTY);
  const house = await make('brew_house');
  const brew = await make('brew');
  const cask = (id: string) => press('brew', 'brew_cask_generate', id);
  met('a link that is empty', await cask(brew), MUST);
  const trunk = await books('trunk', 3, { shelf: 'North' });
  const [first, second] = trunk.all as [string, string];
  const goes = (lines: string, into: Values) =>
    move(null, 'trunk', trunk.id, { lines, ...into });
  const fresh = { into: 'new', name: 'New' };
  met('a new trunk without a shelf', await goes(first, fresh), /check shelf/u);
  const other = await books('trunk', 0, { shelf: 'East' });
  met('into another trunk', await goes(first, { into: other.id }), null);

  await cure(desk, 'bench_job_bench_slip', 'brew_cask', movesOf('trunk'));
  met('cured: all is said', await finish(full), null);
  met('cured: nothing is said', await finish(bare), THERE);
  met(
    'cured: whose it is',
    await cask(await make('brew', {}, { house })),
    null,
  );
  met('cured: an empty link', await cask(brew), THERE);
  met('cured: a program says the shelf', await goes(second, fresh), null);
};
/** The same of lines, and of other records that link here. */
const ofOthers = async (desk: Desk) => {
  const { make, press, met, tries } = desk;
  const lined = async (type: string, line: string, values: Values = {}) => {
    const id = await make(type);
    await make(line, { line_number: '1', ...values }, { parent: id });
    return id;
  };
  const round = (id: string) =>
    press('glass_round', 'glass_round_glass_task_generate', id);
  const plan = (id: string) =>
    press('frame_job', 'frame_job_frame_plan_generate', id);
  const repair = (id: string) =>
    press('lamp_street', 'lamp_street_lamp_repair_generate', id);
  const post = async (values: Values = {}) => {
    const street = await make('lamp_street');
    const id = await make('lamp_post', values, { street });
    await press('lamp_post', 'lamp_post_action_look', id);
    return street;
  };
  const LISTS = [
    ['a stop without a street', 'glass_round', 'glass_round_lines', round],
    ['a hand without a name', 'frame_job', 'frame_job_lines', plan],
    ['a wood without a word', 'frame_job', 'frame_job_woods', plan],
  ] as const;
  for (const [what, type, line, button] of LISTS)
    met(what, await button(await lined(type, line)), MUST);
  met('a post without a height', await repair(await post()), MUST);
  const quay = await make('quay');
  const buoy = await make('buoy', {}, { quay });
  await press('buoy', 'buoy_action_launch', buoy);
  const search = () => press('quay', 'quay_buoy_search_generate', quay);
  met('no buoy is ever adrift', await search(), /nothing to make/u);

  await cure(
    desk,
    ...['glass_round_glass_task', 'frame_job_frame_plan'],
    ...['lamp_street_lamp_repair', 'quay_buoy_search'],
  );
  for (const [what, type, line] of LISTS) {
    const parent = await make(type);
    const { said } = await tries(line, { line_number: '1' }, { parent });
    met(`cured: ${what} is not saved`, said, /MODULE_VALIDATION_REFUSED/u);
  }
  met(
    'cured: one for each stop',
    await round(
      await lined('glass_round', 'glass_round_lines', { street: 'A' }),
    ),
    null,
  );
  const both = await lined('frame_job', 'frame_job_lines', { who: 'Lou' });
  const wood = { line_number: '1', wood: 'Ash' };
  await make('frame_job_woods', wood, { parent: both });
  met('cured: both lists', await plan(both), null);
  met('cured: with a height', await repair(await post({ height: '3' })), null);
  await press('buoy', 'buoy_action_lose', buoy);
  met('cured: one that is adrift', await search(), null);
};

const UNSEEN = /which you may not see|GUARD_REFUSED/u;
/** Who can read what a check looks at does it; the other is refused. */
const eyes = async (desk: Desk) => {
  const { make, makeBy, press, edit, met, named: isNamed } = desk;
  const tool = await make('tool', { most_days: '9' });
  const loan = () => make('tool_loan', { days: '3' }, { tool });
  const asked = await make('tool_request', { days: '3' }, { tool });
  for (const [who, is] of [
    ['Desk', UNSEEN],
    ['Smith', null],
  ] as const) {
    const says = (what: string, act: string, said: string, as = is) => {
      met(`${what}, ${who}`, said, as);
      isNamed(what, act, who, as === null);
    };
    says(
      ...(['makes a loan', 'tool_loan_create'] as const),
      await makeBy(who, 'tool_loan', { days: '3' }, { tool }),
    );
    met(
      `makes one without a tool, ${who}`,
      await makeBy(who, 'tool_loan', { days: '3' }),
      is,
    );
    const one = await loan();
    // An edit asks only where it changes what the check compares.
    says(
      'edits a note',
      'tool_loan_update',
      await edit(who, 'tool_loan', one, { note: 'New' }),
      null,
    );
    met(
      `edits the days, ${who}`,
      await edit(who, 'tool_loan', one, { days: '4' }),
      is,
    );
    says(
      ...(['hands it out', 'tool_loan_action_hand_out'] as const),
      await press('tool_loan', 'tool_loan_action_hand_out', one, who),
    );
    const [lend, pack] = ['tool_loan', 'tool_set'].map(
      (made) => `tool_request_${made}_generate`,
    ) as [string, string];
    says(
      'a button that makes one',
      lend,
      await press('tool_request', lend, asked, who),
    );
    says(
      'a button that makes a line',
      pack,
      await press('tool_request', pack, asked, who),
    );
    const bag = await make('tool_bag');
    await make(
      'tool_bag_lines',
      { line_number: '1', thing: 'Rope' },
      { parent: bag },
    );
    says(
      ...(['a total before an action', 'tool_bag_action_shut_it'] as const),
      await press('tool_bag', 'tool_bag_action_shut_it', bag, who),
    );
  }
  const list = await make('shed_list');
  await make(
    'shed_list_lines',
    { line_number: '1', thing: 'Rope', needed: '6', there: '5' },
    { parent: list },
  );
  met(
    'one that is short',
    await press('shed_list', 'shed_list_shed_wish_generate', list),
    null,
  );
};

/** Books into another chest and into a new one, by who may make one. */
const chests = async ({ books, move, met, named: isNamed }: Desk) => {
  const act = `${movesOf('chest')}_generate`;
  const [from, other, full] = [
    await books('chest', 3, { shelf: 'North' }),
    await books('chest', 0, { shelf: 'East' }),
    await books('chest', 3, { shelf: 'West' }),
  ];
  const [one, two, three] = from.all as [string, string, string];
  const fresh = { into: 'new', name: 'New chest' };
  const go = (who: string | null, answers: Values, id = from.id) =>
    move(who, 'chest', id, answers);
  met(
    'helper, into another',
    await go('Helper', { lines: one, into: other.id }),
    null,
  );
  isNamed('into another', act, 'Helper', true);
  met(
    'helper, into a new one',
    await go('Helper', { lines: two, ...fresh }),
    /may not press|not allowed|right|MISSING/iu,
  );
  isNamed('into a new one', `${act} apart`, 'Helper', false);
  met(
    'keeper, into a new one',
    await go('Keeper', { lines: two, ...fresh }),
    null,
  );
  isNamed('into a new one', `${act} apart`, 'Keeper', true);
  met(
    'into a full one',
    await go(null, { lines: three, into: full.id }),
    /more than 3 lines/u,
  );
  met(
    'a full one into a new one',
    await go(null, { lines: full.all.join(), ...fresh }, full.id),
    null,
  );
  const copies = await books('trunk', 1, { shelf: 'North' });
  met(
    'what a check asks for is taken over',
    await move(null, 'trunk', copies.id, { lines: copies.all[0]!, ...fresh }),
    null,
  );
};

/** An undo calls off what the press made, checks and all. */
const undoing = async (desk: Desk) => {
  const { make, press, met, reads, named: isNamed, world } = desk;
  const act = `${UNDOES}_generate`;
  const keeper = await make('seal_keeper', { most: '9' });
  const undo = async (who: string | null) => {
    const id = await make('seal_lease', { size: '3' }, { keeper });
    await press('seal_lease', 'seal_lease_seal_paper_generate', id);
    return reads(who, 'seal_lease', act, id, { reason: 'By mistake' });
  };
  met(
    'undone by whoever does not see the keeper',
    await undo('Desk'),
    /[a-z]{9}/u,
  );
  isNamed('undone', act, 'Desk', false);
  met('undone by whoever sees it', await undo('Smith'), null);
  isNamed('undone', act, 'Smith', true);
  // Customize takes no design in which nothing calls one off, so nobody is ever
  // stuck with that fault of the check.
  await assert.rejects(world.publish(meansOff(false)), /No action calls/u);
  met('as it was', await undo(null), null);
};

/** A bill whose lines say what they are, by whoever may read that. */
const gathers = async (desk: Desk) => {
  const { make, press, met, named: isNamed } = desk;
  const act = 'trip_bills_collect_generate';
  const guide = await make('wick_guide');
  for (const who of ['Clerk', 'Reader']) {
    const buyer = await make('wick_buyer');
    const trip = await make(
      'wick_trip',
      { currency: 'CAD', done_on: '2026-06-02', hours: '2', price: '5' },
      { buyer, guide },
    );
    await press('wick_trip', 'wick_trip_action_finish', trip);
    const bill = await make(
      'trip_bills',
      {
        ...{ currency: 'CAD', document_date: '2026-06-30' },
        ...{ from: '2026-06-01', until: '2026-06-30' },
      },
      { customer: buyer },
    );
    const sees = who === 'Reader';
    met(
      `gathers, ${who}`,
      await press('trip_bills', act, bill, who),
      sees ? null : /SEMANTIC_OPERATION_INPUT_INVALID/u,
    );
    isNamed('gathers', act, who, sees);
  }
};
const clerks = (reads: string): readonly unknown[] => {
  const all = ['trip_bills_read', 'trip_bills_collect_generate'];
  return [
    role('clerk', 'Clerk', all),
    role('reader', 'Reader', [...all, reads]),
  ];
};

void describe('the cure', { concurrency: 3 }, () => {
  at(
    'Its own boxes, and a new one',
    () => [...[...joiner(), ...brewer(), ...chest('Trunk', { checked: true })]],
    ofItself,
  );
  at(
    'Lines, and what links here',
    () => [
      ...[...cleaner(), ...framer(), ...nowhere(), ...eachLinked(false, false)],
    ],
    ofOthers,
  );
  at('Who reads', () => [...shed(), ...shedRoles()], eyes);
  at(
    'Into a new one',
    () => [
      ...chest('Chest', { must: true, most: 3 }),
      ...chest('Trunk', { checked: true, copies: true }),
      ...movers('chest'),
    ],
    chests,
  );
  at('An undo', sealed, undoing);
  at(
    'Never short',
    () => shed(true),
    async ({ make, press, met }) => {
      const list = await make('shed_list');
      await make(
        'shed_list_lines',
        { line_number: '1', thing: 'Rope', needed: '5', there: '5' },
        { parent: list },
      );
      met(
        'nothing can be short',
        await press('shed_list', 'shed_list_shed_wish_generate', list),
        /is short/u,
      );
    },
  );
  at(
    'Its own words',
    () => [...inWords('own'), ...clerks('wick_trip_read')],
    gathers,
  );
  at(
    'Whom it chose',
    () => [...inWords('link'), ...clerks('wick_guide_read')],
    gathers,
  );
});
