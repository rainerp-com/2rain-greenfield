// postgres-suite: postgres-913 (estimate 310 s)
/**
 * BLOCKS-PROOF-1 (a), (b): things that go together, and goods that move
 * between two places, on PostgreSQL, set up through Customize alone
 * (`blocks-proof-goods.ts`). What a company cannot set up is asserted as it is
 * today, under a name that says so.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openingStock } from '../agent/arrange.js';
import {
  COUPLING,
  GOODS,
  GOODS_STEPS,
  MOVE,
  ORDER,
  PARTNER_AT_SAVE,
  THING,
} from '../helpers/blocks-proof-goods.js';
import { placedButton, pressOnPage } from '../helpers/engine-press.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { N, field, relation, words } from '../helpers/proof-world.js';
import { withCompany } from '../helpers/proof3-world.js';
import { transfers } from '../helpers/transfer-books.js';

const MANAGER = { cookie: 'northstar-demo-actor=manager' };

test('goods of blocks alone', { timeout: 900_000 }, (t) =>
  withCompany('blocks-proof-goods', GOODS_STEPS, async ({ w, company: c }) => {
    const place = (code: string) =>
      w.create('location', { code, name: code, type: `${N}option.warehouse` });
    let items = 0;
    const item = async (name: string, links: Record<string, string> = {}) => {
      const recordId = randomUUID();
      await w.press('item_create', {
        recordId,
        values: {
          [field('item_sku')]: `BP-${String((items += 1))}`,
          [field('item_name')]: name,
          [field('item_base_unit')]: 'EA',
          ...(links.needs_one && {
            [field('custom_item_not_by_itself')]: true,
          }),
        },
        relations: Object.fromEntries(
          Object.entries(links).map(([k, v]) => [
            relation(`custom_item_${k}`),
            v,
          ]),
        ),
      });
      return recordId;
    };
    /** Pieces of an item at a place, by the stock's own page. */
    const pieces = async (of: string, where: string) =>
      (await w.world.list(`${N}query.posted_stock_balance_list`))
        .filter((row) =>
          [of, where].every((id) => Object.values(row.values).includes(id)),
        )
        .reduce(
          (sum, row) =>
            sum +
            Number(
              Object.entries(row.values).find(([k]) =>
                /quantity/u.test(k),
              )?.[1],
            ),
          0,
        );
    const press = async (type: string, id: string, action: string) =>
      refusal(w.move(type, id, action));

    await t.test(
      '(a) a thing that may not go out by itself needs the line it goes with',
      async () => {
        const coupling = async (name: string) => {
          const recordId = randomUUID();
          await w.press(`${COUPLING}_create`, {
            recordId,
            values: { [field(`${COUPLING}_name`)]: name },
            relations: {},
          });
          return recordId;
        };
        const [wide, narrow] = [
          await coupling('Wide'),
          await coupling('Narrow'),
        ];
        const [head, hose, thin] = [
          await item('Suction head', { needs_one: wide }),
          await item('Wide hose', { is_one: wide }),
          await item('Thin hose', { is_one: narrow }),
        ];
        const shelf = await place('SHELF');
        for (const one of [head, hose, thin])
          await openingStock(w.world, one, shelf, '5');
        const order = (name: string) =>
          w.create(ORDER, { name }, { taken_from: shelf });
        const [one, other] = [await order('One'), await order('Other')];
        let number = 0;
        const line = async (
          of: string,
          thing: string,
          goesWith?: string,
        ): Promise<{ id: string; said: string }> => {
          const id = randomUUID();
          const said = await w.tried(`${THING}_create`, {
            recordId: id,
            legalEntityId: c.company,
            values: {
              [field(`${THING}_line_number`)]: String((number += 1)),
              [field(`${THING}_what`)]: 'Thing',
              [field(`${THING}_quantity`)]: '1',
            },
            relations: {
              [relation(`${THING}_parent`)]: of,
              [relation(`${THING}_thing`)]: thing,
              ...(goesWith && { [relation(`${THING}_goes_with`)]: goesWith }),
            },
          });
          return { id, said };
        };
        const archived = async (recordId: string) =>
          w.tried(`${THING}_archive`, {
            recordId,
            expectedRevision: await w.revision(THING, recordId),
          });
        const thinLine = await line(one, thin);
        assert.equal(thinLine.said, 'succeeded');
        const wrong = await line(one, head, thinLine.id);
        assert.notEqual(wrong.said, 'succeeded');
        assert.match(wrong.said, /Is one|Needs one/u);
        const hoseLine = await line(one, hose);
        const headLine = await line(one, head);
        assert.equal(headLine.said, 'succeeded');
        // By itself it does not go out.
        assert.match(
          await press(ORDER, one, 'send'),
          /A thing on this order may not go out by itself: name the line it goes with\./u,
        );
        // A saved line names no other line afterwards: it is taken off, and
        // added again with the line it goes with.
        assert.equal(await archived(headLine.id), 'succeeded');
        assert.equal((await line(one, head, hoseLine.id)).said, 'succeeded');
        // The hose cannot be taken off while the head goes with it.
        const off = await archived(hoseLine.id);
        assert.match(off, /active dependent records|still/u);
        // They leave together, on one slip.
        await w.move(ORDER, one, 'send');
        const slip = (
          await w.press(`${THING}_stock_draft_take`, { recordId: one })
        ).readBack!.recordId;
        await c.post(`${THING}_stock_slip_take`, slip);
        assert.deepEqual(
          [
            await pieces(head, shelf),
            await pieces(hose, shelf),
            await pieces(thin, shelf),
          ],
          [4, 4, 4],
        );
        // CANNOT BE SET UP: that the other line is on the same order.
        assert.equal((await line(other, head, hoseLine.id)).said, 'succeeded');
        // CANNOT BE SET UP: the same asked at the save of a line. The change is
        // drafted and approved, and ends when it goes live.
        await assert.rejects(
          w.ship([PARTNER_AT_SAVE]),
          /required relation arrangement cycle: northstar\.app:entity\.custom_orders_lines -> northstar\.app:entity\.custom_orders_lines/u,
        );
      },
    );

    await t.test(
      '(b) goods between two places as one job: sent, received, checked on arrival',
      async () => {
        const [from, road, to] = [
          await place('EAST'),
          await place('ROAD'),
          await place('WEST'),
        ];
        const bolt = await item('Bolts');
        await openingStock(w.world, bolt, from, '10');
        const stands = async () =>
          [
            await pieces(bolt, from),
            await pieces(bolt, road),
            await pieces(bolt, to),
          ].join('/');
        const move = await w.create(
          MOVE,
          { name: 'To the west' },
          { from, to },
        );
        const goods = await w.create(
          GOODS,
          { line_number: '1', what: 'Bolts', quantity: '6' },
          { parent: move, thing: bolt },
        );
        const transfer = transfers({ world: w.world, ns: N });
        /** A person writes the transfer, posts it, and names it on the job. */
        const goes = async (
          link: string,
          a: string,
          b: string,
          much: string,
          { on = move, posted = true } = {},
        ) => {
          const { operation, recordId, expectedRevision } = await transfer([
            { item: bolt, from: a, to: b, quantity: much },
          ]);
          if (posted) await w.press(operation, { recordId, expectedRevision });
          const url = w.urlOf(MOVE, on);
          const { done } = await pressOnPage(
            async (form) => {
              const answer = await fetch(url, {
                method: 'POST',
                redirect: 'manual',
                headers: { ...MANAGER, origin: url.origin },
                body: new URLSearchParams(form),
              });
              return { status: answer.status, html: await answer.text() };
            },
            placedButton('changeLink', MOVE, 'detail'),
            { link: relation(`${MOVE}_${link}`), to: recordId },
          );
          assert.equal(done.status, 200, words(done.html).slice(-1500));
        };
        assert.match(await press(MOVE, move, 'send'), /“Sent by”/u);
        // CANNOT BE SET UP: that the transfer it names is posted. One that is
        // still a draft lets the job go on, and nothing has moved.
        const early = await w.create(MOVE, { name: 'Too early' }, { from, to });
        await goes('sent_by', from, road, '6', { on: early, posted: false });
        assert.equal(await press(MOVE, early, 'send'), 'done');
        assert.equal(await stands(), '10/0/0');
        await goes('sent_by', from, road, '6');
        assert.equal(await stands(), '4/6/0');
        assert.equal(await press(MOVE, move, 'send'), 'done');
        assert.match(await press(MOVE, move, 'receive'), /“Received by”/u);
        await goes('received_by', road, to, '6');
        assert.equal(await stands(), '4/0/6');
        assert.equal(await press(MOVE, move, 'receive'), 'done');
        // Not checked: the job stays open.
        assert.match(await press(MOVE, move, 'check'), /On arrival/u);
        await w.edit(GOODS, goods, {
          on_arrival: `${N}option.${GOODS}_on_arrival_short`,
          remark: 'One is bent',
        });
        assert.equal(await press(MOVE, move, 'check'), 'done');
        assert.equal(await w.state(MOVE, move), 'checked');
      },
    );
  }),
);
