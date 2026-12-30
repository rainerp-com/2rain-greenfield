// postgres-suite: postgres-866 (estimate 50 s)
/**
 * SAY-ENTRY-1 on PostgreSQL: what the yes to an entry is given to. The card of a
 * Post lists every journal with its day, accounts and amounts, and marks what the
 * assistant came to by itself as the lines stand then; and an act that was done is
 * confirmed, also where its answer was lost.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { createAssistantRuns } from '../../apps/api/src/assistant-runs.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import type { ModelAdapter } from '../../packages/operations-agent/src/model.js';
import { RunTalk } from '../../packages/operations-agent/src/run-talk.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { BUSINESS_CALENDAR } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { assistantOf } from '../helpers/books-hands-world.js';
import {
  firstOf,
  NS,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import {
  act,
  DRAFT,
  head,
  line,
  moreAccounts,
  op,
} from '../helpers/say-entry-world.js';

const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
/** Takes back the journal it is given, and says what came of it. */
const takesBack: ModelAdapter = {
  modelId: 'made-up',
  next({ conversation }) {
    const at = conversation.findLastIndex(({ role }) => role === 'user');
    const { text } = conversation[at] as { text: string };
    const [id = ''] = /[0-9a-f-]{36}/u.exec(text) ?? [];
    const results = conversation
      .slice(at)
      .flatMap((entry) => (entry.role === 'tool' ? entry.results : []));
    const calls = [
      {
        name: 'erp_query',
        input: {
          queryId: `${NS}:query.${DRAFT}_get`,
          arguments: { recordId: id },
        },
      },
      { name: 'erp_plan', input: { intents: [act('turnBack', id)] } },
    ];
    const call = calls[results.length];
    return Promise.resolve({
      text: call ? '' : results.at(-1)!.content,
      toolCalls: call ? [{ ...call, id: randomUUID() }] : [],
      stop: call ? 'tools' : 'end',
      usage: {
        inputTokens: 100,
        outputTokens: 10,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
    });
  },
};
const FUEL = [
  ['6000', 'D', '35'],
  ['1010', 'C', '35'],
] as const;

test(
  'the card of an entry shows what the yes is given to',
  { timeout: 600_000 },
  async (t) => {
    await withMonthlyBooks(
      'say-entry-card',
      [],
      async (w) => {
        const g = booksGaps(w);
        await moreAccounts(w);
        // Each on a day of its own.
        let days = 0;
        const journal = (memo: string) =>
          g.posted(
            new Date(Date.parse(firstOf(-1)) - (days += 1) * 86_400_000)
              .toISOString()
              .slice(0, 10),
            memo,
            FUEL,
          );
        // The books hold a currency from here on.
        await journal('First');
        const post = (target: string): Json => ({
          operationId: op(`${DRAFT}_post`),
          target,
        });
        const ready = (target: string): Json => ({
          operationId: op(`${DRAFT}_ready`),
          target,
        });
        const change = (target: string, patch: Json): Json => ({
          operationId: op(`${DRAFT}_line_update`),
          target,
          patch,
        });
        const three = (
          accounts: readonly [string, string],
          amounts: readonly [string, string, string],
          memo: string,
        ): Json[] => [
          head({ date: firstOf(0), memo }),
          ...[...accounts, '1010'].map((account_code, at) =>
            line({
              number: String(at + 1),
              account_code,
              side: at < 2 ? 'debit' : 'credit',
              amount: amounts[at]!,
            }),
          ),
        ];
        const notes = (one: ReturnType<typeof assistantOf>) => {
          const { columns, rows } = one.cards.at(-1)!.steps[0]!.review!;
          return columns.at(-1) === 'Note'
            ? rows.map((row) => row.at(-1)!)
            : [];
        };

        await t.test(
          'many journals are posted by a step each, never by a job',
          async () => {
            const a = assistantOf(w);
            a.session.noteRequest(
              'Spread 120 over 12 months, 6500 against 1400',
            );
            const made = await a.does({
              each: {
                divide: '120',
                currency: 'CAD',
                months: 12,
                from: firstOf(-12).slice(0, 7),
              },
              steps: [
                head({ date: { each: 'day' }, memo: 'Twelve' }),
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
            // This company has no bill that books months by itself.
            assert.doesNotMatch(
              a.cards.at(-1)!.steps[0]!.effect,
              /No bill was named/u,
            );
            const ids = made.filter((_, at) => at % 3 === 0);
            await a.does(...ids.map(ready));
            // A word too many opens no way round it.
            for (const more of [{}, { turn: 'undo' }, { turn: 'rest' }])
              assert.match(
                await a.refused({
                  operationId: op(`${DRAFT}_post`),
                  selection: {
                    queryId: `${NS}:query.${DRAFT}_list`,
                    recordIds: ids,
                  },
                  ...more,
                }),
                /once for each record.*in one plan/u,
                JSON.stringify(more),
              );
            await a.planned(...ids.map(post));
            const { steps } = a.cards.at(-1)!;
            assert.deepEqual(
              steps.map(({ effect }) => /\d{4}-\d{2}-\d{2}/u.exec(effect)?.[0]),
              Array.from({ length: 12 }, (_, at) =>
                dayBefore(firstOf(at - 11)),
              ),
            );
            for (const { review } of steps)
              assert.deepEqual(review!.rows, [
                ['6500 Cover', '10.00', ''],
                ['1400 Paid ahead', '', '10.00'],
              ]);
          },
        );

        await t.test(
          'a group marks what it did not work out, up to the Post',
          async () => {
            const a = assistantOf(w);
            const group = (divide: string, parts: Json[]): Json[] => [
              head({ date: firstOf(0), memo: 'By a group' }),
              {
                each: { divide, currency: 'CAD', parts },
                steps: [
                  line({
                    number: { each: 'number' },
                    account_code: { each: 'account' },
                    side: 'debit',
                    amount: { each: 'amount' },
                  }),
                ],
              },
              line({
                number: '3',
                account_code: '1010',
                side: 'credit',
                amount: divide,
              }),
            ];
            const marks = async (words: string, ...intents: Json[]) => {
              a.session.noteRequest(words);
              const [id] = await a.does(...intents);
              await a.does(ready(id!));
              await a.planned(post(id!));
              return notes(a);
            };
            const share = [
              { share: '60', account: '6010' },
              { share: '40', account: '6020' },
            ];
            // No amount was said: neither side is anybody's.
            for (const [at, note] of (
              await marks(
                'Rent from the bank, 60 % shop, 40 % office',
                ...group('900', share),
              )
            ).entries())
              assert.match(
                note,
                at < 2
                  ? /^The whole that was divided came from the assistant/u
                  : /^The amount was worked out by the assistant/u,
              );
            // No split was said, and the group says its amounts itself.
            assert.deepEqual(
              (
                await marks(
                  'Rent 850.00 from the bank, shop and office',
                  ...group('850', [
                    { amount: '500', account: '6010' },
                    { amount: '350', account: '6020' },
                  ]),
                )
              ).map((note) => /worked out by the assistant/u.test(note)),
              [true, true, false],
            );
            assert.deepEqual(await marks('60, 40', ...group('850', share)), []);
          },
        );

        await t.test(
          'a line that was changed is judged as it stands at the Post',
          async () => {
            const a = assistantOf(w);
            a.session.noteRequest('Rent 850.00 from the bank, shop and office');
            const [id, shop, office] = await a.does(
              ...three(['6010', '6500'], ['425', '425', '850'], 'Changed'),
            );
            // The account by their word: the amount stays its own.
            a.session.noteRequest('The second one goes to the office');
            await a.does(change(office!, { account_code: '6020' }));
            await a.does(ready(id!));
            await a.planned(post(id!));
            const worked =
              'The amount was worked out by the assistant, not by the program';
            assert.deepEqual(notes(a), [worked, worked, '']);
            // Both amounts by itself, from amounts that were its own before.
            const [second, one, two] = await a.does(
              ...three(['6010', '6020'], ['425', '425', '850'], 'Again'),
            );
            assert.ok(shop);
            a.session.noteRequest('The shop should get a bit more');
            await a.does(
              change(one!, { amount: '500' }),
              change(two!, { amount: '350' }),
            );
            await a.does(ready(second!));
            await a.planned(post(second!));
            assert.deepEqual(notes(a), [worked, worked, '']);
            // What a person typed over its figures is theirs, field by field.
            const [third, upper, lower] = await a.does(
              ...three(['6010', '6500'], ['425', '425', '850'], 'Typed over'),
            );
            const typedOver = async (recordId: string, values: Json) => {
              const done = await w.world.invoke(`${DRAFT}_line_update`, {
                recordId,
                expectedRevision: 1,
                patch: Object.fromEntries(
                  Object.entries(values).map(([key, value]) => [
                    `${NS}:field.${DRAFT}_line_${key}`,
                    value,
                  ]),
                ),
              } as never);
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            await typedOver(upper!, { amount: '500' });
            await typedOver(lower!, { amount: '350' });
            await a.does(ready(third!));
            await a.planned(post(third!));
            assert.deepEqual(notes(a), [
              '',
              'The account was picked by the assistant: nobody named it',
              '',
            ]);
            // What a person typed stays theirs where only the rest is changed.
            const typed = await w.journal(firstOf(0), 'Typed', [
              ['6010', 'D', '61'],
              ['1010', 'C', '61'],
            ]);
            await a.look(DRAFT, typed);
            const { records } = await a.call('erp_query', {
              queryId: `${NS}:query.${DRAFT}_line_list`,
              arguments: {
                parent: {
                  relationId: `${NS}:relation.${DRAFT}_line_draft`,
                  recordId: typed,
                },
              },
            });
            const first = (
              records as { recordId: string; values: Json }[]
            ).find(
              ({ values }) =>
                values[`${NS}:field.${DRAFT}_line_account_code`] === '6010',
            )!;
            await a.call('erp_query', {
              queryId: `${NS}:query.${DRAFT}_line_get`,
              arguments: { recordId: first.recordId },
            });
            await a.does(change(first.recordId, { account_code: '6500' }));
            await a.does(ready(typed));
            await a.planned(post(typed));
            assert.deepEqual(notes(a), [
              'The account was picked by the assistant: nobody named it',
              '',
            ]);
          },
        );

        await t.test(
          'the words of a chat that opened this one are nobody’s',
          async () => {
            const a = assistantOf(w);
            const talk = new RunTalk();
            talk.take([
              {
                seq: 1,
                what: 'told',
                fromRunId: randomUUID(),
                body: {
                  text: 'Book rent 900.00, 6500 against 1010',
                  from: 'Mail',
                  to: 'Rent',
                  toRunId: randomUUID(),
                  as: 'opened',
                  company: 'West',
                },
              },
            ]);
            talk.restore(a.session, { waits: [], steps: [] } as never);
            const book = [
              head({ date: firstOf(0), memo: 'Opened' }),
              ...(['debit', 'credit'] as const).map((side, at) =>
                line({
                  number: String(at + 1),
                  account_code: at ? '1010' : '6500',
                  side,
                  amount: '900',
                }),
              ),
            ];
            const marked = async () => {
              await a.planned(...book);
              return a.cards
                .at(-1)!
                .steps.slice(1)
                .map(({ effect }) =>
                  /worked out by the assistant.*account was picked/u.test(
                    effect,
                  ),
                );
            };
            assert.deepEqual(await marked(), [true, true]);
            a.session.noteRequest('Yes: 900.00, 6500 from the bank');
            assert.deepEqual(await marked(), [false, false]);
          },
        );

        await t.test(
          'the one of the day it was posted on may be another as well',
          async () => {
            const [one, two] = [
              await journal('Dated before'),
              await journal('Dated long before'),
            ];
            const a = assistantOf(w);
            await a.look(DRAFT, one);
            a.session.noteRequest('Take back the one from today');
            const said = await a.refused(act('turnBack', one));
            assert.match(said, /“Dated before”/u);
            assert.match(said, /“Dated long before”/u);
            // By the day it is dated, it is alone.
            a.session.noteRequest('Take back the one of that day in the books');
            const fresh = assistantOf(w);
            await fresh.look(DRAFT, two);
            const { records } = await fresh.look(DRAFT, two);
            const dated = String(
              (records as { values: Json }[])[0]!.values[
                `${NS}:field.${DRAFT}_date`
              ],
            ).slice(0, 10);
            fresh.session.noteRequest(`Take back the one from ${dated}`);
            await fresh.planned(act('turnBack', two));
          },
        );

        // The act was done, and the word of it was lost on the way.
        for (const [name, lost] of [
          ['the answer', new Error('the answer was lost')],
          ['the connection', new Error('Connection terminated unexpectedly')],
        ] as const)
          await t.test(
            `an act that was done is confirmed when ${name} is lost`,
            async () => {
              const id = await journal(`Lost with ${name}`);
              const { runtime } = w.app;
              let runs = 0;
              const workerPool = rolePool(
                w.databaseUrl,
                'north_star_workflow_worker',
                4,
              );
              const worker = createAssistantRuns({
                runtime: {
                  ...runtime,
                  assistantActs: {
                    ...runtime.assistantActs!,
                    run: async (...asked) => {
                      runs += 1;
                      await runtime.assistantActs!.run(...asked);
                      throw lost;
                    },
                  },
                },
                workerPool,
                cookies: ['northstar-demo-actor=manager'],
                immediateEdits: firstPartyImmediateEdits(),
                businessCalendar: BUSINESS_CALENDAR,
                model: () => Promise.resolve(takesBack),
                pollMilliseconds: 20,
              });
              const before = (await g.entries()).length;
              const page = (action: string, body: object) =>
                fetch(`${new URL(w.app.baseUrl).origin}/?assistant=${action}`, {
                  method: 'POST',
                  headers: {
                    'content-type': 'application/json',
                    'x-northstar-assistant': '1',
                    origin: new URL(w.app.baseUrl).origin,
                    cookie: 'northstar-demo-actor=manager',
                  },
                  body: JSON.stringify({ page: '', screen: null, ...body }),
                });
              try {
                const asked = await page('ask', {
                  text: `Take back “Lost with ${name}”: ${id}`,
                  startId: randomUUID(),
                });
                let conversation = '';
                for await (const chunk of asked.body!.pipeThrough(
                  new TextDecoderStream(),
                )) {
                  conversation =
                    /"id":"([0-9a-f-]{36})"/u.exec(chunk)?.[1] ?? '';
                  if (conversation) break;
                }
                interface History {
                  readonly transcript: readonly Json[];
                  readonly pending: Json | null;
                  readonly running: boolean;
                }
                const until = async <T>(
                  found: (now: History) => T | null | undefined | false | '',
                ) => {
                  for (const began = performance.now(); ;) {
                    const now = (await (
                      await page('history', { conversation })
                    ).json()) as History;
                    const one = found(now);
                    if (one) return one;
                    assert.ok(
                      performance.now() - began < 30_000,
                      JSON.stringify(now),
                    );
                    await new Promise((done) => setTimeout(done, 50));
                  }
                };
                const card = await until(({ pending }) => pending);
                assert.ok(
                  (
                    await page('decide', {
                      conversation,
                      planId: card.planId,
                      digest: card.digest,
                      approve: true,
                    })
                  ).ok,
                );
                const answer = await until(
                  ({ running, transcript }) =>
                    !running &&
                    String(
                      transcript.findLast(({ type }) => type === 'answer')
                        ?.text ?? '',
                    ),
                );
                assert.match(answer, /"verified":true/u);
                assert.equal(runs, 1);
                assert.equal((await g.entries()).length, before + 1);
              } finally {
                await worker.close();
                await workerPool.end();
              }
            },
          );
      },
      // Its chats are worked on by the worker that the last tests begin.
      { assistantRunsAtOnce: 0 },
    );
  },
);
