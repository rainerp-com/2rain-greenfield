// postgres-suite: postgres-807 (estimate 60 s)
/**
 * CLOSE-LIST-1, clicked in a browser: what a person reads before a step that
 * waits, on the page of a company and on a record of a type the company made. No
 * button to confirm stands where nobody may go past; a reason is typed where
 * somebody may, and read again beside the yes.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  GONE_PAST_SOURCE,
  OPEN_BEFORE_COLUMNS,
  OPEN_BEFORE_SOURCE,
} from '../../packages/canonical-model/src/ready-before-source.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/index.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { COMPANY } from '../agent/agent-world.js';
import { calledAct } from '../helpers/books-act-press.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  booksAuthored,
  firstOf,
  NS,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  CHORE,
  choreColumn,
  choreList,
  FIRING,
  kilnTypes,
  kilnWorld,
  notDoneYet,
  readyBefore,
  tabOf,
} from '../helpers/ready-before-world.js';
import { readyList } from '../helpers/source-lists.js';

const ORDER = 'custom_kiln_order';
const chain = () => {
  const made = [
    ...kilnTypes(),
    notDoneYet,
    // An order whose own action also fires what it names.
    {
      kind: 'addRecordType',
      label: 'Kiln order',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: `${NS}:entity.${ORDER}`,
      label: 'Firing',
      target: `${NS}:entity.${FIRING}`,
      required: false,
    },
    {
      kind: 'declareLifecycle',
      entity: `${NS}:entity.${ORDER}`,
      initial: 'Asked',
      states: [{ label: 'Asked' }, { label: 'Made' }],
      transitions: [{ from: 'Asked', to: 'Made', label: 'Make' }],
    },
    {
      kind: 'addLinkedStep',
      entity: `${NS}:entity.${ORDER}`,
      action: 'Make',
      link: `${NS}:relation.${ORDER}_firing`,
      operation: `${NS}:operation.${FIRING}_action_fire`,
    },
  ];
  const tab = tabOf(booksAuthored(made), choreList, 'Not done yet');
  const told = { who: choreColumn('has_it'), due: choreColumn('until') };
  const waiting: Json[] = [
    ...made,
    readyBefore('bookkeeping_books_close', choreList, tab, {
      ...told,
      past: 'yes',
    }),
    readyBefore(`${FIRING}_action_fire`, choreList, tab, {
      ...told,
      link: `${NS}:relation.${CHORE}_firing`,
    }),
  ];
  // The company places what holds a firing back on the page of a firing.
  const authored = booksAuthored(waiting) as Json & {
    surfaces: { surfaceId: string }[];
  };
  const PAGE = `${NS}:surface.${FIRING}_detail`;
  return [
    ...waiting,
    layoutCommand(
      {
        ...layoutOf(authored, PAGE, 'detail'),
        known: knownForPages(authored)(
          authored.surfaces.find(
            ({ surfaceId }) => surfaceId === PAGE,
          ) as never,
        ),
      },
      {
        action: 'addPart',
        part: {
          label: 'Before it is fired',
          entries: [
            {
              source: OPEN_BEFORE_SOURCE,
              show: 'table' as const,
              columns: OPEN_BEFORE_COLUMNS.map(({ columnId }) => ({
                columnId,
              })),
            },
          ],
        },
      },
    ) as unknown as Json,
    readyList(GONE_PAST_SOURCE)(authored) as Json,
  ];
};

test('what is open is read before the yes', { timeout: 600_000 }, async (t) => {
  await withMonthlyBooks('ready-before-clicks', chain(), async (w) => {
    const k = kilnWorld(w);
    const firing = await k.made(FIRING, { name: 'Harbour bricks' });
    const chore = await k.made(
      CHORE,
      { name: 'Sweep the flue', has_it: 'Ada', until: firstOf(-1) },
      { firing },
    );
    const through = new Date(Date.parse(firstOf(0)) - 86_400_000)
      .toISOString()
      .slice(0, 10);
    const { o, page, close } = await clicksOn(w.app.baseUrl);
    try {
      await t.test('a step of another record asks as well', async () => {
        const order = await k.made(ORDER, { name: 'Eighty' }, { firing });
        await page.goto(w.recordUrl(ORDER, order));
        await o.press('Make');
        await o.press('Confirm Make');
        const text = await o.text();
        assert.match(text, /Not done yet” holds it back/u);
        assert.doesNotMatch(text, /Sweep the flue/u);
        const { rows } = await w.pool.query<{ state: string }>(
          `SELECT ${w.table(`${NS}:entity.${ORDER}`).column(`${NS}:derived_state_field.machine.${ORDER}`)} AS state
               FROM ${w.table(`${NS}:entity.${ORDER}`).name} WHERE record_id = $1`,
          [order],
        );
        assert.match(rows[0]!.state, /_asked$/u);
      });
      await t.test(
        'the assistant says it before it asks for a yes',
        async () => {
          const shown: PlanForApproval[] = [];
          const assistant = new OperationsAgentSession({
            immediateEdits: firstPartyImmediateEdits(),
            runtime: w.app.runtime,
            personHeaders: { cookie: 'northstar-demo-actor=manager' },
            companyId: COMPANY,
            approve: (plan) => {
              shown.push(plan);
              return Promise.resolve(false);
            },
          });
          await assistant.call('erp_query', {
            queryId: `${NS}:query.${FIRING}_get`,
            arguments: { recordId: firing },
          });
          await assistant.call('erp_plan', {
            intents: [
              {
                operationId: `${NS}:operation.${FIRING}_action_fire`,
                target: firing,
              },
            ],
          });
          assert.match(
            shown[0]?.steps[0]?.warnings?.[0] ?? '',
            /^Fire waits\. Kiln chore: Not done yet: 1 open \(Sweep the flue, Ada, by [\d-]+\)\.$/u,
          );
        },
      );
      await t.test('an action that nobody goes past', async () => {
        const at = w.recordUrl(FIRING, firing);
        await page.goto(at);
        // The part the company placed says it before anybody presses.
        assert.match(
          await o.text(),
          /Before it is fired[\s\S]*Fire[\s\S]*Sweep the flue[\s\S]*Ada/u,
        );
        await o.press('Fire');
        const text = await o.text();
        assert.match(text, /Sweep the flue, Ada, by \d{4}-\d{2}-\d{2}/u);
        assert.match(text, /This has to be empty first/u);
        assert.equal(
          await page
            .getByRole('button', { name: /^(?:Continue|Confirm)/u })
            .count(),
          0,
        );
        await k.press(`${CHORE}_action_do`, {
          recordId: chore,
          expectedRevision: 1,
        });
        await page.goto(at);
        assert.match(await o.text(), /Nothing holds this back/u);
        await o.press('Fire');
        await o.press('Confirm Fire');
        assert.match(await o.text(), /Fired/u);
      });
      await t.test('closing the month, with a reason', async () => {
        await k.made(CHORE, { name: 'Count the bricks', has_it: 'Theo' });
        await page.goto(
          `${w.app.baseUrl}/?${new URLSearchParams({ surface: `${NS}:surface.legal_entity_detail`, record: COMPANY }).toString()}`,
        );
        // BATCH-295: the close is a button of the books (BOOKS-PARTS-1).
        const close = calledAct('closeBooks');
        await o.press(close);
        await o.fill('Close up to and with', through);
        await o.press('Review');
        assert.match(await o.text(), /1 open \(Count the bricks, Theo\)/u);
        // No yes stands there while a list is open.
        assert.equal(await page.locator('[data-step-review]').count(), 0);
        await o.press('Go on with the reason');
        assert.match(await o.text(), /Say why you go past it/u);
        await o.fill('Go past it, because', 'Counted on Monday');
        await o.press('Go on with the reason');
        assert.match(
          await o.text(),
          /You go past what is still open[\s\S]*Not done yet: Counted on Monday/u,
        );
        // Another row came while the yes stood there: it is another yes.
        const late = await k.made(CHORE, { name: 'Wash the glaze pots' });
        await o.press(close);
        assert.match(
          await o.text(),
          /changed since you looked at it[\s\S]*Nothing was changed/u,
        );
        assert.deepEqual(
          (await k.kept()).filter((one) => one.includes('Monday')),
          [],
        );
        await k.press(`${CHORE}_action_do`, {
          recordId: late,
          expectedRevision: 1,
        });
        await o.press('Look again');
        await o.press('Review');
        await o.fill('Go past it, because', 'Counted on Monday');
        await o.press('Go on with the reason');
        await o.press(close);
        assert.match(await o.text(), /Done: /u);
        assert.deepEqual(
          (await k.kept()).filter((one) => one.includes('Monday')),
          [`Kiln chore: Not done yet | 1 | ${through} | Counted on Monday`],
        );
      });
      await t.test('who went past, without one list each in turn', async () => {
        const { asked } = await oneListAway({
          admin: w.pool,
          gateway: w.app.runtime.queryGateway,
          run: (work) => k.as('manager', work as never),
          company: COMPANY,
        });
        assert.deepEqual(asked, ['northstar.readiness:source.gone_past']);
      });
    } finally {
      await close();
    }
  });
});
