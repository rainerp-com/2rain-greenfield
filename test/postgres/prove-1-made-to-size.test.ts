// postgres-suite: postgres-720 (estimate 221 s)
/**
 * PROVE-1, item 2: a made-to-size thing with options, its quote on paper and,
 * once the quote is accepted, its order. The record types are made up; the
 * company makes all of it by Customize changes, and designs and makes the
 * paper by clicking. Width times height times the rate of the glass chosen
 * from a list, plus a frame and extras from a list with prices. A frame that
 * does not fit the size is refused at the save, in the company's words.
 *
 * The second test: a rule over the options on the quote's lines is asked when
 * the quote itself is saved and at "Accept", which it stops in the company's
 * words while the lines are wrong. Adding or taking off a line asks nothing by
 * itself (TOTALS-RULE-1 closed what this proof found: a move read no total).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { startRuntime } from '../helpers/customization-fixture.js';

import {
  BRACE_AT_ACCEPT,
  BRACE_AT_SAVE,
  FRAME_RULE,
  GLASS,
  LINES,
  MAKE_ORDER,
  NO_BRACE,
  OPTION,
  ORDER,
  PRICES,
  QUOTE,
  TOO_WIDE,
  TYPES,
} from '../helpers/prove-1-made-to-size-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  entity,
  field,
  N,
  relation,
  withProve1World,
  type Json,
} from '../helpers/prove-1-world.js';

test(
  'a made-to-size pane with options, its quote paper and its order',
  { timeout: 1_800_000 },
  async (t) => {
    await withProve1World('prove-1-made-to-size', async (w) => {
      await w.save(TYPES, PRICES, FRAME_RULE, MAKE_ORDER);
      const second = await w.secondCompany();

      // The paper of a quote, designed by clicking in Customize.
      const page = await w.page();
      const main = page.locator('main');
      await page.goto(
        `${w.app.baseUrl}/?${new URLSearchParams({ customize: '1', documentTemplate: entity(QUOTE) }).toString()}`,
      );
      const form = page.locator(
        '[data-customize-form="addDocumentTemplateRevision"]',
      );
      const get = '(custom pane quotes get)';
      await form.getByLabel('Template name').fill('Pane quote');
      await form.getByLabel('Heading', { exact: true }).fill('Our quote');
      await form
        .locator('select[name="documentKind"]')
        .selectOption({ label: 'Quote' });
      await form
        .locator('select[name="identity"]')
        .selectOption({ label: `Name ${get}` });
      for (const [index, label] of [
        'Name',
        'Width',
        'Height',
        'Frame · Name',
      ].entries())
        await form
          .locator(`select[name="field_${String(index)}"]`)
          .selectOption({ label: `${label} ${get}` });
      await form.locator('summary', { hasText: 'Line table' }).click();
      await form.locator('input[name="tableLabel"]').fill('Extras');
      for (const [index, label] of ['Extra', 'Price'].entries())
        await form
          .locator(`select[name="column_${String(index)}"]`)
          .selectOption({ label: `Extras · ${label}` });
      await form.locator('summary', { hasText: 'Under the tables' }).click();
      for (const [index, label] of [
        `Glass price ${get}`,
        `Price, worked out ${get}`,
      ].entries())
        await form
          .locator(`select[name="under_${String(index)}"]`)
          .selectOption({ label });
      await form
        .getByRole('button', { name: 'Draft template revision' })
        .click({ timeout: 300_000 });
      await main
        .getByRole('button', { name: 'Approve' })
        .click({ timeout: 300_000 });
      await main
        .getByRole('button', { name: 'Activate now' })
        .click({ timeout: 300_000 });
      await main.getByText('The change is live').waitFor({ timeout: 300_000 });

      await w.create(GLASS, {
        name: 'Clear',
        price_per_square_metre: '100',
      });
      const tinted = await w.create(GLASS, {
        name: 'Tinted',
        price_per_square_metre: '130',
      });
      const option = (name: string, price: string, mark?: 'frame') =>
        w.create(OPTION, {
          name,
          price,
          strong_frame: mark === 'frame',
          braces: false,
        });
      const strong = await option('Strong frame', '80', 'frame');
      const light = await option('Light frame', '30');
      const motor = await option('Motor', '250');

      let line = 0;
      const extra = (quote: string, chosen: string) =>
        w.create(
          LINES,
          { line_number: String((line += 1)) },
          { parent: quote, option: chosen },
        );
      const price = async (quote: string) =>
        Number(await w.shown(QUOTE, quote, 'price')).toFixed(2);
      const quote = (name: string, width: string, frame: string) =>
        w.create(
          QUOTE,
          { name, width, height: '1.2' },
          { glass: tinted, frame },
        );

      // Refused at the save, before anything of the quote exists.
      await assert.rejects(quote('Too light', '2.4', light), {
        message: new RegExp(TOO_WIDE, 'u'),
      });
      assert.deepEqual(await w.rows(QUOTE), []);
      const wide = await quote('North window', '2.4', strong);
      const open = async (id: string) => {
        await page.goto(w.urlOf(QUOTE, id));
      };
      const press = async (name: string) => {
        await page
          .locator('main :is(a, button)')
          .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') })
          .first()
          .click();
      };

      await t.test(
        'width times height times the rate, plus options from the list',
        async () => {
          assert.equal(await w.shown(QUOTE, wide, 'rate'), '130.00');
          // 2.4 x 1.2 x 130 = 374.40, the strong frame 80.
          assert.equal(await price(wide), '454.40');
          await extra(wide, motor);
          assert.equal(await price(wide), '704.40');
          const [chosen] = await w.linesOf(LINES, wide);
          assert.equal(chosen!.values[`${N}field.${LINES}_extra`], 'Motor');
          assert.equal(chosen!.values[`${N}field.${LINES}_price`], '250.00');
        },
      );

      await t.test('a wrong frame is refused at a save', async () => {
        // A narrow pane takes the light frame.
        const narrow = await quote('Hatch', '2', light);
        assert.equal(await price(narrow), '342.00');
        assert.match(
          await w.edit(QUOTE, narrow, { width: '2.01' }),
          new RegExp(TOO_WIDE, 'u'),
        );
      });

      await t.test(
        'accepted, then its paper and its order by clicking',
        async () => {
          await open(wide);
          await press('Accept');
          await page.getByRole('button', { name: 'Confirm Accept' }).click();
          for (let tries = 0; ; tries += 1) {
            const { values } = await w.world.read(QUOTE, wide);
            const state = values[`${N}derived_state_field.machine.${QUOTE}`];
            if (String(state).endsWith('_accepted')) break;
            assert.ok(tries < 30, await main.innerText());
            await page.waitForTimeout(1_000);
          }
          await open(wide);
          const panel = page.locator('details[data-documents]');
          await panel.locator('summary').click();
          await panel.getByRole('button', { name: 'Generate PDF' }).click();
          await page.getByText('PDF attached.').waitFor();
          const [paper] = await w.papers(wide);
          for (const words of [
            'Our quote',
            'North window',
            '2.40',
            '1.20',
            'Motor',
            '250.00',
            'Strong frame',
            '374.40',
            '704.40',
          ])
            assert.ok(paper!.includes(words), `${words} in:\n${paper!}`);
          assert.ok(!paper!.includes('Light frame'), paper);

          await open(wide);
          // The button stands folded away under "More".
          for (const fold of await page
            .locator('main details')
            .filter({
              has: page.locator('button', { hasText: 'Make order' }),
            })
            .all())
            await fold.locator(':scope > summary').click();
          await press('Make order');
          await press('Review Make order');
          const orders = () => w.rows(ORDER);
          // The review says what will be made; its own button makes it.
          const yes = page
            .locator('main button:visible')
            .filter({ hasText: /Make order|^\s*Confirm/u })
            .filter({ hasNotText: /Review/u });
          for (let tries = 0; (await orders()).length === 0; tries += 1) {
            assert.ok(tries < 30, await main.innerText());
            if ((await yes.count()) > 0) await yes.first().click();
            await page.waitForTimeout(1_000);
          }
          const [order] = await orders();
          const of = (name: string) =>
            order!.values[`${N}field.${ORDER}_${name}`];
          assert.deepEqual(
            [of('name'), of('width'), of('height'), of('glass_price')],
            ['North window', '2.40', '1.20', '374.40'],
          );
          assert.deepEqual(
            (await w.linesOf(`${ORDER}_lines`, order!.recordId))
              .map(
                ({ values }) =>
                  `${String(values[`${N}field.${ORDER}_lines_extra`])} ${String(values[`${N}field.${ORDER}_lines_price`])}`,
              )
              .sort(),
            ['Motor 250.00'],
          );
        },
      );

      await t.test('the second company sees and gets nothing', async () => {
        for (const type of [QUOTE, ORDER, GLASS, OPTION])
          assert.deepEqual(await second.rows(type), [], type);
        await assert.rejects(second.world.read(QUOTE, wide));
        const made = await w.generate(
          QUOTE,
          wide,
          `${N}template.custom_pane_quote`,
          second.id,
        );
        assert.notEqual(made.status, 201, made.body);
        assert.equal((await w.papers(wide)).length, 1);
        assert.notEqual(
          await second.tried(`${QUOTE}_action_accept`, {
            recordId: wide,
            expectedRevision: 1,
          }),
          'done',
        );
      });
      assert.deepEqual(w.faults, []);
    });
  },
);

/**
 * The same design installed, in a deployment that says it narrows no query, as
 * the staff server does (and, since TOTALS-RULE-1, the local demo server).
 */
test(
  'a rule over the lines is right at a save and at "Accept"',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'prove-1-lines-rule',
      async ({ connection: c }) => {
        const url = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const runtime = await startRuntime(url, 'prove-1-lines-rule', {
          compiledApplication: installableRelease([
            TYPES,
            PRICES,
            FRAME_RULE,
            MAKE_ORDER,
            BRACE_AT_SAVE,
            BRACE_AT_ACCEPT,
          ] as never),
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        try {
          const world = worldOver(
            runtime,
            String(c.database),
            url,
            'prove-1-lines-rule',
          );
          const values = (type: string, given: Json) =>
            Object.fromEntries(
              Object.entries(given).map(([k, v]) => [field(`${type}_${k}`), v]),
            );
          const create = async (
            type: string,
            given: Json,
            links: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const done = await world.invoke(`${type}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: values(type, given),
              relations: Object.fromEntries(
                Object.entries(links).map(([k, v]) => [
                  relation(`${type}_${k}`),
                  v,
                ]),
              ),
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
          };
          const tried = async (operation: string, input: Json) => {
            try {
              const done = await world.invoke(operation, input as never);
              return done.outcome === 'succeeded'
                ? 'done'
                : JSON.stringify(done);
            } catch (error) {
              const { code, message } = error as Error & { code?: string };
              return `${String(code ?? '')} ${message}`;
            }
          };
          const onRecord = async (type: string, recordId: string) => ({
            recordId,
            expectedRevision: (await world.read(type, recordId)).revision,
          });
          const tall = async (id: string) =>
            tried(`${QUOTE}_update`, {
              ...(await onRecord(QUOTE, id)),
              patch: values(QUOTE, { height: '3' }),
            });
          const quote = (name: string) =>
            create(QUOTE, { name, width: '1.5', height: '1.8' });
          const braces = await create(OPTION, {
            name: 'Corner braces',
            price: '45',
            strong_frame: false,
            braces: true,
          });
          const brace = (id: string) =>
            create(LINES, { line_number: '1' }, { parent: id, option: braces });

          const bare = await quote('No braces');
          assert.match(await tall(bare), new RegExp(NO_BRACE, 'u'));
          const braced = await quote('Braced');
          await brace(braced);
          assert.equal(await tall(braced), 'done');
          const accept = async (id: string) =>
            tried(`${QUOTE}_action_accept`, await onRecord(QUOTE, id));
          // TOTALS-RULE-1: the lines are right, and it is accepted.
          assert.equal(await accept(braced), 'done');
          // Taking the line off again asks nothing; "Accept" then does.
          const later = await quote('Unbraced later');
          const gone = await brace(later);
          assert.equal(await tall(later), 'done');
          assert.equal(
            await tried(`${LINES}_archive`, await onRecord(LINES, gone)),
            'done',
          );
          assert.equal(
            await accept(later),
            `MODULE_TRANSITION_GUARD_REFUSED ${NO_BRACE}`,
          );
          await brace(later);
          assert.equal(await accept(later), 'done');
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
