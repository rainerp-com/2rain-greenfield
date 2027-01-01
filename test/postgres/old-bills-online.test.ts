// postgres-suite: postgres-207 (estimate 45 s)
/** ADOPT-JOIN-1, by the reader of ADOPT-4: an online payment under way when the first day comes, and when its older paper is made void. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { firstOf, NS } from '../helpers/monthly-books-world.js';
import {
  PAPER,
  refusal,
  withOnlinePayments,
} from '../helpers/online-payment-world.js';
import { NORTH_PAY, StandInService } from '../helpers/payment-stand-ins.js';
import { MOORING } from '../helpers/write-off-designs.js';

test('ADOPT-JOIN-1, old bills online', { timeout: 560_000 }, (t) =>
  withOnlinePayments('read-adopt-4-online', async (w) => {
    await w.mayConnect();
    await w.mayAsk();
    await w.named('manager', 'Robin Hale');
    const customer = await w.supplier('Ada Moss');
    const own = (l: string) => `${NS}:field.legal_entity_${l}`;
    const begun = (at: string, day: string | null) =>
      w.asOwner('SELECT north_star_internal.ledger_set_books_start($1,$2)', [
        at,
        day,
      ]);
    const revision = async (id: string) =>
      Number(
        (
          await w.pool.query<{ r: string }>(
            `SELECT revision AS r FROM ${w.table(PAPER).name} WHERE record_id=$1`,
            [id],
          )
        ).rows[0]!.r,
      );
    const voidIt = async (id: string) =>
      w.world
        .invoke(`${MOORING}_action_void`, {
          recordId: id,
          expectedRevision: await revision(id),
          arguments: {},
        } as never)
        .then((d) => d.outcome, refusal);
    for (const way of [
      'day comes, then paid',
      'void, then paid',
      'day comes, void, then paid',
    ])
      await t.test(way, async () => {
        const at = randomUUID();
        await w.g.done('legal_entity_create', {
          recordId: at,
          relations: {},
          values: {
            [own('code')]: way.slice(0, 3) + String(way.length),
            [own('name')]: 'Harbour ' + way,
            [own('is_default')]: false,
            [own('status')]: `${NS}:option.legal_entity_status_active`,
          },
        });
        await w.openBooks(at, firstOf(2));
        const to = await w.connect(new StandInService(NORTH_PAY), {
          company: at,
        });
        const paper = await w.invoice(customer, '500', at);
        const stand = (await w.review(paper, { company: at }))!;
        assert.equal(stand.refused, null);
        const id = await w.open(to, paper, 50000, {
          company: at,
          revision: stand.revision,
        });
        await w.work(to.there);
        const page = [...to.there.pages.values()].find((p) => p.key === id)!;
        if (way.startsWith('day')) await begun(at, firstOf(-1));
        if (way.includes('void'))
          t.diagnostic(`${way}: void ${await voidIt(paper)}`);
        const made = to.there.pay(page, { fee: 100n });
        await w.tell(to, to.there.tell(made));
        await w.work(to.there);
        await w.wait(1, to);
        await w.work(to.there);
        t.diagnostic(
          `${way}: link ${JSON.stringify(await w.link(id))}; stand ${JSON.stringify(await w.review(paper, { company: at }))}`,
        );
        const mine = (await w.payments()).filter((p) => p.link_id === id);
        t.diagnostic(JSON.stringify(mine));
        assert.deepEqual(
          mine.map((p) => [p.state, p.amount]),
          [['confirmed', '50000']],
          'money that came is lost',
        );
      });
  }),
);
