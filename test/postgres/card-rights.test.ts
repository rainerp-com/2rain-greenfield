// postgres-suite: postgres-205 (estimate 55 s)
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
  PARTY,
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

      /** What the ledger tells of the lines for a record; null for nothing. */
      const looked = async (
        actor: string,
        ask: Readonly<Record<string, unknown>>,
      ) =>
        (
          await w.asked<{
            told: {
              booked?: string | null;
              lines?: readonly { lineId: string; twice: string | null }[];
            } | null;
          }>(actor, 'SELECT platform.bank_paper_lookup($1,$2,$3,$4) AS told', [
            COMPANY,
            w.releaseId,
            fence,
            JSON.stringify(ask),
          ])
        )[0]!.told;
      const sayer = (actor: string, args: Readonly<Record<string, unknown>>) =>
        w.principalOf(actor).then((principal) =>
          w
            .asOwner(
              `SELECT north_star_internal.bank_say_holder($1,$2,$3,gen_random_uuid())
                 FROM (SELECT set_config('north_star.principal_id',$4,true) OFFSET 0) who`,
              [COMPANY, w.releaseId, JSON.stringify(args), principal],
            )
            .then(
              () => 'done',
              (error: unknown) => (error as Error).message,
            ),
        );
      /** Whom the login of the buyer belongs to. */
      const linked = async (person: string) => {
        const principal = await w.principalOf('buyer');
        await w.pool.query(
          'UPDATE platform.staff_record_links SET unlinked_at=now(), unlinked_by=principal_id WHERE principal_id=$1 AND unlinked_at IS NULL',
          [principal],
        );
        await w.pool.query(
          `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
             VALUES($1,$2,$3,$4,$5,$3)`,
          [w.tenantId, w.environmentId, principal, PARTY, person],
        );
      };
      const accountOf = (code: string) => w.accounts.get(`${COMPANY} ${code}`)!;

      await t.test(
        'the day between two holders: each is told their own days, on the list and for a paper',
        async () => {
          const at = await card();
          const lines = [
            await at.line(day(7), -700, 'Between 7'),
            await at.line(day(8), -800, 'Between 8'),
          ];
          const next = await w.held('Next holder', ida);
          assert.equal(
            await sayer('manager', {
              act: 'sayHolder',
              bankAccountId: accountOf(at.code),
              entityId: `${NS}:entity.${HELD}`,
              recordId: next,
              relationId: KEPT_BY,
              personId: ida,
              fromDay: day(8),
            }),
            'done',
          );
          const slip = await w.slip('Between', null, null);
          const both = async (actor: string) => {
            const list = (await w.said(actor))
              .filter((one) => one.startsWith('Between'))
              .map((one) => one.split(' |')[0]);
            const paper = (await looked(actor, {
              paper: { entityId: `${NS}:entity.${SLIP}`, recordId: slip },
            }))!.lines!.map(({ lineId }) => lines.indexOf(lineId));
            return [list, paper.filter((one) => one >= 0).sort()];
          };
          assert.deepEqual(await both('buyer'), [['Between 7'], [0]]);
          // The next holder signs in.
          await linked(ida);
          try {
            assert.deepEqual(await both('buyer'), [['Between 8'], [1]]);
          } finally {
            await linked(ben);
          }
          assert.deepEqual(await both('manager'), [
            ['Between 7', 'Between 8'],
            [0, 1],
          ]);
        },
      );

      await t.test(
        'an account that was handed back is held by nobody from that day',
        async () => {
          const at = await card();
          await at.line(day(9), -900, 'Handed 9');
          await at.line(day(10), -1000, 'Handed 10');
          assert.equal(await told('buyer', 'Handed'), 2);
          const nobody = {
            act: 'sayHolder',
            bankAccountId: accountOf(at.code),
            fromDay: day(10),
          };
          assert.equal(await sayer('manager', nobody), 'done');
          assert.equal(await sayer('manager', nobody), 'bank.accountHeld');
          assert.equal(await told('buyer', 'Handed 9'), 1);
          assert.equal(await told('buyer', 'Handed 10'), 0);
          assert.ok(
            (await w.said()).includes('Handed 10 | -10.00 CAD | - | Missing'),
          );
          // Half a holder is none.
          assert.equal(
            await sayer('manager', {
              ...nobody,
              fromDay: day(12),
              personId: ben,
            }),
            'ledger.invalidOperation',
          );
        },
      );

      await t.test(
        'who left the company, and whose login is closed, sees nothing',
        async () => {
          const at = await card();
          const line = await at.line(day(6), -600, 'Left');
          const slip = await w.slip('Left', null, null);
          const elsewhere = await w.f.company('YARD', 'Boat Yard');
          assert.deepEqual(await looked('buyer', { may: true }), {});
          await w.g.holds('buyer', elsewhere, [RECONCILE]);
          try {
            assert.equal(
              await looked('buyer', { may: true }),
              null,
              'who works here no more was told lines',
            );
          } finally {
            await holds();
          }
          assert.deepEqual(await looked('buyer', { may: true }), {});
          const login = async (status: string) =>
            w.pool.query(
              'UPDATE platform.staff_accounts SET status=$2 WHERE principal_id=$1',
              [await w.principalOf('buyer'), status],
            );
          await login('inactive');
          try {
            assert.equal(await looked('buyer', { may: true }), null);
            assert.equal(
              await put('buyer', SLIP, slip, line),
              'bank.lineNotThere',
            );
          } finally {
            await login('active');
          }
          assert.equal(await put('buyer', SLIP, slip, line), 'done');
        },
      );

      await t.test(
        'a file comes again: the number says which of two alike it is, and no number says none',
        async () => {
          await w.lined('2901', 'other_current_liability');
          const alike = (from: number, numbers: boolean) =>
            [from, from + 1].map(
              (one) =>
                [
                  day(6),
                  -450,
                  'Coffee',
                  ...(numbers ? [`N${String(one)}`] : []),
                ] as [string, number, string, string?],
            );
          const goes = (lines: readonly string[]) =>
            w.asOwner(
              `UPDATE platform.bank_lines SET live=false, gone_reason='takenBack', gone_principal_id=gen_random_uuid(),
                   gone_invocation_id=gen_random_uuid(), gone_at=clock_timestamp() WHERE line_id = ANY($1::uuid[])`,
              [lines],
            );
          const on = async (slip: string) =>
            (
              await w.asOwner<{ line: string }>(
                `SELECT line_id AS line FROM north_star_internal.bank_papers($1,$2,NULL,$3)`,
                [w.releaseId, COMPANY, slip],
              )
            ).map(({ line }) => line);
          /** Asked of one line, it is the same answer. */
          const has = async (line: string) =>
            (
              await w.asOwner<{ record: string }>(
                `SELECT record_id AS record FROM north_star_internal.bank_papers($1,$2,ARRAY[$3::uuid],NULL)`,
                [w.releaseId, COMPANY, line],
              )
            ).map(({ record }) => record);
          const slip = await w.slip('Coffee', null, null);
          const old = await w.lines('2901', alike(1, true));
          assert.equal(await put('manager', SLIP, slip, old[0]!), 'done');
          await goes(old);
          assert.deepEqual(await on(slip), []);
          const again = await w.lines('2901', alike(1, true));
          assert.deepEqual(await on(slip), [again[0]]);
          assert.deepEqual(await has(again[0]!), [slip]);
          assert.deepEqual(await has(again[1]!), []);

          // Without numbers two fit, and none is taken for it.
          await w.lined('2902', 'other_current_liability');
          const second = await w.slip('Coffee 2', null, null);
          const plain = await w.lines('2902', alike(1, false));
          assert.equal(await put('manager', SLIP, second, plain[0]!), 'done');
          await goes(plain);
          const more = await w.lines('2902', alike(1, false));
          assert.deepEqual(await on(second), []);
          assert.deepEqual(await has(more[0]!), []);

          // One that stood beside it is another purchase.
          await w.lined('2903', 'other_current_liability');
          const third = await w.slip('Coffee 3', null, null);
          const [first] = await w.lines('2903', [[day(6), -450, 'Coffee']]);
          const [beside] = await w.lines('2903', [[day(6), -450, 'Coffee']]);
          assert.equal(await put('manager', SLIP, third, first!), 'done');
          await goes([first!]);
          assert.deepEqual(await on(third), []);
          assert.deepEqual(await has(beside!), []);
        },
      );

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
        'a holder is told that the line cannot take the paper, and no number of the books',
        async () => {
          const at = await card();
          const line = await at.line(day(6), -4400, 'Told no number');
          const free = await at.line(day(7), -4400, 'Free one');
          const bill = await w.bill(
            await w.supplier('Shop told no number'),
            'Told no number',
            '44',
            day(6),
          );
          await w.f.write(COMPANY, day(6), [
            ['6000', 'D', 4400],
            [at.code, 'C', 4400],
          ]);
          const by = await w.entryOf();
          assert.match(await w.matchEntries(line, [by]), /is matched/u);
          assert.equal(
            await put('buyer', BILL, bill, line),
            'bank.paperNotNow',
            'the act told a holder a number',
          );
          const ask = {
            paper: { entityId: `${NS}:entity.${BILL}`, recordId: bill },
          };
          const mine = (await looked('buyer', ask))!;
          assert.equal(mine.booked, null, 'the ledger told a holder a number');
          assert.deepEqual(
            [line, free].map(
              (one) => mine.lines!.find(({ lineId }) => lineId === one)?.twice,
            ),
            ['no', null],
            'the ledger told a holder a number',
          );
          const tie = w.press(BILL, 'tieToLine', bill, { actor: 'buyer' });
          const number = /entry \d|in the books/iu;
          assert.doesNotMatch((await tie.open()).text, number);
          const refused = await tie.review({ line });
          assert.match(
            refused.text,
            /This line cannot take this paper now\. Ask who matches the bank/u,
          );
          assert.doesNotMatch(refused.text, number);
          const { review, done } = await w.agreed(tie, { line: free });
          assert.doesNotMatch(review.text, number);
          assert.match(done.text, /is on its line/u);
          // Who matches the bank reads both.
          assert.equal(
            await put('manager', BILL, bill, line),
            `bank.countsTwice: ${by} ${await w.entryOf(bill)}`,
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

      // Last: a tick that was given once is a right that `holds` gives again.
      await t.test(
        'who only prepares the month matches lines, and does not say whose an account is',
        async () => {
          const at = await card(null);
          await at.line(day(6), -600, 'By the tick');
          const record = await w.held('By the tick', ben);
          const args = {
            act: 'sayHolder',
            bankAccountId: accountOf(at.code),
            entityId: `${NS}:entity.${HELD}`,
            recordId: record,
            relationId: KEPT_BY,
            personId: ben,
            fromDay: day(1),
          };
          await w.g.holds('buyer', COMPANY, [RECONCILE], ['prepares_month']);
          try {
            assert.equal(await told('buyer', 'By the tick'), 1);
            assert.equal(
              await sayer('buyer', args),
              'ledger.unavailable',
              'the tick said whose lines they are',
            );
          } finally {
            await holds();
          }
          assert.equal(await sayer('manager', args), 'done');
        },
      );
    });
  },
);
