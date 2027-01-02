// postgres-suite: postgres-635 (estimate 150 s)
/**
 * ADOPT-1 on PostgreSQL: a group enters while, in the same moment, a use is put
 * on, a use is taken off, a paper is made void, the same group is pressed again,
 * another company enters its own, or the press is cut. Whoever comes second is
 * refused or goes on by the rules of the first; papers and account agree always.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  INVOICE,
  PAYMENT,
  saidBy,
  withOlderPapers,
  type Paper,
} from '../helpers/older-papers-world.js';

/** How long the second one waits before it starts, in milliseconds. */
const LAGS = [0, 15, 40, 80, 140] as const;

test(
  'a group enters whole or not at all, whatever is pressed in the same moment',
  { timeout: 900_000 },
  async (t) => {
    await withOlderPapers('adopt-at-once', async (w) => {
      const party = await w.supplier('Party A');
      let n = 0;
      const pair = async (used = true) => {
        n += 1;
        const at = await w.company(`AT${String(n)}`);
        const invoice: Paper = [
          INVOICE,
          await w.paper(at, INVOICE, party, '100'),
        ];
        const payment: Paper = [
          PAYMENT,
          await w.paper(at, PAYMENT, party, '40'),
        ];
        const off = used ? await w.use(payment, [invoice[1], '40']) : null;
        await w.begin(at);
        return { at, invoice, payment, off };
      };
      /** Both started, the second a little later, each order in turn. */
      const race = async (
        first: () => Promise<unknown>,
        second: () => Promise<unknown>,
        lag: number,
        turned: boolean,
      ) => {
        const [a, b] = turned ? [second, first] : [first, second];
        const both = await Promise.all([
          saidBy(a()),
          sleep(lag).then(() => saidBy(b())),
        ]);
        return turned ? both.reverse() : both;
      };
      const rounds = LAGS.flatMap((lag) =>
        [false, true].map((turned) => ({ lag, turned })),
      );
      const agrees = async (at: string, what: string) => {
        const { papers, account } = await w.tie(at);
        assert.equal(papers, account, what);
        return account;
      };

      await t.test('a use is put on while one of its ends enters', async () => {
        const seen = new Set<string>();
        for (const { lag, turned } of rounds) {
          const { at, invoice, payment } = await pair(false);
          const yes = await w.agree(at, [[invoice]]);
          const [entered, used] = await race(
            () => w.enter(at, yes),
            () => w.use(payment, [invoice[1], '40']),
            lag,
            turned,
          );
          const what = `${entered!} | ${used!}`;
          assert.equal(
            [entered, used].filter((one) => one === 'ok').length,
            1,
            `a use lies between a paper that is in and one that is not: ${what}`,
          );
          assert.match(
            what,
            /openItemPost\.carryInRequired|openItemAdopt\.(paperChanged|usedOutside)/u,
          );
          seen.add(entered === 'ok' ? 'entered' : 'used');
          assert.equal(
            await agrees(at, what),
            entered === 'ok' ? 10000 : 0,
            what,
          );
          if (entered !== 'ok') {
            await w.bring(at, [invoice, payment]);
            await w.stands(at, 6000, 'the whole group, with a new yes');
          }
        }
        assert.deepEqual([...seen].sort(), ['entered', 'used']);
      });

      await t.test('a use is taken off while its group enters', async () => {
        for (const { lag, turned } of rounds) {
          const { at, invoice, payment, off } = await pair();
          const yes = await w.agree(at, [[invoice, payment]]);
          const [entered, taken] = await race(
            () => w.enter(at, yes),
            () => off!(),
            lag,
            turned,
          );
          const what = `${entered!} | ${taken!}`;
          if (entered !== 'ok') assert.match(entered!, /openItemAdopt\./u);
          assert.ok([entered, taken].includes('ok'), what);
          assert.equal(
            await agrees(at, what),
            entered === 'ok' ? 6000 : 0,
            what,
          );
          if (entered === 'ok' && taken === 'ok') {
            await w.voidIt(invoice);
            await w.stands(at, -4000, 'the invoice is void');
          }
        }
      });

      await t.test('a paper is made void while it enters', async () => {
        for (const { lag, turned } of rounds) {
          const { at, invoice, payment } = await pair(false);
          const yes = await w.agree(at, [[invoice], [payment]]);
          const [entered, gone] = await race(
            () => w.enter(at, yes),
            () => w.voidIt(invoice),
            lag,
            turned,
          );
          const what = `${entered!} | ${gone!}`;
          // ADOPT-4: before it is in, a void writes no entry and it stays out;
          // behind it, the void takes the entry back.
          assert.equal(gone, 'ok', what);
          if (entered !== 'ok')
            assert.match(entered!, /openItemAdopt\.paperVoid/u, what);
          assert.equal(await agrees(at, what), 0, what);
          assert.equal(await w.entriesOf(at), entered === 'ok' ? 2 : 0, what);
          await w.enter(at, yes, 2);
          await agrees(at, 'the other group');
        }
      });

      await t.test('the same group is pressed twice', async () => {
        for (const { lag } of rounds) {
          const { at, invoice, payment } = await pair();
          const [one, two] = [
            await w.agree(at, [[invoice, payment]]),
            await w.agree(at, [[payment, invoice]]),
          ];
          const said = await race(
            () => w.enter(at, one),
            () => w.enter(at, two),
            lag,
            false,
          );
          assert.equal(
            said.filter((answer) => answer === 'ok').length,
            1,
            `two presses: ${said.join(' | ')}`,
          );
          assert.match(said.join(' '), /openItemAdopt\.alreadyIn/u);
          await w.stands(at, 6000, 'two presses');
          assert.equal(await w.entriesOf(at), 2, 'a paper entered twice');
        }
      });

      await t.test(
        'two companies enter in the same moment, each in its own books',
        async () => {
          const [a, b] = [await pair(), await pair()];
          assert.match(
            await saidBy(w.agree(a.at, [[a.invoice, a.payment, b.invoice]])),
            /openItemAdopt\.paperUnavailable/u,
            'a paper of another company was agreed to',
          );
          const yes = await Promise.all(
            [a, b].map((one) => w.agree(one.at, [[one.invoice, one.payment]])),
          );
          await Promise.all([w.enter(a.at, yes[0]!), w.enter(b.at, yes[1]!)]);
          for (const one of [a, b]) {
            await w.stands(one.at, 6000, 'its own papers');
            assert.equal(await w.entriesOf(one.at), 2);
          }
          const { n: crossed } = await w.one<{ n: number }>(
            `SELECT count(*)::int AS n FROM platform.open_item_carry_ins c JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
              WHERE c.company_id<>x.company_id`,
          );
          assert.equal(crossed, 0);
        },
      );

      await t.test('a press that is cut leaves nothing', async () => {
        const { at, invoice, payment } = await pair();
        const yes = await w.agree(at, [[invoice, payment]]);
        assert.match(
          await saidBy(
            w.enter(at, yes, 1, {
              then: () => Promise.reject(new Error('cut')),
            }),
          ),
          /cut/u,
        );
        // The connection itself ends, behind the entries and before the commit.
        assert.notEqual(
          await saidBy(
            w.enter(at, yes, 1, {
              then: async (client) => {
                const { rows } = await client.query<{ pid: number }>(
                  'SELECT pg_backend_pid() AS pid',
                );
                await w.pool.query('SELECT pg_terminate_backend($1)', [
                  rows[0]!.pid,
                ]);
                await client.query('SELECT 1');
              },
            }),
          ),
          'ok',
        );
        assert.equal(await w.entriesOf(at), 0, 'half a press stands');
        const { n: left } = await w.one<{ n: number }>(
          `SELECT ((SELECT count(*) FROM platform.open_item_carry_ins WHERE record_id=ANY($1))
             +(SELECT count(*) FROM platform.open_item_approval_grants WHERE capability_id LIKE '%open_item_adopt' AND (input->>'recordId')::uuid=ANY($1)))::int AS n`,
          [[invoice[1], payment[1]]],
        );
        assert.equal(left, 0);
        await w.enter(at, yes);
        await w.stands(at, 6000, 'the same yes, pressed again');
      });
    });
  },
);
