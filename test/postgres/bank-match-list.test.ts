// postgres-suite: postgres-870 (estimate 90 s)
/**
 * BANK-MATCH-1, slice 3, on real pages: the list "Lines and what fits" as Customize offers it,
 * with its two buttons. Each open line says its best guess and why; what fits exactly is matched
 * from the ticks with one yes, each line by itself, and what needs a look is left. Invented figures.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import {
  BANK_FITS,
  BANK_FITS_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  NS,
  supplierTypes,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import { pageText, tickBoxes, tickPresses } from '../helpers/tick-pages.js';

const LIST = `${NS}:surface.custom_lines_and_what_fits_list`;
const BUTTON = 'Match what fits exactly';
const before = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const DAY = before(20);

test(
  'the list of lines says what fits, and matches what is exact of the ticked',
  { timeout: 700_000 },
  async (t) => {
    const chain: Json[] = [supplierTypes()];
    const list = readyList(BANK_FITS_SOURCE)(booksAuthored([]) as never);
    await withMonthlyBooks('bank-match-list', [...chain, list], async (w) => {
      const g = booksGaps(w);
      const f = await ledgerFileWorld(w);
      const line = async (
        account: string,
        amount: number,
        words: string,
        company: string = COMPANY,
      ) => {
        const [made] = await w.asOwner<{ id: string }>(
          `WITH i AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
               first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
             SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,'CAD','file','bank.csv',repeat(replace(gen_random_uuid()::text,'-',''),2),$3,$3,false,
               1,0,gen_random_uuid(),gen_random_uuid() FROM platform.active_release_pointers p WHERE p.release_id=$4 RETURNING *)
           INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
             SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,'CAD',i.import_id,1,$3,$5,$6 FROM i RETURNING line_id AS id`,
          [
            company,
            w.accounts.get(`${company} ${account}`)!,
            DAY,
            w.releaseId,
            amount,
            words,
          ],
        );
        return made!.id;
      };
      const rows = async (company: string = COMPANY) =>
        (
          await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              readSourceView(
                w.app.runtime.queryGateway,
                view as never,
                LIST,
                'All',
                company,
              ),
          )
        ).rows;
      const scope = await w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
          Promise.resolve(
            readCompiledSurfaceDataBinding(
              view as never,
              readCompiledSurfaceManifest(view as never).surfaces.find(
                ({ surfaceId }) => surfaceId === LIST,
              )!,
            ).query.legalEntityScope!.operand.parameterId,
          ),
      );
      const address = `${w.app.baseUrl}/?${new URLSearchParams({ surface: LIST, [scope]: COMPANY }).toString()}`;
      const page = async (form?: Readonly<Record<string, string>>) => {
        const answer = await fetch(address, {
          headers: {
            cookie: 'northstar-demo-actor=manager',
            ...(form && { origin: w.app.baseUrl }),
          },
          ...(form && { method: 'POST', body: new URLSearchParams(form) }),
        });
        return { status: answer.status, html: await answer.text() };
      };
      const presses = tickPresses(page, BUTTON);

      await f.write(COMPANY, before(40), [
        ['1010', 'D', 900_000],
        ['3000', 'C', 900_000],
      ]);
      const rope = await w.supplier('Rope Maker');
      const sail = await w.supplier('Sail Loft');
      await w.bill(rope, 'Rope', '610', DAY);
      await w.bill(sail, 'Sails', '720', DAY);
      await w.bill(sail, 'Patches', '55', DAY);
      await w.bill(rope, 'Twine', '55', DAY);
      const paid = {
        rope: await line('1010', -61_000, 'ROPE MAKER 04'),
        sail: await line('1010', -72_000, 'SAIL LOFT'),
        out: await line('1010', -40_000, 'TRANSFER TO TILL'),
        two: await line('1010', -5_500, 'SOMETHING FOR 55'),
        none: await line('1010', -12_345, 'NOBODY KNOWS'),
      };
      const into = await line('1000', 40_000, 'FROM BANK');
      const all = Object.values(paid);

      await t.test(
        'each open line says its best guess, how sure it is and why',
        async () => {
          const found = new Map((await rows()).map((one) => [one.rowId, one]));
          assert.equal(found.size, 6);
          const says = (id: string) => {
            const { text } = found.get(id)!;
            return [BANK_FITS.guess, BANK_FITS.sure, BANK_FITS.why].map(
              (column) => text[column] ?? '',
            );
          };
          const [guess, sure, why] = says(paid.rope);
          assert.match(guess!, /^Rope Maker, [\w-]+, not paid yet$/u);
          assert.equal(sure, 'Fits exactly');
          assert.match(why!, /It fits/u);
          assert.deepEqual(says(paid.out).slice(0, 2), [
            'To your account 1000 Till',
            'Fits exactly',
          ]);
          assert.deepEqual(says(into).slice(0, 2), [
            'From your account 1010 Bank',
            'Fits exactly',
          ]);
          assert.match(says(paid.two)[2]!, /2 answers fit this amount/u);
          assert.equal(
            found.get(paid.two)!.values[BANK_FITS.others],
            '1',
            'the other answer is not counted',
          );
          assert.deepEqual(says(paid.none).slice(0, 2), ['', 'Nothing fits']);
          assert.equal(found.get(paid.none)!.values[BANK_FITS.left], '-123.45');
        },
      );

      await t.test(
        'another company sees none of them, and nothing was matched by looking',
        async () => {
          const other = await f.company('SHED', 'Boat Shed Ltd');
          await line('1010', 100, 'OF THE SHED', other);
          assert.deepEqual(
            (await rows(other)).map(({ text }) => text[BANK_FITS.words]),
            ['OF THE SHED'],
          );
          assert.equal((await rows()).length, 6);
        },
      );

      await t.test(
        'of the ticked what is exact is matched with one yes, and the rest is named with its reason',
        async () => {
          const html = (await page()).html;
          assert.equal(Object.keys(tickBoxes(html, all)).length, all.length);
          const at = (await g.entries()).length;
          const read = await presses.read(all);
          const said = pageText(read.html);
          assert.match(said, /ROPE MAKER 04, -610\.00/u, said.slice(-2500));
          assert.match(said, /2 answers fit this amount/u);
          assert.match(said, /Nothing that is open fits this amount/u);
          assert.equal((await g.entries()).length, at, 'the review posted');
          const form = presses.yes(read);
          const done = pageText((await page(form)).html);
          assert.match(done, /The line is matched/u, done.slice(-2500));
          assert.match(done, /Both lines are matched/u, done.slice(-2500));
          // Two payments, and the journal between the two accounts.
          assert.equal((await g.entries()).length, at + 3);
          await page(form);
          assert.equal((await g.entries()).length, at + 3, 'it was done twice');
          assert.deepEqual(
            (await rows()).map(({ text }) => text[BANK_FITS.words]).sort(),
            ['NOBODY KNOWS', 'SOMETHING FOR 55'],
          );
        },
      );

      await t.test(
        'both sides of one transfer ticked: one entry, and the second is told that it went with the first',
        async () => {
          const both = [
            await line('1010', -33_000, 'TRANSFER TO TILL AGAIN'),
            await line('1000', 33_000, 'FROM BANK AGAIN'),
          ];
          const at = (await g.entries()).length;
          const form = presses.yes(await presses.read(both));
          const done = pageText((await page(form)).html);
          assert.match(done, /Both lines are matched/u, done.slice(-2500));
          assert.match(
            done,
            /This line is matched, together with the other line of the same transfer/u,
            done.slice(-2500),
          );
          assert.equal((await g.entries()).length, at + 1);
          assert.ok(!(await rows()).some(({ rowId }) => both.includes(rowId)));
        },
      );

      await t.test(
        'two lines of two accounts that fit one bill: it is paid once, and the second stays open',
        async () => {
          await w.bill(rope, 'Anchor', '815', DAY);
          const both = [
            await line('1010', -81_500, 'ROPE MAKER 05'),
            await line('1000', -81_500, 'ROPE MAKER 06'),
          ];
          const at = (await g.entries()).length;
          const read = await presses.read(both);
          const form = presses.yes(read);
          const done = pageText((await page(form)).html);
          assert.match(done, /The line is matched/u, done.slice(-2500));
          assert.match(
            done,
            /Not done .*ROPE MAKER 06, -815\.00 : Nothing that is open fits this amount/u,
            done.slice(-2500),
          );
          assert.equal((await g.entries()).length, at + 1);
          assert.equal(
            (await rows()).filter(({ rowId }) => both.includes(rowId)).length,
            1,
          );
        },
      );

      await t.test('a page of fifty lines is there in seconds', async () => {
        for (let n = 0; n < 50; n += 1) {
          await f.write(COMPANY, DAY, [
            ['1010', 'D', 20_000 + n * 7],
            ['4000', 'C', 20_000 + n * 7],
          ]);
          await line('1010', 20_000 + n * 7, `CARD TAKINGS ${String(n)}`);
        }
        const began = performance.now();
        const found = await rows();
        const took = performance.now() - began;
        assert.ok(found.length >= 52);
        t.diagnostic(
          `${String(found.length)} lines: ${String(Math.round(took))} ms`,
        );
        assert.ok(took < 5000, `it took ${String(Math.round(took))} ms`);
        assert.equal(
          found.filter(({ text }) => /no time/u.test(text[BANK_FITS.why] ?? ''))
            .length,
          0,
        );
      });
    });
  },
);
