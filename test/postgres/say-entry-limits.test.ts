// postgres-suite: postgres-171 (estimate 66 s)
/**
 * SAY-ENTRY-1 on PostgreSQL: what a company lets the AI do holds for an act of
 * the catalogue as for every other deed, the history says who did it, and the
 * card says what the assistant came to by itself.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { AiLimit } from '../../packages/operations-agent/src/run-rights.js';
import { COMPANY } from '../agent/agent-world.js';
import { bookButton, booksGaps } from '../helpers/books-gaps-world.js';
import { assistantOf } from '../helpers/books-hands-world.js';
import {
  firstOf,
  NS,
  repeats,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import {
  act,
  DRAFT,
  head,
  limitedAssistant,
  line,
  moreAccounts,
  op,
} from '../helpers/say-entry-world.js';

const JOURNAL = `${NS}:entity.${DRAFT}`;
const LINE = `${NS}:entity.${DRAFT}_line`;
const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
const FUEL = [
  ['6000', 'D', '35'],
  ['1010', 'C', '35'],
] as const;

test(
  'an act keeps to the limits, and the card says what the assistant chose',
  { timeout: 600_000 },
  async (t) => {
    // A person has the same act, as a button of the company's own.
    const { button, actionId } = bookButton(
      [repeats()],
      DRAFT,
      'repeat',
      'Every month again',
      'Yes, repeat it',
    );
    await withMonthlyBooks(
      'say-entry-limits',
      [repeats(), button],
      async (w) => {
        const g = booksGaps(w);
        await moreAccounts(w);
        // Each on a day of its own, so that no other one can be meant.
        let days = 0;
        const journal = (memo: string, day?: string) =>
          g.posted(
            day ??
              new Date(Date.parse(firstOf(-1)) - (days += 1) * 86_400_000)
                .toISOString()
                .slice(0, 10),
            memo,
            FUEL,
          );
        const made = async () =>
          [
            (await g.entries()).length,
            (
              await w.pool.query(
                'SELECT 1 FROM platform.ledger_journal_repeats',
              )
            ).rowCount,
          ].join();
        const LAST = { last: firstOf(5) };

        const limit = (more: Partial<AiLimit>): AiLimit => ({
          limitId: 'one',
          kinds: 'all',
          recordTypeIds: 'all',
          how: 'never',
          when: 'always',
          above: null,
          ...more,
        });
        const named = (type: string, step: string): Partial<AiLimit> => ({
          recordTypeIds: [type],
          steps: [op(step)],
          stepsThen: [op(step)],
        });
        const about: Record<string, Partial<AiLimit>[]> = {
          turnBack: [
            { recordTypeIds: [JOURNAL] },
            { recordTypeIds: [LINE] },
            named(JOURNAL, `${DRAFT}_post`),
            { kinds: ['moneyMoving'] },
            {
              kinds: ['moneyMoving'],
              above: { currency: 'CAD', amount: 3_499n },
            },
          ],
          repeat: [
            { recordTypeIds: [JOURNAL] },
            { recordTypeIds: [LINE] },
            named(JOURNAL, `${DRAFT}_create`),
            named(LINE, `${DRAFT}_line_create`),
            { kinds: ['createUpdate'] },
          ],
        };
        for (const [name, limits] of Object.entries(about))
          for (const kept of [true, false])
            await t.test(
              `${name}, ${kept ? 'in a chat that goes on' : 'in the panel'}: never, and asks first`,
              async () => {
                const id = await journal(`${name} ${String(kept)}`);
                const answers = name === 'repeat' ? LAST : undefined;
                let now: readonly AiLimit[] = [];
                const a = limitedAssistant(w, () => now, { kept });
                a.session.noteRequest('Do it');
                await a.look(id);
                const before = await made();
                for (const one of limits) {
                  now = [limit(one)];
                  const said = await a.plan(act(name, id, answers));
                  assert.match(
                    JSON.stringify(said),
                    /does not let the AI do this/u,
                    JSON.stringify(one, (_, v) =>
                      typeof v === 'bigint' ? String(v) : (v as unknown),
                    ),
                  );
                  now = [limit({ ...one, how: 'ask' })];
                  const asks = await a.plan(act(name, id, answers));
                  assert.equal(
                    typeof asks.planId,
                    'string',
                    JSON.stringify(asks),
                  );
                  const shown = kept
                    ? a.session.keptPlan(String(asks.planId))!.shown
                    : a.cards.at(-1)!;
                  assert.ok(
                    shown.reasons!.includes(
                      'Your company wants a person to say yes to this.',
                    ),
                  );
                }
                // Forbidden between the card and the yes.
                now = [];
                const planned = await a.plan(act(name, id, answers));
                now = [limit(limits[0]!)];
                const late = await a.carriedOut(String(planned.planId));
                assert.match(JSON.stringify(late), /not-run/u);
                assert.equal(await made(), before);
                // A limit about something else does not stand in its way.
                now = [limit({ recordTypeIds: [`${NS}:entity.party`] })];
                const free = await a.plan(act(name, id, answers));
                const done = await a.carriedOut(String(free.planId));
                assert.match(JSON.stringify(done), /"succeeded"/u);
                assert.notEqual(await made(), before);
              },
            );

        await t.test('a person sets a repeat up by the same act', async () => {
          const id = await journal('By a button');
          const press = g.at(DRAFT, id, actionId);
          assert.match((await press.open()).text, /Not after this day/u);
          const early = await press.review({
            first: firstOf(2),
            last: firstOf(1),
          });
          assert.match(early.text, /Name a later last day/u);
          const read = await press.review({
            first: firstOf(1),
            last: firstOf(3),
          });
          assert.equal(read.status, 200, read.text.slice(0, 500));
          const before = await made();
          const done = await press.yes(read);
          assert.match(done.text, /It stands ready again each month from/u);
          const after = await made();
          assert.notEqual(after, before);
          // The same form again does nothing more; a new one is refused.
          await press.yes(read);
          assert.equal(await made(), after);
          const again = await press.review({
            first: firstOf(1),
            last: firstOf(3),
          });
          assert.match(again.text, /set up to repeat already/u);
        });

        await t.test('the history says that the assistant did it', async () => {
          const id = await journal('By the assistant');
          const a = assistantOf(w);
          a.session.noteRequest('Take it back');
          await a.look(DRAFT, id);
          await a.does(act('turnBack', id));
          // The last two changes of the journal: posted by hand, taken back by it.
          const { rows } = await w.pool.query<{ channel: string }>(
            `SELECT i.channel FROM platform.trust_business_change_documents d
             JOIN platform.trust_action_invocations i USING (tenant_id, environment_id, invocation_id)
            WHERE d.record_id = $1 ORDER BY d.stored_order DESC LIMIT 2`,
            [id],
          );
          assert.deepEqual(
            rows.map(({ channel }) => channel),
            ['AGENT', 'UI'],
          );
        });

        const rent = (first: string, second: string): Json[] => [
          head({ date: firstOf(0), memo: 'Rent by the assistant' }),
          line({
            number: '1',
            account_code: '6010',
            side: 'debit',
            amount: first,
          }),
          line({
            number: '2',
            account_code: '6500',
            side: 'debit',
            amount: second,
          }),
          line({
            number: '3',
            account_code: '1010',
            side: 'credit',
            amount: '850',
          }),
        ];
        await t.test(
          'its own sums and accounts are marked, also at the Post',
          async () => {
            const a = assistantOf(w);
            a.session.noteRequest(
              'Rent 850.00 from the bank, for the shop and the rest',
            );
            const [id] = await a.does(...rent('500', '350'));
            const effects = a.cards.at(-1)!.steps.map(({ effect }) => effect);
            assert.match(
              effects[1]!,
              /worked out by the assistant, not by the program$/u,
            );
            assert.match(
              effects[2]!,
              /not by the program; the account was picked by the assistant/u,
            );
            assert.doesNotMatch(effects[3]!, /assistant/u);
            await a.does({ operationId: op(`${DRAFT}_ready`), target: id });
            const post = { operationId: op(`${DRAFT}_post`), target: id };
            await a.planned(post);
            const card = a.cards.at(-1)!.steps[0]!;
            assert.deepEqual(card.review!.columns.at(-1), 'Note');
            assert.deepEqual(
              card.review!.rows.map((row) => /assistant/u.test(row.at(-1)!)),
              [true, true, false],
            );
            assert.match(card.effect, /Dated \w+day, \d{4}-\d{2}-01/u);
            assert.doesNotMatch(card.effect, /still to come/u);
            // One of the numbers goes to another account before the yes.
            const planned = await a.plan(post);
            const [bank] = await w.asOwner<{ id: string }>(
              `UPDATE platform.ledger_accounts SET account_code = '6501' WHERE company_id = $1 AND account_code = '6500' RETURNING account_id AS id`,
              [COMPANY],
            );
            assert.ok(bank);
            const before = await made();
            const late = await a.call('erp_execute', {
              planId: planned.planId,
              executionIdempotencyKey: 'late',
            });
            assert.match(
              JSON.stringify(late),
              /account 6500 is not the one the person read/u,
            );
            assert.equal(await made(), before);
            await w.asOwner(
              `UPDATE platform.ledger_accounts SET account_code = '6500' WHERE account_id = $1`,
              [bank.id],
            );
          },
        );

        await t.test(
          'what it wrote itself is no source, however much it read since',
          async () => {
            const a = assistantOf(w);
            const more = (id: string) => [
              line(
                {
                  number: '1',
                  account_code: '6500',
                  side: 'debit',
                  amount: '777',
                },
                id as never,
              ),
              line(
                {
                  number: '2',
                  account_code: '1010',
                  side: 'credit',
                  amount: '777',
                },
                id as never,
              ),
            ];
            const marked = async (one: typeof a, id: string) => {
              await one.look(DRAFT, id);
              await one.planned(...more(id));
              return one.cards
                .at(-1)!
                .steps.map(({ effect }) => /worked out by the/u.test(effect));
            };
            // Keep this pile of unreadied drafts off the day of the later
            // posting test, including on the first day of a month.
            const seenOn = firstOf(-6);
            const by = await w.journal(seenOn, '777', FUEL);
            a.session.noteRequest('Cover from the bank');
            const [own] = await a.does(head({ date: seenOn, memo: '777' }));
            for (let at = 0; at < 50; at += 1)
              await a.look(
                DRAFT,
                await w.journal(seenOn, `Seen ${String(at)}`, FUEL),
              );
            assert.ok(
              !a.session
                .touchedRecords()
                .some(({ recordId }) => recordId === own),
            );
            // Another session of the same chat knows it as well.
            const next = assistantOf(w);
            next.session.learnNews(a.session.takeNews()!);
            next.session.noteRequest('Cover from the bank');
            for (const one of [a, next]) {
              assert.deepEqual(await marked(one, own!), [true, true]);
              // The same words by a person are a source.
              assert.deepEqual(await marked(one, by), [false, false]);
            }
          },
        );

        await t.test(
          'a Post by hand is a plan of its own, and says a day to come',
          async () => {
            const a = assistantOf(w);
            const id = await w.journal(firstOf(2), 'Later', FUEL);
            await a.look(DRAFT, id);
            const [ready, post] = ['ready', 'post'].map((one) => ({
              operationId: op(`${DRAFT}_${one}`),
              target: id,
            }));
            await a.does(ready!);
            assert.match(
              await a.refused(head({ date: today(), memo: 'Beside' }), post!),
              /a plan of its own/u,
            );
            await a.does(post!);
            assert.match(
              a.cards.at(-1)!.steps[0]!.effect,
              /a day still to come/u,
            );
          },
        );

        await t.test(
          'which one: asked once, then their answer is taken',
          async () => {
            const day = dayBefore(firstOf(-3));
            const [one, two] = [
              await journal('Transfer from savings', day),
              await journal('Rent office', day),
            ];
            const a = assistantOf(w);
            for (const id of [one, two]) await a.look(DRAFT, id);
            a.session.noteRequest(`Take back the one from ${day}`);
            assert.match(
              await a.refused(act('turnBack', one)),
              /fit 2 records/u,
            );
            // Asking again in the same breath is no answer.
            assert.match(
              await a.refused(act('turnBack', two)),
              /fit 2 records/u,
            );
            // Another session of the same chat knows that they were asked.
            const next = assistantOf(w);
            next.session.learnNews(a.session.takeNews()!);
            next.session.noteRequest('the second one');
            await next.planned(act('turnBack', two));
            assert.match(
              next.cards.at(-1)!.steps[0]!.effect,
              /Also of that day, and it stays: Journal entry \d+ of .*“Transfer from savings”, CAD 35\.00/u,
            );
            // Dated another day, but posted on the day of the other: asked as well.
            const now = await journal('Dated now', today());
            await next.look(DRAFT, now);
            next.session.noteRequest('Take back the one from today');
            const said = await next.refused(act('turnBack', now));
            assert.match(said, /“Rent office”/u);
          },
        );

        await t.test(
          'fifty drafts on the same day cannot hide a second posted journal',
          async () => {
            const day = dayBefore(firstOf(-5));
            const one = await journal('Tools paid', day);
            const two = await journal('Freight paid', day);
            // Keep the declarations and the dates identical. Only the two
            // posted entries can be turned back, whatever their ID order.
            const waiting: string[] = [];
            for (let at = 0; at < 50; at += 1)
              waiting.push(await w.journal(day, `Waiting ${String(at)}`, FUEL));
            const a = assistantOf(w);
            for (const id of [one, two]) await a.look(DRAFT, id);
            a.session.noteRequest(`Take back the one from ${day}`);
            const count = await made();
            const answer = await a.refused(act('turnBack', one));
            assert.match(
              answer,
              /fit 2 records/u,
              'drafts hid a posted journal',
            );
            assert.match(answer, /“Tools paid”/u);
            assert.match(answer, /“Freight paid”/u);
            assert.equal(await made(), count);
            // With 51 actual postings a partial list is unsafe too. Use the
            // same drafts and real Post so only their state has changed.
            for (const recordId of waiting.slice(0, 49)) {
              await g.done('bookkeeping_draft_ready', {
                recordId,
                expectedRevision: 1,
              });
              await g.done('bookkeeping_draft_post', {
                recordId,
                expectedRevision: 2,
              });
            }
            const many = assistantOf(w);
            await many.look(DRAFT, one);
            many.session.noteRequest(`Take back the one from ${day}`);
            const before = await made();
            assert.match(
              await many.refused(act('turnBack', one)),
              /more records match that day than can be checked together/u,
              'a partial list was offered',
            );
            assert.equal(many.cards.length, 0);
            assert.equal(await made(), before);
          },
        );

        await t.test(
          'closed through today: from which day it can be',
          async () => {
            const id = await journal('Shut in');
            const a = assistantOf(w);
            await a.look(DRAFT, id);
            a.session.noteRequest('Take back “Shut in”');
            await w.closeThrough(today());
            const tomorrow = new Date(Date.parse(today()) + 86_400_000)
              .toISOString()
              .slice(0, 10);
            assert.match(
              await a.refused(act('turnBack', id)),
              new RegExp(`It can be turned back from ${tomorrow} on`, 'u'),
            );
            await w.closeThrough(null);
          },
        );

        await t.test(
          'stopped on its way it says which months are there',
          async () => {
            const k = limitedAssistant(w, () => [], { kept: true, most: 5 });
            k.session.noteRequest(
              'Spread 300 over 3 months, cover from paid ahead',
            );
            const planned = await k.plan({
              each: {
                divide: '300',
                currency: 'CAD',
                months: 3,
                from: firstOf(0).slice(0, 7),
              },
              steps: [
                head({ date: { each: 'day' }, memo: 'Stopped' }),
                ...(['debit', 'credit'] as const).map((side, at) =>
                  line(
                    {
                      number: String(at + 1),
                      account_code: at ? '1400' : '6500',
                      side,
                      amount: { each: 'amount' },
                    },
                    { inStep: 1 },
                  ),
                ),
              ],
            });
            const done = await k.carriedOut(String(planned.planId));
            const [first, second, third] = [1, 2, 3].map((n) =>
              dayBefore(firstOf(n)),
            );
            assert.equal(
              done.divided,
              `There, and staying: ${first!}. Only begun: ${second!}. Not there: ${third!}.`,
            );
            assert.equal((await w.drafts('Stopped')).length, 2);
          },
        );
      },
    );
  },
);
