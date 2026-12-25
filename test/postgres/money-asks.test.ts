// postgres-suite: postgres-451 (estimate 200 s)
/**
 * MONEY-ASKS-1 on PostgreSQL. A deposit is held only up to what the work is
 * worth (PROOF-2, MAKE 32), and a void asks why, shows what becomes due again
 * and takes "do not bill it again" for an answer (REPAIR S38).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BILL,
  EXTRA,
  formsOf,
  HELD,
  JOB,
  MANAGER,
  PAYMENT,
  said,
  withMoneyWorld,
  type MoneyWorld,
} from '../helpers/money-asks-world.js';
import { N, entity } from '../helpers/proof-names.js';

const VOID = `${BILL}_action_void`;
const AGAIN = `${VOID}.bill_again`;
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

test('money asks', { timeout: 900_000 }, (t) =>
  withMoneyWorld('money-asks', async (w) => {
    await t.test(
      'a deposit above what the job is worth is refused, with what is still possible',
      async () => {
        const job = await w.priced(JOB, 'Gate', [
          ['North', '8000.00'],
          ['South', '2000.00'],
        ]);
        const money = await w.receive('20000.02');
        assert.equal(
          await said(w.hold(money, job.id, '10000.01')),
          'What that record bills comes to CAD 10,000.00. So at most CAD 10,000.00 can be held for it, not CAD 10,000.01. Nothing was held.',
        );
        const first = await w.hold(money, job.id, '1800');
        assert.match(
          first.summary,
          /What that record bills comes to CAD 10,000\.00\. After this at most CAD 8,200\.00 more can be held for it\./u,
        );
        assert.equal(
          await said(w.hold(money, job.id, '8200.01')),
          'What that record bills comes to CAD 10,000.00, and CAD 1,800.00 is held for it already. So at most CAD 8,200.00 more can be held for it, not CAD 8,200.01. Nothing was held.',
        );
        assert.equal(await w.booked('other_current_liability'), -1800);
        await w.hold(money, job.id, '8200');
        assert.match(
          await said(w.hold(money, job.id, '0.01')),
          /So nothing more can be held for it\./u,
        );
        assert.equal(await w.booked('other_current_liability'), -10000);
        // Undo: the first one is given back and voided, and so much is free.
        const { rows } = await w.pool.query<{ id: string }>(
          `SELECT a.record_id::text AS id FROM north_star_module.${await tableOf(w, 'custom_deposits_held_uses')} a
            WHERE a.archived_at IS NULL AND to_jsonb(a)::text LIKE '%' || $1 || '%'`,
          [first.id],
        );
        await w.press('custom_deposits_held_uses_archive', {
          recordId: money,
          expectedRevision: (await w.read(PAYMENT, money)).revision,
          arguments: { applicationIds: [rows[0]!.id] },
        });
        await w.press(
          `${HELD}_action_void`,
          await w.onRecord(HELD, first.id, { reason: 'Paid back' }),
        );
        assert.match(
          await said(w.hold(money, job.id, '1800.01')),
          /at most CAD 1,800\.00 more can be held/u,
        );
        await w.hold(money, job.id, '1800');
      },
    );

    await t.test(
      'an extra linked to the job adds to what it is worth; one put away does not',
      async () => {
        const job = await w.priced(JOB, 'Fence', [['Fence', '1000']]);
        const extra = await w.priced(EXTRA, 'Lock', [['Lock', '200']], {
          job: job.id,
        });
        const money = await w.receive('5000');
        assert.match(
          await said(w.hold(money, job.id, '1200.01')),
          /comes to CAD 1,200\.00\./u,
        );
        await w.press(`${EXTRA}_lines_archive`, {
          ...(await w.onRecord(`${EXTRA}_lines`, extra.lines[0]!)),
        });
        assert.match(
          await said(w.hold(money, job.id, '1000.01')),
          /comes to CAD 1,000\.00\./u,
        );
        await w.hold(money, job.id, '1000');
      },
    );

    await t.test(
      'a record without an amount stays as it was, and the review says so',
      async () => {
        const money = await w.receive('9000');
        const job = await w.priced(JOB, 'Open', [['Later', null]]);
        assert.match(
          (await w.hold(money, job.id, '100')).summary,
          /not compared with what that record is worth: an amount on it is not filled in\./u,
        );
        const empty = await w.priced(JOB, 'Empty', []);
        assert.match(
          (await w.hold(money, empty.id, '100')).summary,
          /it has no amount that is billed as agreed\./u,
        );
        const dollars = await w.priced(
          JOB,
          'Dollars',
          [['Work', '10']],
          {},
          'USD',
        );
        assert.match(
          (await w.hold(money, dollars.id, '100')).summary,
          /its amounts are in another currency\./u,
        );
      },
    );

    await t.test(
      'two people hold for one job at once: together never above it',
      async () => {
        const job = await w.priced(JOB, 'Shed', [['Shed', '1000']]);
        const op = `${HELD}_action_issue`;
        const ready = [];
        for (const amount of ['700', '600']) {
          const money = await w.receive(amount);
          const id = await w.draftHold(HELD, job.id, amount);
          ready.push(
            await w.review(op, id, {
              source: money,
              applicationId: randomUUID(),
            }),
          );
        }
        const answers = await Promise.all(
          ready.map((one) => said(w.confirm(op, one))),
        );
        assert.equal(
          answers.filter((one) => one === 'done').length,
          1,
          JSON.stringify(answers),
        );
        assert.match(
          answers.find((one) => one !== 'done')!,
          /So at most CAD (?:300|400)\.00 more can be held for it/u,
        );
      },
    );

    await t.test(
      'the page of a hold says the same words, and the draft stays a draft',
      async () => {
        const job = await w.priced(JOB, 'Page', [['Work', '50']]);
        const money = await w.receive('60');
        const id = await w.draftHold(HELD, job.id, '60');
        const page = await w.visit(w.urlOf(HELD, id));
        const form = formsOf(page.html).find((one) =>
          one.operationId?.endsWith(`${HELD}_action_issue`),
        );
        assert.ok(form);
        const refused = await w.visit(w.urlOf(HELD, id), {
          ...form,
          targetIssueSource: money,
        });
        assert.equal(refused.status, 422);
        assert.match(
          refused.text,
          /at most CAD 50\.00 can be held for it, not CAD 60\.00\. Nothing was held\./u,
        );
        assert.match(await w.page(HELD, id), /Draft/u);
      },
    );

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
          assert.match(again.text, /Say in one line why this is voided/u);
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
        assert.equal(done.status, 303, done.text);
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
        assert.notEqual(other.status, 303);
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
        assert.equal((await w.goOn(BILL, bill, review.html)).status, 303);
        // The invoice is taken out of the books all the same.
        assert.equal(await w.booked('revenue'), before);
        assert.ok(await nothingNew(w, JOB, job.id));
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
        assert.equal((await w.goOn(PAYMENT, money, review.html)).status, 303);
        assert.match(await w.page(PAYMENT, money), /Voided by .+: Bounced/u);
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
        assert.ok(await nothingNew(w, JOB, job.id));
        assert.equal(await kept(w, other), undefined);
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
        // A deposit above the worth is refused to it with the same words.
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
          /at most CAD 182\.00 can be held for it, not CAD 200\.00/u,
        );
      },
    );
  }),
);

async function tableOf(w: MoneyWorld, local: string): Promise<string> {
  const { rows } = await w.pool.query<{ name: string }>(
    `SELECT DISTINCT e->>'physicalTableName' AS name
       FROM platform.active_release_pointers p,
            jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') e
      WHERE e->>'entityId'=$1`,
    [entity(local)],
  );
  assert.equal(rows.length, 1, local);
  return `"${rows[0]!.name}"`;
}
