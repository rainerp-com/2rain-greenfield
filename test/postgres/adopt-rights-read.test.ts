// postgres-suite: postgres-540 (estimate 108 s)
/** ADOPT-JOIN-1, by the reader of ADOPT-2: what somebody learns who sees only a part, and a yes that sleeps. */
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  type Answered,
  ledgerOf,
  withHarbour,
} from '../helpers/older-papers-harbour.js';
import { NO_TAX } from '../helpers/older-papers-act.js';
import { BILL, INVOICE, NS, PAYMENT } from '../helpers/older-papers-world.js';

test(
  'who sees a part, and a yes that sleeps',
  { timeout: 900_000 },
  async (t) => {
    await withHarbour('read-adopt-rights', async (w) => {
      const l = ledgerOf(t);
      const [ash, elm, hid] = [
        await w.supplier('Ash'),
        await w.supplier('Elm Secret Supply'),
        await w.supplier('Yew'),
      ];
      const brief = (a: Answered) => ({
        kind: a.kind,
        reason: a.reason,
        sentence: a.sentence,
        says: a.says,
        left: a.left,
        stopped: a.stopped,
      });
      const buyer = await w.as('buyer', (view) =>
        Promise.resolve(view.principalId as string),
      );
      const grant = (right: string, on: boolean, at: string) =>
        w.pool.query(
          `UPDATE platform.current_policy_permission_grants g SET revoked_at=${on ? 'NULL' : 'clock_timestamp()'} FROM platform.current_policy_memberships m
      WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id) AND m.principal_id=$1 AND m.legal_entity_id=$2 AND g.permission_id=$3`,
          [buyer, at, right],
        );
      await t.test(
        'a kind that is not read: the list, the plan, the refusals, the names',
        async () => {
          const at = await w.company('PART');
          await w.warden('buyer', at);
          const inv = [INVOICE, await w.paper(at, INVOICE, ash, '30')] as const;
          const bill = [BILL, await w.paper(at, BILL, elm, '80')] as const;
          const bill2 = [
            BILL,
            await w.paper(at, BILL, elm, '7777.77'),
          ] as const;
          const secrets = [
            bill[1],
            bill2[1],
            await w.number(bill),
            await w.number(bill2),
            elm,
            'Secret',
            '7777',
            '7857',
            '7,777',
            '7,857',
            `${NS}:entity.${BILL}`,
          ];
          const clean = (x: unknown, what: string) =>
            l.same(
              secrets.filter((s) => JSON.stringify(x).includes(s)),
              [],
              `nothing of the bills in ${what}`,
            );
          const early = await w.list(at, 'buyer');
          clean(early.rows, 'the list without books');
          l.told('untold', early.untold);
          clean(await w.look(at, NO_TAX, 'buyer'), 'the button without books');
          await w.begin(at);
          clean((await w.list(at, 'buyer')).rows, 'the list');
          const review = await w.look(at, NO_TAX, 'buyer');
          clean(review, 'the plan');
          l.told('plan', review.lines);
          // Two accounts for suppliers, a name that is gone: whatever is in the way of a bill is not told.
          const second = randomUUID();
          await w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [
              at,
              second,
              '2001',
              'northstar.ledger:role.payable',
              'Suppliers abroad',
            ],
          );
          await w.party(elm, true);
          clean(
            await w.look(at, NO_TAX, 'buyer'),
            'the plan with a bill in the way',
          );
          const { done } = await w.bringAll(at, NO_TAX, 'buyer');
          clean(done, 'what is done');
          l.told('done', brief(done));
          l.same(
            await w.tie(at),
            { papers: 3_000, account: 3_000 },
            'the invoice alone',
          );
          await w.party(elm, false);
          void inv;
          // Somebody with every right brings the bills in; the other now reads the accounts, never the papers.
          await w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,false)',
            [
              at,
              second,
              '2001',
              'northstar.ledger:role.payable',
              'Suppliers abroad',
            ],
          );
          await w.bringAll(at);
          await w.paper(at, INVOICE, ash, '1', {}).catch(() => undefined);
          l.told(
            'what the buyer reads when all is in',
            ((await w.look(at, NO_TAX, 'buyer')) as Answered).says,
          );
        },
      );
      await t.test(
        'a right goes and comes back, and a paper changed meanwhile',
        async () => {
          const at = await w.company('SLEEP');
          await w.warden('buyer', at);
          const one = [INVOICE, await w.paper(at, INVOICE, ash, '30')] as const;
          const two = [INVOICE, await w.paper(at, INVOICE, hid, '50')] as const;
          const pay = [PAYMENT, await w.paper(at, PAYMENT, hid, '20')] as const;
          await w.begin(at);
          const review = await w.look(at, NO_TAX, 'buyer');
          const key = randomUUID();
          await w.agreeAs('buyer', at, review, key);
          const on = async (what: string) => {
            let a: unknown;
            try {
              a = brief(await w.say(at, review, { key, actor: 'buyer' }));
            } catch (e) {
              a = String(e).slice(0, 300);
            }
            l.told(what, a);
            return a;
          };
          // Asleep: the right to set up the books is away, and one group changes meanwhile.
          await grant('northstar.ledger:permission.books_configure', false, at);
          await on('asleep');
          l.same(await w.entriesOf(at), 0, 'nothing while it sleeps');
          await w.use(pay, [two[1], '20']);
          await grant('northstar.ledger:permission.books_configure', true, at);
          for (const right of [
            `${NS}:permission.${INVOICE}_action_issue`,
            `${NS}:permission.${INVOICE}_read`,
          ]) {
            await grant(right, false, at);
            const a = await on(`without ${right}`);
            l.same(
              await w.entriesOf(at),
              0,
              `no invoice enters without ${right}`,
            );
            const named =
              JSON.stringify(a).includes(await w.number(one)) ||
              JSON.stringify(a).includes(await w.number(two));
            l.told('a number of an invoice is in the answer', named);
            await grant(right, true, at);
          }
          await on('the rights are back, and one group changed');
          const tie = await w.tie(at);
          l.same(
            [tie.papers, tie.papers === tie.account],
            [tie.account, true],
            'papers and account',
          );
          l.same(
            tie,
            { papers: 3_000, account: 3_000 },
            'only the paper that did not change',
          );
          l.same(
            (
              await w.pool.query(
                'SELECT 1 FROM platform.open_item_carry_ins WHERE record_id=$1',
                [two[1]],
              )
            ).rowCount,
            0,
            'the changed paper is not in',
          );
          await w.bringAll(at);
          l.same(
            await w.tie(at),
            { papers: 6_000, account: 6_000 },
            'read again: 30 + 50 - 20',
          );
        },
      );
      await t.test('the right goes while a press is at work', async () => {
        const at = await w.company('GONE');
        await w.warden('buyer', at);
        const one = [INVOICE, await w.paper(at, INVOICE, ash, '10')] as const;
        await w.copies([one], 399);
        await w.begin(at);
        const review = await w.look(at, NO_TAX, 'buyer');
        const press = w.say(at, review, { actor: 'buyer' });
        while ((await w.entriesOf(at)) === 0)
          await new Promise((done) => setTimeout(done, 10));
        await grant('northstar.ledger:permission.books_configure', false, at);
        const done = (await press) as Answered;
        l.told('the right went away', brief(done));
        l.same(done.kind, 'done', 'what came in is told');
        l.same(
          /do not have the right to set up the books any more/u.test(
            String(done.stopped),
          ),
          true,
          'it says that the right is missing',
        );
        const tie = await w.tie(at);
        l.same(
          [tie.papers === tie.account, tie.papers > 0, tie.papers < 400_000],
          [true, true, true],
          'a part is in, and equal',
        );
      });
      l.done();
    });
  },
);
