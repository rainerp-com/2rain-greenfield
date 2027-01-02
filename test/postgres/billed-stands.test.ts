// postgres-suite: postgres-327 (estimate 130 s)
/**
 * BILLED-STANDS-1 on PostgreSQL: work with something issued and not credited
 * on it is not cancelled, turned back or closed half billed; what a bill
 * rested on stays; shares are taken back last first; and beside an agreed
 * price nothing else is billed. Every step is the operation its page presses.
 */
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billedLines,
  laterSharesStand,
  whatStandsOf,
} from '../../packages/postgres-provider/src/billed-stands.js';
import { invoiceNamed } from '../../packages/postgres-provider/src/docgen-invoiced-guard.js';
import { billsOfReceipt } from '../../packages/postgres-provider/src/press-steps.js';
import { withBillingTwins } from '../helpers/billing-twins.js';
import { entity } from '../helpers/proof-names.js';
import {
  AGREED,
  CREDIT,
  REPAIR,
  STANDS_STEPS,
} from '../helpers/billed-stands-fixture.js';
import { standsWorld } from '../helpers/billed-stands-world.js';
import { BILL, DEAL, SECTION, WORK } from '../helpers/proof2-make-contract.js';
import { refused } from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';

const ONE = [{ name: 'North', agreed: '8000' }] as const;

test('work that is billed stands', { timeout: 1_200_000 }, (t) =>
  withMakeWorld('billed-stands', STANDS_STEPS, async (w) => {
    const o = await standsWorld(w);
    /** A project agreed, its section in work, and its work order. */
    const working = async (name: string) => {
      const deal = await o.deal(name, ONE);
      await o.move(DEAL, deal.id, 'agree');
      const section = deal.sections[0]!;
      const work = await o.startByHand(deal.id, section.id);
      await o.edit(WORK, work, { reason: 'Drawing withdrawn' });
      return { deal: deal.id, section, work };
    };
    const billed = async (
      section: { id: string; line: string },
      upTo: string,
    ) => o.issue((await o.billUpTo(section, upTo)).documentId);
    const names = async (said: string, bill: string) => {
      const number = await o.number(bill);
      assert.match(number, /^B-/u);
      assert.ok(said.includes(`issued bill ${number}`), said);
      assert.match(said, /[Vv]oid/u);
      assert.match(said, /credit/u);
    };

    await t.test('a job with 50.00 issued is not cancelled', async () => {
      const { id } = await o.repair('Pump', ['50']);
      await o.move(REPAIR, id, 'open');
      const bill = (await o.billCosts(id)).documentId;
      // A draft holds nothing back; it is issued here.
      await o.issue(bill);
      const said = await o.go(id, 'cancel');
      assert.notEqual(said, 'done', 'a job with an issued bill was cancelled');
      await names(said, bill);
      assert.equal(await o.state(REPAIR, id), 'open');
      const back = await o.go(id, 'back_to_draft');
      assert.notEqual(back, 'done', 'a billed job was turned back');
      await names(back, bill);
      // Undo: void, and it goes.
      assert.equal(await o.voided(BILL, bill), 'succeeded');
      assert.equal(await o.go(id, 'cancel'), 'done');
    });

    await t.test(
      'while a section is being billed its project is not turned back',
      async () => {
        const deal = await o.deal('Busy', ONE);
        await o.move(DEAL, deal.id, 'agree');
        // Issue holds what it bills so until it commits.
        const other = await o.pool.connect();
        try {
          await other.query('BEGIN');
          await other.query(
            `SELECT 1 FROM ${await o.tableOf(SECTION)} WHERE record_id=$1 FOR SHARE`,
            [deal.sections[0]!.id],
          );
          assert.match(
            await refused(o.move(DEAL, deal.id, 'back_to_quote')),
            /somebody else is working on something that belongs to this record\. Try again\./u,
            'a project was turned back while its section was being billed',
          );
        } finally {
          await other.query('ROLLBACK');
          other.release();
        }
        assert.equal(
          await refused(o.move(DEAL, deal.id, 'back_to_quote')),
          'done',
        );
      },
    );

    await t.test(
      'finished work is reopened, and closed when it is billed',
      async () => {
        const { id } = await o.repair('Hoist', ['50']);
        await o.move(REPAIR, id, 'open');
        await o.issue((await o.billCosts(id)).documentId);
        await o.move(REPAIR, id, 'complete');
        assert.equal(await o.go(id, 'reopen'), 'done');
        await o.move(REPAIR, id, 'complete');
        assert.equal(await o.go(id, 'close'), 'done');
        assert.equal(await o.go(id, 'open_again'), 'done');
      },
    );

    await t.test(
      'a credit in full lets it go, a credit in part does not',
      async () => {
        const { id } = await o.repair('Winch', ['50']);
        await o.move(REPAIR, id, 'open');
        const bill = await o.issue((await o.billCosts(id)).documentId);
        const credit = await o.credit(bill, '20');
        const said = await o.go(id, 'cancel');
        assert.notEqual(said, 'done', '30.00 of the bill still stands');
        await names(said, bill);
        const both = await o.sameIds(id, bill, credit);
        assert.equal(
          both.amount,
          30_000_000_000n,
          'a credit in the other company changed the outstanding amount',
        );
        assert.deepEqual(both.here, [true], 'the original bill still stands');
        assert.deepEqual(
          both.away,
          [],
          'a job in the other company acquired this bill',
        );
        const [line] = await w.linesOf(`${BILL}_lines`, bill);
        const [back] = await w.linesOf(`${CREDIT}_lines`, credit);
        const lineId = line!.recordId;
        const number = await o.number(bill);
        await withBillingTwins(
          w,
          [{ type: `${CREDIT}_lines`, from: back!.recordId, to: lineId }],
          async (scope) =>
            scope.under(async () => {
              const { client, storage, view, company } = scope;
              const debt = await billedLines(scope, [
                { entityId: entity(REPAIR), ids: [id] },
              ]);
              assert.deepEqual(
                debt.map(({ stands, typeId }) => [stands, typeId]),
                [[true, entity(BILL)]],
                'a matching credit line hid the debt',
              );
              const names = await invoiceNamed(
                client,
                storage,
                {
                  operation: view.projections.operation.payload,
                  query: view.projections.query.payload,
                },
                [lineId],
                {
                  company: () => Promise.resolve(company),
                  mayOpen: () => Promise.resolve(true),
                },
              );
              assert.deepEqual(names, [`issued bill ${number}`]);
            }),
        );
        await o.credit(bill, '30');
        assert.equal(await o.go(id, 'cancel'), 'done');
      },
    );

    await t.test(
      'a project is no quote again while its section is billed',
      async () => {
        const one = await working('Quote');
        const bill = await billed(one.section, '40');
        const cancel = await refused(o.move(WORK, one.work, 'cancel'));
        assert.notEqual(cancel, 'done', 'the work behind a bill was cancelled');
        await names(cancel, bill);
        assert.equal(await o.state(WORK, one.work), 'new');
        const away = await o.archive(WORK, one.work);
        assert.notEqual(
          away,
          'succeeded',
          'the work behind a bill was archived',
        );
        // Another live work order takes its place: this one may go.
        const second = await o.create(
          WORK,
          { name: 'Second', reason: 'Not needed' },
          { section: one.section.id, project: one.deal },
        );
        assert.equal(await refused(o.move(WORK, one.work, 'cancel')), 'done');
        assert.notEqual(await refused(o.move(WORK, second, 'cancel')), 'done');
        // Undo: void, and both go back.
        assert.equal(await o.voided(BILL, bill), 'succeeded');
        assert.equal(await refused(o.move(WORK, second, 'cancel')), 'done');
        assert.equal(
          await refused(o.move(DEAL, one.deal, 'back_to_quote')),
          'done',
        );
      },
    );

    await t.test(
      'an extra the customer declined is not asked for at the end',
      async () => {
        const deal = await o.deal('Whole', [
          { name: 'North', agreed: '8000' },
          { name: 'South', agreed: '2000' },
        ]);
        await o.move(DEAL, deal.id, 'agree');
        const extra = await o.section(deal.id, {
          name: 'Whole Extra',
          agreed: '700',
        });
        await o.move(SECTION, extra.id, 'ask');
        const openAt = async () => {
          const asked = await o.rest(DEAL, deal.id, 'close');
          return asked.status === 'open'
            ? asked.lines.map((one) => `${one.left} of ${one.name}`)
            : asked.status;
        };
        for (const one of deal.sections) {
          await o.startByHand(deal.id, one.id);
          await billed(one, '100');
          await o.move(SECTION, one.id, 'finish');
          await o.move(SECTION, one.id, 'all_billed');
        }
        assert.equal(await openAt(), 'none', 'a waiting offer is asked for');
        await o.edit(SECTION, extra.id, { answer: 'Yes, by phone' });
        await o.move(SECTION, extra.id, 'approve');
        assert.deepEqual(
          await openAt(),
          ['CAD 700.00 of Whole Extra'],
          'an approved extra that was never billed is not named',
        );
        await o.move(SECTION, extra.id, 'drop');
        assert.equal(await openAt(), 'none', 'a declined extra is asked for');
        assert.equal(await refused(o.move(DEAL, deal.id, 'close')), 'done');
      },
    );

    await t.test(
      'and not even when no rule of the owner stops it',
      async () => {
        const deal = await o.deal('Bare', ONE);
        await o.move(DEAL, deal.id, 'agree');
        const section = deal.sections[0]!;
        // Not linked to the project, so the owner's rule does not see it.
        await o.create(WORK, { name: 'Alone' }, { section: section.id });
        await o.move(SECTION, section.id, 'start_work');
        const bill = await billed(section, '40');
        const said = await refused(o.move(DEAL, deal.id, 'back_to_quote'));
        assert.notEqual(
          said,
          'done',
          'a project with 3,200.00 billed is a quote',
        );
        await names(said, bill);
      },
    );

    await t.test(
      'a section at 40 % is closed only with a yes that names the rest',
      async () => {
        const one = await working('Close');
        await billed(one.section, '40');
        await o.move(SECTION, one.section.id, 'finish');
        const said = await refused(
          o.move(SECTION, one.section.id, 'all_billed'),
        );
        assert.notEqual(said, 'done', 'a section at 40 % was closed unasked');
        assert.match(
          said,
          /Not billed yet: CAD 4,800\.00 of Close North \(40 % is billed\)\./u,
        );
        assert.match(said, /say there why it will never be billed/u);
        const asked = await o.rest(SECTION, one.section.id, 'all_billed');
        assert.equal(asked.status, 'open');
        // A yes to other figures is no yes, and one without a reason neither.
        for (const [seen, reason] of [
          ['another', 'The customer stopped'],
          [asked.status === 'open' ? asked.seen : '', ' '],
        ] as const)
          assert.notEqual(
            await refused(
              o.closed(SECTION, one.section.id, 'all_billed', { seen, reason }),
            ),
            'done',
            'closed without a yes to these figures',
          );
        const yes = {
          seen: asked.status === 'open' ? asked.seen : '',
          reason: 'The customer stopped',
        };
        // Only a page shows the figures a yes is given to.
        assert.notEqual(
          await refused(
            o.closed(SECTION, one.section.id, 'all_billed', yes, 'AGENT'),
          ),
          'done',
          'closed by a channel that shows no figures',
        );
        await o.closed(SECTION, one.section.id, 'all_billed', yes);
        assert.deepEqual(await o.keptRest(one.section.id), [
          {
            rest: [
              { name: 'Close North', percent: '40', left: 'CAD 4,800.00' },
            ],
            reason: 'The customer stopped',
          },
        ]);
        // The project asks the same, and nothing is credited.
        assert.match(
          await refused(o.move(DEAL, one.deal, 'close')),
          /CAD 4,800\.00 of Close North/u,
        );
        const whole = await o.rest(DEAL, one.deal, 'close');
        assert.equal(whole.status, 'open');
        await o.closed(DEAL, one.deal, 'close', {
          seen: whole.status === 'open' ? whole.seen : '',
          reason: 'The customer stopped',
        });
        // Undo: opened again, and the rest can be billed after all.
        await o.move(DEAL, one.deal, 'reopen');
        await o.move(SECTION, one.section.id, 'bill_again');
        const last = await billed(one.section, '100');
        assert.equal(await o.total(last), '4800.00');
        assert.equal(
          await refused(o.move(SECTION, one.section.id, 'all_billed')),
          'done',
        );
        assert.equal(await refused(o.move(DEAL, one.deal, 'close')), 'done');
      },
    );

    await t.test(
      'without its work order a section is not billed again',
      async () => {
        const one = await working('Again');
        const draft = (await o.billUpTo(one.section, '40')).documentId;
        assert.equal(await refused(o.move(WORK, one.work, 'cancel')), 'done');
        const late = await refused(o.issue(draft));
        assert.notEqual(
          late,
          'done',
          'a draft was issued without the work behind it',
        );
        // The press takes the line off that draft, and bills nothing.
        const said = await o.billUpTo(one.section, '50');
        assert.equal(
          (said as { drafted?: number }).drafted,
          0,
          'a section without live work was billed',
        );
        assert.match(String(said.notes), /cancelled/u);
        const again = await refused(o.billUpTo(one.section, '50'));
        assert.match(again, /every work orders record .* is cancelled/u);
        // Undo: a new work order, and it is billed.
        await o.create(
          WORK,
          { name: 'New one' },
          { section: one.section.id, project: one.deal },
        );
        const bill = await billed(one.section, '40');
        assert.equal(await o.total(bill), '3200.00');
      },
    );

    await t.test('shares are taken back last first', async () => {
      const deal = await o.deal('Cents', [{ name: 'All', agreed: '100.01' }]);
      await o.move(DEAL, deal.id, 'agree');
      const all = deal.sections[0]!;
      await o.startByHand(deal.id, all.id);
      const bills: string[] = [];
      for (const upTo of ['33', '66', '100'])
        bills.push(await billed(all, upTo));
      assert.deepEqual(await Promise.all(bills.map((bill) => o.total(bill))), [
        '33.00',
        '33.01',
        '34.00',
      ]);
      const said = await o.voidSaid(bills[0]!);
      assert.notEqual(said, 'done', '33.00 was taken back before 34.00');
      assert.match(said, /agreed price of Cents All /u);
      for (const later of [bills[1]!, bills[2]!])
        assert.ok(said.includes(await o.number(later)), said);
      for (const bill of [bills[2]!, bills[1]!, bills[0]!])
        assert.equal(await o.voided(BILL, bill), 'succeeded');
      const rest = await billed(all, '100');
      assert.equal(await o.total(rest), '100.01');
    });

    await t.test(
      'beside an agreed price of 150.00 nothing else is billed',
      async () => {
        const one = await o.repair('Agreed', ['54'], '150');
        await o.move(REPAIR, one.id, 'open');
        await o.clocked(one.id, 120);
        const first = await o.issue(
          (await o.billAgreed(one, '100')).documentId,
        );
        assert.equal(await o.total(first), '150.00');
        await o.clocked(one.id, 30);
        for (const press of [o.billCosts, o.billTime]) {
          const said = await refused(press(one.id));
          assert.notEqual(
            said,
            'done',
            'work was billed beside its agreed price',
          );
          assert.match(said, /agreed price/u);
          assert.match(said, /a line of its own .* “Bill agreed price”/u);
        }
        // An extra, as the refusal says: a line of its own, 32.00.
        const extra = await o.create(
          AGREED,
          { line_number: '2', work: 'Half an hour more', agreed: '32' },
          { parent: one.id },
        );
        const more = await o.issue(
          (await o.billAgreed({ id: one.id, line: extra }, '100')).documentId,
        );
        assert.equal(await o.total(more), '32.00');
        assert.equal(await o.voided(BILL, more), 'succeeded');
        assert.equal(await o.archive(AGREED, extra), 'succeeded');
        // Undo: void, the agreed price off, and the real work is billed.
        assert.equal(await o.voided(BILL, first), 'succeeded');
        assert.equal(await o.archive(AGREED, one.line!), 'succeeded');
        const { documentId } = await o.billCosts(one.id);
        assert.equal((await o.billTime(one.id)).documentId, documentId);
        await o.issue(documentId);
        assert.equal(await o.total(documentId), '214.00');
      },
    );

    await t.test(
      'who may not open bills is told neither number nor amount',
      async () => {
        const one = await o.repair('Hidden', [], '2000');
        await o.move(REPAIR, one.id, 'open');
        const bill = await o.issue((await o.billAgreed(one, '40')).documentId);
        const number = await o.number(bill);
        await o.withoutRead(BILL, async () => {
          const said = await o.go(one.id, 'cancel');
          assert.notEqual(
            said,
            'done',
            'a job with a hidden bill was cancelled',
          );
          assert.match(said, /ask someone who may open bills/u);
          assert.ok(
            !said.includes(number),
            `the number of a hidden bill is told: ${said}`,
          );
          await o.move(REPAIR, one.id, 'complete');
          const closing = await o.go(one.id, 'close');
          assert.notEqual(
            closing,
            'done',
            'a job billed in part was closed unasked',
          );
          assert.ok(
            !closing.includes('1,200.00'),
            `an amount of a hidden bill is told: ${closing}`,
          );
          assert.match(closing, /you may not see which/u);
          assert.deepEqual(await o.rest(REPAIR, one.id, 'close'), {
            status: 'withheld',
          });
        });
      },
    );

    await t.test(
      'a void bill whose lines are never billed again holds nothing',
      async () => {
        const job = await o.repair('Let go', ['50']);
        await o.move(REPAIR, job.id, 'open');
        await o.voidedForGood((await o.billCosts(job.id)).documentId);
        assert.equal(
          await o.go(job.id, 'cancel'),
          'done',
          'a void bill holds a job back',
        );
        // Shares: 40 % stands, 60 % is void and settled.
        const one = await o.repair('Settled', [], '2000');
        await o.move(REPAIR, one.id, 'open');
        const first = await o.issue((await o.billAgreed(one, '40')).documentId);
        await o.voidedForGood((await o.billAgreed(one, '100')).documentId);
        await o.move(REPAIR, one.id, 'complete');
        assert.deepEqual(await o.rest(REPAIR, one.id, 'close'), {
          status: 'none',
        });
        assert.equal(
          await o.voidSaid(first),
          'done',
          'a later share on a void bill holds the earlier one',
        );
        assert.equal(await o.go(one.id, 'close'), 'done');
      },
    );

    await t.test(
      'two draft types with the same bill and line stop Undo',
      async () => {
        const invoice = await o.repair('First', ['45', '15']);
        await o.move(REPAIR, invoice.id, 'open');
        const issued = await o.issue(
          (await o.billCosts(invoice.id)).documentId,
        );
        const note = await o.credit(issued, '10', false);
        const job = await o.repair('Other', ['55']);
        await o.move(REPAIR, job.id, 'open');
        const draft = (await o.billCosts(job.id)).documentId;
        const [line] = await w.linesOf(`${BILL}_lines`, draft);
        const [back] = await w.linesOf(`${CREDIT}_lines`, note);
        const id = line!.recordId;
        const sources = (type: string) =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              w.app.runtime.unbilledLines.sources(view, w.company, {
                entityId: entity(type),
                recordId: draft,
              }),
          );
        assert.ok(
          (await sources(BILL)).records.length,
          'the matching bill lost its sources',
        );
        assert.deepEqual(
          (await sources(CREDIT)).records,
          [],
          'a second type showed the sources of the bill',
        );
        await withBillingTwins(
          w,
          [
            { type: CREDIT, from: note, to: draft },
            {
              type: `${CREDIT}_lines`,
              from: back!.recordId,
              to: id,
              parent: draft,
            },
          ],
          async (read) => {
            const { client, company } = read;
            const { rows } = await client.query<{
              line_id: string;
              item_id: string;
              issued: boolean;
              released: boolean;
              company: string;
            }>(
              `SELECT line_id::text,item_id::text,issued,released,legal_entity_id::text AS company
             FROM platform.open_item_supplied_state(ARRAY[$1::uuid])`,
              [id],
            );
            assert.equal(rows[0]?.item_id, draft);
            assert.equal(rows[0]?.issued, false);
            assert.equal(rows[0]?.released, false);
            await assert.rejects(
              billsOfReceipt(
                read,
                company,
                rows.map((row) => ({ ...row, makes: undefined })),
              ),
              /cannot be taken off its bill here/u,
              'Undo chose one of two matching drafts',
            );
            const debt = await read.under(() => whatStandsOf(read, [id]));
            assert.equal(debt.typeOf.has(id), false);
            assert.equal(debt.stands(id), true);
          },
        );
        assert.equal(
          (await w.linesOf(`${BILL}_lines`, draft))[0]?.recordId,
          id,
        );
        assert.equal(
          (await w.linesOf(`${CREDIT}_lines`, note))[0]?.recordId,
          back!.recordId,
        );

        // The same problem on a line outside the credit's selection still
        // makes the header unsafe to treat as a single invoice.
        const [selected, other] = await w.linesOf(`${BILL}_lines`, issued);
        await withBillingTwins(
          w,
          [
            { type: CREDIT, from: note, to: issued },
            {
              type: `${CREDIT}_lines`,
              from: back!.recordId,
              to: other!.recordId,
              parent: issued,
            },
          ],
          async (read) => {
            const says = await read.under(() =>
              laterSharesStand(
                read,
                issued,
                entity(BILL),
                () => Promise.resolve(),
                {
                  company: () => Promise.resolve(read.company),
                  mayOpen: () => Promise.resolve(true),
                },
                'this is billed again',
                [selected!.recordId],
              ),
            );
            assert.match(
              says ?? '',
              /could not be matched/u,
              'a partial credit ignored a second type on the same header',
            );
          },
        );
      },
    );
  }),
);
