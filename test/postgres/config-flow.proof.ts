/**
 * SAY-FLOW: what the making of papers from records states, pressed. With
 * everything there a button goes; without each thing it is stated to need it is
 * refused, and by the code that the statement gives. By hand, on made-up types.
 */
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import {
  CALENDAR,
  type Company,
} from '../../packages/canonical-model/src/config-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import {
  eachLine,
  eachLinked,
  gathered,
  lampRoles,
  movedLines,
  oneOfItsOwn,
  option,
  stamped,
  returnVisit,
  undone,
  undoRoles,
  whatIsShort,
} from '../helpers/config-flow.js';
import {
  designOf,
  field,
  operation,
  permission,
  relation,
} from '../helpers/config-made-up.js';
import { booksOf, papersOf } from '../helpers/config-papers-world.js';
import { presses } from '../helpers/config-press.js';
import { pressWay, sayWay } from '../helpers/config-ways.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
} from '../helpers/config-world.js';

type Desk = ReturnType<typeof deskOf>;
/** Whoever makes the records and presses the buttons. */
function deskOf(
  world: ConfigWorld,
  design: Row,
  t: { diagnostic: (words: string) => void },
  no: string[],
) {
  const driver = new ConfigDriver(world, design, checkConfig(design), true);
  const { acts } = together(design);
  const does = presses(world, driver);
  const papers = papersOf(world, driver);
  const step = async (type: string, act: string, id: string) =>
    assert.equal(await does.press(type, act, id), 'succeeded', act);
  /** It goes, or is refused by a code, with these words, that a need of this act
   * gives; without a code of its own, that need says the third part, or that is a
   * right the act is stated to take. */
  const rightsOf = (button: string) => {
    const { by } = acts.get(operation(button))!;
    return by.kind === 'person'
      ? by.rights.map(({ permissionId, to }) => `${permissionId} ${to}`)
      : [];
  };
  const met = (what: string, button: string, said: string, code: Code) => {
    t.diagnostic(`${button}, ${what}: ${said}`);
    const [stated, words = '', says] = (code ?? '').split('|') as [
      ...[string, string?, string?],
    ];
    if (
      code === null
        ? said !== 'succeeded'
        : !said.includes(stated) || !said.includes(words)
    )
      no.push(`${button}, ${what}: ${said}`);
    else if (
      code !== null &&
      !acts
        .get(operation(button))!
        .needs.some((one) =>
          says === undefined ? one.refusal === stated : one.says.includes(says),
        ) &&
      !rightsOf(button).includes(says ?? '')
    )
      no.push(`${button}, ${what}: ${code} is stated by nobody`);
  };
  return {
    ...{ world, driver, papers, step, met, books: booksOf(world) },
    /** A record that has to be there; its ID. */
    async make(...given: Parameters<typeof does.make>): Promise<string> {
      const { recordId, said } = await does.make(...given);
      assert.equal(said, 'succeeded', JSON.stringify(given));
      return recordId;
    },
    count: async (type: string) => (await papers.all(type)).length,
    press: async (
      what: string,
      type: string,
      button: string,
      id: string,
      code: Code,
    ) => met(what, button, await does.press(type, button, id), code),
    /** Pressed by somebody with this role. */
    async by(role: string, type: string, button: string, id: string) {
      const { revision } = await world.world.read(`custom_${type}`, id);
      return driver.invoke(
        world.people.get(`somebody with the role “${role}”`)!,
        operation(button),
        { recordId: id, expectedRevision: revision },
        false,
      );
    },
    /** Every way that the check gives for these types, step by step. */
    async ways(company: Company) {
      const own = [...checkConfig(design, { companies: [company] }).ways]
        .flatMap(([id, all]) => (id.includes('custom_') ? all : []))
        // Its page asks which lines, and where to: pressed by hand below.
        .filter(
          (way) => !way.some(({ act }) => act.label.startsWith('Move things')),
        );
      assert.ok(own.length, 'no way');
      for (const way of own) {
        // An undo is read first, and then said yes to, with a reason.
        const said = await pressWay(world, driver, way, (step, recordId) =>
          step.act.label.startsWith('Undo')
            ? readFirst(
                { world, driver },
                step.by,
                step.entityId.split('custom_')[1]!,
                step.act.actId.split('custom_')[1]!,
                recordId,
                { reason: 'By mistake' },
              )
            : Promise.resolve(undefined),
        );
        if (said) no.push(`${sayWay(way)}: ${said}`);
      }
      t.diagnostic(`${String(own.length)} ways`);
    },
  };
}
type Code = string | null;
const at = (
  name: string,
  design: () => Row,
  work: (desk: Desk) => Promise<void>,
) =>
  test(name, { timeout: 500_000 }, async (t) => {
    const made = design();
    const no: string[] = [];
    await withConfigWorld(
      `flow-${name.replaceAll(/\W+/gu, '-').toLowerCase()}`,
      made,
      hireRelease(made),
      async (world) => work(deskOf(world, made, t, no)),
    );
    assert.deepEqual(no, []);
  });
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const MUST = 'MODULE_REQUIRED_FIELD_MISSING';
const READY: Company = { name: 'north', setUp: [CALENDAR.id] };
const EACH = 'lamp_street_lamp_repair_generate';
const nobody = `${SAID}|nothing to make`;

/** Posts of a street, with a fault written down on each. */
const streets = (desk: Desk) => ({
  async post(
    street: string,
    values: Record<string, string>,
    { seen = true, fault = 'Bent' as string | null } = {},
  ) {
    const one = await desk.make('lamp_post', values, { street });
    if (fault !== null)
      await desk.make(
        'lamp_post_lines',
        { line_number: '1', ...(fault ? { fault } : {}) },
        { parent: one },
      );
    if (seen) await desk.step('lamp_post', 'lamp_post_action_look', one);
    return one;
  },
});
const allThere = async (desk: Desk) => {
  const { make, press, papers, books, count, ways } = desk;
  const { post } = streets(desk);
  await ways(READY);
  // One for each line.
  const hand = 'lamp_round_lamp_task_generate';
  const round = await make('lamp_round');
  const nothing = `${SAID}|nothing new`;
  await press('no line', 'lamp_round', hand, round, nothing);
  const line = { line_number: '1', street: 'Oak' };
  await make('lamp_round_lines', line, { parent: round });
  await press('one line', 'lamp_round', hand, round, null);
  await press('no new line', 'lamp_round', hand, round, nothing);
  // Only what is short.
  const ask = 'lamp_list_lamp_wish_generate';
  const list = await make('lamp_list');
  const part = (n: number, values: Record<string, string>) =>
    make(
      'lamp_list_lines',
      { line_number: String(n), part: 'Glass', ...values },
      { parent: list },
    );
  await press('no line', 'lamp_list', ask, list, `${SAID}|is short`);
  await part(1, { needed: '2', there: '2' });
  await part(2, {});
  await press('nothing short', 'lamp_list', ask, list, `${SAID}|is short`);
  await part(3, { needed: '3' });
  await press('one short', 'lamp_list', ask, list, null);
  const plan = 'lamp_list_lamp_plan_generate';
  await press('two lists, one empty', 'lamp_list', plan, list, null);
  for (let n = 4; n < 102; n += 1) await part(n, {});
  await press(
    '101 lines',
    'lamp_list',
    plan,
    list,
    `${SAID}|more than 100 lines`,
  );
  // One line of its own.
  const ware = await papers.common('item', {
    ...{ sku: 'L1', name: 'A lamp', base_unit: 'ea' },
  });
  const all = { many: '2', words: 'A word' };
  const need = await make('lamp_need', all, { ware });
  const own = 'lamp_need_lamp_work_generate';
  await press('all there', 'lamp_need', own, need, null);
  // One for each that links here.
  const street = await make('lamp_street');
  await press('nothing links', 'lamp_street', EACH, street, nobody);
  await post(street, { height: '3' }, { seen: false });
  await press('none stands so', 'lamp_street', EACH, street, nobody);
  await post(street, { height: '3' }, { fault: null });
  await press('one without lines', 'lamp_street', EACH, street, nobody);
  await post(street, { height: '3' });
  await press('one with lines', 'lamp_street', EACH, street, null);
  await press('no new one', 'lamp_street', EACH, street, nobody);
  await post(street, { height: '3' });
  desk.met(
    'by somebody without its own button',
    EACH,
    await desk.by('Sweeper', 'lamp_street', EACH, street),
    `${SAID}|you may not press|with its lines`,
  );
  desk.met(
    'by somebody who sees none of them',
    EACH,
    await desk.by('Walker', 'lamp_street', EACH, street),
    `${SAID}|you may not see|links here`,
  );
  desk.met(
    'by somebody with all of it',
    EACH,
    await desk.by('Fitter', 'lamp_street', EACH, street),
    null,
  );
  // The moment of the press.
  const go = 'lamp_call_lamp_visit_generate';
  const call = await make('lamp_call');
  const before = await count('lamp_visit');
  await press('all there', 'lamp_call', go, call, null);
  assert.equal(await count('lamp_visit'), before + 1);
  await books.noCalendar();
  await press(
    ...(['no calendar', 'lamp_call', go, call] as const),
    'MODULE_FIELD_VALUE_INVALID|written whole|business calendar',
  );
};
/** The same where a box that is needed there may stay empty here. */
const somethingEmpty = async (desk: Desk) => {
  const { make, press, papers } = desk;
  const { post } = streets(desk);
  const round = await make('lamp_round');
  await make('lamp_round_lines', { line_number: '1' }, { parent: round });
  await press(
    ...(['a line without a must', 'lamp_round'] as const),
    ...(['lamp_round_lamp_task_generate', round] as const),
    `${MUST}||“Street”`,
  );
  const list = await make('lamp_list');
  const { said } = await papers.create(
    operation('lamp_list_hands_create'),
    { [field('lamp_list_hands_line_number')]: '1' },
    { [relation('lamp_list_hands_parent')]: list },
  );
  assert.equal(said, 'succeeded');
  await press(
    ...(['a second list without a must', 'lamp_list'] as const),
    ...(['lamp_list_lamp_plan_generate', list, MUST] as const),
  );
  const ware = await papers.common('item', {
    ...{ sku: 'L2', name: 'A lamp', base_unit: 'ea' },
  });
  for (const [what, values, links] of [
    ['no number', { words: 'A word' }, { ware }],
    ['no words, which may stay empty there', { many: '2' }, { ware }],
    ['no ware', { many: '2', words: 'A word' }, {}],
  ] as const)
    await press(
      ...([what, 'lamp_need', 'lamp_need_lamp_work_generate'] as const),
      await make('lamp_need', values, links as Record<string, string>),
      `${SAID}|leaves something empty`,
    );
  const own = 'lamp_post_lamp_repair_generate';
  const street = await make('lamp_street');
  const low = await post(street, {});
  await press('no height', 'lamp_street', EACH, street, `${MUST}||“Height”`);
  await press('no height', 'lamp_post', own, low, `${MUST}||“Height”`);
  const other = await make('lamp_street');
  const bare = await post(other, { height: '4' }, { fault: '' });
  await press('no fault', 'lamp_post', own, bare, `${MUST}||“Fault”`);
  await press('no fault', 'lamp_street', EACH, other, `${MUST}||“Fault”`);
};
/** Read first, then a yes to exactly that; a refusal is its code and words. */
const readFirst = async (
  { world, driver }: Pick<Desk, 'world' | 'driver'>,
  who: string,
  type: string,
  button: string,
  recordId: string,
  answers: Record<string, string>,
  /** What the page asks for before it reads, for a button that has a choice. */
  chosen = false,
): Promise<string> => {
  const { revision } = await world.world.read(`custom_${type}`, recordId);
  const run = world.people.get(who)!;
  const { operationGateway: gateway } = world.runtime;
  const shown = await run((view) =>
    gateway.previewTaskStep(view, operation(button), {
      ...{ recordId, expectedRevision: revision, company: COMPANY },
      ...(chosen ? { answers } : {}),
    }),
  ).catch((error: unknown) => String((error as { code?: string }).code));
  if (typeof shown === 'string') return shown;
  if (shown?.kind !== 'preview') return `${SAID}: ${String(shown?.message)}`;
  return driver.invoke(
    run,
    operation(button),
    {
      ...{ recordId, expectedRevision: revision, arguments: answers },
      ...shown.carries,
    },
    false,
  );
};
const OWNER = 'the owner';
const roleOf = (role: string) => `somebody with the role “${role}”`;
/** What a press made is called off again, and lines go to another record. */
const backAndAway = async (desk: Desk) => {
  const { make, step, met, papers, ways } = desk;
  const why = { reason: 'By mistake' };
  const undo = 'lamp_lease_undo_lamp_lease_lamp_paper_generate_generate';
  const press = async (
    what: string,
    id: string,
    code: Code,
    { who = OWNER, answers = why as Record<string, string> } = {},
  ) =>
    met(
      what,
      undo,
      await readFirst(desk, who, 'lamp_lease', undo, id, answers),
      code,
    );
  await ways(READY);
  // The same-type press is independent in each direction of the link.
  const visit = 'lamp_visit';
  const ask = async (from: string) => {
    const before = new Set(await papers.all(visit));
    await step(visit, 'lamp_visit_lamp_visit_generate', from);
    const made = (await papers.all(visit)).filter((one) => !before.has(one));
    assert.equal(made.length, 1);
    return made[0]!;
  };
  const firstVisit = await make(visit);
  await step(visit, 'lamp_visit_action_prepare', firstVisit);
  const cancelledVisit = await ask(firstVisit);
  await step(visit, 'lamp_visit_action_call_off', cancelledVisit);
  const replacementVisit = await ask(firstVisit);
  await step(visit, 'lamp_visit_action_prepare', replacementVisit);
  await ask(replacementVisit);
  /** A lease with a paper of each of two parts. */
  const lease = async (write = true) => {
    const id = await make('lamp_lease');
    for (const n of ['1', '2'])
      await make(
        'lamp_lease_lines',
        { line_number: n, part: `Part ${n}` },
        { parent: id },
      );
    const before = new Set(await papers.all('lamp_paper'));
    if (write) await step('lamp_lease', 'lamp_lease_lamp_paper_generate', id);
    return {
      id,
      made: (await papers.all('lamp_paper')).filter((one) => !before.has(one)),
    };
  };
  const nothing = `${SAID}|still stands|stands where it began`;
  await press('before the press', (await lease(false)).id, nothing);
  // Writing for part one does not exhaust the whole lease.
  const later = await make('lamp_lease');
  const before = new Set(await papers.all('lamp_paper'));
  for (const n of ['1', '2']) {
    await make(
      'lamp_lease_lines',
      { line_number: n, part: `Part ${n}` },
      { parent: later },
    );
    await step('lamp_lease', 'lamp_lease_lamp_paper_generate', later);
    assert.equal(
      (await papers.all('lamp_paper')).filter((one) => !before.has(one)).length,
      Number(n),
    );
  }
  const one = await lease();
  assert.equal(one.made.length, 2);
  await press('no reason', one.id, `${SAID}|Say why|asks why`, {
    answers: { reason: ' ' },
  });
  await press(
    'by whoever may not call one off',
    one.id,
    `${SAID}|You may not press|${permission('lamp_paper_action_call_off')} inside`,
    { who: roleOf('Looker') },
  );
  await press('all there', one.id, null, { who: roleOf('Clerk') });
  for (const id of one.made)
    assert.match(String(await papers.stage('lamp_paper', id)), /_off$/u);
  await press('undone already', one.id, nothing);
  const signed = await lease();
  await step('lamp_paper', 'lamp_paper_action_sign', signed.made[0]!);
  await press(
    'one of them signed',
    signed.id,
    `${SAID}|something has happened|nothing may have happened`,
  );
  // An action that made something, and leads back.
  const loan = 'lamp_loan_undo_lamp_loan_action_hand_over_generate';
  const press2 = async (what: string, id: string, code: Code) =>
    met(
      what,
      loan,
      await readFirst(desk, OWNER, 'lamp_loan', loan, id, why),
      code,
    );
  const out = await make('lamp_loan');
  await press2('before the action', out, nothing);
  const hand = async (id: string) => {
    const { revision } = await desk.world.world.read('custom_lamp_loan', id);
    const act = operation('lamp_loan_action_hand_over');
    const said = await desk.driver.invoke(
      desk.world.people.get(OWNER)!,
      act,
      { recordId: id, expectedRevision: revision },
      true,
    );
    assert.equal(said, 'succeeded');
  };
  await hand(out);
  await press2('after the action', out, null);
  assert.match(String(await papers.stage('lamp_loan', out)), /_asked$/u);
  const other = await make('lamp_loan');
  await hand(other);
  await step('lamp_loan', 'lamp_loan_action_not_yet', other);
  await press2(
    'led back by hand',
    other,
    `${SAID}|no longer in the stage|has to stand where`,
  );
  // Lines that go to another record.
  const move = 'lamp_box_move_lamp_box_lines_generate';
  const box = async (values: Record<string, string> = {}, things = 0) => {
    const id = await make('lamp_box', values);
    const all: string[] = [];
    for (let n = 1; n <= things; n += 1)
      all.push(
        await make(
          'lamp_box_lines',
          { line_number: String(n), thing: 'Wick' },
          { parent: id },
        ),
      );
    return { id, all };
  };
  const goes = async (
    what: string,
    from: string,
    ticked: readonly string[],
    into: string,
    code: Code,
    { who = OWNER, name = '' } = {},
  ) =>
    met(
      what,
      into === 'new' ? `${move} apart` : move,
      await readFirst(
        ...([desk, who, 'lamp_box', move, from] as const),
        { lines: ticked.join(','), into, ...(name ? { name } : {}) },
        true,
      ),
      code,
    );
  const red = await box({ colour: 'Red' }, 101);
  const same = await box({ colour: 'Red' });
  const blue = await box({ colour: 'Blue' });
  const first = red.all.slice(0, 1);
  await goes('nothing ticked', red.id, [], same.id, `${SAID}|ick |ticks it`);
  await goes(
    ...(['101 lines', red.id, red.all, same.id] as const),
    `${SAID}|100|at most 100`,
  );
  const apart = `${SAID}|is not open for these lines|the other Lamp box`;
  await goes('another colour', red.id, first, blue.id, apart);
  await goes(
    ...(['by whoever sees no line', red.id, first, same.id] as const),
    `${SAID}|lines you may not see|${permission('lamp_box_lines_read')} read`,
    { who: roleOf('Walker') },
  );
  await goes(
    ...(['by whoever may not edit a line', red.id, first, same.id] as const),
    `${SAID}|may not press|${permission('lamp_box_lines_update')} inside`,
    { who: roleOf('Looker') },
  );
  await goes('all there', red.id, first, same.id, null, {
    who: roleOf('Clerk'),
  });
  const next = red.all.slice(1, 2);
  await goes(
    ...(['a new one without a name', red.id, next, 'new'] as const),
    `${SAID}|name|needs a name`,
  );
  await goes('a new one', red.id, next, 'new', null, { name: 'Another box' });
  const shut = await box({ colour: 'Red' });
  await step('lamp_box', 'lamp_box_action_shut_it', shut.id);
  await goes(
    ...(['into one that is shut', red.id, red.all.slice(5, 6)] as const),
    ...([shut.id, apart] as const),
  );
};
/** A draft bill gathers trips; read of the engine, which is changed by others. */
const gathering = async (desk: Desk) => {
  const { papers, met } = desk;
  const gather = 'trip_bills_collect_generate';
  let buyer = '';
  /** Another buyer each time, so that no trip of before is found. */
  const next = async () => {
    buyer = await desk.make('wick_buyer');
  };
  const trip = async (values: Record<string, string> = {}, done = true) => {
    const { recordId, said } = await papers.create(
      operation('wick_trip_create'),
      Object.fromEntries(
        Object.entries({
          ...{ name: 'A trip', currency: 'CAD', done_on: '2026-06-02' },
          ...{ hours: '2', price: '5', ...values },
        })
          .filter(([, one]) => one !== '')
          .map(([key, one]) => [field(`wick_trip_${key}`), one]),
      ),
      { [relation('wick_trip_buyer')]: buyer },
    );
    assert.equal(said, 'succeeded');
    if (done) await desk.step('wick_trip', 'wick_trip_action_finish', recordId);
    return recordId;
  };
  const DAYS = { from: '2026-06-01', until: '2026-06-30' };
  const bill = async (values: Record<string, string> = DAYS) => {
    const { recordId, said } = await papers.create(
      operation('trip_bills_create'),
      Object.fromEntries(
        Object.entries({
          ...{ name: 'A bill', currency: 'CAD', document_date: '2026-06-30' },
          ...values,
        }).map(([key, one]) => [field(`trip_bills_${key}`), one]),
      ),
      { [relation('trip_bills_customer')]: buyer },
    );
    assert.equal(said, 'succeeded');
    return recordId;
  };
  const press = async (what: string, id: string, code: Code) => {
    await desk.press(what, 'trip_bills', gather, id, code);
    return (await papers.linesOf('trip_bills', id)).length;
  };
  const nothing = `${SAID}|othing new to collect|on no bill yet`;
  await next();
  await press('no days', await bill({}), `${SAID}|Set the period|“From”`);
  await press(
    ...([
      'the days turned round',
      await bill({ from: '2026-07-01', until: '2026-06-01' }),
    ] as const),
    `${SAID}|Set the period|may not be after`,
  );
  await press('no trip', await bill(), nothing);
  await trip({}, false);
  await press('one that is not done', await bill(), nothing);
  const one = await trip();
  const all = await bill();
  assert.equal(await press('all there', all, null), 1);
  await press(
    'on another draft already',
    await bill(),
    `${SAID}|already on|on no bill yet`,
  );
  // It was changed while the bill was a draft.
  const edit = (hours: string) =>
    papers.act('wick_trip', 'update', one, { hours });
  assert.equal(await edit('3'), 'succeeded');
  const issue = (what: string, code: Code) =>
    desk.press(what, 'trip_bills', 'trip_bills_action_issue', all, code);
  await issue('a trip changed since', `${SAID}||put on it has to be`);
  // The line it had is archived, and written again.
  assert.equal(await press('and gathered once more', all, null), 2);
  await issue('as it is again', null);
  await press(
    'an issued one',
    all,
    `${SAID}|only fills a draft|while it is a draft`,
  );
  const kept = 'DOCGEN_LINE_INVOICED|issued';
  met('hours on an issued bill', 'wick_trip_update', await edit('4'), kept);
  for (const [does, act] of [
    ['out of its stage', 'action_reopen'],
    ['archived', 'archive'],
  ] as const)
    met(
      `${does}, on an issued bill`,
      `wick_trip_${act}`,
      await papers.act('wick_trip', act, one),
      kept,
    );
  for (const [what, values, code] of [
    ['no hours', { hours: '' }, `${SAID}|has no quantity|without a “Hours”`],
    ['no price', { price: '' }, `${SAID}|has no price|without a “Price”`],
    [
      'less than nothing',
      { hours: '-1' },
      `${SAID}|negative amount|less than nothing`,
    ],
    ['no day', { done_on: '' }, `${SAID}|has no “Done on”|on no bill yet`],
  ] as const) {
    await next();
    if (what !== 'no day') await trip();
    await trip(values);
    assert.equal(await press(what, await bill(), code), 0);
  }
  // Beside one that can be billed it is left out, and that is said.
  await next();
  await trip();
  await trip({ done_on: '' });
  assert.equal(await press('no day, beside another', await bill(), null), 1);
};
void describe('making records', { concurrency: 3 }, () => {
  at(
    'All there',
    () =>
      designOf([
        ...stamped(),
        ...eachLine(),
        ...whatIsShort(),
        ...oneOfItsOwn(),
        ...eachLinked(true),
        ...lampRoles(),
      ]),
    allThere,
  );
  at(
    'Something empty',
    () =>
      designOf([
        ...eachLine(false),
        ...whatIsShort(false),
        ...oneOfItsOwn(false),
        ...eachLinked(true, false),
      ]),
    somethingEmpty,
  );
  at(
    'Back and away',
    () =>
      designOf([
        ...undone(),
        ...movedLines(),
        ...undoRoles(),
        ...returnVisit(),
      ]),
    backAndAway,
  );
  at('Gathered', () => designOf(gathered()), gathering);
  at(
    'Its own button elsewhere',
    () => designOf([...stamped(true), ...eachLinked(true, true, ['old'])]),
    async (desk) => {
      const street = await desk.make('lamp_street');
      await streets(desk).post(street, { height: '3' });
      await desk.press('elsewhere', 'lamp_street', EACH, street, nobody);
      const go = 'lamp_call_lamp_visit_generate';
      for (const [answer, code] of [
        ['soon', null],
        ['never', `${SAID}|has none beside it`],
      ] as const)
        await desk.press(
          ...([`the answer “${answer}”`, 'lamp_call', go] as const),
          await desk.make('lamp_call', {
            haste: option(`lamp_call_haste_${answer}`),
          }),
          code,
        );
    },
  );
});
