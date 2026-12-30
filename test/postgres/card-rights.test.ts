// postgres-suite: postgres-868 (estimate 55 s)
/**
 * CARD-1, asked of the ledger itself, past every page: who sees which line, who puts a
 * record on it, and that one purchase never stands in the books twice. Every case stands
 * by itself, so that a control reddens what it breaks and nothing else.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { BANK_PAPERS } from '../../packages/canonical-model/src/standing-open-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BILL,
  HELD,
  KEPT_BY,
  RECONCILE,
  SLIP,
  withCards,
} from '../helpers/card-lines-world.js';
import { firstOf, NS } from '../helpers/monthly-books-world.js';

const day = (of: number) =>
  `${firstOf(-1).slice(0, 8)}${String(of).padStart(2, '0')}`;

test(
  'the ledger says whose lines they are, and what goes on them',
  { timeout: 600_000 },
  async (t) => {
    await withCards('card-rights', async (w) => {
      const ben = await w.person('Ben Okafor', 'buyer');
      const ida = await w.person('Ida Holm');
      const [{ fence }] = (await w.asOwner<{ fence: string }>(
        'SELECT fence::text AS fence FROM platform.active_release_pointers WHERE release_id=$1',
        [w.releaseId],
      )) as [{ fence: string }];
      /** An account of its own with lines, held by Ben from the fifth on. */
      let codes = 2200;
      const card = async (
        by: string | null = ben,
        company = COMPANY as string,
      ) => {
        const code = String((codes += 1));
        const accountId = await w.account(
          code,
          'other_current_liability',
          `Card ${code}`,
          company,
        );
        await w.asOwner(
          `INSERT INTO platform.bank_statement_accounts (tenant_id,environment_id,company_id,account_id,principal_id)
             SELECT p.tenant_id,p.environment_id,$1,$2,gen_random_uuid() FROM platform.active_release_pointers p WHERE p.release_id=$3`,
          [company, accountId, w.releaseId],
        );
        const record = await w.held(`Card ${code}`, by, company);
        const line = async (on: string, amount: number, words: string) =>
          (
            await w.asOwner<{ id: string }>(
              `WITH i AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
                   first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
                 SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,'CAD','file','card.csv',repeat(replace(gen_random_uuid()::text,'-',''),2),$3::date,$3::date,false,1,0,gen_random_uuid(),gen_random_uuid()
                   FROM platform.active_release_pointers p WHERE p.release_id=$6 RETURNING *)
               INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
                 SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,'CAD',i.import_id,1,$3::date,$4,$5 FROM i RETURNING line_id AS id`,
              [company, accountId, on, amount, words, w.releaseId],
            )
          )[0]!.id;
        if (by)
          await w.asOwner(
            `INSERT INTO platform.bank_account_holders (tenant_id,environment_id,company_id,account_id,entity_id,record_id,relation_id,person_id,from_day,principal_id,invocation_id)
               SELECT p.tenant_id,p.environment_id,$1,$2,$3,$4,$5,$6,$7::date,gen_random_uuid(),gen_random_uuid()
                 FROM platform.active_release_pointers p WHERE p.release_id=$8`,
            [
              company,
              accountId,
              `${NS}:entity.${HELD}`,
              record,
              KEPT_BY,
              by,
              day(5),
              w.releaseId,
            ],
          );
        return { code, record, line };
      };
      /** Puts a record on a line as this person: `done`, or what is refused. */
      const put = (
        actor: string,
        type: string,
        record: string,
        line: string,
        company = COMPANY as string,
      ) =>
        w
          .asked(
            actor,
            'SELECT platform.bank_paper_apply($1,$2,$3,$4,$5,$6,$7)',
            [
              company,
              w.releaseId,
              fence,
              `${NS}:operation.${type}_update`,
              record,
              JSON.stringify({ act: 'tied', lineId: line }),
              randomUUID(),
            ],
          )
          .then(
            () => 'done',
            (error: unknown) => (error as Error).message,
          );
      const told = async (actor: string, words: string) =>
        (await w.said(actor)).filter((one) => one.startsWith(words)).length;
      const holds = (left: readonly string[] = []) =>
        w.g.holds('buyer', COMPANY, [RECONCILE, ...left]);
      await holds();

      await t.test('the list tells a holder their own days alone', async () => {
        const [mine, other] = [await card(), await card(null)];
        await mine.line(day(6), -500, 'Mine');
        await mine.line(day(4), -500, 'Earlier');
        await other.line(day(6), -500, 'Others');
        assert.deepEqual(
          [
            await told('buyer', 'Mine'),
            await told('buyer', 'Earlier'),
            await told('buyer', 'Others'),
          ],
          [1, 0, 0],
          'a holder was told lines that are not theirs',
        );
        assert.equal(await told('manager', 'Earlier'), 1);
      });

      await t.test(
        'a holder puts a record on their own line, and on no other',
        async () => {
          const [mine, other] = [await card(), await card(null)];
          const slip = await w.slip('Slip', null, null);
          const refused = 'bank.lineNotThere';
          assert.equal(
            await put('buyer', SLIP, slip, await mine.line(day(4), -1, 'a')),
            refused,
          );
          assert.equal(
            await put('buyer', SLIP, slip, await other.line(day(6), -1, 'b')),
            refused,
          );
          assert.equal(await put('buyer', SLIP, slip, randomUUID()), refused);
          assert.equal(
            await put('buyer', SLIP, slip, await mine.line(day(6), -1, 'c')),
            'done',
          );
        },
      );

      await t.test('a line of another company is not there', async () => {
        const shed = await w.f.company('SHED', 'Tool Shed');
        const theirs = await w.slip('Slip', null, null, shed);
        const line = await (await card(null)).line(day(6), -1, 'ours');
        assert.equal(
          await put('manager', SLIP, theirs, line, shed),
          'bank.lineNotThere',
        );
        // Nor does our record go through the other company, or theirs through ours.
        assert.equal(
          await put('manager', SLIP, theirs, line),
          'ledger.unavailable',
        );
      });

      await t.test(
        'who may not change the record puts it nowhere',
        async () => {
          const line = await (await card()).line(day(6), -1, 'closed');
          const slip = await w.slip('Slip', null, null);
          await holds([`${NS}:permission.${SLIP}_update`]);
          try {
            assert.equal(
              await put('buyer', SLIP, slip, line),
              'ledger.unavailable',
            );
          } finally {
            await holds();
          }
        },
      );

      await t.test(
        'whoever edits the record gives nobody a line, not even themselves',
        async () => {
          const idas = await card(ida);
          await idas.line(day(6), -500, 'Of Ida');
          assert.equal(await told('buyer', 'Of Ida'), 0);
          await w.names(idas.record, ben);
          assert.equal(
            await told('buyer', 'Of Ida'),
            0,
            'an edited link showed somebody a line',
          );
          const bens = await card();
          await bens.line(day(6), -500, 'Of Ben');
          assert.equal(await told('buyer', 'Of Ben'), 1);
          await w.names(bens.record, ida);
          assert.equal(await told('buyer', 'Of Ben'), 0);
          await w.names(bens.record, ben);
          assert.equal(await told('buyer', 'Of Ben'), 1);
          // A record that was removed holds nothing.
          await w.pool.query(
            `UPDATE ${w.table(`${NS}:entity.${HELD}`).name} SET archived_at = clock_timestamp() WHERE record_id = $1`,
            [bens.record],
          );
          assert.equal(await told('buyer', 'Of Ben'), 0);
        },
      );

      await t.test(
        'who may not open the paper reads that it is there, and not what it is called',
        async () => {
          const line = await (await card()).line(day(6), -1, 'Closed paper');
          const slip = await w.slip('Nobody reads this', null, null);
          assert.equal(await put('manager', SLIP, slip, line), 'done');
          await w.photo(SLIP, slip);
          await holds([`${NS}:permission.${SLIP}_read`]);
          try {
            const [row] = (await w.papers('buyer')).filter(
              ({ text }) => text[BANK_PAPERS.words] === 'Closed paper',
            );
            assert.equal(row!.text[BANK_PAPERS.paper], 'There');
            assert.doesNotMatch(JSON.stringify(row), /Nobody reads this/u);
            const page = await w.visit(
              w.recordUrl(SLIP, slip),
              undefined,
              'buyer',
            );
            assert.doesNotMatch(page.html, /Nobody reads this/u);
          } finally {
            await holds();
          }
        },
      );

      await t.test('only who may match says whose an account is', async () => {
        const { record, code } = await card(null);
        const form = await w
          .press(HELD, 'sayHolder', record, { actor: 'buyer' })
          .review({
            account: w.accounts.get(`${COMPANY} ${code}`)!,
            link: KEPT_BY,
            from: day(1),
          });
        assert.doesNotMatch(form.html, /data-step-review/u);
      });

      /** A line booked as rent, and a bill of the same amount in the books. */
      const twice = async (words: string) => {
        const at = await card(null);
        const line = await at.line(day(6), -4400, words);
        const bill = await w.bill(
          await w.supplier(`Shop ${words}`),
          words,
          '44',
          day(6),
        );
        await w.f.write(COMPANY, day(6), [
          ['6000', 'D', 4400],
          [at.code, 'C', 4400],
        ]);
        return { line, bill };
      };
      await t.test(
        'a paper in the books goes on no line that is booked already',
        async () => {
          const { line, bill } = await twice('Booked first');
          assert.match(await w.match(line, ['-44.00']), /The line is matched/u);
          assert.match(
            await put('manager', BILL, bill, line),
            /^bank\.countsTwice: \d+ \d+$/u,
          );
        },
      );
      await t.test(
        'a line with a paper in the books is not booked by something else',
        async () => {
          const { line, bill } = await twice('Paper first');
          assert.equal(await put('manager', BILL, bill, line), 'done');
          assert.match(
            await w.match(line, ['-44.00']),
            /one purchase would be there twice/u,
          );
        },
      );
    });
  },
);
