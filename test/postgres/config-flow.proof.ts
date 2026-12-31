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
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import {
  eachLine,
  eachLinked,
  lampRoles,
  oneOfItsOwn,
  option,
  stamped,
  whatIsShort,
} from '../helpers/config-flow.js';
import {
  designOf,
  field,
  operation,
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
   * gives; without a code of its own, that need says the third part. */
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
        )
    )
      no.push(`${button}, ${what}: ${code} is stated by nobody`);
  };
  return {
    ...{ driver, papers, step, met, books: booksOf(world) },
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
      const own = [
        ...checkConfig(design, { companies: [company] }).ways,
      ].flatMap(([id, all]) => (id.includes('custom_') ? all : []));
      assert.ok(own.length, 'no way');
      for (const way of own) {
        const said = await pressWay(world, driver, way);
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
