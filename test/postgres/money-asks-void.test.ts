// postgres-suite: postgres-424 (estimate 73 s)
/**
 * MONEY-ASKS-1 on PostgreSQL: a void asks why, shows what becomes due again
 * line by line, and takes "do not bill it again" for an answer (PROOF-2,
 * REPAIR S38). No deposit is above the worth for the assistant either.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';
import type { PoolClient } from 'pg';

import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { letGoLines } from '../../packages/postgres-provider/src/let-go.js';
import { COMPANY } from '../agent/agent-world.js';
import { BILL, HELD, JOB, PAYMENT } from '../helpers/money-asks-design.js';
import {
  formsOf,
  MANAGER,
  said,
  withMoneyWorld,
  type MoneyWorld,
} from '../helpers/money-asks-world.js';
import { N, entity } from '../helpers/proof-names.js';

const VOID = `${BILL}_action_void`;
const AGAIN = `${VOID}.bill_again`;
const COMPLETE = /Void complete\./u;
const DENIED = /denied|PERMISSION|POLICY/iu;
const REPAIR = [['Pump repair', '182.00']] as const;

/** What was kept of the void of an invoice. */
const kept = async (w: MoneyWorld, id: string) =>
  (
    await w.pool.query<{
      reason: string;
      bill_again: boolean;
      undone: string | null;
      by: string;
    }>(
      `SELECT v.reason, v.bill_again, u.reason AS undone, v.recorded_by::text AS by
         FROM platform.open_item_voids v
         LEFT JOIN platform.open_item_void_undos u USING (tenant_id,environment_id,entity_id,record_id)
        WHERE v.record_id=$1`,
      [id],
    )
  ).rows[0];
const voiding = async (w: MoneyWorld, id: string, args: object) =>
  w.tried(VOID, await w.onRecord(BILL, id, args as never));
const nothingNew = async (w: MoneyWorld, type: string, id: string) =>
  /Nothing new to bill/u.test(await said(w.bill(type, id)));

test('a void asks', { timeout: 900_000 }, (t) =>
  withMoneyWorld('money-asks-void', async (w) => {
    await t.test(
      'Void asks why, shows what becomes due line by line, and bills again',
      async () => {
        const job = await w.priced(JOB, 'Pump', [
          ...REPAIR,
          ['Call-out', '40.00'],
        ]);
        const before = await w.booked('revenue');
        const bill = await w.billAndIssue(JOB, job.id);
        assert.equal(await w.booked('revenue'), before - 222);
        const asked = await w.pressVoid(bill);
        assert.equal(asked.status, 200);
        assert.match(asked.text, /Nothing is voided yet\./u);
        assert.match(asked.text, /Pump repair\s*CAD 182\.00/u);
        assert.match(asked.text, /Call-out\s*CAD 40\.00/u);
        assert.match(asked.text, /Together\s*CAD 222\.00/u);
        assert.match(asked.text, /Why is it voided\?/u);
        // Neither half of the answer is enough, and hidden text is none.
        for (const answers of [
          { voidReason: 'Wrong customer' },
          { voidReason: '  ', voidAgain: 'bill' },
          { voidReason: 'a\u200bb\u202e', voidAgain: 'bill' },
        ]) {
          const again = await w.goOn(BILL, bill, asked.html, answers);
          assert.match(
            again.text,
            /Say in one line why this is voided/u,
            'a void was offered without the answer',
          );
          assert.doesNotMatch(again.html, /confirmationGrant/u);
        }
        const review = await w.goOn(BILL, bill, asked.html, {
          voidReason: 'Wrong customer',
          voidAgain: 'bill',
        });
        assert.match(
          review.text,
          /Reason: Wrong customer\. CAD 222\.00 becomes due to be billed again\./u,
        );
        assert.match(review.text, /Pump repair\s*CAD 182\.00/u);
        const done = await w.goOn(BILL, bill, review.html);
        assert.match(done.text, COMPLETE);
        assert.equal(await w.booked('revenue'), before);
        const { by, ...said } = (await kept(w, bill))!;
        assert.ok(by);
        assert.deepEqual(said, {
          reason: 'Wrong customer',
          bill_again: true,
          undone: null,
        });
        assert.match(await w.page(BILL, bill), /Voided by .+: Wrong customer/u);
        assert.doesNotMatch(await w.page(JOB, job.id), /Not to be billed/u);
        assert.deepEqual(await w.amounts((await w.bill(JOB, job.id))!), [
          '182.00',
          '40.00',
        ]);
      },
    );

    await t.test(
      'an answer that is changed after the review is not what was confirmed',
      async () => {
        const job = await w.priced(JOB, 'Changed', REPAIR);
        const bill = await w.billAndIssue(JOB, job.id);
        const review = await w.goOn(
          BILL,
          bill,
          (await w.pressVoid(bill)).html,
          { voidReason: 'Twice', voidAgain: 'bill' },
        );
        const other = await w.goOn(BILL, bill, review.html, {
          voidAgain: 'notBilled',
        });
        assert.doesNotMatch(other.text, COMPLETE);
        assert.equal(await kept(w, bill), undefined);
      },
    );

    await t.test(
      '“Do not bill it again” holds at every button until it is taken back',
      async () => {
        const job = await w.priced(JOB, 'Goodwill', REPAIR);
        const before = await w.booked('revenue');
        const bill = await w.billAndIssue(JOB, job.id);
        const review = await w.goOn(
          BILL,
          bill,
          (await w.pressVoid(bill)).html,
          { voidReason: 'A favour', voidAgain: 'notBilled' },
        );
        assert.match(
          review.text,
          /CAD 182\.00 is not billed again\. That can be taken back/u,
        );
        assert.match((await w.goOn(BILL, bill, review.html)).text, COMPLETE);
        // The invoice is taken out of the books all the same.
        assert.equal(await w.booked('revenue'), before);
        assert.ok(
          await nothingNew(w, JOB, job.id),
          'work marked as not to be billed was billed',
        );
        const page = await w.page(JOB, job.id);
        assert.match(
          page,
          /Not to be billed\s*CAD 182\.00 on B-0*\d+\s*\. Voided by .+ on \S+: A favour/u,
        );
        // The way round, archive and type it again, is closed in true words.
        assert.match(
          await w.tried(
            `${JOB}_lines_archive`,
            await w.onRecord(`${JOB}_lines`, job.lines[0]!),
          ),
          /marked as not to be billed again.*“Bill it again” first/u,
        );
        // Taken back, by a person who may void, with a reason of its own.
        const own = await w.visit(w.urlOf(BILL, bill));
        assert.match(own.text, /marked as not to be billed again/u);
        const form = formsOf(own.html).find((one) => one.voidAction);
        assert.ok(form, 'no “Bill it again” on the page');
        const reviewed = await w.visit(w.urlOf(BILL, bill), {
          ...form,
          voidReason: 'They pay after all',
        });
        assert.match(reviewed.text, /Pump repair\s*CAD 182\.00/u);
        const done = await w.goOn(BILL, bill, reviewed.html);
        assert.equal(done.status, 303, done.text);
        assert.equal((await kept(w, bill))!.undone, 'They pay after all');
        assert.equal(await w.booked('revenue'), before);
        assert.match(
          await w.page(BILL, bill),
          /Billed again since .+: They pay after all/u,
        );
        assert.deepEqual(await w.amounts((await w.bill(JOB, job.id))!), [
          '182.00',
        ]);
        // Once only.
        assert.match(
          await w.tried(
            AGAIN,
            await w.onRecord(BILL, bill, { reason: 'Again' }),
          ),
          /billAgainNone/u,
        );
        assert.match(
          await voiding(w, bill, { reason: 'x', again: 'notBilled' }),
          /notOpen/u,
          'a second void names another reason than its stage',
        );
      },
    );

    await t.test('two people take it back at once: one does', async () => {
      const job = await w.priced(JOB, 'Both', REPAIR);
      const bill = await w.billAndIssue(JOB, job.id);
      assert.equal(
        await voiding(w, bill, { reason: 'x', again: 'notBilled' }),
        'succeeded',
      );
      const input = await w.onRecord(BILL, bill, { reason: 'Back' });
      const answers = await Promise.all([
        w.tried(AGAIN, input),
        w.tried(AGAIN, input),
      ]);
      assert.equal(
        answers.filter((one) => one === 'succeeded').length,
        1,
        JSON.stringify(answers),
      );
    });

    await t.test(
      'what cannot be answered so is refused, and a void without words is as before',
      async () => {
        const job = await w.priced(JOB, 'Doors', REPAIR);
        const bill = await w.billAndIssue(JOB, job.id);
        for (const args of [
          { reason: '' },
          { again: 'notBilled' },
          { reason: 'x', again: 'maybe' },
          { reason: 'x', more: 1 },
        ])
          assert.match(await voiding(w, bill, args), /openItem\.voidInput/u);
        assert.equal(await voiding(w, bill, {}), 'succeeded');
        assert.equal(await kept(w, bill), undefined);
        assert.deepEqual(await w.amounts((await w.bill(JOB, job.id))!), [
          '182.00',
        ]);
        // A payment has nothing that is billed again; it only says why.
        const money = await w.receive('5');
        assert.match(
          await w.tried(
            `${PAYMENT}_action_void`,
            await w.onRecord(PAYMENT, money, {
              reason: 'x',
              again: 'notBilled',
            }),
          ),
          /voidNothingDue/u,
        );
        const asked = await w.pressVoid(money, {}, PAYMENT);
        assert.match(asked.text, /Why is it voided\?/u);
        assert.doesNotMatch(asked.text, /What happens to the work on it/u);
        const review = await w.goOn(PAYMENT, money, asked.html, {
          voidReason: 'Bounced',
        });
        assert.match(
          (await w.goOn(PAYMENT, money, review.html)).text,
          COMPLETE,
        );
        assert.match(await w.page(PAYMENT, money), /Voided by .+: Bounced/u);
      },
    );

    await t.test(
      '“Bill it again” gives back only what stands on this very bill',
      async () => {
        const job = await w.priced(JOB, 'Same number', REPAIR);
        const bill = await w.billAndIssue(JOB, job.id);
        // Another company, listed before this one wherever both are read.
        const other = '00000000-0000-4000-8000-000000000313';
        // Lines of its bill, and of a bill of another type in this company,
        // that have the very same ID. Both are live and were never let go.
        const theirs = randomUUID();
        const otherType = randomUUID();
        const asSetup = async (
          run: (client: PoolClient) => Promise<unknown>,
        ) => {
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role=replica');
            await run(client);
            await client.query('COMMIT');
          } catch (error) {
            await client.query('ROLLBACK');
            throw error;
          } finally {
            client.release();
          }
        };
        const bills = await w.tableOf(BILL);
        // The other company's paper with this ID, removed or live.
        const twin = (archived: boolean) =>
          asSetup(async (client) => {
            await client.query(
              `DELETE FROM north_star_module.${bills} WHERE record_id=$1 AND legal_entity_id=$2`,
              [bill, other],
            );
            const { rows: stored } = await client.query<{ names: string }>(
              `SELECT string_agg(quote_ident(attname),',') AS names FROM pg_attribute
                WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
              [`north_star_module.${bills}`],
            );
            const names = stored[0]!.names;
            const { rowCount } = await client.query(
              `INSERT INTO north_star_module.${bills} (${names})
                 SELECT ${names} FROM (
                   SELECT (jsonb_populate_record(b, jsonb_build_object('legal_entity_id',$2::uuid,
                     'archived_at',CASE WHEN $3 THEN clock_timestamp() END))).*
                     FROM north_star_module.${bills} b
                    WHERE b.record_id=$1 AND b.legal_entity_id=$4) twin`,
              [bill, other, archived, COMPANY],
            );
            assert.equal(rowCount, 1);
            // Ours is written again, so a read without its company meets theirs first.
            await client.query(
              `UPDATE north_star_module.${bills} SET record_id=record_id WHERE record_id=$1 AND legal_entity_id=$2`,
              [bill, COMPANY],
            );
          });
        const forget = (lines: string[]) =>
          asSetup((client) =>
            client.query(
              'DELETE FROM platform.open_item_supplied_lines WHERE line_id=ANY($1::uuid[])',
              [lines],
            ),
          );
        const standing = async () =>
          (
            await w.pool.query<{ line: string }>(
              `SELECT line_id::text AS line FROM platform.open_item_supplied_lines
                WHERE item_id=$1 AND released_at IS NULL ORDER BY 1`,
              [bill],
            )
          ).rows.map(({ line }) => line);
        await twin(true);
        assert.equal(
          await voiding(w, bill, { reason: 'x', again: 'notBilled' }),
          'succeeded',
        );
        const { rows: kept } = await w.pool.query<{ company: string }>(
          'SELECT company_id::text AS company FROM platform.open_item_voids WHERE record_id=$1',
          [bill],
        );
        assert.deepEqual(
          kept,
          [{ company: COMPANY }],
          'the void was kept for the company of a removed bill',
        );
        const own = await standing();
        assert.equal(own.length, 1, 'the line left unbilled was not kept');
        const copy = (client: PoolClient, line: string, company: string) =>
          client.query(
            `INSERT INTO platform.open_item_supplied_lines
               SELECT (jsonb_populate_record(s, jsonb_build_object(
                 'line_id',$2::uuid,'legal_entity_id',$3::uuid,'supply_key',$2::text))).*
                 FROM platform.open_item_supplied_lines s WHERE s.line_id=$1`,
            [own[0], line, company],
          );
        await asSetup(async (client) => {
          await copy(client, theirs, other);
          await copy(client, otherType, COMPANY);
        });
        try {
          // What a person let go in one company is not let go in the other.
          const reader = await w.pool.connect();
          let letGo: string[];
          try {
            await reader.query('BEGIN');
            await reader.query(
              `SELECT set_config('north_star.tenant_id',tenant_id::text,true),
                      set_config('north_star.environment_id',environment_id::text,true)
                 FROM platform.open_item_supplied_lines WHERE line_id=$1`,
              [own[0]],
            );
            letGo = [...(await letGoLines(reader, [own[0]!, theirs])).keys()];
          } finally {
            await reader.query('ROLLBACK');
            reader.release();
          }
          assert.deepEqual(
            letGo,
            own,
            'a void here let go of the line of another company',
          );
          const again = async () =>
            w.tried(
              AGAIN,
              await w.onRecord(BILL, bill, { reason: 'They pay after all' }),
            );
          // While a line of another type stands on the same number nobody can
          // say whose it is, so nothing is given back.
          assert.match(await again(), /notOpen/u);
          assert.deepEqual(
            await standing(),
            [own[0]!, theirs, otherType].sort(),
            'a bill of another type can be billed twice',
          );
          await forget([otherType]);
          // Two live papers with one ID are not one paper to press on.
          await twin(false);
          assert.match(
            await again(),
            /recordMissing/u,
            'a press chose one of two companies’ bills',
          );
          assert.deepEqual(await standing(), [own[0]!, theirs].sort());
          await twin(true);
          assert.equal(
            await again(),
            'succeeded',
            'a removed bill of another company stood in for this one',
          );
          assert.deepEqual(
            await standing(),
            [theirs],
            'the bill of another company can be billed twice',
          );
        } finally {
          await forget([theirs, otherType]);
          await asSetup((client) =>
            client.query(
              `DELETE FROM north_star_module.${bills} WHERE record_id=$1 AND legal_entity_id=$2`,
              [bill, other],
            ),
          );
        }
        assert.deepEqual(await w.amounts((await w.bill(JOB, job.id))!), [
          '182.00',
        ]);
      },
    );

    await t.test(
      'an invoice typed by hand has nothing to leave out',
      async () => {
        const bill = await w.create(
          BILL,
          { name: 'By hand', currency: 'CAD' },
          { customer: w.customer },
        );
        await w.create(
          `${BILL}_lines`,
          { line_number: '1', item: 'Typed', amount: '10' },
          { parent: bill },
        );
        await w.issue(bill);
        assert.match(
          await voiding(w, bill, { reason: 'x', again: 'notBilled' }),
          /voidNothingDue/u,
        );
        assert.doesNotMatch(
          (await w.pressVoid(bill)).text,
          /What happens to the work on it/u,
        );
        assert.equal(await voiding(w, bill, { reason: 'x' }), 'succeeded');
      },
    );

    await t.test(
      '“Bill it again” is asked under the right to void, and refused without it',
      async () => {
        const job = await w.priced(JOB, 'Rights', REPAIR);
        const bill = await w.billAndIssue(JOB, job.id);
        await voiding(w, bill, { reason: 'x', again: 'notBilled' });
        const input = await w.onRecord(BILL, bill, { reason: 'Mine' });
        const other = await w.billAndIssue(
          JOB,
          (await w.priced(JOB, 'Other', REPAIR)).id,
        );
        await w.without(`${N}permission.${BILL}_action_void`, async () => {
          assert.match(await w.tried(AGAIN, input), DENIED);
          assert.match(
            await voiding(w, other, { reason: 'x', again: 'notBilled' }),
            DENIED,
          );
          const seen = await w.visit(w.urlOf(BILL, bill));
          assert.match(seen.text, /marked as not to be billed again/u);
          assert.doesNotMatch(seen.html, /name="voidAction"/u);
        });
        assert.ok(
          await nothingNew(w, JOB, job.id),
          'work marked as not to be billed was billed',
        );
        assert.equal(await kept(w, other), undefined);
        // Nor does somebody who asks for another company read why.
        const told = (company: string) =>
          w.runtime.entry.run(MANAGER, (view) =>
            w.runtime.itemVoids.said(view, entity(BILL), [company], [bill]),
          );
        assert.equal((await told(COMPANY)).size, 1);
        assert.equal(
          (await told(randomUUID())).size,
          0,
          'another company read why it was voided',
        );
      },
    );

    await t.test(
      'the assistant voids nothing: it says where a person is asked',
      async () => {
        const job = await w.priced(JOB, 'Assistant', REPAIR);
        const bill = await w.billAndIssue(JOB, job.id);
        const agent = new OperationsAgentSession({
          runtime: w.runtime,
          companyId: COMPANY,
          personHeaders: MANAGER.headers,
          immediateEdits: [],
          approve: () => Promise.resolve(true),
        });
        await agent.call('erp_query', {
          queryId: `${BILL}_get`,
          arguments: { recordId: bill },
        });
        for (const operation of [VOID, AGAIN]) {
          const planned = await agent.call('erp_plan', {
            intents: [
              {
                operationId: `${N}operation.${operation}`,
                target: bill,
                arguments: { reason: 'A favour', again: 'notBilled' },
              },
            ],
          });
          assert.ok(planned.isError);
          assert.match(
            JSON.stringify(planned),
            /A person voids a document on its own page/u,
          );
        }
        assert.equal(await kept(w, bill), undefined);
        // A deposit above the price: the person reads both figures there too.
        const money = await w.receive('200');
        const id = await w.draftHold(HELD, job.id, '200');
        for (const [queryId, recordId] of [
          [HELD, id],
          [PAYMENT, money],
        ])
          await agent.call('erp_query', {
            queryId: `${queryId!}_get`,
            arguments: { recordId: recordId! },
          });
        const held = await agent.call('erp_plan', {
          intents: [
            {
              operationId: `${N}operation.${HELD}_action_issue`,
              target: id,
              arguments: { source: money },
            },
          ],
        });
        assert.match(
          JSON.stringify(held),
          /comes to CAD 182\.00\. With this CAD 200\.00 is held for it, CAD 18\.00 more than it bills\./u,
        );
      },
    );

    await t.test(
      'clicked in a browser: void, not billed again, and taken back',
      async () => {
        const job = await w.priced(JOB, 'Clicked', REPAIR);
        const bill = await w.billAndIssue(JOB, job.id);
        const browser = await chromium.launch(
          existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {},
        );
        try {
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: w.app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const main = page.locator('main').first();
          const press = async (name: string) => {
            // Also one that is kept behind the page's "More" menu.
            const named = page
              .locator('button')
              .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') });
            const button = main.locator(named);
            // Behind one menu and no second one: BUTTON-ACTS-2 put "Custom
            // actions" ("Mark as sent") inside "More", beside this button.
            if (!(await button.isVisible()))
              await main
                .locator('details')
                .filter({ has: named })
                .locator('> summary')
                .click();
            await Promise.all([page.waitForLoadState('load'), button.click()]);
          };
          await page.goto(w.urlOf(BILL, bill).href);
          await press('Void');
          await main.getByText('Nothing is voided yet.').waitFor();
          await main
            .getByRole('row', { name: 'Pump repair CAD 182.00' })
            .waitFor();
          // The browser itself asks for both halves of the answer.
          await main.getByRole('button', { name: 'Continue' }).click();
          await main.getByText('Nothing is voided yet.').waitFor();
          await main.getByLabel('Why is it voided?').fill('A favour');
          await main.getByLabel('Do not bill it again').check();
          await press('Continue');
          await main
            .getByText('CAD 182.00 is not billed again.', { exact: false })
            .waitFor();
          await press('Confirm Void');
          await page.getByText('Void complete.', { exact: false }).waitFor();
          await page.goto(w.urlOf(JOB, job.id).href);
          const mark = page.getByRole('region', { name: 'Not to be billed' });
          assert.match(await mark.innerText(), /CAD 182\.00 on B-/u);
          await mark.getByRole('link').click();
          const told = page.getByRole('region', { name: 'Void', exact: true });
          await told.getByText('Bill it again', { exact: true }).click();
          await told.getByLabel('Why is it billed after all?').fill('They pay');
          await press('Review bill it again');
          await press('Confirm bill it again');
          await page
            .getByRole('region', { name: 'Void', exact: true })
            .getByText('Billed again since', { exact: false })
            .waitFor();
          assert.deepEqual(await w.amounts((await w.bill(JOB, job.id))!), [
            '182.00',
          ]);
        } finally {
          await browser.close();
        }
      },
    );
  }),
);
