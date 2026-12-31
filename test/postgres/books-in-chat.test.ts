// postgres-suite: postgres-902 (estimate 90 s)
/**
 * BOOKS-IN-1 in the chat: a file whose entries are posted. The card of the yes
 * says so with its sums, both ways, and the limits a company set for the AI on
 * what moves money hold for it as for a single Post. The answers of the model are
 * the calls below; no AI service is asked.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { fileImportPages } from '../../apps/web/src/surface-runtime.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import type { AiLimit } from '../../packages/operations-agent/src/run-rights.js';
import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/session.js';
import { COMPANY } from '../agent/agent-world.js';
import { entriesPage, withBooksIn } from '../helpers/books-in-world.js';
import { firstOf } from '../helpers/monthly-books-world.js';
import { workbook } from '../helpers/workbook.js';

const PERSON = { cookie: 'northstar-demo-actor=manager' };
const limit = (more: Partial<AiLimit> = {}): AiLimit => ({
  limitId: randomUUID(),
  kinds: ['moneyMoving'],
  recordTypeIds: 'all',
  how: 'never',
  when: 'always',
  above: null,
  ...more,
});
const cad = (cents: bigint) => ({ currency: 'CAD', amount: cents });

test('a file that posts, brought in and taken back in the chat', async (t) => {
  await withBooksIn('books-in-chat', [entriesPage()], async (w) => {
    const { runtime } = w.app;
    const day = firstOf(-1);
    const name = 'journal.xlsx';
    const bytes = workbook([
      {
        name: 'Journal',
        rows: [
          ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
          ['1', day, 'Rent', '6000', '350.00', ''],
          ['1', day, 'Rent', '1010', '', '350.00'],
          ['2', day, 'Sales', '1010', '1200.50', ''],
          ['2', day, 'Sales', '4000', '', '1200.50'],
          ['3', day, 'No account', '6000', '5.00', ''],
          ['3', day, 'No account', '9999', '', '5.00'],
        ],
      },
    ]);
    const kept = await runtime.entry.run({ headers: PERSON }, (view) =>
      runtime.fileImport.jobs!.keep(view, COMPANY, { bytes, name }),
    );
    assert.ok('job' in kept, JSON.stringify(kept));
    let limits: AiLimit[] = [];
    let cards: PlanForApproval[] = [];
    /** What the person says to a card. */
    let yes = false;
    /** What happens while the person reads the card. */
    let meanwhile = () => {};
    const session = () =>
      new OperationsAgentSession({
        runtime,
        personHeaders: PERSON,
        companyId: COMPANY,
        immediateEdits: firstPartyImmediateEdits(),
        filePages: fileImportPages,
        limits: {
          read: () => Promise.resolve(limits),
          somebodyThere: () => true,
        },
        approve: (card) => {
          cards.push(card);
          meanwhile();
          return Promise.resolve(yes);
        },
      });
    type Said = Record<string, unknown>;
    const reading = { currencies: { Debit: 'CAD', Credit: 'CAD' } };
    /** Plans it, and does it where the plan was approved. */
    const does = async (intent: Record<string, unknown>) => {
      cards = [];
      const chat = session();
      const plan = (await chat.call('erp_plan', { intents: [intent] as never }))
        .content as Said;
      if (typeof plan.planId !== 'string') return { plan, done: null };
      const done = (
        await chat.call('erp_execute', {
          planId: plan.planId,
          executionIdempotencyKey: randomUUID(),
        })
      ).content as Said;
      return { plan, done };
    };
    const where = await does({ file: name });
    const [{ into }] = (where.plan as { into: [{ into: string }] }).into;
    const bring = { file: name, into, reading };
    const effect = () => String(cards[0]?.steps[0]?.effect);

    await t.test('“never” on what moves money refuses the plan', async () => {
      limits = [limit()];
      const { plan } = await does(bring);
      assert.equal(
        plan.outcome,
        'refused',
        `the plan was made: ${JSON.stringify(plan).slice(0, 300)}`,
      );
      assert.equal(cards.length, 0);
      assert.equal(await w.entryCount(), 0);
    });
    await t.test('a limit with an amount counts the entries once', async () => {
      // 350.00 and 1,200.50: 1,550.50 together, however many kinds it is of.
      limits = [limit({ kinds: 'all', above: cad(155_050n) })];
      assert.notEqual((await does({ file: name })).plan.outcome, 'refused');
      limits = [limit({ kinds: 'all', above: cad(155_049n) })];
      assert.equal((await does(bring)).plan.outcome, 'refused');
      assert.equal(await w.entryCount(), 0);
    });
    await t.test(
      'one that is set between the card and the yes stops it',
      async () => {
        limits = [];
        yes = true;
        meanwhile = () => {
          limits = [limit()];
        };
        const { done } = await does(bring);
        meanwhile = () => {};
        assert.equal(cards.length, 1);
        assert.match(JSON.stringify(done), /does not let the AI do this/u);
        assert.equal(await w.entryCount(), 0, 'it was posted past the limit');
      },
    );
    await t.test('the card says which rows count as one record', async () => {
      const both = 'both.xlsx';
      const rent = (side: 0 | 1) => [
        '9',
        day,
        'Rent',
        side ? '1010' : '6000',
        side ? '' : '350.00',
        side ? '350.00' : '',
      ];
      const again = await runtime.entry.run({ headers: PERSON }, (view) =>
        runtime.fileImport.jobs!.keep(view, COMPANY, {
          bytes: workbook([
            {
              name: 'Journal',
              rows: [
                ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
                rent(0),
                rent(1),
                rent(0),
                rent(1),
              ],
            },
          ]),
          name: both,
        }),
      );
      assert.ok('job' in again, JSON.stringify(again));
      limits = [];
      yes = false;
      await does({
        file: both,
        into,
        reading: { ...reading, joined: 'one' },
      });
      yes = true;
      assert.match(effect(), /Debit together 700\.00 CAD/u);
      assert.match(
        effect(),
        /Rows 2, 3, 4 and 5 count as one record/u,
        'the card does not say why it is 700.00',
      );
      assert.equal(await w.entryCount(), 0);
    });
    let jobId = '';
    await t.test('the card says that it posts, and what comes to', async () => {
      limits = [limit({ kinds: 'all', above: cad(155_050n) })];
      const { done, plan } = await does(bring);
      assert.equal(cards.length, 1, JSON.stringify(plan).slice(0, 500));
      const said = effect();
      assert.match(said, /adds 2 records with 4 lines/u);
      assert.match(
        said,
        /Each record is posted with its lines: debit and credit agree, or it stays out/u,
        'the card does not say that it posts',
      );
      assert.match(said, /Debit together 1,550\.50 CAD/u);
      assert.match(said, /Credit together 1,550\.50 CAD/u);
      assert.match(said, /nobody has them here: 9999/u);
      assert.match(JSON.stringify(done), /succeeded/u);
      jobId = /importJob=([0-9a-f-]{36})/u.exec(JSON.stringify(cards))![1]!;
      await w.settle(
        'bookkeeping_draft',
        await w.look('bookkeeping_draft', jobId),
      );
      assert.equal(await w.entryCount(), 2);
      assert.equal((await w.balances())['6000'], '35000');
    });
    await t.test(
      'taking back says what is posted, and is limited',
      async () => {
        limits = [limit()];
        const no = await does({ job: jobId, turn: 'undo' });
        assert.equal(no.plan.outcome, 'refused');
        assert.equal(await w.entryCount(), 2);
        limits = [limit({ above: cad(155_050n) })];
        const { done } = await does({ job: jobId, turn: 'undo' });
        const said = effect();
        assert.match(said, /takes “journal\.xlsx” back: 2 records/u);
        assert.match(
          said,
          /The exact opposite of each is posted, on its own day/u,
          'the card says something else than what is done',
        );
        assert.match(said, /Together 1,?550\.50 CAD is undone/u);
        assert.doesNotMatch(said, /archived/u);
        assert.match(JSON.stringify(done), /succeeded/u);
        const back = /"jobId":"([0-9a-f-]{36})"/u.exec(
          JSON.stringify(done),
        )?.[1];
        if (back)
          await w.settle(
            'bookkeeping_draft',
            await w.look('bookkeeping_draft', back),
          );
        assert.equal(await w.entryCount(), 4);
        assert.equal((await w.balances())['6000'], '0');
      },
    );
  });
});
