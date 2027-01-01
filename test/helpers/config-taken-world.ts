/**
 * SAY-2: whoever presses the made-up orders of `config-taken.ts`: a desk with
 * their acts by local names, and a test in which each press is met or refused by
 * a code that its act is stated to give.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  hireRelease,
  type Row as Design,
} from '../helpers/company-rule-fixture.js';
import {
  entity,
  field,
  id,
  operation,
  relation,
} from '../helpers/config-made-up.js';
import { booksOf, goodsOf, papersOf } from '../helpers/config-papers-world.js';
import { presses } from '../helpers/config-press.js';
import { takenDesign } from '../helpers/config-taken.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
  type Run,
} from '../helpers/config-world.js';

export type Values = Record<string, ImmutableJsonValue>;
export type Row = readonly [ware: string, asked: string, says?: Values];
export const day = (back: number) =>
  new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
export const [SALES, CALLS, WAITS] = ['wick_sales', 'wick_calls', 'wick_waits'];
export const slipOf = (type: string) => `${type}_lines_stock_slip`;
export const backOf = (type: string) => `${type}_lines_stock_return`;

/** Presses on orders, their slips and what comes back, by local names. */
function deskOf(
  world: ConfigWorld,
  made: Design,
  { met, told }: { met: Met; told: (one: string) => void },
) {
  const driver = new ConfigDriver(world, made, checkConfig(made), true);
  const papers = papersOf(world, driver);
  const make = async (local: string, values: Values, links: Values) => {
    const named = (all: Values, of: typeof field) =>
      Object.fromEntries(
        Object.entries(all).map(([key, one]) => [of(`${local}_${key}`), one]),
      );
    return papers.create(
      operation(`${local}_create`),
      named(values, field),
      named(links, relation),
    );
  };
  /** What a press made of this type, and what was said to it. */
  const making = async (type: string, press: () => Promise<string>) => {
    const before = await papers.all(type);
    const said = await press();
    const one = (await papers.all(type)).find((id) => !before.includes(id));
    return { said, id: one ?? '' };
  };
  const draft = (does: string, input: Values, who: Run = driver.owner()) =>
    driver.invoke(who, operation(does), input, false);
  return {
    ...{ driver, make, met, told, books: booksOf(world), world, design: made },
    papers: {
      ...papers,
      /** Those of a type that name this record. */
      linking: async (type: string, link: string, recordId: string) =>
        (
          await world.pool.query<{ id: string }>(
            `SELECT record_id::text AS id FROM north_star_module.${physicalNameFor('table', entity(type))}
              WHERE ${physicalNameFor('column', `${relation(`${type}_${link}`)}/target-record-id`)} = $1`,
            [recordId],
          )
        ).rows.map(({ id }) => id),
      yes: (type: string, does: string, recordId: string) =>
        presses(world, driver).yesOfMyOwn(
          type,
          `${type}_action_${does}`,
          recordId,
        ),
    },
    /** An order with these lines; opened where that is asked. */
    async order(
      type: string,
      place: string,
      rows: readonly Row[],
      open = type !== CALLS,
    ) {
      const { recordId, said } = await make(
        type,
        { name: 'An order' },
        type === CALLS ? {} : { shelf: place },
      );
      assert.equal(said, 'succeeded');
      const lines: string[] = [];
      for (const [at, [ware, asked, says = {}]] of rows.entries()) {
        const line = await make(
          `${type}_lines`,
          { line_number: String(at + 1), asked, ...says },
          {
            ...{ parent: recordId, ware },
            ...(type === CALLS ? { shelf: place } : {}),
          },
        );
        assert.equal(line.said, 'succeeded');
        lines.push(line.recordId);
      }
      if (open)
        assert.equal(
          await papers.act(type, 'action_open', recordId),
          'succeeded',
        );
      return { id: recordId, lines };
    },
    /** One act on a record, met or refused by a code that is stated. */
    async act(
      what: string,
      type: string,
      does: string,
      recordId: string,
      code: string | null,
      values?: Values,
    ) {
      met(
        what,
        operation(`${type}_${does}`),
        await papers.act(type, does, recordId, values),
        code,
      );
    },
    /** The button that writes a slip; the slip. */
    async take(
      what: string,
      type: string,
      recordId: string,
      code: string | null,
      quantities?: readonly Values[],
      who?: Run,
    ) {
      const does = `${type}_lines_stock_draft_take`;
      const { said, id: slip } = await making(slipOf(type), () =>
        draft(does, { recordId, ...(quantities && { quantities }) }, who),
      );
      met(what, operation(does), said, code);
      return slip;
    },
    /** And the one that writes what comes back; the return. */
    async back(
      what: string,
      type: string,
      recordId: string,
      code: string | null,
      more: Values = {},
    ) {
      const does = `${type}_lines_stock_draft_put_back`;
      const { said, id: one } = await making(backOf(type), () =>
        draft(does, { recordId, ...more }),
      );
      met(what, operation(does), said, code);
      return one;
    },
    issue(what: string, type: string, slip: string, code: string | null) {
      return this.act(what, slipOf(type), 'take', slip, code);
    },
    who: (role: string) =>
      world.people.get(`somebody with the role “${role}”`)!,
    /** Whether somebody with this role may; what is said to nobody is a no. */
    async may(role: string, type: string, does: string, recordId: string) {
      const { revision } = await world.world.read(`custom_${type}`, recordId);
      const said = await driver.invoke(
        this.who(role),
        operation(`${type}_${does}`),
        does.startsWith('lines_stock_draft')
          ? { recordId }
          : { recordId, expectedRevision: revision },
        false,
      );
      told(`${role}, ${type} ${does}: ${said}`);
      const by = checkConfig(made)
        .can.find(({ act }) => act.actId === operation(`${type}_${does}`))!
        .by.includes(`somebody with the role “${role}”`);
      assert.equal(said === 'succeeded', by, `${role} ${does}: ${said}`);
    },
    put(what: string, type: string, one: string, code: string | null) {
      return this.act(what, backOf(type), 'put_back', one, code);
    },
  };
}
type Met = (
  what: string,
  actId: string,
  said: string,
  code: string | null,
) => void;
export type Desk = ReturnType<typeof deskOf>;

export const at = (
  name: string,
  work: (desk: Desk) => Promise<void>,
  design: () => Design = takenDesign,
) =>
  test(name, { timeout: 500_000 }, async (t) => {
    const made = design();
    const { acts } = together(made);
    /** All that came out otherwise, told together. */
    const no: string[] = [];
    let pressed = 0;
    const met: Met = (what, actId, said, code) => {
      pressed += 1;
      t.diagnostic(`${actId.split('custom_')[1]!}, ${what}: ${said}`);
      const [stated, words = ''] = (code ?? '').split('|') as [string, string?];
      if (
        code === null
          ? said !== 'succeeded'
          : !said.includes(stated) || !said.includes(words)
      )
        no.push(`${actId}, ${what}: ${said}`);
      else if (
        code !== null &&
        !acts.get(actId)!.needs.some(({ refusal }) => refusal === stated)
      )
        no.push(`${actId}, ${what}: ${code} is stated by nobody`);
    };
    await withConfigWorld(
      `taken-${name.replaceAll(/\W+/gu, '-').toLowerCase()}`,
      made,
      hireRelease(made),
      (world) =>
        work(deskOf(world, made, { met, told: (one) => t.diagnostic(one) })),
    );
    t.diagnostic(`${String(pressed)} presses`);
    assert.deepEqual(no, []);
  });

export const SAID = 'LINE_STOCK_DRAFT_REFUSED|';
export const HELD = 'LINE_STOCK_HOLD_REFUSED|';
export const WAITING = 'LINE_STOCK_SLIP_WAITING';
export const OUT = 'LINE_STOCK_PARTS_OUT';
export const option = (one: string) => id(`option.${one}`);

/** Places, wares, and a seller whose goods come in. */
export async function shop(desk: Desk) {
  const { papers } = desk;
  const place = (code: string, more: Values = {}) =>
    papers.common('location', {
      ...{ code, name: 'A place', type: option('warehouse') },
      ...more,
    });
  const ware = (sku: string, more: Values = {}) =>
    papers.common('item', { sku, name: 'A ware', base_unit: 'ea', ...more });
  const shelf = await place('W1');
  const goods = goodsOf(papers, shelf);
  const seller = await goods.seller();
  return {
    ...{ place, ware, shelf, goods, seller },
    /** So many of this ware come in; two at a time. */
    async full(sku: string, times: number) {
      const one = await ware(sku);
      for (let n = 0; n < times; n += 1) await goods.came(seller, one, day(3));
      return one;
    },
  };
}
