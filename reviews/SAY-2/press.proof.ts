/** READ-SAY-2: the four designs, and what I found unstated in the engine beside
 * them, pressed on PostgreSQL at the gateway. What is refused by a code that its
 * act does not state is told as SILENT. One design at a time:
 * `node --import tsx --test --test-name-pattern='^W1' reviews/SAY-2/press.proof.ts`. */
import assert from 'node:assert/strict';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { STOCK_SETTING } from '../../packages/canonical-model/src/config-blocks-goods.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { COMPANY } from '../../test/agent/agent-world.js';
import type { Row } from '../../test/helpers/company-rule-fixture.js';
import {
  entity,
  id,
  operation,
  relation,
} from '../../test/helpers/config-made-up.js';
import {
  at,
  day,
  shop,
  slipOf,
  type Desk,
  type Values,
} from '../../test/helpers/config-taken-world.js';
import { pressWay, sayWay } from '../../test/helpers/config-ways.js';
import { DESIGNS } from './designs.js';

const outside = {
  companies: [
    {
      name: 'north',
      settings: { [STOCK_SETTING]: 'no', books: 'notBegun' },
      setUp: [CALENDAR.id],
    },
  ],
};
/** What was said to a press, and whether its act states that code. */
const told = (
  desk: Desk,
  design: Row,
  act: string,
  what: string,
  said: string,
) => {
  const needs = JSON.stringify(
    together(design).acts.get(operation(act))!.needs,
  );
  const code = /[A-Z]+(?:_[A-Z]+)+/u.exec(said)?.[0] ?? said.slice(0, 60);
  desk.told(
    `${said === 'succeeded' ? 'went' : needs.includes(code) ? 'stated' : 'SILENT'} | ${act}, ${what}: ${said.slice(0, 330)}`,
  );
  return said;
};
const ways = async (desk: Desk, design: Row) => {
  const report = checkConfig(design, outside);
  for (const [type, all] of report.ways)
    if (type.includes('custom_kite'))
      for (const way of all)
        desk.told(
          `way ${sayWay(way)}: ${(await pressWay(desk.driver.at, desk.driver, way)) ?? 'went'}`,
        );
};
const put = async (desk: Desk, type: 'item' | 'location', recordId: string) => {
  const { revision } = await desk.driver.at.world.read(type, recordId);
  return desk.driver.invoke(
    desk.driver.owner(),
    id(`operation.${type}_archive`),
    { recordId, expectedRevision: revision },
    false,
  );
};
const REPAIRS = 'kite_repairs';
const SALES = 'kite_sales';
const BUILDS = 'kite_builds';

at(
  'R1',
  async (desk) => {
    const design = DESIGNS.R1!();
    const { order, papers, driver, make } = desk;
    const { place, full, shelf } = await shop(desk);
    await ways(desk, design);
    const some = await full('K1', 3);
    const one = await order(REPAIRS, shelf, [[some, '5']]);
    // Another place on the record, while it holds.
    const other = await place('W2');
    told(
      desk,
      design,
      `${REPAIRS}_update`,
      'another place while it holds',
      await driver.setLink(
        driver.owner(),
        entity(REPAIRS),
        relation(`${REPAIRS}_shelf`),
        ...([one.id, other] as const),
      ),
    );
    // Sold over the counter: six lie there, five are held for the repair.
    const sale = await order(SALES, shelf, [[some, '3']]);
    const slip = await desk.take('three', SALES, sale.id, null);
    const TAKE = `${slipOf(SALES)}_take`;
    const take = (what: string, slip: string) =>
      papers
        .act(slipOf(SALES), 'take', slip)
        .then((said) => told(desk, design, TAKE, what, said));
    await take('held for a repair, six lie there', slip);
    // The repair itself: out, and back.
    const own = await desk.take('its own', REPAIRS, one.id, null);
    await desk.issue('its own', REPAIRS, own, null);
    const home = await desk.back('all of it', REPAIRS, own, null);
    await desk.put('all of it', REPAIRS, home, null);
    // The ware, then the place, is put away while a slip waits.
    for (const kind of ['item', 'location'] as const) {
      const shelf = await place(`X-${kind}`);
      const ware = await desk.papers.common('item', {
        ...{ sku: `K-${kind}`, name: 'A ware', base_unit: 'ea' },
      });
      const sale = await order(SALES, shelf, [[ware, '1']]);
      const waits = await desk.take(
        `before the ${kind} goes`,
        SALES,
        sale.id,
        null,
      );
      desk.told(
        `the ${kind} is put away: ${(await put(desk, kind, kind === 'item' ? ware : shelf)).slice(0, 300)}`,
      );
      await take(`its ${kind} was put away since`, waits);
      const next = await make(
        `${SALES}`,
        { name: 'Another' },
        { shelf: kind === 'location' ? shelf : other },
      );
      desk.told(`a new sale there: ${next.said.slice(0, 200)}`);
    }
  },
  DESIGNS.R1,
);

at(
  'W1',
  async (desk) => {
    const design = DESIGNS.W1!();
    const { order, papers, driver } = desk;
    const { full, shelf } = await shop(desk);
    const some = await full('K1', 2);
    const one = await order(BUILDS, shelf, [[some, '1']]);
    const TAKE = `${BUILDS}_lines_stock_draft_take`;
    told(
      desk,
      design,
      TAKE,
      'Bench',
      await driver.invoke(
        desk.who('Bench'),
        operation(TAKE),
        { recordId: one.id },
        false,
      ),
    );
    const [slip] = await papers.linking(slipOf(BUILDS), BUILDS, one.id);
    const CONFIRM = `${slipOf(BUILDS)}_take`;
    const { revision } = await driver.at.world.read(
      `custom_${slipOf(BUILDS)}`,
      slip!,
    );
    const press = () =>
      driver.invoke(
        desk.who('Bench'),
        operation(CONFIRM),
        { recordId: slip!, expectedRevision: revision },
        false,
      );
    desk.told(
      `the check: ${checkConfig(design, outside)
        .can.find(({ act }) => act.actId === operation(CONFIRM))!
        .by.join(', ')}`,
    );
    told(
      desk,
      design,
      CONFIRM,
      'Bench',
      await press().catch(
        (error: Error & { details?: object }) =>
          `${error.message} ${JSON.stringify(error.details)}`,
      ),
    );
    await desk.issue('the owner', BUILDS, slip!, null);
    const home = await desk.back('all of it', BUILDS, slip!, null);
    const BACK = `${BUILDS}_lines_stock_return_put_back`;
    const at_ = await driver.at.world.read(
      `custom_${BUILDS}_lines_stock_return`,
      home,
    );
    told(
      desk,
      design,
      BACK,
      'Bench',
      await driver
        .invoke(
          desk.who('Bench'),
          operation(BACK),
          { recordId: home, expectedRevision: at_.revision },
          false,
        )
        .catch((error: Error) => error.message),
    );
    await desk.put('the owner', BUILDS, home, null);
  },
  DESIGNS.W1,
);

at(
  'W2',
  async (desk) => {
    const design = DESIGNS.W2!();
    const { make, papers } = desk;
    const { full, shelf } = await shop(desk);
    await ways(desk, design);
    const some = await full('K1', 2);
    const { recordId } = await make(REPAIRS, { name: 'A' }, { shelf });
    for (const asked of ['1', '-1'])
      desk.told(
        `a line that asks ${asked}: ${(
          await make(
            `${REPAIRS}_lines`,
            { line_number: '1', asked },
            { parent: recordId, ware: some },
          )
        ).said.slice(0, 200)}`,
      );
    assert.equal(
      await papers.act(REPAIRS, 'action_open', recordId),
      'succeeded',
    );
    await desk.take(
      'typed with a minus',
      REPAIRS,
      recordId,
      'LINE_STOCK_DRAFT_REFUSED|Nothing on this record is left',
    );
  },
  DESIGNS.W2,
);

const SETUP = 'northstar.app:operation.bookkeeping_stock_setup';
/** “Choose the accounts of stock”: an act by its words there. */
async function choose({ driver }: Desk, act: string, cost: boolean) {
  const typed = {
    ...{ operationId: act, inventoryAccount: '1200' },
    ...{ clearingAccount: '2100', permanent: 'yes' },
    costOfSalesAccount: cost ? '5000' : '',
  };
  const steps = [
    {
      operation: { targetId: SETUP },
      bindings: Object.keys(typed).map((name) => ({
        path: ['arguments', name],
        value: { source: 'input', inputId: name },
      })),
    },
  ];
  const { runtime, world } = driver.at;
  const shown = await driver.owner()((view) =>
    runtime.taskInputReview.review(view, { steps } as never, COMPANY, typed),
  );
  if (shown?.kind !== 'reviewed') return JSON.stringify(shown);
  const { revision } = await world.read('legal_entity', COMPANY);
  return driver.invoke(
    driver.owner(),
    SETUP,
    {
      ...{ recordId: COMPANY, expectedRevision: revision },
      arguments: { ...typed, ...(shown as { inputs: Values }).inputs },
    },
    false,
  );
}

at(
  'R2',
  async (desk) => {
    const design = DESIGNS.R2!();
    const { order, books } = desk;
    const { ware, goods, seller, shelf } = await shop(desk);
    await books.start(day(5));
    await books.home('CAD');
    for (const [kind, code] of [
      ['inventory_asset', '1200'],
      ['accrued_liability', '2100'],
      ['cost_of_sales', '5000'],
    ] as const)
      await books.account(kind, code);
    for (const [label, cost] of [
      ['Receive stock (Oil arrivals)', false],
      ['Take from stock (Kite builds lines slip)', true],
      ['Put back in stock (Kite builds lines return)', true],
    ] as const)
      desk.told(`${label}: ${(await choose(desk, label, cost)).slice(0, 300)}`);
    const some = await ware('K1');
    await goods.came(seller, some, day(3));
    const one = await order(BUILDS, shelf, [[some, '2']]);
    const slip = await desk.take('two', BUILDS, one.id, null);
    await desk.issue('two', BUILDS, slip, null);
    const [line] = (await desk.papers.linesOf(slipOf(BUILDS), slip)) as [
      string,
    ];
    const home = await desk.back('one of two', BUILDS, slip, null, {
      ...{ sendAgain: true, quantities: [{ lineId: line, quantity: '1' }] },
    });
    await desk.put('one of two', BUILDS, home, null);
    // The account that the cost of sales is booked on is used no more.
    const confirm = async (what: string, slip: string) =>
      void told(
        desk,
        design,
        `${slipOf(BUILDS)}_take`,
        what,
        await desk.papers.act(slipOf(BUILDS), 'take', slip),
      );
    const last = await ware('K2');
    await goods.came(seller, last, day(2));
    const two = await order(BUILDS, shelf, [[last, '1']]);
    const three = await order(BUILDS, shelf, [[last, '1']]);
    const first = await desk.take('the first', BUILDS, two.id, null);
    await books.retire('5000');
    await confirm('an account was switched off since', first);
    const next = await desk.take('the second', BUILDS, three.id, null);
    await confirm('its arrival is booked, an earlier slip waits', next);
  },
  DESIGNS.R2,
);
