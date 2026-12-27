// postgres-suite: postgres-679 (estimate 260 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, a repair shop: the credit limit of 300.00 and
 * "everything taken is billed" ask the same question as the bill, so 150.00
 * agreed counts and not 314.00; a credited total is billed again as 150.00; the
 * undo leaves the line of somebody else; and a person without the right to one
 * of the buttons is refused, and nothing happens.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { moveBillStopWarning } from '../../apps/web/src/bill-stage-words.js';
import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation-schema.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { letGo } from '../helpers/let-go.js';
import { BILL, CREDIT, JOB, PART_LINE } from '../helpers/proof-jobs.js';
import { entity, N } from '../helpers/proof-names.js';
import { day, workshop } from '../helpers/proof2-repair-shop.js';
import { COST } from '../helpers/proof2-repair-stock-steps.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';
import {
  AFTER_INSPECTION,
  INSPECTION,
  LIMIT_STEPS,
  OUR_OWN,
  TAX_STEPS,
  VISIT,
} from '../helpers/stage-bills-limits.js';
import { billing, COSTS } from '../helpers/stage-bills-shop.js';
import { kind } from '../helpers/stage-bills-steps.js';

test('the limit, the closing and the undo', { timeout: 900_000 }, (t) =>
  withRepairWorld('stage-bills-limits', LIMIT_STEPS, async (world) => {
    const w = await workshop(world);
    const b = billing(w);
    const credited = async (bill: string, amount: string) => {
      const [line] = await w.linesOf(`${BILL}_lines`, bill);
      const credit = await w.create(
        CREDIT,
        { name: 'Credit', currency: 'CAD', document_date: day() },
        { customer: w.customer, invoice: bill },
      );
      await w.create(
        `${CREDIT}_lines`,
        { line_number: '1', item: 'All of it', amount },
        { parent: credit, invoice_line: line!.recordId },
      );
      const operationId = `${N}operation.${CREDIT}_action_issue`;
      const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
      const { runtime } = w.app;
      // The credit asks whether the work is billed again: yes.
      const reviewed = await runtime.entry.run(manager, (view) =>
        runtime.operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          credit,
          w.company,
          undefined,
          undefined,
          true,
          undefined,
          'bill',
        ),
      );
      const done = await runtime.entry.run(manager, (view) =>
        runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: randomUUID(),
          },
          runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
      assert.equal(done.outcome, 'succeeded');
    };

    await t.test('150.00 agreed is within a limit of 300.00', async () => {
      const buyer = async () =>
        w.create('party', {
          number: `C-${randomUUID().slice(0, 8)}`,
          name: 'Account A',
          contact_summary: 'Terms',
          default_currency: `${N}option.party_default_currency_cad`,
          credit_limit: '300',
        });
      const opened = async (total?: string, extra?: string) => {
        const { id } = await w.job('Limited', [], {
          open: false,
          of: await buyer(),
        });
        await b.cost(id, 'Travel', '100');
        await b.cost(id, 'Welding', '214');
        await b.cost(id, 'Our own rag', '500', 'ours');
        if (total) await b.cost(id, 'All', total, 'agreed_total');
        if (extra) await b.cost(id, 'On top', extra, 'extra');
        return w.said(w.move(JOB, id, 'open'));
      };
      assert.match(await opened(), /CAD 314\.00.*CAD 14\.00 is over/su);
      assert.equal(await opened('150'), 'done');
      assert.equal(await opened('150', '150'), 'done');
      assert.match(await opened('150', '150.01'), /CAD 0\.01 is over/u);
    });

    await t.test('filed once the agreed total is issued', async () => {
      const id = await b.pump('Filed');
      await b.cost(id, 'All of the job', '150', 'agreed_total');
      await b.complete(id);
      const file = () => w.said(w.move(JOB, id, 'file'));
      // Only drafted: the 54.00 of filters is on no issued bill.
      assert.match(await file(), /54\.00|not billed|issued/u);
      await w.issue(BILL, (await b.bills())[0]!.id);
      assert.equal(await file(), 'done');
      // Without a total, as before: each line for itself.
      const plain = await b.pump('Plain');
      await b.complete(plain);
      await w.issue(BILL, (await b.bills())[0]!.id);
      assert.equal(await w.said(w.move(JOB, plain, 'file')), 'done');
    });

    await t.test('credited whole and billed again: 150.00', async () => {
      const id = await b.pump('Credited');
      await b.cost(id, 'All of the job', '150', 'agreed_total');
      await b.complete(id);
      const [bill] = await b.bills();
      await w.issue(BILL, bill!.id);
      await credited(bill!.id, '150');
      await b.reopen(id);
      const said = await b.complete(id);
      assert.deepEqual(await b.amounts(), [['150.00'], ['150.00']], said);
    });

    await t.test('issued and void since: the undo goes back', async () => {
      const id = await b.pump('Void');
      await b.complete(id);
      const [bill] = await b.bills();
      await w.issue(BILL, bill!.id);
      assert.equal(await w.voided(BILL, bill!.id), 'done');
      await b.undone(id);
      await b.complete(id);
      assert.deepEqual(
        (await b.bills())
          .filter(({ state }) => state === 'draft')
          .map(({ lines }) => lines.map(({ amount }) => amount)),
        [['128.00', '54.00']],
      );
    });

    await t.test('a line of somebody else stays on the draft', async () => {
      const id = await b.pump('Beside');
      await b.complete(id);
      const [bill] = await b.bills();
      await w.create(
        `${BILL}_lines`,
        { line_number: '90', item: 'Typed by hand', amount: '7' },
        { parent: bill!.id },
      );
      await b.undone(id);
      assert.deepEqual(await b.amounts(), [['7.00']]);
    });

    await t.test(
      'drafted anew by a button since: said, and stays',
      async () => {
        const id = await b.pump('Anew');
        await b.cost(id, 'Travel', '32');
        await b.complete(id);
        const travel = (
          await w.linesOf(`${BILL}_lines`, (await b.bills())[0]!.id)
        ).find(({ values }) =>
          Object.values(values).some((one) => Number(one) === 32),
        )!;
        // Removed from the draft by hand, and billed anew by its own button.
        await w.press(
          `${BILL}_lines_archive`,
          await w.onRecord(`${BILL}_lines`, travel.recordId),
        );
        await w.button(id, COSTS);
        const back = await b.review(JOB, id, 'undo_complete');
        assert.match(
          JSON.stringify(back.review),
          /Something of this record stays on a draft bill/u,
        );
        await b.undone(id);
        assert.deepEqual(await b.amounts(), [['32.00']]);
      },
    );

    await t.test('an open job is asked again by its marks', async () => {
      const buyer = await w.create('party', {
        number: `C-${randomUUID().slice(0, 8)}`,
        name: 'Account B',
        contact_summary: 'Terms',
        default_currency: `${N}option.party_default_currency_cad`,
        credit_limit: '300',
      });
      const { id } = await w.job('Asked again', [], { open: false, of: buyer });
      await b.cost(id, 'Travel', '100');
      const work = await b.cost(id, 'Welding', '214');
      const total = await b.cost(id, 'All', '150', 'agreed_total');
      await w.move(JOB, id, 'open');
      // Without the total 314.00 is owed; as an extra 464.00; with an extra of
      // 214.00 beside it 364.00. Each is more than 300.00.
      assert.match(
        await w.said(
          (async () =>
            w.press(`${COST}_archive`, await w.onRecord(COST, total)))(),
        ),
        /CAD 14\.00 is over/u,
      );
      assert.match(
        await w.said(w.edit(COST, total, { kind: kind('extra') })),
        /CAD 164\.00 is over/u,
      );
      assert.match(
        await w.said(w.edit(COST, work, { kind: kind('extra') })),
        /CAD 64\.00 is over/u,
      );
      // One more line that the total stands for is no more.
      await b.cost(id, 'More work', '500');
    });

    await t.test(
      'a total written on an open job lowers what it owes',
      async () => {
        const buyer = await w.create('party', {
          number: `C-${randomUUID().slice(0, 8)}`,
          name: 'Account C',
          contact_summary: 'Terms',
          default_currency: `${N}option.party_default_currency_cad`,
          credit_limit: '300',
        });
        const { id } = await w.job('Agreed later', [], { of: buyer });
        await b.cost(id, 'Welding', '214');
        // 150.00 is owed from now on, not 364.00.
        await b.cost(id, 'All', '150', 'agreed_total');
        await assert.rejects(b.cost(id, 'On top', '150.01', 'extra'));
        await b.cost(id, 'On top', '150', 'extra');
      },
    );

    await t.test('0.00 agreed is filed; one not filled in is not', async () => {
      const id = await b.pump('Goodwill');
      await b.cost(id, 'Goodwill', '0', 'agreed_total');
      await b.complete(id);
      assert.deepEqual(await b.amounts(), []);
      assert.equal(await w.said(w.move(JOB, id, 'file')), 'done');
      const open = await b.pump('Not filled in');
      await b.cost(open, 'All of the job', null, 'agreed_total');
      await b.complete(open);
      assert.match(
        await w.said(w.move(JOB, open, 'file')),
        /MODULE_TRANSITION_GUARD_REFUSED/u,
      );
    });

    await t.test('a taken part that waits is not forgotten', async () => {
      const inspection = await w.create(INSPECTION, { name: 'Pressure test' });
      const kit = await w.item('Seal kit');
      await w.buy(kit, '5', '20');
      const rag = await w.item('Rag');
      await w.buy(rag, '5', '3');
      const { id, lines } = await w.job(
        'Sealed',
        [
          { item: kit, needed: '1', price: '54', words: 'Seal kit' },
          { item: rag, needed: '1', price: '10', words: 'Rag' },
        ],
        { links: { inspection } },
      );
      // A rag of our own is never billed, and does not hide the kit.
      await w.edit(PART_LINE, lines[1]!, { billed: OUR_OWN });
      await w.edit(PART_LINE, lines[0]!, { billed: AFTER_INSPECTION });
      await w.take(id);
      const { runtime } = w.app;
      const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
      const listed = async () =>
        runtime.entry.run(manager, async (view) => {
          const read = await runtime.unbilledLines.ready(
            view,
            w.company,
            (
              view.projections.surface.payload as unknown as {
                documentGenerations: DocumentGenerationDeclaration[];
              }
            ).documentGenerations.find(
              ({ label }) => label === 'Bill what was taken',
            )!,
            null,
          );
          assert.equal(read.status, 'read');
          return read.status === 'read'
            ? read.rows.find(({ record }) => record.recordId === id)
            : undefined;
        });
      const row = await listed();
      assert.equal(row?.amount, 'CAD 54.00');
      assert.match(
        String(row?.waits),
        /Seal kit waits: it is billed once the Inspections it waits for is “Done”/u,
      );
      // Closed by an action that bills nothing: the page says what is to come.
      const closing = await runtime.entry.run(manager, (view) =>
        moveBillStopWarning(view, runtime.unbilledLines, {
          entityId: entity(JOB),
          operationId: `${N}operation.${JOB}_action_close_completed`,
          recordId: id,
          company: w.company,
        }),
      );
      assert.match(
        String(closing),
        /Seal kit waits: .* Press “Bill what was taken” then\./u,
      );
      await b.fresh();
      await b.complete(id);
      assert.deepEqual(await b.amounts(), []);
      await w.move(INSPECTION, inspection, 'finish');
      await w.button(id, w.TAKEN);
      assert.deepEqual(await b.amounts(), [['54.00']]);
      assert.equal((await listed())?.waits, undefined);
    });

    await t.test('void and not billed again: the undo goes on', async () => {
      const id = await b.pump('Let go');
      await b.complete(id);
      const [bill] = await b.bills();
      await w.issue(BILL, bill!.id);
      await letGo(w.world, BILL, bill!.id);
      await b.undone(id);
      // What was let go is not billed by the next press either.
      await b.complete(id);
      assert.equal(
        (await b.bills()).filter(({ state }) => state === 'draft').length,
        0,
      );
    });

    await t.test('a visit that billed its job: issued, it stays', async () => {
      await b.fresh();
      const { id } = await w.job('Visited', []);
      await b.cost(id, 'Delivery', '45');
      const visit = await w.create(VISIT, { name: 'Visit' }, { job: id });
      await b.press(VISIT, visit, 'finish_visit');
      assert.deepEqual(await b.amounts(), [['45.00']]);
      const [bill] = await b.bills();
      await w.issue(BILL, bill!.id);
      const back = await b.review(VISIT, visit, 'undo_finish_visit');
      assert.equal(back.grant ?? null, null);
      assert.match(
        b.words(back),
        /was issued since, on JI-\d+\. Void that bill/u,
      );
      assert.equal(await w.voided(BILL, bill!.id), 'done');
      await b.press(VISIT, visit, 'undo_finish_visit');
      assert.equal(await w.state(VISIT, visit), 'planned');
    });

    await t.test('who may not read bills is told no number', async () => {
      const id = await b.pump('Not told');
      await b.complete(id);
      const [bill] = await b.bills();
      await w.issue(BILL, bill!.id);
      const reading = `${N}permission.${BILL}_read`;
      const taken = await w.pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
          WHERE revoked_at IS NULL AND permission_id=$1`,
        [reading],
      );
      assert.ok(taken.rowCount, reading);
      const back = b.words(await b.review(JOB, id, 'undo_complete'));
      await w.pool.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
        [reading],
      );
      assert.match(back, /Ask somebody who may read the invoices/u);
      assert.doesNotMatch(back, /JI-|issued since, on/u);
    });

    await t.test('the company beside it is billed as before', async () => {
      const other = await world.secondCompany('Southfield', 'SOUTH');
      const south = await workshop(world.over(other), w.ana);
      const theirs = billing(south);
      // The same job in both: 160.00 of work; only the first agreed on 150.00.
      const work = async (shop: typeof b, of: typeof w) => {
        await shop.fresh();
        const { id } = await of.job('Both', [], {
          values: { typed_rate: '64' },
        });
        await of.clocked(id, 120);
        await shop.cost(id, 'Travel', '32');
        return id;
      };
      const here = await work(b, w);
      await b.cost(here, 'All of the job', '150', 'agreed_total');
      const there = await work(theirs, south);
      await b.complete(here);
      await theirs.complete(there);
      assert.deepEqual(await b.amounts(), [['150.00']]);
      assert.deepEqual(await theirs.amounts(), [['128.00', '32.00']]);
      const [bill] = await theirs.bills();
      assert.equal(await south.issue(BILL, bill!.id), '160.00');
    });

    await t.test('a missing right stops all of it', async () => {
      const id = await b.pump('No right');
      await b.cost(id, 'Travel', '32');
      const reviewed = await b.review(JOB, id, 'complete');
      assert.ok(reviewed.grant, b.words(reviewed));
      const { rows } = await w.pool.query<{ id: string }>(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
          WHERE revoked_at IS NULL AND permission_id LIKE '%' || $1 || '%' RETURNING permission_id AS id`,
        [w.TIME],
      );
      assert.ok(rows.length, 'the button has no right of its own');
      const done = await b
        .confirm(JOB, 'complete', reviewed)
        .then(({ outcome }) => outcome, String);
      assert.notEqual(done, 'succeeded');
      assert.deepEqual(await b.amounts(), []);
      const again = await b.review(JOB, id, 'complete');
      assert.equal(again.grant ?? null, null);
      assert.match(
        JSON.stringify(
          again.review.actionLines?.find(({ outcome }) => outcome !== 'run'),
        ),
        /time_generate.*permission/su,
      );
    });
  }),
);

test('a difference has the tax code of its line', { timeout: 600_000 }, () =>
  withRepairWorld('stage-bills-taxed', TAX_STEPS, async (world) => {
    const w = await workshop(world);
    const b = billing(w);
    const { id } = await w.job('Taxed', []);
    const line = await b.cost(id, 'Welding', '144', undefined, {
      expected: '120',
    });
    await w.edit(COST, line, { came_in_at: '135' });
    await b.complete(id);
    assert.deepEqual(await b.amounts(), [['144.00', '18.00']]);
    const [bill] = await b.bills();
    const codes = (await w.linesOf(`${BILL}_lines`, bill!.id)).map(
      ({ values }) =>
        Object.entries(values).find(([name]) => /tax_code/u.test(name))?.[1],
    );
    assert.deepEqual(codes, ['ZERO', 'ZERO']);
  }),
);
