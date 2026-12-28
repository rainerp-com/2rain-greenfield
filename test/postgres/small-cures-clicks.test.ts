// postgres-suite: postgres-840 (estimate 240 s)
/**
 * SMALL-CURES-1, clicked in the real sign-in, on record types that no code
 * names: which line a choice means and which of two that read alike; the yes
 * to a journal shows its accounts and amounts; closing again with the day left
 * empty says so; a role is offered only what it may do; and no page of the
 * company shows a person a code.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { companyTask, companyToday } from '../helpers/owner-clicks-journey.js';
import { codesOnPages } from '../helpers/small-cures-walk.js';
import { KETTLE_HAND, KETTLE_STEPS } from '../helpers/small-cures-design.js';
import {
  invitePerson,
  move,
  newItem,
  newParty,
  ownList,
  setUpCompany,
  withThreeInOne,
  type Shop,
} from '../helpers/three-in-one.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';

const companyPage = async ({ o }: Shop) => {
  await o.sidebar('Companies');
  await o.open('DEFAULT');
};

test('a made-up company reads in words', { timeout: 1_200_000 }, (t) =>
  withThreeInOne(
    t,
    async (shop) => {
      const { o, page } = shop;
      const company = await setUpCompany(shop, []);
      await newItem(o, { sku: 'COP', name: 'Copper kettle' });
      await newItem(o, { sku: 'IRON', name: 'Iron kettle' });
      await newParty(o, 'S-1', 'Ridge Steel');
      shop.mark('company');

      const rounds: string[] = [];
      await t.test('two alike, and the lines of one', async () => {
        for (const day of ['2026-01-05', '2026-01-06']) {
          await ownList(o, 'Kettle rounds');
          await o.press('New');
          await o.fill('Name', 'Morning');
          await o.choose('Location', 'North', 'North depot');
          await o.fill('Round day', day);
          for (const [at, [words, item]] of [
            ['Left hob', 'Copper kettle'],
            ['Right hob', 'Copper kettle'],
            ['Iron kettle', 'Iron kettle'],
          ].entries()) {
            const line = `Line ${String(at + 1)} `;
            if (at) await o.press('Add line');
            await o.fill(line + 'description', words!);
            await o.fill(line + 'litres', '2');
            await o.choose(line + 'kettle', item!.split(' ')[0]!, item!);
          }
          await o.press('Save draft');
          rounds.push(o.address());
        }
        await ownList(o, 'Kettle checks');
        await o.press('New');
        await o.fill('Name', 'Check of the hobs');
        await o.choose('Location', 'North', 'North depot');
        const offered = async (label: string) => {
          await page
            .getByRole('combobox', { name: label, exact: true })
            .click();
          const options = page.getByRole('option');
          await options.first().waitFor();
          const words = (await options.allInnerTexts()).map((one) =>
            one.replace(/\s+/gu, ' ').trim(),
          );
          await page.keyboard.press('Escape');
          return words;
        };
        assert.deepEqual(
          (await offered('Round')).toSorted(),
          ['Morning · 2026-01-05', 'Morning · 2026-01-06'],
          'two rounds of one name read alike',
        );
        const lines = await offered('Line 1 seen on');
        assert.equal(lines.length, 6);
        assert.equal(new Set(lines).size, 6, 'two lines read alike');
        for (const name of [
          'Line 1 · Copper kettle · Left hob',
          'Line 2 · Copper kettle · Right hob',
          'Line 3 · Iron kettle',
        ])
          assert.equal(
            lines.filter((one) => one.startsWith(name)).length,
            2,
            `${name} is not among ${lines.join(', ')}`,
          );
        await o.home();
      });
      shop.mark('choices');

      await t.test('the yes to a journal shows what it books', async () => {
        await o.sidebar('Books');
        await o.press('New');
        await o.fill('Currency (CAD, USD, EUR)', 'CAD');
        await o.fill('Date', companyToday());
        await o.fill('Memo', 'The owner puts money in');
        for (const [at, [code, side]] of [
          ['1010', 'Debit'],
          ['3000', 'Credit'],
        ].entries()) {
          const line = `Line ${String(at + 1)} `;
          if (at) await o.press('Add line');
          await o.fill(line + 'account code', code!);
          await o.fill(line + 'side', side!);
          await o.fill(line + 'amount', '60000');
        }
        await o.press('Save draft');
        await o.press('Mark ready');
        await o.press('Post');
        const { rows, columns } = await o.preview();
        assert.equal(rows.length, 2);
        for (const side of ['Debit', 'Credit'])
          assert.ok(
            columns.some((column) => column.startsWith(side)),
            columns.join(' | '),
          );
        for (const [at, words] of [
          ['1010', /60,?000/u],
          ['3000', /60,?000/u],
        ].entries())
          for (const word of words)
            assert.ok(
              rows[at]!.some((cell) =>
                typeof word === 'string'
                  ? cell.includes(word)
                  : word.test(cell),
              ),
              `${String(word)} is not in ${rows[at]!.join(' | ')}`,
            );
        assert.doesNotMatch(await o.text(), /northstar|capability/iu);
        await o.press('Confirm Post');
        assert.match(await o.text(), /Post complete\./u);
      });

      await t.test('closed again with the day left empty', async () => {
        const through = 'Close books through (YYYY-MM-DD)';
        await companyPage(shop);
        const first = { [through]: '2025-11-30' };
        await companyTask(o, 'Close books through', first, first);
        await companyPage(shop);
        await o.press('Close books through');
        await o.fill(through, '2025-12-31');
        await o.press('Review Close books through');
        await o.press('Confirm Close books through');
        assert.match(
          await o.text(),
          /“Books closed through now” was left empty, but the books are closed through 2025-11-30\. Write 2025-11-30 there, then do it again\. Nothing was changed\./u,
        );
        await o.home();
      });
      shop.mark('books');

      await t.test('a role is offered what it may do', async () => {
        const nell = await invitePerson(shop, {
          name: 'Nell Ash',
          role: KETTLE_HAND.name,
          company,
        });
        await nell.home();
        assert.ok(
          !(await nell.hasSidebarEntry('Stock by item')),
          'a list stands in the menu and is refused',
        );
        await nell.visit(rounds[0]!);
        assert.ok(await nell.offers('Edit'), 'her own work was taken away');
        for (const refused of ['Walk', 'Archive'])
          assert.ok(
            !(await nell.offers(refused)),
            `${refused} is offered to a role without the right`,
          );
        // The owner is offered both as before.
        await o.visit(rounds[0]!);
        assert.ok(await o.offers('Archive'));
        await move(o, 'Walk');
      });
      shop.mark('role');

      await t.test('no page shows a code', async () => {
        const { pages, codes } = await codesOnPages(shop);
        t.diagnostic(`${String(pages)} pages read`);
        assert.ok(pages > 60, `only ${String(pages)} pages were read`);
        assert.deepEqual(codes, []);
      });
    },
    { worker: true, initial: () => threeInOneInitial(KETTLE_STEPS()) },
  ),
);
