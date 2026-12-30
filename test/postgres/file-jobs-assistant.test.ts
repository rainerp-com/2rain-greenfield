// postgres-suite: postgres-860 (estimate 260 s)
/**
 * EXCEL-IN-1 with the assistant: it drafts "Records from a file" for a type
 * that a company made, and it brings a file in for a person who gives it one in
 * the chat: the same check, the same review, the same yes. Models are scripted;
 * no AI service is asked.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

import { fileImportPages } from '../../apps/web/src/app-server.js';
import {
  OperationsAgentSession,
  type ModelAdapter,
} from '../../packages/operations-agent/src/index.js';
import {
  jobRelease,
  STOPS,
  VOYAGE,
  of,
  withFileJobs,
} from '../helpers/file-jobs-world.js';
import { COMPILE_WAIT } from '../helpers/owner-clicks.js';
import { workbook } from '../helpers/workbook.js';

const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const FILE = workbook([
  { name: 'Read me', rows: [['Voyages of May'], ['Two sheets']] },
  {
    name: 'Voyages',
    rows: [
      ['Number', 'Captain', 'Harbour', 'Fee'],
      ['V-1', 'Ada Example', 'Northpoint', { n: '12.5' }],
      ['V-1', null, 'Southend', { n: '7.5' }],
      ['V-2', 'Bo Example', 'Eastbay', { e: '#N/A' }],
      ['V-3', 'Cy Example', 'Westpier', { n: '20' }],
    ],
  },
]);
type Result = Record<string, unknown>;

/** A model that says what `think` makes of the person's words and of what its
 * tools answered in this turn. */
const scripted = (
  think: (
    said: string,
    results: readonly Result[],
  ) => { name: string; input: unknown } | string,
  seen: Parameters<ModelAdapter['next']>[0][] = [],
): ModelAdapter => ({
  modelId: 'made-up',
  next(request) {
    seen.push(request);
    const { conversation } = request;
    const last = conversation.findLastIndex(({ role }) => role === 'user');
    const asked = conversation[last]!;
    const next = think(
      asked.role === 'user' ? asked.text : '',
      conversation
        .slice(last)
        .flatMap((entry) =>
          entry.role === 'tool'
            ? entry.results.map(({ content }) => JSON.parse(content) as Result)
            : [],
        ),
    );
    return Promise.resolve({
      text: typeof next === 'string' ? next : '',
      toolCalls:
        typeof next === 'string'
          ? []
          : [
              {
                id: randomUUID(),
                name: next.name,
                input: next.input as never,
              },
            ],
      stop: typeof next === 'string' ? 'end' : 'tools',
      usage: {
        inputTokens: 100,
        outputTokens: 10,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
    });
  },
});
const plan = (intent: object) => ({
  name: 'erp_plan',
  input: { intents: [intent] },
});

test(
  'the assistant sets the block up, and brings a workbook in for a person',
  { timeout: 900_000 },
  async () => {
    const heard: Result[] = [];
    const requests: Parameters<ModelAdapter['next']>[0][] = [];
    let jobId = '';
    const chat = scripted((said, results) => {
      const last = results.at(-1);
      if (last) heard.push(last);
      if (/spreadsheet/iu.test(said))
        return last ? 'Drafted.' : plan({ kind: 'customization' });
      if (/take it back/iu.test(said))
        return last
          ? `Then: ${JSON.stringify(last)}`
          : plan({ job: jobId, turn: 'undo' });
      const file = 'voyages.xlsx';
      if (results.length === 0) return plan({ file });
      if (results.length === 1) {
        const [{ into }] = last!.into as [{ into: string }];
        return plan({
          file,
          into,
          reading: {
            sheet: 'Voyages',
            ...(/They are in CAD/u.test(said)
              ? { currencies: { Fee: 'CAD' } }
              : {}),
          },
        });
      }
      return last!.outcome === 'notRead'
        ? 'In which currency are the fees?'
        : `Then: ${JSON.stringify(last)}`;
    }, requests);
    const drafting = scripted(() =>
      !choseKinds
        ? ((choseKinds = true),
          {
            name: 'choose_customization_kinds',
            input: { kinds: ['declareFileImport'] },
          })
        : {
            name: 'draft_customization',
            input: {
              kind: 'declareFileImport',
              entity: VOYAGE,
              take: true,
              same: [of(VOYAGE, 'field', 'number')],
              lineType: STOPS,
            },
          },
    );
    let choseKinds = false;

    await withFileJobs(
      async (w) => {
        const browser = await chromium.launch(
          existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
        );
        try {
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: w.f.app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(30_000);
          const main = page.locator('main');
          const panel = page.locator('[data-side-place]');
          const log = panel.locator('[data-live-log]');
          const ask = page.getByLabel('Ask the assistant');
          const say = async (text: string) => {
            await ask.fill(text);
            await panel.getByRole('button', { name: 'Send' }).click();
          };
          const list = w.f.app.baseUrl + w.listPath('custom_voyage');
          const count = async () => [
            (await w.live(VOYAGE)).length,
            (await w.live(STOPS)).length,
          ];

          // Nobody can give a file for a type that takes none.
          await page.goto(list);
          await page.getByRole('button', { name: 'Assistant' }).click();
          const attach = page.getByLabel('Attach a file');
          const voyages = {
            name: 'voyages.xlsx',
            mimeType: XLSX,
            buffer: FILE,
          };
          await attach.setInputFiles(voyages);
          await expect(log).toContainText(
            'No record type takes a file from you here.',
          );

          // The block, through the assistant's own draft.
          await say(
            'Let people bring voyages in from a spreadsheet. Rows with one number are the stops of one voyage.',
          );
          await expect(log).toContainText('I drafted it', {
            timeout: 4 * COMPILE_WAIT,
          });
          await expect(log).toContainText(
            'It comes in with all its lines or not at all.',
          );
          await page.goto(`${w.f.app.baseUrl}/?customize`);
          page.setDefaultTimeout(4 * COMPILE_WAIT);
          await main
            .getByRole('button', { name: 'Approve', exact: true })
            .click();
          await main
            .getByRole('button', { name: 'Activate now', exact: true })
            .click();
          await expect(main).toContainText('The change is live');
          page.setDefaultTimeout(30_000);

          // A file in the chat: what the AI cannot know, it asks.
          await page.goto(list);
          if (!(await panel.isVisible()))
            await page.getByRole('button', { name: 'Assistant' }).click();
          await attach.setInputFiles(voyages);
          await expect(ask).toHaveValue(
            'Bring in this file.\nFile: voyages.xlsx',
            { timeout: 30_000 },
          );
          await panel.getByRole('button', { name: 'Send' }).click();
          await expect(log).toContainText('In which currency are the fees?', {
            timeout: 60_000,
          });
          const where = heard.find(({ outcome }) => outcome === 'sayWhere')!;
          assert.deepEqual(
            (where.sheets as { sheet: string }[]).map(({ sheet }) => sheet),
            ['Read me', 'Voyages'],
          );
          assert.equal((where.into as unknown[]).length, 1);
          assert.match(
            JSON.stringify(heard.find(({ outcome }) => outcome === 'notRead')),
            /Say in which currency the amounts of/u,
          );

          // All of it is read and shown; nothing is there before the yes.
          await say('They are in CAD. File: voyages.xlsx');
          const card = panel.locator(
            '[data-live-plan]:not([data-live-settled])',
          );
          await expect(card).toContainText('adds 2 records with 3 lines', {
            timeout: 60_000,
            ignoreCase: true,
          });
          await expect(card).toContainText(
            'Bringing in a file always needs your OK.',
          );
          await expect(card).toContainText('1 record is wrong and not saved');
          await expect(card).toContainText('40.00 CAD');
          await expect(card.locator('[data-live-more]')).toContainText(
            'Fee: The spreadsheet shows an error here (#N/A).',
          );
          await expect(card).toContainText('Northpoint');
          await expect(
            card.getByRole('link', { name: 'every row of “voyages.xlsx”' }),
          ).toHaveAttribute('href', /importJob=/u);
          assert.deepEqual(await count(), [0, 0]);
          jobId = /importJob=([0-9a-f-]{36})/u.exec(
            await card.innerHTML(),
          )![1]!;
          await card.getByRole('button', { name: /^Yes/u }).click();
          await expect(log).toContainText('Then: ', { timeout: 60_000 });
          assert.deepEqual(await count(), [2, 3]);
          // The rows were never told to the model, only what stands on the card.
          assert.doesNotMatch(
            JSON.stringify(requests.map(({ conversation }) => conversation)),
            /Southend/u,
          );

          // Taken back through the chat, with a yes of its own.
          await say('Please take it back.');
          await expect(card).toContainText('back: 2 records', {
            timeout: 60_000,
          });
          assert.deepEqual(await count(), [2, 3]);
          await card.getByRole('button', { name: /^Yes/u }).click();
          await expect.poll(count, { timeout: 60_000 }).toEqual([0, 0]);

          // BATCH-298: the file and its way back are two acts of the
          // assistant, each with its proof, though a file writes as a file.
          const { rows: acts } = await w.f.pool.query<Record<string, unknown>>(
            `SELECT t.many,t.under->>'how' AS how,
                EXISTS(SELECT FROM platform.agent_trail_ties y WHERE y.proof_id=t.proof_id) AS tied
              FROM platform.agent_trail t WHERE t.kind='act' ORDER BY t.recorded_at`,
          );
          assert.deepEqual(
            acts,
            [1, 2].map(() => ({ many: true, how: 'yes', tied: true })),
          );

          // Another person, and another company, have no such file.
          const second = await w.secondCompany();
          const { runtime } = w.f.app;
          const kept = (actor: string, company: string) =>
            runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              (view) =>
                runtime.fileImport.jobs!.kept(view, company, 'voyages.xlsx'),
            );
          assert.ok(await kept('manager', w.f.scope));
          assert.equal(await kept('buyer', w.f.scope), null);
          assert.equal(await kept('manager', second), null);

          // BATCH-293: a limit on one step of the lines holds a file that has
          // lines, and one on another type says nothing of it.
          const planned = async (recordTypeId: string, step: string) => {
            const session = new OperationsAgentSession({
              runtime,
              personHeaders: { cookie: 'northstar-demo-actor=manager' },
              companyId: w.f.scope,
              approve: () => Promise.resolve(false),
              immediateEdits: [],
              filePages: fileImportPages,
              limits: {
                read: () =>
                  Promise.resolve([
                    {
                      limitId: 'one',
                      kinds: 'all' as const,
                      recordTypeIds: [recordTypeId],
                      steps: [step],
                      stepsThen: [step],
                      how: 'never' as const,
                      when: 'always' as const,
                      above: null,
                    },
                  ]),
                somebodyThere: () => true,
              },
            });
            const { content } = await session.call('erp_plan', {
              intents: [
                {
                  file: 'voyages.xlsx',
                  into: (where.into as [{ into: string }])[0].into,
                  reading: {
                    sheet: 'Voyages',
                    currencies: { Fee: 'CAD' },
                  },
                },
              ],
            });
            return JSON.stringify(content);
          };
          const never = /Your company does not let the AI do this/u;
          assert.match(
            await planned(STOPS, of(STOPS, 'operation', 'create')),
            never,
          );
          const other = await planned(
            of(VOYAGE, 'entity', 'other'),
            of(STOPS, 'operation', 'create'),
          );
          assert.doesNotMatch(other, never);
          assert.match(other, /declined|waiting|refused by the person/iu);
        } finally {
          await browser.close();
        }
      },
      jobRelease([]),
      {
        assistantModel: () => Promise.resolve(chat),
        draftingProvider: () => Promise.resolve(drafting),
      },
    );
  },
);
